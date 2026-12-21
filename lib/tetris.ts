// Mesin Tetris murni (tanpa DOM): aturan mengikuti Tetris Guideline.
// - Pengacak 7-bag, rotasi SRS lengkap dengan tabel wall kick (termasuk I).
// - Lock delay 0,5 s dengan move reset maksimal 15 kali per baris terendah.
// - Skor baris 100/300/500/800 x level, soft drop +1/sel, hard drop +2/sel.
// - Level naik tiap 10 baris, gravitasi mengikuti kurva guideline.
// Komponen (components/games/Tetris.tsx) hanya mengurus input & gambar.

export type PieceType = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export type Cell = PieceType | null;
export type Rot = 0 | 1 | 2 | 3;

export const PIECES: readonly PieceType[] = ["I", "O", "T", "S", "Z", "J", "L"];
export const COLS = 10;
/** Baris yang terlihat. */
export const ROWS = 20;
/** Baris tersembunyi di atas papan, tempat bidak muncul. */
export const HIDDEN = 2;
export const TOTAL_ROWS = ROWS + HIDDEN;

export const LOCK_DELAY = 0.5;
export const LOCK_RESETS = 15;
/** Jeda animasi hapus baris sebelum baris turun (detik). */
export const CLEAR_DELAY = 0.22;
export const LINE_POINTS = [0, 100, 300, 500, 800] as const;
export const SOFT_FACTOR = 20;

type XY = readonly [number, number];

/** Bentuk posisi 0 dalam kotak size x size, koordinat [x, y] dengan y ke bawah. */
const BASE: Record<PieceType, { size: number; cells: XY[] }> = {
  I: { size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  O: { size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T: { size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  S: { size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z: { size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  J: { size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L: { size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
};

/** Putar searah jarum jam di dalam kotaknya: (x, y) -> (n-1-y, x). Ini persis posisi SRS. */
const SHAPES: Record<PieceType, XY[][]> = Object.fromEntries(
  PIECES.map((t) => {
    const { size, cells } = BASE[t];
    const states: XY[][] = [cells];
    for (let r = 1; r < 4; r++) states.push(states[r - 1]!.map(([x, y]) => [size - 1 - y, x] as const));
    return [t, states];
  }),
) as Record<PieceType, XY[][]>;

export function shapeOf(type: PieceType, rot: Rot): readonly XY[] {
  return SHAPES[type][rot]!;
}

// Tabel kick SRS seperti di wiki (y ke atas). Kunci = "dari>ke".
const KICKS_JLSTZ: Record<string, XY[]> = {
  "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};
const KICKS_I: Record<string, XY[]> = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

/** Daftar uji kick untuk rotasi from -> to, sudah dalam koordinat papan (y ke bawah). */
export function kicksFor(type: PieceType, from: Rot, to: Rot): XY[] {
  if (type === "O") return [[0, 0]];
  const table = type === "I" ? KICKS_I : KICKS_JLSTZ;
  return table[`${from}>${to}`]!.map(([x, y]) => [x, 0 - y] as const);
}

/** Satu kantong: ketujuh bidak diacak (Fisher-Yates). */
export function newBag(rng: () => number = Math.random): PieceType[] {
  const bag = [...PIECES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bag[i], bag[j]] = [bag[j]!, bag[i]!];
  }
  return bag;
}

export function lineScore(lines: number, level: number): number {
  return (LINE_POINTS[lines as 0 | 1 | 2 | 3 | 4] ?? 0) * level;
}

/** Detik per baris menurut guideline: (0.8 - (L-1) * 0.007)^(L-1). */
export function gravityFor(level: number): number {
  const l = Math.min(Math.max(level, 1), 20);
  return Math.pow(0.8 - (l - 1) * 0.007, l - 1);
}

export function emptyBoard(): Cell[][] {
  return Array.from({ length: TOTAL_ROWS }, () => Array<Cell>(COLS).fill(null));
}

/** Indeks baris penuh (dari atas ke bawah). */
export function fullRows(board: Cell[][]): number[] {
  const out: number[] = [];
  board.forEach((row, y) => {
    if (row.every((c) => c !== null)) out.push(y);
  });
  return out;
}

/** Buang baris tertentu dan isi atasnya dengan baris kosong. */
export function removeRows(board: Cell[][], rows: number[]): Cell[][] {
  const drop = new Set(rows);
  const kept = board.filter((_, y) => !drop.has(y));
  while (kept.length < TOTAL_ROWS) kept.unshift(Array<Cell>(COLS).fill(null));
  return kept;
}

export interface Active {
  type: PieceType;
  rot: Rot;
  x: number;
  y: number;
}

export interface ClearInfo {
  count: number;
  points: number;
  levelUp: boolean;
}

export class TetrisGame {
  board: Cell[][] = emptyBoard();
  active: Active | null = null;
  queue: PieceType[] = [];
  hold: PieceType | null = null;
  canHold = true;
  score = 0;
  lines = 0;
  level: number;
  over = false;
  /** Baris yang sedang dianimasikan hilang (indeks papan penuh). */
  clearing: number[] = [];
  clearTimer = 0;
  lastClear: ClearInfo | null = null;
  /** Naik tiap kali panel samping (antrian, hold, skor) perlu digambar ulang. */
  rev = 0;

  private gravAcc = 0;
  lockTimer = 0;
  lockResets = 0;
  private lowest = 0;
  private touched = false;

  constructor(
    private rng: () => number = Math.random,
    readonly startLevel = 1,
  ) {
    this.level = startLevel;
    this.refill();
    this.spawn();
  }

  private refill(): void {
    while (this.queue.length < 7) this.queue.push(...newBag(this.rng));
  }

  fits(type: PieceType, rot: Rot, x: number, y: number): boolean {
    for (const [cx, cy] of shapeOf(type, rot)) {
      const bx = x + cx;
      const by = y + cy;
      if (bx < 0 || bx >= COLS || by >= TOTAL_ROWS) return false;
      if (by >= 0 && this.board[by]![bx] !== null) return false;
    }
    return true;
  }

  cells(p: Active | null = this.active): [number, number][] {
    if (!p) return [];
    return shapeOf(p.type, p.rot).map(([cx, cy]) => [p.x + cx, p.y + cy]);
  }

  grounded(): boolean {
    const a = this.active;
    return !!a && !this.fits(a.type, a.rot, a.x, a.y + 1);
  }

  /** y tempat bidak akan mendarat (untuk ghost piece). */
  ghostY(): number {
    const a = this.active;
    if (!a) return 0;
    let y = a.y;
    while (this.fits(a.type, a.rot, a.x, y + 1)) y++;
    return y;
  }

  /** Munculkan bidak; type diberikan saat menukar dengan hold. */
  spawn(type?: PieceType): void {
    const t = type ?? this.queue.shift()!;
    this.refill();
    const p: Active = { type: t, rot: 0, x: t === "O" ? 4 : 3, y: 0 };
    this.gravAcc = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.touched = false;
    if (!this.fits(p.type, p.rot, p.x, p.y)) {
      this.active = null;
      this.over = true;
      this.rev++;
      return;
    }
    // Guideline: bidak langsung turun satu baris kalau bisa.
    if (this.fits(p.type, p.rot, p.x, p.y + 1)) p.y++;
    this.active = p;
    this.lowest = p.y;
    this.rev++;
  }

  private afterShift(): void {
    if (this.grounded()) this.touched = true;
    if (this.touched && this.lockResets < LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  move(dx: number): boolean {
    const a = this.active;
    if (!a || this.over || !this.fits(a.type, a.rot, a.x + dx, a.y)) return false;
    a.x += dx;
    this.afterShift();
    return true;
  }

  rotate(dir: 1 | -1): boolean {
    const a = this.active;
    if (!a || this.over) return false;
    const to = ((a.rot + dir + 4) % 4) as Rot;
    for (const [kx, ky] of kicksFor(a.type, a.rot, to)) {
      if (this.fits(a.type, to, a.x + kx, a.y + ky)) {
        a.x += kx;
        a.y += ky;
        a.rot = to;
        this.afterShift();
        return true;
      }
    }
    return false;
  }

  holdPiece(): boolean {
    const a = this.active;
    if (!a || !this.canHold || this.over) return false;
    const prev = this.hold;
    this.hold = a.type;
    this.canHold = false;
    this.spawn(prev ?? undefined);
    return true;
  }

  /** Turun satu baris secara manual (geser jari ke bawah), +1 poin seperti soft drop. */
  softStep(): boolean {
    const a = this.active;
    if (!a || this.over || !this.fits(a.type, a.rot, a.x, a.y + 1)) return false;
    a.y++;
    this.score += 1;
    this.rev++;
    if (a.y > this.lowest) {
      this.lowest = a.y;
      this.lockResets = 0;
      this.lockTimer = 0;
    }
    return true;
  }

  hardDrop(): number {
    const a = this.active;
    if (!a || this.over) return 0;
    const target = this.ghostY();
    const d = target - a.y;
    a.y = target;
    this.score += 2 * d;
    this.lock();
    return d;
  }

  /** Majukan waktu dt detik. soft = tombol soft drop sedang ditahan. */
  tick(dt: number, soft = false): void {
    if (this.over) return;
    if (this.clearing.length) {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        this.board = removeRows(this.board, this.clearing);
        this.clearing = [];
        this.spawn();
      }
      return;
    }
    const a = this.active;
    if (!a) return;

    const g = gravityFor(this.level);
    const step = soft ? Math.min(g, 1 / SOFT_FACTOR) : g;
    this.gravAcc += dt;
    while (this.gravAcc >= step) {
      if (!this.fits(a.type, a.rot, a.x, a.y + 1)) {
        this.gravAcc = 0;
        break;
      }
      this.gravAcc -= step;
      a.y++;
      if (soft) {
        this.score += 1;
        this.rev++;
      }
      if (a.y > this.lowest) {
        this.lowest = a.y;
        this.lockResets = 0;
        this.lockTimer = 0;
      }
    }

    if (this.grounded()) {
      this.touched = true;
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY || this.lockResets >= LOCK_RESETS) this.lock();
    }
  }

  lock(): void {
    const a = this.active;
    if (!a) return;
    const cells = this.cells(a);
    for (const [x, y] of cells) if (y >= 0) this.board[y]![x] = a.type;
    this.active = null;
    this.canHold = true;
    this.rev++;
    // Lock out: bidak terkunci seluruhnya di atas papan yang terlihat.
    if (cells.some(([, y]) => y < 0) || cells.every(([, y]) => y < HIDDEN)) {
      this.over = true;
      return;
    }
    const rows = fullRows(this.board);
    if (rows.length) {
      const points = lineScore(rows.length, this.level);
      const before = this.level;
      this.score += points;
      this.lines += rows.length;
      this.level = Math.max(this.level, this.startLevel + Math.floor(this.lines / 10));
      this.lastClear = { count: rows.length, points, levelUp: this.level > before };
      this.clearing = rows;
      this.clearTimer = CLEAR_DELAY;
      return;
    }
    this.spawn();
  }
}

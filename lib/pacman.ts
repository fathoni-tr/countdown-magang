// Mesin PAC-MAN murni (tanpa DOM): labirin, gerak berbasis ubin, AI hantu,
// mode scatter/chase/takut, pelepasan dari rumah hantu, buah, nyawa, level.
// Satuan posisi = ubin; pusat ubin (c, r) ada di koordinat bulat (c, r).
// Angka-angka (kecepatan, jadwal mode, durasi takut, penghitung titik) mengikuti
// mesin arcade 1980 sebisa mungkin.
//
// Papan peringkat: simulasi maju dalam langkah tetap STEP (update(g, STEP)), input pemain
// direkam per langkah (lib/inputlog.ts), dan server memutar ulang dengan replay() di bawah.
// Hanya + - * / floor/round/abs: hasilnya identik di semua mesin JS.
import { readLog } from "./inputlog";

export const COLS = 28;
export const ROWS = 31;

export const NONE = -1;
export const UP = 0;
export const LEFT = 1;
export const DOWN = 2;
export const RIGHT = 3;
export type Dir = -1 | 0 | 1 | 2 | 3;
/** Urutan ini juga urutan pemecah seri AI hantu: atas, kiri, bawah, kanan. */
export const DX: readonly number[] = [0, -1, 0, 1];
export const DY: readonly number[] = [-1, 0, 1, 0];
export const opposite = (d: Dir): Dir => (d < 0 ? NONE : (((d + 2) % 4) as Dir));

/**
 * Labirin klasik 28x31. `#` dinding, `_` ruang kosong di luar labirin (tidak
 * digambar), `.` titik, `o` titik besar, `-` pintu rumah hantu, spasi = jalan.
 */
export const MAZE: readonly string[] = [
  "############################",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#o####.#####.##.#####.####o#",
  "#.####.#####.##.#####.####.#",
  "#..........................#",
  "#.####.##.########.##.####.#",
  "#.####.##.########.##.####.#",
  "#......##....##....##......#",
  "######.##### ## #####.######",
  "_____#.##### ## #####.#_____",
  "_____#.##          ##.#_____",
  "_____#.## ###--### ##.#_____",
  "######.## #      # ##.######",
  "      .   #      #   .      ",
  "######.## #      # ##.######",
  "_____#.## ######## ##.#_____",
  "_____#.##          ##.#_____",
  "_____#.## ######## ##.#_____",
  "######.## ######## ##.######",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#.####.#####.##.#####.####.#",
  "#o..##.......  .......##..o#",
  "###.##.##.########.##.##.###",
  "###.##.##.########.##.##.###",
  "#......##....##....##......#",
  "#.##########.##.##########.#",
  "#.##########.##.##########.#",
  "#..........................#",
  "############################",
];

export const OPEN = 0;
export const WALL = 1;
export const DOOR = 2;
export const VOID = 3;

export type Maze = {
  /** OPEN / WALL / DOOR / VOID per ubin. */
  grid: Uint8Array;
  /** 0 kosong, 1 titik, 2 titik besar. */
  dots: Uint8Array;
  total: number;
};

export const idx = (c: number, r: number) => r * COLS + c;
export const wrapCol = (c: number) => ((c % COLS) + COLS) % COLS;

export function parseMaze(rows: readonly string[] = MAZE): Maze {
  if (rows.length !== ROWS) throw new Error(`labirin harus ${ROWS} baris, dapat ${rows.length}`);
  const grid = new Uint8Array(COLS * ROWS);
  const dots = new Uint8Array(COLS * ROWS);
  let total = 0;
  rows.forEach((line, r) => {
    if (line.length !== COLS) throw new Error(`baris ${r} harus ${COLS} kolom, dapat ${line.length}`);
    for (let c = 0; c < COLS; c++) {
      const ch = line[c];
      const i = idx(c, r);
      if (ch === "#") grid[i] = WALL;
      else if (ch === "_") grid[i] = VOID;
      else if (ch === "-") grid[i] = DOOR;
      else if (ch === "." || ch === "o") {
        dots[i] = ch === "." ? 1 : 2;
        total++;
      } else if (ch !== " ") throw new Error(`karakter tak dikenal '${ch}' di ${c},${r}`);
    }
  });
  return { grid, dots, total };
}

/** Jenis ubin; kolom membungkus (terowongan), baris di luar = dinding. */
export function tileAt(m: Maze, c: number, r: number): number {
  if (r < 0 || r >= ROWS) return WALL;
  return m.grid[idx(wrapCol(c), r)]!;
}
export const isOpen = (m: Maze, c: number, r: number) => tileAt(m, c, r) === OPEN;

/* ------------------------------------------------------------ gambar dinding */

/**
 * Garis dinding melewati pusat ubin dinding yang berbatasan dengan jalan. Hasil:
 * bitmask arah sambungan per ubin (bit d = tersambung ke arah d) dan tanda
 * `outer` untuk dinding tepi luar (digambar garis ganda). Murni, jadi bisa dites.
 */
export function wallLinks(m: Maze): { links: Uint8Array; outer: Uint8Array } {
  const solid = (c: number, r: number) =>
    c < 0 || c >= COLS || r < 0 || r >= ROWS || m.grid[idx(c, r)] === WALL || m.grid[idx(c, r)] === VOID;
  const path = (c: number, r: number) => !solid(c, r) && m.grid[idx(c, r)] === OPEN;
  const links = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!solid(c, r)) continue;
      let mask = 0;
      for (let d = 0; d < 4; d++) {
        const nc = c + DX[d]!;
        const nr = r + DY[d]!;
        const inGrid = nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS;
        if (inGrid && m.grid[idx(nc, nr)] === DOOR) {
          mask |= 1 << d;
          continue;
        }
        if (!inGrid || !solid(nc, nr)) continue;
        // Sambung hanya bila salah satu ubin yang mengapit sambungan adalah jalan:
        // blok dinding tebal jadi cincin, bukan kisi.
        const px = DY[d]!; // tegak lurus
        const py = DX[d]!;
        if (path(c + px, r + py) || path(nc + px, nr + py) || path(c - px, r - py) || path(nc - px, nr - py)) mask |= 1 << d;
      }
      // Mulut terowongan: garis yang berhenti di kolom tepi diteruskan ke tepi layar.
      if (c === 0 && mask === 1 << RIGHT) mask |= 1 << LEFT;
      if (c === COLS - 1 && mask === 1 << LEFT) mask |= 1 << RIGHT;
      links[idx(c, r)] = mask;
    }
  }
  // Dinding luar = semua yang tersambung ke pojok kiri atas atau kiri bawah
  // (terowongan memutus bingkai jadi dua bagian).
  const outer = new Uint8Array(COLS * ROWS);
  const stack = [idx(0, 0), idx(0, ROWS - 1)];
  for (const i of stack) outer[i] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const c = i % COLS;
    const r = (i - c) / COLS;
    for (let d = 0; d < 4; d++) {
      if (!(links[i]! & (1 << d))) continue;
      const nc = c + DX[d]!;
      const nr = r + DY[d]!;
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      const j = idx(nc, nr);
      if (outer[j] || m.grid[j] === DOOR) continue;
      outer[j] = 1;
      stack.push(j);
    }
  }
  return { links, outer };
}

/* ------------------------------------------------------------------ gerak */

type Mover = { x: number; y: number; dir: Dir };

/**
 * Maju sejauh `dist` ubin. Tiap tiba di pusat ubin, `decide(c, r)` memilih arah
 * berikutnya (NONE = berhenti di pusat). Mengembalikan jarak yang benar-benar
 * ditempuh. Posisi membungkus lewat terowongan.
 */
export function advance(e: Mover, dist: number, decide: (c: number, r: number) => Dir): number {
  let moved = 0;
  for (let guard = 0; dist > 1e-9 && guard < 64; guard++) {
    if (e.dir === NONE) {
      const d = decide(wrapCol(Math.round(e.x)), Math.round(e.y));
      if (d === NONE) break;
      e.dir = d;
    }
    const horiz = e.dir === LEFT || e.dir === RIGHT;
    const pos = horiz ? e.x : e.y;
    const s = horiz ? DX[e.dir]! : DY[e.dir]!;
    const target = s > 0 ? Math.floor(pos + 1e-6) + 1 : Math.ceil(pos - 1e-6) - 1;
    const gap = Math.abs(target - pos);
    if (dist < gap) {
      if (horiz) e.x += s * dist;
      else e.y += s * dist;
      moved += dist;
      break;
    }
    if (horiz) e.x = target;
    else e.y = target;
    dist -= gap;
    moved += gap;
    if (e.x <= -1) e.x += COLS;
    else if (e.x >= COLS) e.x -= COLS;
    const d = decide(wrapCol(Math.round(e.x)), Math.round(e.y));
    e.dir = d;
    if (d === NONE) break;
  }
  return moved;
}

export type Pac = {
  x: number;
  y: number;
  dir: Dir;
  /** Arah hadap terakhir (tetap ada saat berhenti di dinding). */
  face: Dir;
  /** Arah yang ditekan lebih dulu; dipakai begitu persimpangan memungkinkan. */
  next: Dir;
  /** Jarak tempuh kumulatif, menggerakkan mulut. */
  anim: number;
};

/** Pilihan arah Pac-Man di pusat ubin: arah tersangga dulu, lalu lurus, lalu berhenti. */
export function pacDecide(m: Maze, pac: Pac, c: number, r: number): Dir {
  if (pac.next !== NONE && isOpen(m, c + DX[pac.next]!, r + DY[pac.next]!)) {
    const d = pac.next;
    pac.next = NONE;
    pac.face = d;
    return d;
  }
  if (pac.dir !== NONE && isOpen(m, c + DX[pac.dir]!, r + DY[pac.dir]!)) return pac.dir;
  return NONE;
}

/** Tekan arah. Balik arah berlaku seketika; belokan disangga sampai persimpangan. */
export function steer(pac: Pac, d: Dir) {
  if (d === NONE) return;
  if (pac.dir !== NONE && d === opposite(pac.dir)) {
    pac.dir = d;
    pac.face = d;
    pac.next = NONE;
    return;
  }
  pac.next = d;
}

/* ------------------------------------------------------------------- hantu */

export const BLINKY = 0;
export const PINKY = 1;
export const INKY = 2;
export const CLYDE = 3;
export const GHOST_NAMES = ["Blinky", "Pinky", "Inky", "Clyde"] as const;
/** Target sudut saat scatter (di luar labirin, seperti arcade). */
export const CORNERS: readonly (readonly [number, number])[] = [
  [25, -3],
  [2, -3],
  [27, 32],
  [0, 32],
];
/** Di empat ubin ini hantu tidak boleh berbelok ke atas saat scatter/chase. */
const NO_UP = new Set([idx(12, 11), idx(15, 11), idx(12, 23), idx(15, 23)]);

export type Target = readonly [number, number];
type TileRef = { c: number; r: number };

/** Ubin di depan Pac-Man, termasuk bug arcade: menghadap atas juga bergeser ke kiri. */
function ahead(pac: TileRef & { dir: Dir }, n: number): [number, number] {
  const d = pac.dir === NONE ? LEFT : pac.dir;
  let c = pac.c + DX[d]! * n;
  const r = pac.r + DY[d]! * n;
  if (d === UP) c -= n;
  return [c, r];
}

/** Target mode chase tiap hantu. */
export function chaseTarget(id: number, pac: TileRef & { dir: Dir }, blinky: TileRef, self: TileRef): Target {
  switch (id) {
    case BLINKY:
      return [pac.c, pac.r];
    case PINKY:
      return ahead(pac, 4);
    case INKY: {
      const [pc, pr] = ahead(pac, 2);
      return [pc * 2 - blinky.c, pr * 2 - blinky.r];
    }
    default: {
      const dc = self.c - pac.c;
      const dr = self.r - pac.r;
      return dc * dc + dr * dr > 64 ? [pac.c, pac.r] : CORNERS[CLYDE]!;
    }
  }
}

/**
 * Arah keluar dari pusat ubin (c, r): tanpa putar balik, tanpa menembus dinding,
 * jarak garis lurus terpendek ke target; seri dipecah atas > kiri > bawah > kanan.
 * target null = takut: acak.
 */
export function chooseDir(
  m: Maze,
  c: number,
  r: number,
  dir: Dir,
  target: Target | null,
  rand: () => number,
  restrictUp: boolean,
): Dir {
  const back = opposite(dir);
  const options: Dir[] = [];
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
    if (d === back) continue;
    if (!isOpen(m, c + DX[d]!, r + DY[d]!)) continue;
    if (d === UP && restrictUp && NO_UP.has(idx(wrapCol(c), r))) continue;
    options.push(d);
  }
  if (!options.length) return back;
  if (!target) return options[Math.floor(rand() * options.length)]!;
  let best = options[0]!;
  let bestD = Infinity;
  for (const d of options) {
    const dc = c + DX[d]! - target[0];
    const dr = r + DY[d]! - target[1];
    const dd = dc * dc + dr * dr;
    if (dd < bestD) {
      bestD = dd;
      best = d;
    }
  }
  return best;
}

/* ---------------------------------------------------------- tabel per level */

/** Kecepatan penuh arcade: 75.76 px/s pada ubin 8 px. */
export const BASE_SPEED = 75.75757625 / 8;

type Speeds = {
  pac: number;
  pacFright: number;
  ghost: number;
  ghostFright: number;
  tunnel: number;
  elroy1: number;
  elroy2: number;
  elroyDots: number;
  eyes: number;
};
// Tabel per level dihitung sekali (dipanggil beberapa kali tiap sub-langkah; jangan alokasi ulang).
const SPEED_CACHE: Speeds[] = [];

export function speeds(level: number): Speeds {
  const key = Math.min(level, 21);
  const hit = SPEED_CACHE[key];
  if (hit) return hit;
  const t =
    level === 1
      ? [0.8, 0.9, 0.75, 0.5, 0.4, 0.8, 0.85]
      : level <= 4
        ? [0.9, 0.95, 0.85, 0.55, 0.45, 0.9, 0.95]
        : level <= 20
          ? [1, 1, 0.95, 0.6, 0.5, 1, 1.05]
          : [0.9, 0.9, 0.95, 0.6, 0.5, 1, 1.05];
  const [pac, pacFright, ghost, ghostFright, tunnel, elroy1, elroy2] = t.map((v) => v * BASE_SPEED) as [
    number, number, number, number, number, number, number,
  ];
  const elroyDots = level === 1 ? 20 : level === 2 ? 30 : level <= 5 ? 40 : level <= 8 ? 50 : level <= 11 ? 60 : level <= 14 ? 80 : level <= 18 ? 100 : 120;
  return (SPEED_CACHE[key] = { pac, pacFright, ghost, ghostFright, tunnel, elroy1, elroy2, elroyDots, eyes: BASE_SPEED * 1.7 });
}

/** Durasi bergantian scatter, chase, scatter, ... (detik). */
export function modeSchedule(level: number): number[] {
  if (level === 1) return [7, 20, 7, 20, 5, 20, 5, Infinity];
  if (level <= 4) return [7, 20, 7, 20, 5, 1033, 1 / 60, Infinity];
  return [5, 20, 5, 20, 5, 1037, 1 / 60, Infinity];
}

export type Mode = "scatter" | "chase";
const SCHEDULE_CACHE: number[][] = [];
export function modeAt(level: number, t: number): Mode {
  const key = Math.min(level, 5);
  const s = (SCHEDULE_CACHE[key] ??= modeSchedule(level));
  let acc = 0;
  for (let i = 0; i < s.length; i++) {
    acc += s[i]!;
    if (t < acc) return i % 2 === 0 ? "scatter" : "chase";
  }
  return "chase";
}

const FRIGHT = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1];
export const frightTime = (level: number) => FRIGHT[level - 1] ?? 0;
/** Jumlah kedipan putih sebelum takut berakhir (tiap kedipan 0,4 s). */
export const frightFlashes = (level: number) => ([9, 12, 13, 15, 16, 18].includes(level) ? 3 : 5);

/** Batas titik pribadi sebelum hantu keluar rumah: [Blinky, Pinky, Inky, Clyde]. */
export function dotLimits(level: number): readonly number[] {
  if (level === 1) return [0, 0, 30, 60];
  if (level === 2) return [0, 0, 0, 50];
  return [0, 0, 0, 0];
}
const GLOBAL_LIMITS = [0, 7, 17, 32];

export const FRUITS = [
  { id: "cherry", name: "Ceri", pts: 100 },
  { id: "strawberry", name: "Stroberi", pts: 300 },
  { id: "orange", name: "Jeruk", pts: 500 },
  { id: "apple", name: "Apel", pts: 700 },
  { id: "melon", name: "Melon", pts: 1000 },
  { id: "galaxian", name: "Galaxian", pts: 2000 },
  { id: "bell", name: "Lonceng", pts: 3000 },
  { id: "key", name: "Kunci", pts: 5000 },
] as const;
export type FruitId = (typeof FRUITS)[number]["id"];
export function fruitFor(level: number): number {
  if (level <= 2) return level - 1;
  if (level <= 4) return 2;
  if (level <= 6) return 3;
  if (level <= 8) return 4;
  if (level <= 10) return 5;
  if (level <= 12) return 6;
  return 7;
}
export const FRUIT_POS = { x: 13.5, y: 17 } as const;
export const GHOST_POINTS = [200, 400, 800, 1600] as const;
export const EXTRA_LIFE_AT = 10_000;

/* -------------------------------------------------------------- status game */

export type GhostState = "house" | "leaving" | "active" | "eaten" | "entering";
export type Ghost = { id: number; x: number; y: number; dir: Dir; state: GhostState; fright: boolean; dots: number };
export type Phase = "ready" | "play" | "eat" | "dying" | "clear" | "over";
export type Popup = { x: number; y: number; pts: number; t: number };
export type GameEvent =
  | { kind: "dot" | "power" | "death" | "clear" | "level" | "over" | "extra" | "start" }
  | { kind: "ghost"; pts: number }
  | { kind: "fruit"; pts: number };

export type Game = {
  maze: Maze;
  level: number;
  score: number;
  /** Nyawa tersisa termasuk yang sedang dipakai. */
  lives: number;
  extraGiven: boolean;
  dotsEaten: number;
  dotsLeft: number;
  pac: Pac;
  ghosts: Ghost[];
  phase: Phase;
  phaseT: number;
  modeTime: number;
  mode: Mode;
  /** Sisa detik mode takut. */
  fright: number;
  eatChain: number;
  /** Penghitung global setelah kehilangan nyawa (null = pakai penghitung pribadi). */
  globalDots: number | null;
  idleT: number;
  fruit: { kind: number; t: number } | null;
  popups: Popup[];
  eaten: { x: number; y: number; pts: number; id: number } | null;
  time: number;
  rand: () => number;
};

export const READY_TIME = 2;
export const DEATH_TIME = 3;
export const CLEAR_TIME = 2.6;
export const EAT_TIME = 0.9;
const HOUSE_X = 13.5;
const HOUSE_Y = 14;
const DOOR_Y = 11;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resetActors(g: Game) {
  g.pac = { x: 13.5, y: 23, dir: LEFT, face: LEFT, next: NONE, anim: 0 };
  g.ghosts = [
    { id: BLINKY, x: HOUSE_X, y: DOOR_Y, dir: LEFT, state: "active", fright: false, dots: 0 },
    { id: PINKY, x: HOUSE_X, y: HOUSE_Y, dir: DOWN, state: "house", fright: false, dots: 0 },
    { id: INKY, x: 11.5, y: HOUSE_Y, dir: UP, state: "house", fright: false, dots: 0 },
    { id: CLYDE, x: 15.5, y: HOUSE_Y, dir: UP, state: "house", fright: false, dots: 0 },
  ];
  g.fright = 0;
  g.eatChain = 0;
  g.modeTime = 0;
  g.mode = "scatter";
  g.idleT = 0;
  g.fruit = null;
  g.popups = [];
  g.eaten = null;
  g.phase = "ready";
  g.phaseT = 0;
}

export function createGame(seed = Date.now()): Game {
  const maze = parseMaze();
  const g = {
    maze,
    level: 1,
    score: 0,
    lives: 3,
    extraGiven: false,
    dotsEaten: 0,
    dotsLeft: maze.total,
    globalDots: null,
    time: 0,
    rand: mulberry32(seed),
  } as unknown as Game;
  resetActors(g);
  return g;
}

/** Ubin yang ditempati (dibulatkan, kolom terbungkus). */
export const tileOf = (e: { x: number; y: number }): TileRef => ({ c: wrapCol(Math.round(e.x)), r: Math.round(e.y) });

export function ghostTarget(g: Game, gh: Ghost): Target {
  const pacT = { ...tileOf(g.pac), dir: g.pac.dir === NONE ? g.pac.face : g.pac.dir };
  const elroy = gh.id === BLINKY && g.dotsLeft <= speeds(g.level).elroyDots;
  if (g.mode === "scatter" && !elroy) return CORNERS[gh.id]!;
  return chaseTarget(gh.id, pacT, tileOf(g.ghosts[BLINKY]!), tileOf(gh));
}

/** Tekan arah (aman dipanggil kapan saja; tersangga saat SIAP). */
export function input(g: Game, d: Dir) {
  if (g.phase === "over") return;
  steer(g.pac, d);
}

/** Apakah hantu takut sedang berkedip putih pada saat ini. */
export function frightWhite(g: Game): boolean {
  const flashWindow = frightFlashes(g.level) * 0.4;
  if (g.fright <= 0 || g.fright > flashWindow) return false;
  return Math.floor(g.fright / 0.2) % 2 === 0;
}

function wrapDelta(a: number, b: number) {
  let d = a - b;
  if (d > COLS / 2) d -= COLS;
  else if (d < -COLS / 2) d += COLS;
  return d;
}

/** Hantu pertama (selain Blinky) yang masih di rumah. */
function houseGhost(g: Game): Ghost | undefined {
  for (let i = 1; i < g.ghosts.length; i++) if (g.ghosts[i]!.state === "house") return g.ghosts[i];
  return undefined;
}

function release(g: Game) {
  const pg = houseGhost(g);
  if (!pg) {
    g.globalDots = null;
    return;
  }
  let go = false;
  if (g.globalDots !== null) {
    if (g.globalDots >= GLOBAL_LIMITS[pg.id]!) go = true;
    if (pg.id === CLYDE && g.globalDots >= 32) g.globalDots = null;
  } else if (pg.dots >= dotLimits(g.level)[pg.id]!) go = true;
  if (g.idleT >= (g.level < 5 ? 4 : 3)) {
    go = true;
    g.idleT = 0;
  }
  if (go) pg.state = "leaving";
}

function moveTo(gh: Ghost, tx: number, ty: number, dist: number): boolean {
  const dx = tx - gh.x;
  const dy = ty - gh.y;
  if (Math.abs(dx) > 1e-6) {
    gh.dir = dx > 0 ? RIGHT : LEFT;
    const s = Math.min(Math.abs(dx), dist);
    gh.x += Math.sign(dx) * s;
    return false;
  }
  gh.x = tx;
  if (Math.abs(dy) > 1e-6) {
    gh.dir = dy > 0 ? DOWN : UP;
    const s = Math.min(Math.abs(dy), dist);
    gh.y += Math.sign(dy) * s;
    return Math.abs(ty - gh.y) < 1e-6;
  }
  gh.y = ty;
  return true;
}

function moveGhost(g: Game, gh: Ghost, dt: number) {
  const sp = speeds(g.level);
  const m = g.maze;
  switch (gh.state) {
    case "house": {
      const d = sp.ghost * 0.45 * dt;
      gh.y += gh.dir === UP ? -d : d;
      if (gh.y <= HOUSE_Y - 0.5) {
        gh.y = HOUSE_Y - 0.5;
        gh.dir = DOWN;
      } else if (gh.y >= HOUSE_Y + 0.5) {
        gh.y = HOUSE_Y + 0.5;
        gh.dir = UP;
      }
      return;
    }
    case "leaving": {
      const d = sp.ghost * 0.55 * dt;
      // Ke tengah rumah dulu, baru naik lewat pintu.
      const atCol = Math.abs(gh.x - HOUSE_X) < 1e-6;
      if (!atCol && Math.abs(gh.y - HOUSE_Y) > 1e-6) {
        moveTo(gh, gh.x, HOUSE_Y, d);
        return;
      }
      if (moveTo(gh, HOUSE_X, DOOR_Y, d)) {
        gh.state = "active";
        gh.dir = LEFT;
      }
      return;
    }
    case "entering": {
      if (moveTo(gh, HOUSE_X, HOUSE_Y, sp.eyes * 0.6 * dt)) {
        gh.state = "leaving";
        gh.fright = false;
      }
      return;
    }
    case "eaten": {
      advance(gh, sp.eyes * dt, (c, r) =>
        r === DOOR_Y && (c === 13 || c === 14) ? NONE : chooseDir(m, c, r, gh.dir, [13, DOOR_Y], g.rand, false),
      );
      if (gh.dir === NONE) {
        gh.state = "entering";
        gh.dir = DOWN;
      }
      return;
    }
    case "active": {
      const { c, r } = tileOf(gh);
      const tunnel = r === 14 && (c <= 5 || c >= 22);
      let speed = gh.fright ? sp.ghostFright : sp.ghost;
      if (tunnel) speed = Math.min(speed, sp.tunnel);
      else if (gh.id === BLINKY && !gh.fright && g.dotsLeft <= sp.elroyDots)
        speed = g.dotsLeft <= sp.elroyDots / 2 ? sp.elroy2 : sp.elroy1;
      // Target dihitung dari posisi SEBELUM bergerak, tapi baru saat dibutuhkan (di pusat ubin):
      // kebanyakan sub-langkah tidak sampai ke pusat ubin, jadi hemat CPU pemutaran ulang server.
      const sx = gh.x;
      const sy = gh.y;
      let target: Target | null | undefined;
      advance(gh, speed * dt, (cc, rr) => {
        if (target === undefined) target = gh.fright ? null : ghostTarget(g, { ...gh, x: sx, y: sy });
        return chooseDir(m, cc, rr, gh.dir, target, g.rand, !gh.fright);
      });
      return;
    }
  }
}

function eatTile(g: Game, ev: GameEvent[]) {
  const { c, r } = tileOf(g.pac);
  if (r < 0 || r >= ROWS) return;
  const i = idx(c, r);
  const dot = g.maze.dots[i];
  if (!dot) return;
  g.maze.dots[i] = 0;
  g.dotsEaten++;
  g.dotsLeft--;
  g.idleT = 0;
  if (g.globalDots !== null) g.globalDots++;
  else {
    const pg = houseGhost(g);
    if (pg) pg.dots++;
  }
  if (dot === 1) {
    g.score += 10;
    ev.push({ kind: "dot" });
  } else {
    g.score += 50;
    ev.push({ kind: "power" });
    const dur = frightTime(g.level);
    g.eatChain = 0;
    for (const gh of g.ghosts) {
      if (gh.state === "active" && gh.dir !== NONE) gh.dir = opposite(gh.dir);
      if (dur > 0 && (gh.state === "active" || gh.state === "house" || gh.state === "leaving")) gh.fright = true;
    }
    g.fright = dur;
  }
  if (g.dotsEaten === 70 || g.dotsEaten === 170) g.fruit = { kind: fruitFor(g.level), t: 9.5 };
  if (g.dotsLeft === 0) {
    g.phase = "clear";
    g.phaseT = 0;
    g.fright = 0;
    g.fruit = null;
    for (const gh of g.ghosts) gh.fright = false;
    ev.push({ kind: "clear" });
  }
}

function collide(g: Game, ev: GameEvent[]) {
  for (const gh of g.ghosts) {
    if (gh.state !== "active") continue;
    const d = Math.abs(wrapDelta(gh.x, g.pac.x)) + Math.abs(gh.y - g.pac.y);
    if (d >= 0.7) continue;
    if (gh.fright) {
      const pts = GHOST_POINTS[Math.min(g.eatChain, 3)]!;
      g.eatChain++;
      g.score += pts;
      gh.state = "eaten";
      gh.fright = false;
      g.eaten = { x: gh.x, y: gh.y, pts, id: gh.id };
      g.phase = "eat";
      g.phaseT = 0;
      ev.push({ kind: "ghost", pts });
      return;
    }
    g.phase = "dying";
    g.phaseT = 0;
    g.fright = 0;
    g.fruit = null;
    for (const o of g.ghosts) o.fright = false;
    ev.push({ kind: "death" });
    return;
  }
}

function playStep(g: Game, dt: number, ev: GameEvent[]) {
  const sp = speeds(g.level);
  if (g.fright > 0) {
    g.fright -= dt;
    if (g.fright <= 0) {
      g.fright = 0;
      g.eatChain = 0;
      for (const gh of g.ghosts) gh.fright = false;
    }
  } else {
    g.modeTime += dt;
    const mode = modeAt(g.level, g.modeTime);
    if (mode !== g.mode) {
      g.mode = mode;
      for (const gh of g.ghosts) if (gh.state === "active" && gh.dir !== NONE) gh.dir = opposite(gh.dir);
    }
  }

  const pac = g.pac;
  const moved = advance(pac, (g.fright > 0 ? sp.pacFright : sp.pac) * dt, (c, r) => pacDecide(g.maze, pac, c, r));
  pac.anim += moved;
  if (pac.dir !== NONE) pac.face = pac.dir;
  eatTile(g, ev);
  if (g.phase !== "play") return;
  collide(g, ev);
  if (g.phase !== "play") return;

  g.idleT += dt;
  release(g);
  for (const gh of g.ghosts) moveGhost(g, gh, dt);
  collide(g, ev);
  if (g.phase !== "play") return;

  if (g.fruit) {
    g.fruit.t -= dt;
    if (Math.abs(wrapDelta(pac.x, FRUIT_POS.x)) < 0.6 && Math.abs(pac.y - FRUIT_POS.y) < 0.5) {
      const pts = FRUITS[g.fruit.kind]!.pts;
      g.score += pts;
      g.popups.push({ x: FRUIT_POS.x, y: FRUIT_POS.y, pts, t: 1.6 });
      g.fruit = null;
      ev.push({ kind: "fruit", pts });
    } else if (g.fruit.t <= 0) g.fruit = null;
  }
}

/** Satu bingkai. Mengembalikan peristiwa untuk efek suara/skor di komponen. */
export function update(g: Game, dt: number): GameEvent[] {
  const ev: GameEvent[] = [];
  g.time += dt;
  for (const p of g.popups) p.t -= dt;
  if (g.popups.length) g.popups = g.popups.filter((p) => p.t > 0);
  g.phaseT += dt;
  switch (g.phase) {
    case "ready":
      if (g.phaseT >= READY_TIME) {
        g.phase = "play";
        g.phaseT = 0;
        ev.push({ kind: "start" });
      }
      break;
    case "play": {
      // Sub-langkah kecil supaya Pac-Man dan hantu tidak saling tembus.
      let left = dt;
      while (left > 1e-9 && g.phase === "play") {
        const h = Math.min(left, 1 / 120);
        playStep(g, h, ev);
        left -= h;
      }
      break;
    }
    case "eat":
      if (g.phaseT >= EAT_TIME) {
        g.phase = "play";
        g.phaseT = 0;
        g.eaten = null;
      }
      break;
    case "dying":
      if (g.phaseT >= DEATH_TIME) {
        g.lives--;
        if (g.lives <= 0) {
          g.phase = "over";
          g.phaseT = 0;
          ev.push({ kind: "over" });
        } else {
          resetActors(g);
          g.globalDots = 0;
        }
      }
      break;
    case "clear":
      if (g.phaseT >= CLEAR_TIME) {
        g.level++;
        g.maze = parseMaze();
        g.dotsEaten = 0;
        g.dotsLeft = g.maze.total;
        g.globalDots = null;
        resetActors(g);
        ev.push({ kind: "level" });
      }
      break;
    case "over":
      break;
  }
  if (!g.extraGiven && g.score >= EXTRA_LIFE_AT) {
    g.extraGiven = true;
    g.lives++;
    ev.push({ kind: "extra" });
  }
  return ev;
}

/* ------------------------------------------------- rekaman & pemutaran ulang */

/** Satu langkah simulasi tetap (detik). Klien dan server sama-sama memanggil update(g, STEP). */
export const STEP = 1 / 120;
export const STEP_MS = 1000 / 120;
/** Plafon langkah satu ronde (30 menit permainan nyata). Pemutaran ulang server ~1 us/langkah. */
export const MAX_STEPS = 120 * 60 * 30;
/** Plafon panjang rekaman (karakter). Satu tekanan arah = 2-4 karakter. */
export const MAX_LOG = 120_000;
/**
 * Rekaman input: medan 0 = arah tekanan terakhir (0..3), medan 1 = paritas yang dibalik kalau arah
 * yang sama ditekan lagi. Jadi tiap catatan di rekaman = tepat satu tekanan arah di langkah itu.
 */
export const LOG_SPEC = { fields: 2, min: [0, 0], max: [3, 1] } as const;

/** Nilai rekaman untuk tekanan arah `d` setelah nilai sebelumnya `prev`. */
export function pressVals(prev: readonly number[], d: Dir): [number, number] {
  return d === prev[0] ? [d, 1 - prev[1]!] : [d, prev[1]!];
}

/**
 * Putar ulang satu ronde dari seed tiket + rekaman. Setiap langkah: terapkan tekanan arah di
 * langkah itu (kalau ada) lalu update(g, STEP) -- persis urutan di komponen. Hasil: game yang
 * TAMAT tepat di langkah terakhir, atau null kalau rekaman rusak / ronde belum (atau sudah lebih
 * awal) berakhir.
 */
export function replay(seed: number, steps: number, log: unknown): Game | null {
  if (!Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) return null;
  const changes = readLog(log, LOG_SPEC, steps, MAX_LOG);
  if (!changes) return null;
  const g = createGame(seed);
  let k = 0;
  for (let s = 0; s < steps; s++) {
    if (g.phase === "over") return null;
    const c = changes[k];
    if (c && c.step === s) {
      input(g, c.vals[0] as Dir);
      k++;
    }
    update(g, STEP);
  }
  return g.phase === "over" ? g : null;
}
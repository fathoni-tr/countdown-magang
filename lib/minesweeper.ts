// Minesweeper gaya Google: tiga tingkat, klik pertama selalu aman dan membuka
// area, chord di angka yang benderanya pas. Aturan buka/tandai/chord memakai
// fungsi generik di lib/games.ts (ukuran dibaca dari grid); berkas ini
// menambah tingkat baru, generator ber-seed, dan urutan animasi ranjau.
import { msChord, msEmpty, msFlag, msReveal, msWon, type MineCell } from "./games";
import { rng, type Seed } from "./rng";

export { msChord, msEmpty, msFlag, msReveal, msWon, rng, type MineCell };

export type Level = { id: "mudah" | "sedang" | "sulit"; name: string; w: number; h: number; mines: number };

export const LEVELS: readonly Level[] = [
  { id: "mudah", name: "Mudah", w: 10, h: 8, mines: 10 },
  { id: "sedang", name: "Sedang", w: 18, h: 14, mines: 40 },
  { id: "sulit", name: "Sulit", w: 24, h: 20, mines: 99 },
];

/** Id tersimpan -> level; id lama (pemula/menengah/ahli) ikut dipetakan. */
export function levelOf(id: string | null): Level {
  const legacy: Record<string, Level["id"]> = { pemula: "mudah", menengah: "sedang", ahli: "sulit" };
  const key = id && (legacy[id] ?? id);
  return LEVELS.find((l) => l.id === key) ?? LEVELS[0];
}

/**
 * Pasang ranjau menjauhi sel pertama DAN 8 tetangganya, jadi klik pertama
 * selalu angka 0 dan langsung membuka area. Pengacakan Fisher-Yates atas sel
 * yang boleh, bukan coba-ulang, jadi waktunya tetap walau papan padat.
 */
export function generate(lv: { w: number; h: number; mines: number }, safeR: number, safeC: number, rand: () => number = Math.random): MineCell[][] {
  const g = msEmpty({ id: "", name: "", ...lv });
  const pool: number[] = [];
  for (let r = 0; r < lv.h; r++)
    for (let c = 0; c < lv.w; c++) if (Math.abs(r - safeR) > 1 || Math.abs(c - safeC) > 1) pool.push(r * lv.w + c);
  const n = Math.min(lv.mines, pool.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rand() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    const p = pool[i];
    g[Math.floor(p / lv.w)][p % lv.w].mine = true;
  }
  for (let r = 0; r < lv.h; r++)
    for (let c = 0; c < lv.w; c++) {
      let k = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) if (g[r + dr]?.[c + dc]?.mine) k++;
      g[r][c].adjacent = g[r][c].mine ? 0 : k;
    }
  return g;
}

export const flagCount = (g: MineCell[][]) => g.reduce((s, row) => s + row.filter((c) => c.flagged).length, 0);

/**
 * Urutan ranjau saat kalah: yang terinjak dulu, sisanya acak (seperti Google,
 * satu per satu). Bendera yang benar tidak ikut dibuka.
 */
export function mineOrder(g: MineCell[][], hitR: number, hitC: number, rand: () => number = Math.random): [number, number][] {
  const rest: [number, number][] = [];
  g.forEach((row, r) =>
    row.forEach((c, cc) => {
      if (c.mine && !c.flagged && !(r === hitR && cc === hitC)) rest.push([r, cc]);
    }),
  );
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return g[hitR]?.[hitC]?.mine ? [[hitR, hitC], ...rest] : rest;
}

/** Sel ranjau yang terinjak terakhir (setelah klik / chord). */
export function hitMine(g: MineCell[][]): [number, number] | null {
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c].mine && g[r][c].revealed) return [r, c];
  return null;
}

/** Menang: semua ranjau sisanya otomatis diberi bendera, seperti Google. */
export const flagAll = (g: MineCell[][]): MineCell[][] =>
  g.map((row) => row.map((c) => (c.mine ? { ...c, flagged: true } : c)));

/** Warna ranjau Google: tiap ranjau dapat satu warna dari palet ini. */
export const MINE_COLORS = ["#db3236", "#f4840d", "#f4c20d", "#008744", "#48e6f1", "#4885ed", "#b648f2", "#ed44b5"] as const;

/** Warna angka 1..8. */
export const NUM_COLORS = ["", "#1976d2", "#388e3c", "#d32f2f", "#7b1fa2", "#ff8f00", "#0097a7", "#424242", "#9e9e9e"] as const;

/** Rekor per level: angka detik, 0 = belum ada. */
export const bestKey = (id: Level["id"]) => `mines-best-${id}`;

/** Rekor baru kalau belum ada atau lebih cepat. */
export const isBetter = (prev: number, t: number) => prev <= 0 || t < prev;

/* ---------- ronde tersegel (papan peringkat, lib/runs/sealed.ts) ---------- */

// Ranjau hanya ada di server: dipasang dari seed rahasia + sel klik pertama (tetap aman). Klien mengirim
// satu aksi per langkah (POST /api/run/step) dan menerima sel yang terbuka beserta angkanya. Bendera
// cukup di klien; chord menyertakan bendera di sekeliling sel itu (mask 8 bit), jadi server tetap
// menerapkan aturan chord yang sama tanpa menyimpan bendera.
//
// Aksi = sel * 256 + mask, sel = r * w + c (koordinat model). mask 0 di sel tertutup = gali; sel terbuka
// = chord, bit k = tetangga ke-k (urutan NEIGHBOURS) berbendera. Tiap aksi membuka >= 1 sel aman atau
// mengakhiri ronde, jadi jumlah aksi <= jumlah sel.

/** Urutan tetangga untuk bit mask chord. */
export const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

export const sealedMove = (lv: { w: number }, r: number, c: number, mask = 0) => (r * lv.w + c) * 256 + mask;

/**
 * Umpan balik satu aksi. o = sel yang baru terbuka, tiap angka = sel * 16 + jumlah ranjau tetangga.
 * Saat selesai saja: x = sel ranjau yang terinjak (kalah), w = 1 (menang), m = semua sel ranjau.
 */
export type SealedFeedback = { o: number[]; x?: number; w?: 1; m?: number[] };

/**
 * Klien: mask bendera untuk chord di (r, c), atau null kalau chord tidak berbuat apa-apa (bukan angka
 * terbuka, bendera belum pas, atau tidak ada tetangga tertutup tanpa bendera). Aturan = msChord.
 */
export function chordMask(g: MineCell[][], r: number, c: number): number | null {
  const cell = g[r]?.[c];
  if (!cell?.revealed || cell.adjacent === 0) return null;
  let mask = 0, flags = 0, closed = 0;
  NEIGHBOURS.forEach(([dr, dc], k) => {
    const y = g[r + dr]?.[c + dc];
    if (!y || y.revealed) return;
    if (y.flagged) {
      mask |= 1 << k;
      flags++;
    } else closed++;
  });
  return flags === cell.adjacent && closed > 0 ? mask : null;
}

/** Papan server ronde tersegel: larik datar (diubah di tempat), jadi putar ulang tiap langkah tetap murah. */
type Flat = { mine: Uint8Array; adj: Uint8Array; open: Uint8Array; left: number; over: boolean; dead: boolean };
type Lv = { w: number; h: number; mines: number };

function flatFrom(lv: Lv, r: number, c: number, rand: () => number): Flat {
  const g = generate(lv, r, c, rand).flat();
  const mine = Uint8Array.from(g, (x) => (x.mine ? 1 : 0));
  return { mine, adj: Uint8Array.from(g, (x) => x.adjacent), open: new Uint8Array(g.length), left: g.length - mine.reduce((s, v) => s + v, 0), over: false, dead: false };
}

/** Buka sel i (+ flood fill seperti msReveal, berhenti di bendera). Kena ranjau -> dead. */
function openAt(lv: Lv, b: Flat, i: number, flags: ReadonlySet<number>, out: number[]): void {
  if (b.open[i] || flags.has(i)) return;
  if (b.mine[i]) {
    b.open[i] = 1;
    b.dead = b.over = true;
    return;
  }
  const stack = [i];
  while (stack.length) {
    const j = stack.pop()!;
    if (b.open[j] || flags.has(j)) continue;
    b.open[j] = 1;
    b.left--;
    out.push(j);
    if (b.adj[j]) continue;
    const r = Math.floor(j / lv.w), c = j % lv.w;
    for (const [dr, dc] of NEIGHBOURS) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < lv.h && cc >= 0 && cc < lv.w && !b.open[rr * lv.w + cc]) stack.push(rr * lv.w + cc);
    }
  }
  if (!b.left) b.over = true;
}

const NO_FLAGS: ReadonlySet<number> = new Set();

/**
 * Terapkan satu aksi tersegel (b diubah di tempat; null di awal = belum ada papan). Hasil: papan, atau
 * null kalau aksi rusak / tanpa efek / setelah selesai. `out` = sel aman yang baru terbuka.
 */
function applySealed(lv: Lv, b: Flat | null, m: unknown, seed: Seed, out: number[]): Flat | null {
  const cells = lv.w * lv.h;
  if (b?.over || typeof m !== "number" || !Number.isInteger(m) || m < 0 || m >= cells * 256) return null;
  const mask = m % 256;
  const i = (m - mask) / 256;
  const r = Math.floor(i / lv.w), c = i % lv.w;
  if (!b) {
    if (mask) return null;
    const nb = flatFrom(lv, r, c, rng(seed));
    openAt(lv, nb, i, NO_FLAGS, out);
    return nb;
  }
  if (!b.open[i]) {
    if (mask) return null;
    openAt(lv, b, i, NO_FLAGS, out);
    return b;
  }
  // Chord (aturan msChord): bendera dari mask (hanya di tetangga tertutup); jumlahnya harus = angka sel
  // dan masih ada tetangga tertutup tanpa bendera. Dibuka berurutan, berhenti di ranjau pertama.
  if (!b.adj[i]) return null;
  const flags = new Set<number>();
  const around: number[] = [];
  for (let k = 0; k < 8; k++) {
    const [dr, dc] = NEIGHBOURS[k];
    const rr = r + dr, cc = c + dc;
    const inside = rr >= 0 && rr < lv.h && cc >= 0 && cc < lv.w;
    const j = rr * lv.w + cc;
    if (mask & (1 << k)) {
      if (!inside || b.open[j]) return null;
      flags.add(j);
    } else if (inside && !b.open[j]) around.push(j);
  }
  if (flags.size !== b.adj[i] || !around.length) return null;
  for (const j of around) {
    openAt(lv, b, j, flags, out);
    if (b.dead) break;
  }
  return b;
}

function replayFlat(lv: Lv, seed: Seed, moves: readonly unknown[]): { b: Flat | null } | null {
  if (moves.length > lv.w * lv.h) return null;
  let b: Flat | null = null;
  const sink: number[] = [];
  for (const m of moves) {
    b = applySealed(lv, b, m, seed, sink);
    if (!b) return null;
    sink.length = 0;
  }
  return { b };
}

/** Putar ulang aksi tersegel dari seed. null = ada aksi yang tidak sah. */
export function replaySealed(lv: Lv, seed: Seed, moves: readonly unknown[]): { over: boolean; dead: boolean; won: boolean } | null {
  const res = replayFlat(lv, seed, moves);
  if (!res?.b) return null;
  const { over, dead } = res.b;
  return { over, dead, won: over && !dead };
}

/** Server: nilai satu aksi. `moves` = aksi yang sudah diterima. */
export function sealedStep(lv: Lv, seed: Seed, moves: readonly unknown[], move: unknown): { feedback: SealedFeedback; done: boolean } | null {
  if (moves.length >= lv.w * lv.h) return null;
  const prev = replayFlat(lv, seed, moves);
  if (!prev) return null;
  const out: number[] = [];
  const b = applySealed(lv, prev.b, move, seed, out);
  if (!b) return null;
  const o = out.map((i) => i * 16 + b.adj[i]);
  if (!b.over) return { feedback: { o }, done: false };
  const mines: number[] = [];
  let hit = -1;
  b.mine.forEach((v, i) => {
    if (!v) return;
    mines.push(i);
    if (b.open[i]) hit = i;
  });
  return { feedback: b.dead ? { o, x: hit, m: mines } : { o, w: 1, m: mines }, done: true };
}

/**
 * Klien: terapkan umpan balik server ke papan klien (ranjau belum diketahui sampai selesai). Sel yang
 * terbuka kehilangan benderanya. Hasil: papan baru + kalah/menang.
 */
export function applyFeedback(g: MineCell[][], fb: SealedFeedback): { grid: MineCell[][]; dead: boolean; won: boolean } {
  const w = g[0]?.length ?? 0;
  const next = g.map((row) => row.map((x) => ({ ...x })));
  const at = (i: number) => next[Math.floor(i / w)]?.[i % w];
  for (const v of fb.o ?? []) {
    const x = at(v >> 4);
    if (x) Object.assign(x, { revealed: true, flagged: false, adjacent: v & 15 });
  }
  for (const i of fb.m ?? []) {
    const x = at(i);
    if (x) x.mine = true;
  }
  const dead = typeof fb.x === "number" && !!at(fb.x);
  if (dead) Object.assign(at(fb.x!)!, { revealed: true, mine: true });
  return { grid: next, dead, won: !dead && fb.w === 1 };
}

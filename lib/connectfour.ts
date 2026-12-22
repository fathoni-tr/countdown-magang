// Connect Four 7x6. Papan = array 42 sel, indeks r * 7 + c, baris 0 = paling
// atas. 0 = kosong, 1 = pemain, 2 = komputer (atau pemain kedua).
import { rng } from "./rng";

export const COLS = 7;
export const ROWS = 6;
export type Player = 1 | 2;
export type Cell = 0 | Player;
export type Board = Cell[];
export type C4Level = "mudah" | "sedang" | "sulit";

/**
 * Watak tiap tingkat: peluang melihat kemenangan sendiri (`win`) dan ancaman lawan (`block`), peluang
 * asal menaruh keping (`random`, condong ke tengah), dan kedalaman pencarian untuk sisanya.
 * Diukur lawan model pemain 1 langkah; ubah angka = ronde lama tidak lagi lolos verifikasi ulang.
 */
export const LEVEL_AI: Record<C4Level, { depth: number; win: number; block: number; random: number }> = {
  mudah: { depth: 1, win: 0.7, block: 0.3, random: 0.95 },
  sedang: { depth: 3, win: 1, block: 0.85, random: 0.65 },
  sulit: { depth: 8, win: 1, block: 1, random: 0 },
};
/** Kolom tengah dulu: alpha-beta memangkas jauh lebih banyak. */
export const ORDER = [3, 2, 4, 1, 5, 0, 6];

/** Jeda sebelum komputer menjatuhkan keping (ms); juga batas "terlalu cepat" di verifier. */
export const AI_DELAY = 380;

/**
 * Acak langkah komputer ke-`ply` (0 = langkah pertama permainan) dari seed tiket. Tiap langkah
 * punya PRNG sendiri, jadi Batalkan lalu main ulang posisi yang sama memberi jawaban komputer yang
 * sama, dan server bisa memutar ulang langkah komputer dari daftar langkah akhir saja.
 */
export const cpuRand = (seed: number, ply: number) => rng((seed ^ Math.imul(ply + 1, 0x9e3779b1)) >>> 0);

export const emptyBoard = (): Board => Array<Cell>(COLS * ROWS).fill(0);
export const opp = (p: Player): Player => (p === 1 ? 2 : 1);

/** Baris tempat keping akan mendarat di kolom c, atau -1 kalau penuh. */
export function landingRow(b: Board, c: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (b[r * COLS + c] === 0) return r;
  return -1;
}

export const canDrop = (b: Board, c: number) => c >= 0 && c < COLS && b[c] === 0;
export const isFull = (b: Board) => b.slice(0, COLS).every((x) => x !== 0);

/** Papan baru setelah p menjatuhkan keping di kolom c (melempar kalau penuh). */
export function drop(b: Board, c: number, p: Player): { board: Board; row: number } {
  const row = landingRow(b, c);
  if (row < 0) throw new Error("kolom penuh");
  const board = b.slice();
  board[row * COLS + c] = p;
  return { board, row };
}

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]] as const;

/** Semua deret empat (sebagai indeks sel). Dibuat sekali. */
export const WINDOWS: number[][] = (() => {
  const out: number[][] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      for (const [dr, dc] of DIRS) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        out.push([0, 1, 2, 3].map((k) => (r + dr * k) * COLS + (c + dc * k)));
      }
  return out;
})();
/** Untuk tiap sel: indeks jendela yang memuatnya (rata, dengan offset per sel). */
const CELL_WIN_AT = new Int16Array(COLS * ROWS + 1);
const CELL_WIN = (() => {
  const out: number[] = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    CELL_WIN_AT[i] = out.length;
    WINDOWS.forEach((w, k) => w.includes(i) && out.push(k));
  }
  CELL_WIN_AT[COLS * ROWS] = out.length;
  return Int16Array.from(out);
})();
/** Nilai satu jendela dari sudut pandang pemain 1 (pemain 2 = negatifnya): F[isi1 * 5 + isi2]. */
const F = (() => {
  const g = (n: number) => (n === 3 ? 5 : n === 2 ? 2 : 0);
  const t = new Int8Array(25);
  for (let a = 0; a <= 4; a++) for (let z = 0; z <= 4; z++) t[a * 5 + z] = a && z ? 0 : g(a) - g(z);
  return t;
})();

/** Deret empat yang menang (bisa lebih dari empat sel kalau deret lima dsb.), atau null. */
export function winCells(b: Board): { player: Player; cells: number[] } | null {
  let player: Player | null = null;
  const cells = new Set<number>();
  for (const w of WINDOWS) {
    const v = b[w[0]];
    if (v !== 0 && b[w[1]] === v && b[w[2]] === v && b[w[3]] === v) {
      if (player === null) player = v;
      if (v === player) w.forEach((i) => cells.add(i));
    }
  }
  return player ? { player, cells: [...cells].sort((a, z) => a - z) } : null;
}

/** Cek cepat: apakah keping di (row, c) membentuk empat. */
function winsAt(b: Board, row: number, c: number): boolean {
  const p = b[row * COLS + c];
  for (const [dr, dc] of DIRS) {
    let n = 1;
    for (const s of [1, -1]) {
      let r = row + dr * s;
      let cc = c + dc * s;
      while (r >= 0 && r < ROWS && cc >= 0 && cc < COLS && b[r * COLS + cc] === p) {
        n++;
        r += dr * s;
        cc += dc * s;
      }
    }
    if (n >= 4) return true;
  }
  return false;
}

/**
 * Keadaan pencarian. Nilai statis (jendela berisi 3/2 keping sendiri tanpa keping lawan, plus
 * kolom tengah) dijaga bertahap: tiap keping hanya mengubah jendela yang memuatnya, jadi nilai
 * daun tidak perlu menghitung ulang 69 jendela. Server memutar ulang langkah komputer level sulit
 * dengan fungsi ini, jadi kecepatannya penting (lihat lib/runs/games/connectfour.ts).
 */
type Search = { c1: Int8Array; c2: Int8Array; score: number; heights: number[] };

/** Taruh keping p di sel i; true kalau membentuk empat. */
function put(st: Search, i: number, p: Player): boolean {
  const { c1, c2 } = st;
  const own = p === 1 ? c1 : c2;
  let win = false;
  let d = i % COLS === 3 ? (p === 1 ? 3 : -3) : 0;
  for (let k = CELL_WIN_AT[i]; k < CELL_WIN_AT[i + 1]; k++) {
    const w = CELL_WIN[k];
    const before = F[c1[w] * 5 + c2[w]];
    if (++own[w] === 4) win = true;
    d += F[c1[w] * 5 + c2[w]] - before;
  }
  st.score += d;
  return win;
}

function take(st: Search, i: number, p: Player) {
  const { c1, c2 } = st;
  const own = p === 1 ? c1 : c2;
  let d = i % COLS === 3 ? (p === 1 ? 3 : -3) : 0;
  for (let k = CELL_WIN_AT[i]; k < CELL_WIN_AT[i + 1]; k++) {
    const w = CELL_WIN[k];
    const before = F[c1[w] * 5 + c2[w]];
    own[w]--;
    d += before - F[c1[w] * 5 + c2[w]];
  }
  st.score -= d;
}

function searchState(b: Board): Search {
  const st: Search = {
    c1: new Int8Array(WINDOWS.length),
    c2: new Int8Array(WINDOWS.length),
    score: 0,
    heights: Array.from({ length: COLS }, (_, c) => landingRow(b, c)),
  };
  b.forEach((v, i) => v && put(st, i, v));
  return st;
}

const WIN = 100000;

/** Negamax + alpha-beta di atas keadaan yang dimutasi lalu dikembalikan. */
function negamax(st: Search, p: Player, depth: number, alpha: number, beta: number, ply: number): number {
  if (depth === 0) return p === 1 ? st.score : -st.score;
  const heights = st.heights;
  let any = false;
  let best = -Infinity;
  for (const c of ORDER) {
    const row = heights[c];
    if (row < 0) continue;
    any = true;
    const i = row * COLS + c;
    const won = put(st, i, p);
    heights[c]--;
    const v = won ? WIN - ply : -negamax(st, opp(p), depth - 1, -beta, -alpha, ply + 1);
    take(st, i, p);
    heights[c]++;
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return any ? best : 0; // papan penuh = seri
}

/** Kolom yang langsung menang untuk p. */
export function immediateWins(b: Board, p: Player): number[] {
  const out: number[] = [];
  for (let c = 0; c < COLS; c++) {
    if (!canDrop(b, c)) continue;
    const { board, row } = drop(b, c, p);
    if (winsAt(board, row, c)) out.push(c);
  }
  return out;
}

/**
 * Pencarian langkah komputer yang bisa dicicil: tiap `next()` menilai satu
 * kolom akar, jadi UI bisa menyelipkan frame di antaranya (level sulit
 * butuh ratusan ms). Nilai akhir = kolom pilihan.
 *
 * "sulit" selalu mengambil kemenangan dan menutup ancaman langsung; tingkat di bawahnya sesekali
 * luput dan sesekali asal menaruh (lihat LEVEL_AI).
 */
export function* searchMove(b: Board, p: Player, level: C4Level, rand: () => number = Math.random): Generator<void, number> {
  const ai = LEVEL_AI[level];
  const wins = immediateWins(b, p);
  if (wins.length && (ai.win >= 1 || rand() < ai.win)) return wins[0];
  const threats = immediateWins(b, opp(p));
  if (threats.length && (ai.block >= 1 || rand() < ai.block)) return threats[0];
  const legal = ORDER.filter((c) => canDrop(b, c));
  if (!legal.length) throw new Error("papan penuh");
  if (ai.random > 0 && rand() < ai.random) {
    // Kolom tengah berbobot 4, pinggir 1: asal, tapi masih terlihat seperti orang bermain.
    const pool = legal.flatMap((c) => Array<number>(4 - Math.abs(3 - c)).fill(c));
    return pool[Math.floor(rand() * pool.length)];
  }

  const st = searchState(b);
  const heights = st.heights;
  const depth = ai.depth;
  // Jendela akar: nilai < best - 1 cukup diketahui "lebih buruk", jadi
  // langkah yang setara dengan terbaik tetap bernilai pasti (untuk acak seri).
  let best = -Infinity;
  let picks: number[] = [];
  for (const c of legal) {
    const row = heights[c];
    const i = row * COLS + c;
    put(st, i, p);
    heights[c]--;
    const alpha = best === -Infinity ? -Infinity : best - 1;
    const score = -negamax(st, opp(p), depth - 1, -Infinity, -alpha, 1);
    take(st, i, p);
    heights[c]++;
    if (score > best) {
      best = score;
      picks = [c];
    } else if (score === best) picks.push(c);
    yield;
  }
  // Seri nilai: pilih acak di antara yang terbaik supaya permainan tidak selalu sama.
  return picks[Math.floor(rand() * picks.length)];
}

/** Versi sekali jalan dari searchMove (untuk tes). */
export function bestMove(b: Board, p: Player, level: C4Level, rand: () => number = Math.random): number {
  const it = searchMove(b, p, level, rand);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

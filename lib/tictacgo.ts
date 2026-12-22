// Tic-Tac-Go: tic-tac-toe dengan tiga bidak per pemain. Bidak keempat membuat
// bidak tertua pemain itu hilang, jadi permainan bisa berputar tanpa akhir --
// karena itu ada deteksi posisi berulang (tiga kali sama = seri) dan batas
// kedalaman di minimax.
import { rng } from "./rng";

export type Mark = "X" | "O";
export type TtgLevel = "mudah" | "sedang" | "sulit";

/** Posisi bidak per pemain, urut dari yang tertua (indeks 0 = hilang duluan). */
export type TtgState = { X: number[]; O: number[]; turn: Mark };

export const MAX_MARKS = 3;
export const LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

/** Jeda sebelum komputer melangkah (ms); juga batas "terlalu cepat" di verifier. */
export const AI_DELAY = 420;

/**
 * Acak langkah komputer ke-`ply` (0 = langkah pertama permainan) dari seed tiket, supaya server
 * bisa memutar ulang langkah komputer persis sama.
 */
export const cpuRand = (seed: number, ply: number) => rng((seed ^ Math.imul(ply + 1, 0x9e3779b1)) >>> 0);

export const other = (m: Mark): Mark => (m === "X" ? "O" : "X");

export const newGame = (first: Mark = "X"): TtgState => ({ X: [], O: [], turn: first });

export function cellAt(s: TtgState, i: number): Mark | null {
  if (s.X.includes(i)) return "X";
  if (s.O.includes(i)) return "O";
  return null;
}

/** Kotak kosong. Kotak berisi bidak tertua tetap terisi sampai bidak baru ditaruh. */
export function emptyCells(s: TtgState): number[] {
  const out: number[] = [];
  for (let i = 0; i < 9; i++) if (cellAt(s, i) === null) out.push(i);
  return out;
}

/** Bidak yang akan hilang kalau `m` menaruh bidak berikutnya, atau null. */
export function nextToVanish(s: TtgState, m: Mark): number | null {
  return s[m].length >= MAX_MARKS ? s[m][0] : null;
}

/** Garis tiga milik `m`, atau null. */
export function winLine(s: TtgState, m: Mark): readonly [number, number, number] | null {
  const own = s[m];
  if (own.length < 3) return null;
  return LINES.find((l) => l.every((i) => own.includes(i))) ?? null;
}

export function winner(s: TtgState): Mark | null {
  if (winLine(s, "X")) return "X";
  if (winLine(s, "O")) return "O";
  return null;
}

/** Taruh bidak giliran sekarang. Melempar kalau kotak terisi atau game selesai. */
export function place(s: TtgState, cell: number): TtgState {
  if (cell < 0 || cell > 8 || cellAt(s, cell) !== null) throw new Error("kotak terisi");
  if (winner(s)) throw new Error("permainan sudah selesai");
  const m = s.turn;
  const own = s[m].length >= MAX_MARKS ? s[m].slice(1) : s[m].slice();
  own.push(cell);
  return { ...s, [m]: own, turn: other(m) } as TtgState;
}

/** Kunci posisi: urutan bidak ikut dihitung karena menentukan yang hilang. */
export const keyOf = (s: TtgState): string => `${s.X.join("")}|${s.O.join("")}|${s.turn}`;

/** Posisi yang sama muncul sebanyak ini = seri (permainan berputar). */
export const REPEAT_DRAW = 3;
/** Ronde lawan komputer yang lebih panjang dari ini tidak dikirim ke papan peringkat (replay server tetap murah). */
export const MAX_RUN_PLIES = 100;

const WIN = 1000;

/*
 * Pencarian memakai bentuk ringkas supaya cepat (server memutar ulang langkah komputer, lihat
 * lib/runs/games/tictacgo.ts): urutan bidak satu pemain = bilangan desimal dengan digit
 * kotak+1, tertua paling depan (mis. [0, 8, 6] -> 197), plus bitmask kotaknya.
 */
const LINE_MASKS = LINES.map((l) => (1 << l[0]) | (1 << l[1]) | (1 << l[2]));
/** WON[mask] = 1 kalau mask memuat satu garis penuh. */
const WON = Uint8Array.from({ length: 512 }, (_, m) => (LINE_MASKS.some((l) => (m & l) === l) ? 1 : 0));
const POP = Uint8Array.from({ length: 512 }, (_, m) => {
  let n = 0;
  for (let x = m; x; x &= x - 1) n++;
  return n;
});
const codeOf = (cells: readonly number[]) => cells.reduce((a, c) => a * 10 + c + 1, 0);
const maskOf = (cells: readonly number[]) => cells.reduce((a, c) => a | (1 << c), 0);
/** Kunci angka yang setara dengan keyOf (urutan X, urutan O, giliran). */
const keyNum = (codeX: number, codeO: number, turnO: number) => (codeX * 1000 + codeO) * 2 + turnO;
/** Penanda posisi di jalur pencarian (ganti Set<string>): indeks = keyNum. */
let onPath: Uint8Array | null = null;

/**
 * Ancaman pemain (urutan `code`, kotak `mask`): garis berisi dua bidaknya yang tidak akan hilang
 * + satu kotak kosong.
 */
function threats(code: number, mask: number, free: number): number {
  const keep = code >= 100 ? mask & ~(1 << (Math.floor(code / 100) - 1)) : mask;
  let t = 0;
  for (const l of LINE_MASKS) if (POP[l & keep] === 2 && POP[l & free] === 1) t++;
  return t;
}

/**
 * Negamax dari sudut pandang pemain yang jalan (`me`). Posisi yang terulang di jalur pencarian
 * dinilai seri (0) supaya pencarian tidak berputar dan AI tidak mengira putaran sebagai kemenangan.
 * Nilai daun: garis berisi dua bidak sendiri + kotak kosong = ancaman, tapi tidak dihitung kalau
 * salah satunya bidak tertua yang akan hilang saat ancaman itu dijalankan.
 */
function search(
  meCode: number,
  meMask: number,
  themCode: number,
  themMask: number,
  meIsO: number,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  path: Uint8Array,
): number {
  const occ = meMask | themMask;
  if (depth === 0) {
    const free = ~occ & 511;
    return (threats(meCode, meMask, free) - threats(themCode, themMask, free)) * 3;
  }
  let best = -Infinity;
  for (const mv of ORDER) {
    if (occ & (1 << mv)) continue;
    let code: number;
    let mask: number;
    if (meCode >= 100) {
      code = (meCode % 100) * 10 + mv + 1;
      mask = (meMask & ~(1 << (Math.floor(meCode / 100) - 1))) | (1 << mv);
    } else {
      code = meCode * 10 + mv + 1;
      mask = meMask | (1 << mv);
    }
    let v: number;
    if (WON[mask]) v = WIN - ply;
    else {
      const k = meIsO ? keyNum(themCode, code, 0) : keyNum(code, themCode, 1);
      if (path[k]) v = 0;
      else {
        path[k] = 1;
        v = -search(themCode, themMask, code, mask, meIsO ^ 1, depth - 1, ply + 1, -beta, -alpha, path);
        path[k] = 0;
      }
    }
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best === -Infinity ? 0 : best;
}

/** Pusat dulu, lalu sudut, lalu sisi: memangkas lebih cepat. */
const ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];

/** search() untuk keadaan biasa; kunci akar ikut ditandai di jalur. */
function searchState(root: TtgState, s: TtgState, depth: number): number {
  const path = (onPath ??= new Uint8Array(2_000_000));
  const me = s.turn;
  const them = other(me);
  const rootKey = keyNum(codeOf(root.X), codeOf(root.O), root.turn === "O" ? 1 : 0);
  const key = keyNum(codeOf(s.X), codeOf(s.O), s.turn === "O" ? 1 : 0);
  path[rootKey] = 1;
  path[key] = 1;
  const v = search(codeOf(s[me]), maskOf(s[me]), codeOf(s[them]), maskOf(s[them]), me === "O" ? 1 : 0, depth, 1, -Infinity, Infinity, path);
  path[key] = 0;
  path[rootKey] = 0;
  return v;
}

/** Langkah yang langsung menang untuk s.turn. */
export function winningMoves(s: TtgState): number[] {
  return emptyCells(s).filter((mv) => winLine(place(s, mv), s.turn));
}

/** Langkah yang membiarkan lawan menang di langkah berikutnya. */
export function losingMoves(s: TtgState): number[] {
  return emptyCells(s).filter((mv) => {
    const n = place(s, mv);
    return !winLine(n, s.turn) && winningMoves(n).length > 0;
  });
}

/**
 * Watak tiap tingkat: peluang melihat kemenangan sendiri (`win`) dan ancaman lawan (`block`), peluang
 * asal menaruh bidak (`random`), dan kedalaman pencarian untuk sisanya. Diukur lawan model pemain
 * 1 langkah; ubah angka = ronde lama tidak lagi lolos verifikasi ulang.
 */
export const LEVEL_AI: Record<TtgLevel, { depth: number; win: number; block: number; random: number }> = {
  mudah: { depth: 2, win: 0.8, block: 0.4, random: 0.85 },
  sedang: { depth: 4, win: 1, block: 0.8, random: 0.5 },
  sulit: { depth: 9, win: 1, block: 1, random: 0 },
};

/**
 * Langkah komputer. "sulit" selalu mengambil kemenangan langsung dan menutup ancaman langsung
 * (kalau bisa); tingkat di bawahnya sesekali luput dan sesekali asal menaruh (lihat LEVEL_AI).
 * `seen` = hitungan posisi di permainan ini, untuk menghindari putaran.
 */
export function bestMove(
  s: TtgState,
  level: TtgLevel,
  rand: () => number = Math.random,
  seen?: ReadonlyMap<string, number>,
): number {
  const moves = emptyCells(s);
  if (moves.length === 0) throw new Error("tidak ada langkah");
  const ai = LEVEL_AI[level];
  const wins = winningMoves(s);
  if (wins.length && (ai.win >= 1 || rand() < ai.win)) return wins[Math.floor(rand() * wins.length)];
  const bad = new Set(losingMoves(s));
  const safe = moves.filter((m) => !bad.has(m));
  // Tidak melihat ancaman = semua kotak dipertimbangkan sama.
  const alert = bad.size === 0 || ai.block >= 1 || rand() < ai.block;
  const pool = alert && safe.length ? safe : moves;
  if (ai.random > 0 && rand() < ai.random) return pool[Math.floor(rand() * pool.length)];

  let bestV = -Infinity;
  let picks: number[] = [];
  for (const mv of pool) {
    const n = place(s, mv);
    const k = keyOf(n);
    let v = -searchState(s, n, ai.depth - 1);
    // Posisi yang sudah sering muncul di permainan ini sedikit dihindari
    // supaya komputer mencoba jalan lain daripada berputar.
    v -= (seen?.get(k) ?? 0) * 0.5;
    if (v > bestV + 1e-9) {
      bestV = v;
      picks = [mv];
    } else if (Math.abs(v - bestV) <= 1e-9) picks.push(mv);
  }
  return picks[Math.floor(rand() * picks.length)];
}

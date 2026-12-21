// Logika Sudoku murni (tanpa React) supaya bisa diuji di tests/test-games.ts.
// Soal dibuat dari `rand` (rng(seed) tiket) supaya server bisa membuat ulang soal yang sama
// untuk verifikasi papan peringkat (lib/runs/games/sudoku.ts).
import { rng } from "./rng";

export type Board = number[]; // 81 sel, 0 = kosong
export type Difficulty = "mudah" | "sedang" | "sulit";

export const LEVELS: Difficulty[] = ["mudah", "sedang", "sulit"];

/** Jumlah sel yang dikosongkan per tingkat. */
export const SUDOKU_HOLES: Record<Difficulty, number> = { mudah: 36, sedang: 46, sulit: 54 };

/** Bantuan per soal (mengisi satu sel dengan jawaban). */
export const MAX_HINTS = 3;

const shuffle = <T,>(a: T[], rand: () => number): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

/** Angka yang masih boleh dipakai di sel i. */
export function candidates(b: Board, i: number): number[] {
  if (b[i]) return [];
  const r = Math.floor(i / 9), c = i % 9;
  const used = new Set<number>();
  for (let k = 0; k < 9; k++) {
    used.add(b[r * 9 + k]);
    used.add(b[k * 9 + c]);
  }
  const br = r - (r % 3), bc = c - (c % 3);
  for (let dr = 0; dr < 3; dr++)
    for (let dc = 0; dc < 3; dc++) used.add(b[(br + dr) * 9 + bc + dc]);
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => !used.has(n));
}

/** Jumlah bit 1 (maks 9 bit). */
const bits = (m: number) => {
  let k = 0;
  for (; m; m &= m - 1) k++;
  return k;
};

/**
 * Backtracking dengan heuristik sel paling sedikit pilihan. Hitung solusi sampai `limit`.
 * Kandidat dihitung dengan bitmask baris/kolom/kotak (jauh lebih cepat daripada candidates(),
 * tapi urutan dan pilihan selnya sama persis) -- server ikut membuat soal ini saat verifikasi.
 */
function search(b: Board, limit: number, rand: (() => number) | null, out: Board[]): number {
  const row = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const col = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const box = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 81; i++) {
    if (!b[i]) continue;
    const r = (i / 9) | 0, c = i % 9, bit = 1 << b[i];
    row[r] |= bit;
    col[c] |= bit;
    box[((r / 3) | 0) * 3 + ((c / 3) | 0)] |= bit;
  }
  let best = -1;
  let bestMask = 0;
  let bestN = 10;
  for (let i = 0; i < 81; i++) {
    if (b[i]) continue;
    const r = (i / 9) | 0, c = i % 9;
    const mask = ~(row[r] | col[c] | box[((r / 3) | 0) * 3 + ((c / 3) | 0)]) & 0x3fe;
    const n = bits(mask);
    if (best === -1 || n < bestN) {
      best = i;
      bestMask = mask;
      bestN = n;
      if (n <= 1) break;
    }
  }
  if (best === -1) {
    out.push([...b]);
    return 1;
  }
  const bestCand: number[] = [];
  for (let v = 1; v <= 9; v++) if (bestMask & (1 << v)) bestCand.push(v);
  let count = 0;
  for (const n of rand ? shuffle(bestCand, rand) : bestCand) {
    b[best] = n;
    count += search(b, limit - count, rand, out);
    b[best] = 0;
    if (count >= limit) break;
  }
  return count;
}

export const countSolutions = (b: Board, limit = 2) => search([...b], limit, null, []);

export function solve(b: Board): Board | null {
  const out: Board[] = [];
  search([...b], 1, null, out);
  return out[0] ?? null;
}

export function fullBoard(rand: () => number = Math.random): Board {
  const out: Board[] = [];
  search(Array(81).fill(0), 1, rand, out);
  return out[0];
}

/** Papan soal dengan solusi tunggal + kuncinya. */
export function makePuzzle(level: Difficulty, rand: () => number = Math.random): { puzzle: Board; solution: Board } {
  const solution = fullBoard(rand);
  const puzzle = [...solution];
  let holes = SUDOKU_HOLES[level];
  for (const i of shuffle([...Array(81).keys()], rand)) {
    if (holes <= 0) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle, 2) === 1) holes--;
    else puzzle[i] = keep; // menghapus ini bikin solusi ganda
  }
  return { puzzle, solution };
}

/** Garam per tingkat: seed yang sama memberi papan penuh berbeda di tiap tingkat. */
const LEVEL_SALT: Record<Difficulty, number> = { mudah: 0x1b873593, sedang: 0x85ebca6b, sulit: 0xc2b2ae35 };

/**
 * Soal tiket: sama persis di klien dan server untuk seed + tingkat yang sama. Tanpa garam, soal
 * "mudah" dan "sulit" dari seed yang sama punya kunci yang sama (papan penuh dibuat duluan).
 */
export const seededPuzzle = (level: Difficulty, seed: number) => makePuzzle(level, rng((seed ^ LEVEL_SALT[level]) >>> 0));

/** Sel yang bentrok dengan sel lain (baris/kolom/kotak yang sama punya angka sama). */
export function conflicts(b: Board): Set<number> {
  const bad = new Set<number>();
  for (let i = 0; i < 81; i++) {
    const v = b[i];
    if (!v) continue;
    const r = Math.floor(i / 9), c = i % 9;
    for (let j = 0; j < 81; j++) {
      if (j === i || b[j] !== v) continue;
      const rj = Math.floor(j / 9), cj = j % 9;
      if (rj === r || cj === c || (Math.floor(rj / 3) === Math.floor(r / 3) && Math.floor(cj / 3) === Math.floor(c / 3))) {
        bad.add(i);
        break;
      }
    }
  }
  return bad;
}

export const isSolved = (b: Board) => b.every(Boolean) && conflicts(b).size === 0;

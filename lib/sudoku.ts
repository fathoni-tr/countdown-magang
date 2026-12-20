// Logika Sudoku murni (tanpa React) supaya bisa diuji di tests/test-games.ts.

export type Board = number[]; // 81 sel, 0 = kosong
export type Difficulty = "mudah" | "sedang" | "sulit";

/** Jumlah sel yang dikosongkan per tingkat. */
export const SUDOKU_HOLES: Record<Difficulty, number> = { mudah: 36, sedang: 46, sulit: 54 };

const shuffle = <T,>(a: T[]): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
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

/** Backtracking dengan heuristik sel paling sedikit pilihan. Hitung solusi sampai `limit`. */
function search(b: Board, limit: number, randomize: boolean, out: Board[]): number {
  let best = -1;
  let bestCand: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (b[i]) continue;
    const cand = candidates(b, i);
    if (best === -1 || cand.length < bestCand.length) {
      best = i;
      bestCand = cand;
      if (cand.length <= 1) break;
    }
  }
  if (best === -1) {
    out.push([...b]);
    return 1;
  }
  let count = 0;
  for (const n of randomize ? shuffle(bestCand) : bestCand) {
    b[best] = n;
    count += search(b, limit - count, randomize, out);
    b[best] = 0;
    if (count >= limit) break;
  }
  return count;
}

export const countSolutions = (b: Board, limit = 2) => search([...b], limit, false, []);

export function solve(b: Board): Board | null {
  const out: Board[] = [];
  search([...b], 1, false, out);
  return out[0] ?? null;
}

export function fullBoard(): Board {
  const out: Board[] = [];
  search(Array(81).fill(0), 1, true, out);
  return out[0];
}

/** Papan soal dengan solusi tunggal + kuncinya. */
export function makePuzzle(level: Difficulty): { puzzle: Board; solution: Board } {
  const solution = fullBoard();
  const puzzle = [...solution];
  let holes = SUDOKU_HOLES[level];
  for (const i of shuffle([...Array(81).keys()])) {
    if (holes <= 0) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle, 2) === 1) holes--;
    else puzzle[i] = keep; // menghapus ini bikin solusi ganda
  }
  return { puzzle, solution };
}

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

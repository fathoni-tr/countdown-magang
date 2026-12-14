// Logika Squares: grid huruf 4x4, bentuk kata 4-6 huruf lewat sel bertetangga
// (8 arah), sel tidak boleh dipakai ulang dalam satu kata.
import { ANSWERS, WORDS } from "./words";

export const SIZE = 4;
export const CELLS = SIZE * SIZE;
export const MIN_LEN = 4;
export const MAX_LEN = 6;
export const MIN_TOTAL = 8;

// Huruf pengisi berbobot (mirip frekuensi huruf Indonesia).
const WEIGHTS: Record<string, number> = {
  a: 20, n: 9, i: 9, e: 8, k: 6, u: 6, t: 6, r: 6, s: 5, m: 5, d: 4, l: 4,
  g: 3, b: 3, h: 3, p: 3, o: 3, y: 1, c: 1, j: 1, w: 1,
};
const BAG = Object.entries(WEIGHTS).flatMap(([ch, n]) => Array<string>(n).fill(ch));

const rnd = (n: number) => Math.floor(Math.random() * n);
const pickLetter = () => BAG[rnd(BAG.length)];

/** Indeks sel bertetangga (8 arah) dari sel i. */
export function neighbors(i: number): number[] {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) out.push(nr * SIZE + nc);
    }
  return out;
}
const NEIGH = Array.from({ length: CELLS }, (_, i) => neighbors(i));

export const isAdjacent = (a: number, b: number) => NEIGH[a].includes(b);

let prefixes: Set<string> | null = null;
const prefixSet = (): Set<string> => {
  if (prefixes) return prefixes;
  const s = new Set<string>();
  for (const n of [4, 5, 6] as const) for (const w of WORDS[n]) for (let k = 1; k < n; k++) s.add(w.slice(0, k));
  return (prefixes = s);
};
let wordSet: Set<string> | null = null;
const words = (): Set<string> =>
  wordSet ?? (wordSet = new Set([...WORDS[4], ...WORDS[5], ...WORDS[6]]));

/** Semua kata valid (unik, terurut) yang bisa dibentuk di grid. */
export function solve(grid: string[]): string[] {
  const pre = prefixSet();
  const dict = words();
  const found = new Set<string>();
  const used = Array<boolean>(CELLS).fill(false);
  const dfs = (i: number, cur: string) => {
    used[i] = true;
    if (cur.length >= MIN_LEN && dict.has(cur)) found.add(cur);
    if (cur.length < MAX_LEN)
      for (const j of NEIGH[i]) {
        if (used[j]) continue;
        const next = cur + grid[j];
        if (!pre.has(next) && !dict.has(next)) continue;
        dfs(j, next);
      }
    used[i] = false;
  };
  for (let i = 0; i < CELLS; i++) dfs(i, grid[i]);
  return [...found].sort();
}

/** Apakah urutan sel (path) valid: bertetangga, tanpa ulang. */
export function validPath(path: number[]): boolean {
  for (let k = 0; k < path.length; k++) {
    if (path.indexOf(path[k]) !== k) return false;
    if (k && !isAdjacent(path[k - 1], path[k])) return false;
  }
  return true;
}

/** Cari jalur ular acak sepanjang len di sel bebas; null jika buntu. */
function snake(len: number, blocked: Set<number>): number[] | null {
  const walk = (path: number[]): number[] | null => {
    if (path.length === len) return path;
    const opts = NEIGH[path[path.length - 1]].filter((j) => !blocked.has(j) && !path.includes(j));
    for (let k = opts.length - 1; k > 0; k--) {
      const r = rnd(k + 1);
      [opts[k], opts[r]] = [opts[r], opts[k]];
    }
    for (const j of opts) {
      const res = walk([...path, j]);
      if (res) return res;
    }
    return null;
  };
  const starts = Array.from({ length: CELLS }, (_, i) => i).filter((i) => !blocked.has(i));
  for (let k = starts.length - 1; k > 0; k--) {
    const r = rnd(k + 1);
    [starts[k], starts[r]] = [starts[r], starts[k]];
  }
  for (const s of starts) {
    const res = walk([s]);
    if (res) return res;
  }
  return null;
}

export type Board = { grid: string[]; words: string[] };

/** Susun grid dari 1-2 kata jawaban (jalur ular) + isian berbobot. */
export function makeBoard(): Board {
  for (let tries = 0; tries < 300; tries++) {
    const grid = Array<string>(CELLS).fill("");
    const blocked = new Set<number>();
    const count = 1 + rnd(2);
    let ok = true;
    for (let k = 0; k < count && ok; k++) {
      const len = k === 0 ? 5 + rnd(2) : 4 + rnd(2);
      const pool = ANSWERS[len as 4 | 5 | 6];
      const w = pool[rnd(pool.length)];
      const path = snake(len, blocked);
      if (!path) {
        ok = k > 0;
        break;
      }
      path.forEach((cell, idx) => {
        grid[cell] = w[idx];
        blocked.add(cell);
      });
    }
    if (!ok) continue;
    for (let i = 0; i < CELLS; i++) if (!grid[i]) grid[i] = pickLetter();
    const list = solve(grid);
    if (list.length >= MIN_TOTAL && list.length <= 70) return { grid, words: list };
  }
  const grid = "katabasiruangmeja".slice(0, CELLS).split("");
  return { grid, words: solve(grid) };
}


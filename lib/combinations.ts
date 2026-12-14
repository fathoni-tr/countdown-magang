// Logika Combinations: 6 ubin huruf dari satu kata 6 huruf (diacak); susun
// kata 4-6 huruf, tiap ubin dipakai paling banyak sekali.
import { ANSWERS, WORDS } from "./words";

export const ROUND_SECONDS = 90;
export const MIN_LEN = 4;
/** Bonus kalau menemukan kata yang memakai keenam ubin. */
export const FULL_BONUS = 5;

/** Poin per kata: 4 huruf = 1, 5 huruf = 2, 6 huruf = 4 (+FULL_BONUS karena memakai semua ubin). */
export function scoreWord(w: string): number {
  if (w.length === 4) return 1;
  if (w.length === 5) return 2;
  if (w.length === 6) return 4 + FULL_BONUS;
  return 0;
}

const rnd = (n: number) => Math.floor(Math.random() * n);

export function shuffled<T>(a: readonly T[]): T[] {
  const out = [...a];
  for (let k = out.length - 1; k > 0; k--) {
    const r = rnd(k + 1);
    [out[k], out[r]] = [out[r], out[k]];
  }
  return out;
}

/** Bisakah w dibentuk dari ubin (multiset huruf), tiap ubin sekali? */
export function canMake(w: string, tiles: readonly string[]): boolean {
  const left = [...tiles];
  for (const ch of w) {
    const i = left.indexOf(ch);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

/** Semua kata kamus 4-6 huruf yang bisa dibentuk dari ubin. */
export function solutions(tiles: readonly string[]): string[] {
  const out: string[] = [];
  for (const n of [4, 5, 6] as const)
    for (const w of WORDS[n]) if (canMake(w, tiles)) out.push(w);
  return out;
}

/** Skor maksimal jika semua kata ditemukan. */
export const maxScore = (list: readonly string[]) => list.reduce((s, w) => s + scoreWord(w), 0);

export type Round = { tiles: string[]; base: string; words: string[] };

export function makeRound(): Round {
  for (let tries = 0; tries < 200; tries++) {
    const pool = ANSWERS[6];
    const base = pool[rnd(pool.length)];
    const words = solutions([...base]);
    if (words.length >= 6) return { tiles: shuffled([...base]), base, words };
  }
  const base = "bangsa";
  return { tiles: shuffled([...base]), base, words: solutions([...base]) };
}

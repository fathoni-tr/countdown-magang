// Logika Combinations: 6 ubin huruf dari satu kata 6 huruf (diacak); susun
// kata 4-6 huruf, tiap ubin dipakai paling banyak sekali.
import { lengthCounts, type FindRules } from "./wordfind";
import { ANSWERS, WORDS } from "./words";

export const ROUND_SECONDS = 90;
export const MIN_LEN = 4;
/** Bonus kalau menemukan kata yang memakai keenam ubin. */
export const FULL_BONUS = 5;
export const HINTS = 3;

/** 3 petunjuk (huruf awal + panjang); END = waktu habis, daftar kata dibuka. */
export const CO_RULES: FindRules = { hints: HINTS, prefix: 1, end: true };

/** Yang boleh dilihat pemain: ubin + jumlah kata per panjang 4/5/6 (bukan katanya). */
export type CombView = { tiles: string; lens: [number, number, number] };
export const combView = (r: Round): CombView => ({ tiles: r.tiles.join(""), lens: lengthCounts(r.words) });
/** Skor maksimal dari jumlah kata per panjang (sama dengan maxScore daftar lengkap). */
export const maxFromLens = (l: readonly number[]) => l[0] * scoreWord("abcd") + l[1] * scoreWord("abcde") + l[2] * scoreWord("abcdef");

/** Poin per kata: 4 huruf = 1, 5 huruf = 2, 6 huruf = 4 (+FULL_BONUS karena memakai semua ubin). */
export function scoreWord(w: string): number {
  if (w.length === 4) return 1;
  if (w.length === 5) return 2;
  if (w.length === 6) return 4 + FULL_BONUS;
  return 0;
}

type Rand = () => number;
const int = (rand: Rand, n: number) => Math.floor(rand() * n);

export function shuffled<T>(a: readonly T[], rand: Rand = Math.random): T[] {
  const out = [...a];
  for (let k = out.length - 1; k > 0; k--) {
    const r = int(rand, k + 1);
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

/** Ronde acak; `rand` = rng(seed tiket) supaya server bisa membuat ulang ronde yang sama. */
export function makeRound(rand: Rand = Math.random): Round {
  for (let tries = 0; tries < 200; tries++) {
    const pool = ANSWERS[6];
    const base = pool[int(rand, pool.length)];
    const words = solutions([...base]);
    if (words.length >= 6) return { tiles: shuffled([...base], rand), base, words };
  }
  const base = "bangsa";
  return { tiles: shuffled([...base], rand), base, words: solutions([...base]) };
}

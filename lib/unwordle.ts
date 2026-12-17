// Unwordle: Wordle terbalik. Jawaban sudah terlihat di baris paling bawah;
// di atasnya hanya pola warna. Pemain mengisi tiap baris dengan kata yang,
// bila ditebak terhadap jawaban, menghasilkan persis pola itu. Logika murni.
import { scoreGuess, type Mark } from "./games";
import { ANSWERS, WORDS } from "./words";

export const LEN = 5;
export const PATTERN_ROWS = 3;
export const MAX_HINTS = 3;
/** Detik tambahan ke catatan waktu tiap kali petunjuk dipakai. */
export const HINT_PENALTY = 10;

export type Puzzle = { answer: string; patterns: Mark[][]; /** Satu solusi per baris (dipakai petunjuk). */ hidden: string[] };

let dict: Set<string> | null = null;
export const isWord = (w: string): boolean => (dict ??= new Set(WORDS[LEN])).has(w);

const patKey = (m: readonly Mark[]) => m.join(",");
export const samePattern = (a: readonly Mark[], b: readonly Mark[]): boolean => patKey(a) === patKey(b);

export type Check = "ok" | "short" | "unknown" | "answer" | "used" | "pattern";

/** Validasi satu isian baris. `used` = kata yang sudah dipakai di baris lain. */
export function checkGuess(word: string, answer: string, pattern: readonly Mark[], used: readonly string[]): Check {
  if (word.length < answer.length) return "short";
  if (word === answer) return "answer";
  if (!isWord(word)) return "unknown";
  if (used.includes(word)) return "used";
  return samePattern(scoreGuess(word, answer), pattern) ? "ok" : "pattern";
}

const weight = (m: readonly Mark[]) => m.reduce((s, x) => s + (x === "hit" ? 2 : x === "near" ? 1 : 0), 0);

/**
 * Jawaban acak + `rows` kata kamus sungguhan sebagai tebakan tersembunyi, jadi
 * tiap pola pasti punya solusi. Pola dibuat berbeda satu sama lain, tidak
 * semuanya abu-abu dan tidak semuanya hijau, lalu diurutkan dari yang paling
 * sedikit warnanya (atas) ke yang paling dekat jawaban (bawah).
 */
export function makePuzzle(rnd: () => number = Math.random, rows = PATTERN_ROWS): Puzzle {
  const pool = ANSWERS[LEN].filter(isWord);
  const pick = () => pool[Math.floor(rnd() * pool.length)];
  for (;;) {
    const answer = pick();
    const chosen: { word: string; pat: Mark[] }[] = [];
    for (let tries = 0; tries < 400 && chosen.length < rows; tries++) {
      const word = pick();
      if (word === answer || chosen.some((c) => c.word === word)) continue;
      const pat = scoreGuess(word, answer);
      const w = weight(pat);
      if (w === 0 || pat.every((m) => m === "hit")) continue;
      if (chosen.some((c) => samePattern(c.pat, pat))) continue;
      chosen.push({ word, pat });
    }
    if (chosen.length < rows) continue;
    chosen.sort((a, b) => weight(a.pat) - weight(b.pat));
    return { answer, patterns: chosen.map((c) => c.pat), hidden: chosen.map((c) => c.word) };
  }
}

export const fmtTime = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

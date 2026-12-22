// Logika SpellBee: 7 huruf, satu huruf tengah wajib dipakai. Kamus hanya
// berisi kata 4-6 huruf, jadi tidak ada "pangram" -- targetnya semua kata.
import type { FindRules } from "./wordfind";
import { ANSWERS, WORDS } from "./words";

export type Hive = { letters: string[]; center: string; words: string[] };

/** Petunjuk tanpa batas (awalan 2 huruf + panjang); tidak ada menyerah. */
export const BEE_RULES: FindRules = { hints: Infinity, prefix: 2, end: false };

/** Yang boleh dilihat pemain: huruf luar (urut abjad, bukan urutan kata dasar), huruf tengah, jumlah kata. */
export type BeeView = { letters: string; center: string; total: number };
export const beeView = (h: Hive): BeeView => ({
  letters: h.letters.filter((l) => l !== h.center).sort().join(""),
  center: h.center,
  total: h.words.length,
});

const ALL = [4, 5, 6] as const;
const FILLER = "aiueonrktsmdlgbhpy";

/** Kata valid: min. 4 huruf, hanya huruf sarang, memuat huruf tengah. */
export function hiveWords(letters: string[], center: string): string[] {
  const set = new Set(letters);
  const out: string[] = [];
  for (const n of ALL)
    for (const w of WORDS[n]) if (w.includes(center) && [...w].every((ch) => set.has(ch))) out.push(w);
  return out;
}

/** Sarang acak; `rand` = rng(seed tiket) supaya server bisa membuat ulang sarang yang sama. */
export function makeHive(rand: () => number = Math.random): Hive {
  for (let tries = 0; tries < 200; tries++) {
    const pool = ANSWERS[6];
    const base = [...new Set(pool[Math.floor(rand() * pool.length)])];
    if (base.length > 7) continue;
    const letters = [...base];
    while (letters.length < 7) {
      const ch = FILLER[Math.floor(rand() * FILLER.length)];
      if (!letters.includes(ch)) letters.push(ch);
    }
    const center = letters[Math.floor(rand() * 7)];
    const words = hiveWords(letters, center);
    if (words.length >= 10 && words.length <= 80) return { letters, center, words };
  }
  // Cadangan yang pasti punya banyak kata.
  const letters = ["a", "i", "u", "e", "n", "k", "t"];
  return { letters, center: "a", words: hiveWords(letters, "a") };
}

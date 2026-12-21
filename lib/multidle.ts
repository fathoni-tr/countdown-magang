// Logika murni Dordle / Quordle / Octordle / Sedecordle: satu tebakan dinilai di banyak papan.
// Dipakai komponen dan verifier papan peringkat (lib/runs/games/multidle.ts).
import { ANSWERS, WORDS } from "./words";

export const MODES = [
  { name: "Dordle", boards: 2, rows: 7 },
  { name: "Quordle", boards: 4, rows: 9 },
  { name: "Octordle", boards: 8, rows: 13 },
  { name: "Sedecordle", boards: 16, rows: 21 },
] as const;
export const LEN = 5;

let dict: Set<string> | null = null;
export const isWord = (w: string): boolean => (dict ??= new Set<string>(WORDS[LEN])).has(w);

export function pickAnswers(n: number, rand: () => number = Math.random): string[] {
  const pool = ANSWERS[LEN];
  const out = new Set<string>();
  // Batasi percobaan: kalau daftar jawaban < n (tidak mungkin), jangan loop selamanya.
  for (let k = 0; out.size < n && k < 1000; k++) out.add(pool[Math.floor(rand() * pool.length)]);
  return [...out];
}

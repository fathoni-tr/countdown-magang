// Logika murni Furdle (penilaian tebakan ada di lib/games.ts). Dipakai komponen dan verifier
// papan peringkat (lib/runs/games/furdle.ts), jadi jawaban dari seed tiket sama di klien dan server.
import { ANSWERS, LENGTHS, WORDS, type Len } from "./words";

export const isLen = (n: unknown): n is Len => LENGTHS.includes(n as Len);

// Set dibangun sekali per panjang kata, saat tebakan pertama divalidasi.
const dicts = new Map<Len, Set<string>>();
export function isWord(n: Len, w: string): boolean {
  let d = dicts.get(n);
  if (!d) dicts.set(n, (d = new Set(WORDS[n])));
  return d.has(w);
}

export const pickAnswer = (n: Len, rand: () => number = Math.random): string =>
  ANSWERS[n][Math.floor(rand() * ANSWERS[n].length)];

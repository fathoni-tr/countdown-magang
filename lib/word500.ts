// Word500: seperti Wordle, tapi tiap tebakan hanya memberi JUMLAH huruf hijau (tepat), kuning (ada,
// salah posisi) dan merah (tidak ada), bukan posisinya. Pemain menandai sendiri dugaannya di kotak huruf.
// Logika murni, dipakai komponen dan verifier papan peringkat (lib/runs/games/word500.ts).
import { isWord, lenOpt, pickAnswer } from "./furdle";
import { scoreGuess } from "./games";
import { rng, type Seed } from "./rng";
import type { SealedSpec } from "./runs/types";
import type { Len } from "./words";

export const ROWS = 8;

/** [hijau, kuning, merah]; jumlahnya = panjang kata. Huruf kembar dinilai seperti Wordle. */
export type Counts = [number, number, number];

export function countMarks(guess: string, answer: string): Counts {
  const c: Counts = [0, 0, 0];
  for (const m of scoreGuess(guess, answer)) c[m === "hit" ? 0 : m === "near" ? 1 : 2]++;
  return c;
}

/* ---------- Tanda dugaan pemain (hanya tampilan, tidak dikirim ke server) ---------- */

/** 0 = tanpa tanda, 1 = hijau, 2 = kuning, 3 = merah. Ketuk kotak = tanda berikutnya. */
export type Guessmark = 0 | 1 | 2 | 3;
export const nextMark = (m: Guessmark): Guessmark => ((m + 1) % 4) as Guessmark;

/** Warna tiap huruf di papan tik dari tanda pemain; kalau beda-beda: hijau > kuning > merah. */
export function keyMarks(words: readonly string[], marks: readonly (readonly Guessmark[])[]): Record<string, Guessmark> {
  const out: Record<string, Guessmark> = {};
  words.forEach((w, r) =>
    [...w].forEach((ch, i) => {
      const m = marks[r]?.[i];
      if (m && (!out[ch] || m < out[ch])) out[ch] = m;
    }),
  );
  return out;
}

/* ---------- Ronde tersegel (lib/runs/sealed.ts) ---------- */

/** Umpan balik satu tebakan. Jawaban hanya ikut saat ronde selesai. */
export type Feedback = { c: Counts; won: boolean; done: boolean; answer?: string };

/** Putar ulang langkah (`opt` = panjang kata, seperti Furdle): null bila ada langkah tidak sah atau setelah ronde selesai. */
export function replay(seed: Seed, opt: string, moves: readonly unknown[]) {
  if (lenOpt(opt) === null) return null;
  const len = Number(opt) as Len;
  const answer = pickAnswer(len, rng(seed));
  const rows: string[] = [];
  let won = false;
  for (const m of moves) {
    if (won || rows.length >= ROWS || typeof m !== "string" || m.length !== len || !isWord(len, m)) return null;
    rows.push(m);
    won = m === answer;
  }
  return { answer, rows, won, done: won || rows.length >= ROWS };
}

/** Langkah ronde (kata tebakan): dipakai server (seed rahasia) dan klien offline (seed lokal). */
export const SEALED: SealedSpec = {
  opt: lenOpt,
  maxMoves: ROWS,
  minStepMs: 1000,
  step(seed, opt, moves, move) {
    const st = replay(seed, opt, [...moves, move]);
    if (!st) return null;
    const fb: Feedback = { c: countMarks(move as string, st.answer), won: st.won, done: st.done, ...(st.done ? { answer: st.answer } : {}) };
    return { feedback: fb, done: st.done };
  },
};

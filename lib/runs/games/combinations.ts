// Verifier papan peringkat untuk "combinations" (mode max: poin). TERSEGEL.
//
// Klien meminta tiket saat menekan "Mulai" (ubin baru tampil saat itu), jadi umur tiket = waktu main.
// View { tiles, lens } tanpa daftar kata; tiap kata / petunjuk ("?", maks. 3) / waktu habis ("!", daftar
// kata dibuka) dinilai server lewat /api/run/step dengan jeda minimum MIN_MS_PER_WORD (jam server).
// verify() memutar ulang langkah DARI TOKEN, menjumlahkan poin sendiri (scoreWord), dan menolak ronde yang
// dikirim lewat dari ROUND_SECONDS + kelonggaran sejak tiket dibuat. Satu tiket = satu kiriman.
import { CO_RULES, combView, makeRound, ROUND_SECONDS, scoreWord } from "../../combinations";
import { rng } from "../../rng";
import { findReplay, findStep } from "../../wordfind";
import type { Verifier } from "../types";
import { hintPick, memoSeed, MIN_MS_PER_WORD, sealedMoves } from "./_words";

/** Plafon langkah (90 detik / jeda minimum + petunjuk + akhir). */
const MAX_MOVES = 100;
/** Kelonggaran setelah waktu habis (ambil tiket, jaringan, kirim di akhir). */
export const GRACE_MS = 30_000;

export const roundFor = memoSeed((seed) => makeRound(rng(seed)));

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 100,
  sealed: {
    view: (seed) => combView(roundFor(seed)),
    step(seed, _opt, moves, move) {
      const fb = findStep(roundFor(seed).words, moves, move, CO_RULES, hintPick(seed, moves.length));
      return fb && { feedback: fb, ...(fb.k === "end" || (fb.k === "word" && fb.done) ? { done: true } : {}) };
    },
    maxMoves: MAX_MOVES,
    minStepMs: MIN_MS_PER_WORD,
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien.
  verify(data, ctx) {
    const moves = sealedMoves(data, MAX_MOVES);
    if (!moves || ctx.ageMs > ROUND_SECONDS * 1000 + GRACE_MS) return null;
    if (ctx.ageMs + 1000 < moves.length * MIN_MS_PER_WORD) return null;
    const s = findReplay(roundFor(ctx.seed).words, moves, CO_RULES);
    if (!s?.found.length) return null;
    return { score: s.found.reduce((a, w) => a + scoreWord(w), 0) };
  },
};

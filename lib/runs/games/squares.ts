// Verifier papan peringkat untuk "squares" (mode max: jumlah kata). TERSEGEL.
//
// Grid dibuat server dari seed rahasia; klien hanya menerima view { grid, lens } (jumlah kata per panjang,
// tanpa daftar kata) dan mengirim tiap kata / petunjuk ("?", maks. 3) ke /api/run/step. Memutar grid di
// klien tidak mengubah daftar kata. Jeda minimum MIN_MS_PER_WORD menurut jam server. verify() memutar
// ulang langkah DARI TOKEN. Satu grid boleh dikirim lagi selama jumlah katanya bertambah:
// round = `${tag}:${jumlah}`, tag = HMAC(seed).
import { rng } from "../../rng";
import { makeBoard, SQ_RULES, squaresView } from "../../squares";
import { findReplay, findStep } from "../../wordfind";
import type { Verifier } from "../types";
import { hintPick, memoSeed, MIN_MS_PER_WORD, roundTag, sealedMoves } from "./_words";

/** Plafon langkah (<= 70 kata + 3 petunjuk). */
const MAX_MOVES = 80;

export const boardFor = memoSeed((seed) => makeBoard(rng(seed)));

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  sealed: {
    view: (seed) => squaresView(boardFor(seed)),
    step(seed, _opt, moves, move) {
      const fb = findStep(boardFor(seed).words, moves, move, SQ_RULES, hintPick(seed, moves.length));
      return fb && { feedback: fb, ...(fb.k === "word" && fb.done ? { done: true } : {}) };
    },
    maxMoves: MAX_MOVES,
    minStepMs: MIN_MS_PER_WORD,
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien.
  verify(data, ctx) {
    const moves = sealedMoves(data, MAX_MOVES);
    if (!moves || ctx.ageMs + 1000 < moves.length * MIN_MS_PER_WORD) return null;
    const s = findReplay(boardFor(ctx.seed).words, moves, SQ_RULES);
    if (!s?.found.length) return null;
    return { score: s.found.length, round: `${roundTag("squares", ctx.seed)}:${s.found.length}` };
  },
};

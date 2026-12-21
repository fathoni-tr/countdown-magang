// Verifier papan peringkat untuk "spellbee" (mode max: jumlah kata). TERSEGEL.
//
// Sarang dibuat server dari seed rahasia; klien hanya menerima view { letters, center, total } (tanpa
// daftar kata) dan mengirim tiap kata / petunjuk ("?") ke /api/run/step. Server menilai (findStep) dengan
// jeda minimum MIN_MS_PER_WORD menurut jam server; kata salah ditolak (bad-move) dan tidak dicatat.
// verify() memutar ulang langkah DARI TOKEN. Satu sarang boleh dikirim berkali-kali selama jumlah katanya
// bertambah: round = `${tag}:${jumlah}`, tag = HMAC(seed) (seed tidak disimpan di database).
import { rng } from "../../rng";
import { BEE_RULES, beeView, makeHive } from "../../spellbee";
import { findReplay, findStep } from "../../wordfind";
import type { Verifier } from "../types";
import { hintPick, memoSeed, MIN_MS_PER_WORD, roundTag, sealedMoves } from "./_words";

/** Plafon langkah (<= 80 kata + petunjuk); token tetap kecil. */
const MAX_MOVES = 400;

export const hiveFor = memoSeed((seed) => makeHive(rng(seed)));

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  sealed: {
    view: (seed) => beeView(hiveFor(seed)),
    step(seed, _opt, moves, move) {
      const fb = findStep(hiveFor(seed).words, moves, move, BEE_RULES, hintPick(seed, moves.length));
      return fb && { feedback: fb, ...(fb.k === "word" && fb.done ? { done: true } : {}) };
    },
    maxMoves: MAX_MOVES,
    minStepMs: MIN_MS_PER_WORD,
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien.
  verify(data, ctx) {
    const moves = sealedMoves(data, MAX_MOVES);
    if (!moves || ctx.ageMs + 1000 < moves.length * MIN_MS_PER_WORD) return null;
    const s = findReplay(hiveFor(ctx.seed).words, moves, BEE_RULES);
    if (!s?.found.length) return null;
    return { score: s.found.length, round: `${roundTag("spellbee", ctx.seed)}:${s.found.length}` };
  },
};

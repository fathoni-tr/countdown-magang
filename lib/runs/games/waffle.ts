// Verifier papan peringkat untuk "waffle". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL: soal dibuat server dari seed rahasia. Tiket = huruf acak + warnanya (tanpa solusi);
// tiap tukar [a, b] dikirim ke /api/run/step dan server membalas warna sesudahnya (lib/waffle.ts
// sealedSwap). Solusi baru dikirim saat kehabisan tukar. Skor 1 = menang, best = jumlah tukar dari token.
import { rng } from "../../rng";
import { MAX_SWAPS, replaySwaps, sealedSwap, waffleView } from "../../waffle";
import type { Verifier } from "../types";

/** Satu tukar = dua ketukan; jeda minimum antar-tukar menurut jam server (ms). */
export const MIN_STEP_MS = 400;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  sealed: {
    view: (seed) => waffleView(rng(seed)),
    maxMoves: MAX_SWAPS,
    minStepMs: MIN_STEP_MS,
    step: (seed, _opt, moves, move) => sealedSwap(rng(seed), moves, move),
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const swaps = (data as { moves?: unknown }).moves;
    if (!Array.isArray(swaps) || ctx.ageMs + 1000 < swaps.length * MIN_STEP_MS) return null;
    const n = replaySwaps(rng(ctx.seed), swaps);
    return n === null ? null : { score: 1, best: n };
  },
};

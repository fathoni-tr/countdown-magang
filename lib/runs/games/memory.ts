// Verifier papan peringkat untuk "memory". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL, hanya papan 4x4: kartu dibagi dari seed rahasia di server. Klien mengirim index kartu
// yang diketuk satu per satu (POST /api/run/step) dan baru menerima gambar kartu itu + hasil cocok.
// Bot tidak bisa membaca susunan kartu dari seed. Skor 1 (menang), best = jumlah langkah hasil
// pemutaran ulang ketukan DI DALAM token.
import { MAX_TAPS, RANKED_SIZE, replayTaps, sealedTap } from "../../memory";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Jeda minimum antar-ketukan menurut jam server (ms). */
export const MIN_STEP_MS = 250;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  sealed: {
    maxMoves: MAX_TAPS,
    minStepMs: MIN_STEP_MS,
    step: (seed, _opt, moves, move) => sealedTap(RANKED_SIZE, rng(seed), moves, move),
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const taps = (data as { moves?: unknown }).moves;
    if (!Array.isArray(taps) || ctx.ageMs + 1000 < taps.length * MIN_STEP_MS) return null;
    const moves = replayTaps(RANKED_SIZE, taps, rng(ctx.seed));
    return moves === null ? null : { score: 1, best: moves };
  },
};

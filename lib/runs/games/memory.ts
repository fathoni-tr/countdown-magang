// Verifier papan peringkat untuk "memory". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL, opt = ukuran papan: kartu dibagi dari seed rahasia di server. Klien mengirim index kartu
// yang diketuk satu per satu (POST /api/run/step) dan baru menerima gambar kartu itu + hasil cocok.
// Bot tidak bisa membaca susunan kartu dari seed. Skor 1 (menang), best = jumlah langkah hasil
// pemutaran ulang ketukan DI DALAM token.
import { MAX_TAPS, optSize, replayTaps, sealedTap } from "../../memory";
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
    opt: (raw) => optSize(raw)?.id ?? null,
    step(seed, opt, moves, move) {
      const size = optSize(opt);
      return size ? sealedTap(size, rng(seed), moves, move) : null;
    },
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const { opt, moves: taps } = data as { opt?: unknown; moves?: unknown };
    const size = optSize(opt);
    if (!size || !Array.isArray(taps) || ctx.ageMs + 1000 < taps.length * MIN_STEP_MS) return null;
    const moves = replayTaps(size, taps, rng(ctx.seed));
    return moves === null ? null : { score: 1, best: moves, level: size.id };
  },
};

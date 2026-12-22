// Verifier papan peringkat untuk "colormatch". Kontrak: lib/runs/types.ts.
//
// Sesi TERSEGEL: warna target dibuat server dari seed rahasia (view = warna ronde 1, umpan balik tiap
// tebakan = skor + warna ronde berikutnya), skor dihitung server dari tebakan di dalam token.
// Catatan: klien memang harus melihat warna target untuk dihafal, jadi bot yang membacanya bisa meniru
// persis; plafon harian membatasinya.
import { MEMORIZE_SECONDS, replayGuesses, ROUNDS, sealedGuess, targetColor, type ColorView } from "../../colormatch";
import type { Verifier } from "../types";

/** Waktu menghafal di klien + sedikit kelonggaran jaringan, dinilai jam server (ms). */
export const MIN_MS_PER_ROUND = MEMORIZE_SECONDS * 1000 - 500;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 100,
  sealed: {
    view: (seed): ColorView => ({ target: targetColor(seed, 0) }),
    maxMoves: ROUNDS,
    minStepMs: MIN_MS_PER_ROUND,
    step: (seed, _opt, moves, move) => sealedGuess(seed, moves, move),
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const guesses = (data as { moves?: unknown }).moves;
    if (!Array.isArray(guesses) || ctx.ageMs < ROUNDS * MIN_MS_PER_ROUND) return null;
    const score = replayGuesses(ctx.seed, guesses);
    return score === null ? null : { score };
  },
};

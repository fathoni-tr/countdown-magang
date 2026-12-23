// Globle mode Indonesia: tebak 1 dari 38 provinsi. Aturan dan ronde tersegelnya sama dengan Globle (lib/globle.ts);
// papan peringkatnya sendiri ("globleindo") karena pilihannya jauh lebih sedikit.
import { MIN_MS_PER_GUESS } from "./geo/run";
import { PROVINCES, loadProvinces, provinceByCode, provinceKm } from "./geo/provinces";
import { withGiveUp } from "./globle";
import { rng, type Seed } from "./rng";
import { sealedGuessVerifier } from "./runs/guess";
import type { Verifier } from "./runs/types";

/** Jarak (km) dengan warna paling dingin: kira-kira ujung barat ke ujung timur Indonesia. */
export const INDO_MAX_KM = 4500;

/** Jawaban ronde dari seed (server; klien hanya untuk tiket lokal). */
export const globleIndoAnswer = (seed: Seed): string => PROVINCES[Math.floor(rng(seed)() * PROVINCES.length)].code;

export const GLOBLE_INDO: Verifier = withGiveUp(
  sealedGuessVerifier<string, string, number>({
    answer: globleIndoAnswer,
    valid: (m, _o, prev): m is string => typeof m === "string" && provinceByCode.has(m) && !prev.includes(m),
    feedback: async (a, g) => provinceKm(await loadProvinces(), g, a),
    solved: (a, g) => a === g,
    max: () => PROVINCES.length,
    maxMoves: PROVINCES.length,
    minStepMs: MIN_MS_PER_GUESS,
    dailyCap: 60,
  }),
  globleIndoAnswer,
);

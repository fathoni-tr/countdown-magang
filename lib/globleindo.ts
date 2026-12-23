// Globle mode Indonesia: tebak 1 dari 38 provinsi ("globleindo") atau 1 dari 514 kabupaten/kota ("globlekab").
// Aturan dan ronde tersegelnya sama dengan Globle (lib/globle.ts); tiap tingkat punya papan peringkat sendiri
// karena jumlah pilihannya jauh berbeda.
import { MIN_MS_PER_GUESS } from "./geo/run";
import { PROVINCES, loadProvinces } from "./geo/provinces";
import { REGENCIES, loadRegencies } from "./geo/regencies";
import { regionKm, type Region, type RegionMap } from "./geo/regions";
import { withGiveUp } from "./globle";
import { rng, type Seed } from "./rng";
import { sealedGuessVerifier } from "./runs/guess";
import type { Verifier } from "./runs/types";

/** Jarak (km) dengan warna paling dingin: kira-kira ujung barat ke ujung timur Indonesia. */
export const INDO_MAX_KM = 4500;

const pick = (list: readonly Region[]) => (seed: Seed): string => list[Math.floor(rng(seed)() * list.length)].code;

function regionVerifier(list: readonly Region[], load: () => Promise<RegionMap>): Verifier {
  const answer = pick(list);
  const codes = new Set(list.map((r) => r.code));
  return withGiveUp(
    sealedGuessVerifier<string, string, number>({
      answer,
      valid: (m, _o, prev): m is string => typeof m === "string" && codes.has(m) && !prev.includes(m),
      feedback: async (a, g) => regionKm(await load(), g, a),
      solved: (a, g) => a === g,
      max: () => list.length,
      maxMoves: list.length,
      minStepMs: MIN_MS_PER_GUESS,
      dailyCap: 60,
    }),
    answer,
  );
}

/** Jawaban ronde dari seed (server; klien hanya untuk tiket lokal). */
export const globleIndoAnswer = pick(PROVINCES);
export const globleKabAnswer = pick(REGENCIES);

export const GLOBLE_INDO = regionVerifier(PROVINCES, loadProvinces);
export const GLOBLE_KAB = regionVerifier(REGENCIES, loadRegencies);

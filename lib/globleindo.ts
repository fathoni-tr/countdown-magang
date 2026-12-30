// Globle mode Indonesia: tebak 1 dari 38 provinsi ("globleindo"), lalu satu kabupaten/kota di provinsi yang
// baru ditemukan itu ("globlekab"; pilihan ronde = kode provinsi). Aturan dan ronde tersegelnya sama dengan
// Globle (lib/globle.ts); tiap tingkat punya papan peringkat sendiri.
import { MIN_MS_PER_GUESS } from "./geo/run";
import { PROVINCES, loadProvinces, provinceByCode } from "./geo/provinces";
import { REGENCIES, loadRegencies } from "./geo/regencies";
import { regionKm, type Region, type RegionMap } from "./geo/regions";
import { withGiveUp } from "./globle";
import { rng, type Seed } from "./rng";
import { sealedGuessVerifier } from "./runs/guess";
import type { Verifier } from "./runs/types";

/** Jarak (km) dengan warna paling dingin: kira-kira ujung barat ke ujung timur Indonesia. */
export const INDO_MAX_KM = 4500;

/** Wilayah dalam satu provinsi; prov "" = semuanya. */
export const within = (list: readonly Region[], prov: string) => list.filter((r) => r.code.startsWith(prov));

const pick =
  (list: readonly Region[]) =>
  (seed: Seed, prov = ""): string => {
    const l = within(list, prov);
    return l[Math.floor(rng(seed)() * l.length)].code;
  };

function regionVerifier(list: readonly Region[], load: () => Promise<RegionMap>, opt?: (raw: string) => string | null): Verifier {
  const answer = pick(list);
  const codes = new Set(list.map((r) => r.code));
  return withGiveUp(
    sealedGuessVerifier<string, string, number>({
      opt,
      answer,
      valid: (m, prov, prev): m is string => typeof m === "string" && codes.has(m) && m.startsWith(prov) && !prev.includes(m),
      feedback: async (a, g) => regionKm(await load(), g, a),
      solved: (a, g) => a === g,
      max: (prov) => within(list, prov).length,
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
// Ronde baru wajib menyebut provinsinya. Token lama tanpa provinsi (514 pilihan) tetap bisa diselesaikan.
export const GLOBLE_KAB = regionVerifier(REGENCIES, loadRegencies, (raw) => (provinceByCode.has(raw) ? raw : null));

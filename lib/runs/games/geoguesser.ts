// Verifier papan peringkat untuk "geoguesser": ronde TERSEGEL. 5 tempat dari seed rahasia; tiap pin dinilai
// server dan lokasi asli baru dibuka setelah menebak. Skor = total poin dari pin di token (mode "max").
// Foto lewat app/api/run/photo (URL Wikimedia tidak dikirim). Aturan di lib/geoguesser.ts (GEOGUESSER).
import { GEOGUESSER, placesFromSeed } from "../../geoguesser";
import { bank } from "../bank";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  ...GEOGUESSER,
  sealed: { ...GEOGUESSER.sealed!, draw: async (seed) => placesFromSeed(seed, await bank("geoguesser")) },
};

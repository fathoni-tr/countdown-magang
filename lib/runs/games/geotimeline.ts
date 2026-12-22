// Verifier papan peringkat untuk "geotimeline": ronde TERSEGEL. 5 foto dari seed rahasia; tiap tebakan tanggal
// dinilai server (/api/run/step), skor = total poin yang dihitung ulang server dari token (mode "max").
// Foto lewat app/api/run/photo/timeline (URL Wikimedia tidak dikirim). Aturan di lib/geotimeline.ts.
import { GEOTIMELINE, shotsFromSeed } from "../../geotimeline";
import { bank } from "../bank";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  ...GEOTIMELINE,
  sealed: { ...GEOTIMELINE.sealed!, draw: async (seed) => shotsFromSeed(seed, await bank("geotimeline")) },
};

// Verifier papan peringkat untuk "flagle": ronde TERSEGEL. Aturan & umpan balik di lib/flagle.ts (FLAGLE);
// di sini server menambahkan potongan gambar ubin yang baru terbuka (lib/geo/flagtile.ts), supaya klien tidak
// memegang URL bendera (berisi kode negara) sebelum ronde selesai.
import { FLAGLE, flagleFromSeed, type FlagleF } from "../../flagle";
import { flagTile } from "../../geo/flagtile";
import { withStep } from "../../geo/run";
import type { GuessFeedback } from "../guess";
import type { Verifier } from "../types";

export const verifier: Verifier | null = withStep(FLAGLE, async (seed, _moves, r) => {
  const f = (r.feedback as GuessFeedback<FlagleF>).f;
  if (f.tile !== undefined) {
    const src = await flagTile(flagleFromSeed(seed).code, f.tile);
    if (src) f.src = src;
  }
  return r;
});

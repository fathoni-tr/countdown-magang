// Verifier papan peringkat untuk "crosswordle".
//
// Ronde TERSEGEL (lib/runs/sealed.ts): klien hanya melihat sel petunjuk awal (view); tiap tebakan
// [garis, kata] dinilai server lewat /api/run/step (SEALED di lib/crosswordle.ts). Di akhir, data =
// { opt, moves } dari token. Skor 1 per menang (kotak penuh), best = jumlah tebakan.
import { SEALED, replay } from "../../crosswordle";
import { sealedData } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier = {
  mode: "add",
  dailyCap: 60,
  sealed: SEALED,
  verify(data, ctx) {
    const d = sealedData(data);
    if (!d || d.opt !== "") return null;
    return replay(ctx.seed, d.moves)?.won ? { score: 1, best: d.moves.length } : null;
  },
};

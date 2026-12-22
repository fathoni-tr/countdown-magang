// Verifier papan peringkat untuk "word500". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL (lib/runs/sealed.ts), tiket dibuat dengan ?o=<panjang kata>: tiap tebakan dinilai server lewat /api/run/step (SEALED di
// lib/word500.ts); di akhir data = { opt, moves } dari token. Skor 1 per menang (mode "add"),
// best = jumlah tebakan.
import { SEALED, replay } from "../../word500";
import { sealedData } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier = {
  mode: "add",
  dailyCap: 60,
  sealed: SEALED,
  verify(data, ctx) {
    const d = sealedData(data);
    const st = d && replay(ctx.seed, d.opt, d.moves);
    return d && st?.won ? { score: 1, best: st.rows.length, level: d.opt } : null;
  },
};

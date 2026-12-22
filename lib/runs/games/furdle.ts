// Verifier papan peringkat untuk "furdle". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL (lib/runs/sealed.ts): seed tidak pernah sampai ke klien. Tiket dibuat dengan ?o=<panjang>,
// tiap tebakan / bantuan ("?") dinilai server lewat /api/run/step (SEALED di lib/furdle.ts). Di akhir,
// data = { opt, moves } dari token. Skor 1 per menang (mode "add"), best = jumlah tebakan kata (bantuan
// tidak dihitung). Beruntun hanya statistik lokal (kekalahan cukup tidak dikirim).
import { SEALED, replay } from "../../furdle";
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

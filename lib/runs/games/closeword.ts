// Verifier papan peringkat untuk "closeword".
//
// Ronde TERSEGEL (lib/runs/sealed.ts): rahasia dari seed server, tidak pernah dikirim sebelum ronde
// selesai. Tebakan, petunjuk ("?"), menyerah ("!") dan undian ulang (langkah pertama { skip, m }) dinilai
// server lewat /api/run/step (SEALED di lib/closeword.ts). Di akhir, data = { opt, moves } dari token.
// Skor 1 per menang (mode "add"), best = jumlah tebakan termasuk petunjuk (sama dengan tampilan).
import { SEALED, getData, replaySealed } from "../../closeword";
import { sealedData } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier = {
  mode: "add",
  dailyCap: 60,
  sealed: SEALED,
  async verify(data, ctx) {
    const d = sealedData(data);
    if (!d || d.opt !== "") return null;
    const st = replaySealed(await getData(), ctx.seed, d.moves);
    return st?.won ? { score: 1, best: st.tries } : null;
  },
};

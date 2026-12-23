// Verifier papan peringkat untuk "multidle" (Dordle/Quordle/Octordle/Sedecordle).
//
// Ronde TERSEGEL (lib/runs/sealed.ts): tiket dibuat dengan ?o=<indeks mode>[-7], tiap tebakan (atau menyerah
// "!") dinilai server lewat /api/run/step (SEALED di lib/multidle.ts): warna per papan, jawaban baru
// dibuka saat semua papan tertebak / baris habis / menyerah. Di akhir, data = { opt, moves } dari token.
// Skor 1 per menang, best = tebakan ekstra (jumlah tebakan - jumlah papan).
import { SEALED, replay } from "../../multidle";
import { sealedData } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier = {
  mode: "add",
  dailyCap: 60,
  sealed: SEALED,
  verify(data, ctx) {
    const d = sealedData(data);
    const st = d && replay(ctx.seed, d.opt, d.moves);
    return st?.won ? { score: 1, best: st.guesses.length - st.mode.boards, level: st.mode.name.toLowerCase() + (st.len === 5 ? "" : `-${st.len}`) } : null;
  },
};

// Verifier papan peringkat untuk "unwordle".
//
// Ronde TERSEGEL (lib/runs/sealed.ts). Jawaban + pola memang terlihat (view), jadi segel di sini bukan
// menyembunyikan jawaban: yang disegel kata contoh (sumber petunjuk), jumlah petunjuk (penalti waktu
// dihitung server, tidak lagi dilaporkan klien) dan jeda tiap isian. Isian [baris, kata] / petunjuk
// [baris, "?", ketikan] dinilai lewat /api/run/step (SEALED di lib/unwordle.ts).
// Skor 1 per menang (mode "add"). best = waktu HASIL HITUNGAN SERVER: detik sejak tiket dibuat + penalti
// petunjuk. Jeda di klien tidak mengurangi waktu papan (jam klien tidak bisa dibuktikan).
import { HINT_PENALTY, SEALED, optLen, replay } from "../../unwordle";
import { sealedData } from "../../wordrun";
import type { Verifier } from "../types";

/** Plafon `best` di GAMES (detik). */
const MAX_SECONDS = 86_400;

export const verifier: Verifier = {
  mode: "add",
  dailyCap: 60,
  sealed: SEALED,
  verify(data, ctx) {
    const d = sealedData(data);
    const st = d && replay(ctx.seed, d.opt, d.moves);
    if (!st?.done) return null;
    return { score: 1, best: Math.min(MAX_SECONDS, Math.floor(ctx.ageMs / 1000) + st.hints * HINT_PENALTY), level: String(optLen(d!.opt)) };
  },
};

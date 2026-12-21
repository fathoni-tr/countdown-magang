// Verifier papan peringkat untuk "multidle" (Dordle/Quordle/Octordle/Sedecordle).
//
// Klien: jawaban = pickAnswers(boards, rng(ticket.seed)); saat semua papan tertebak mengirim
// { mode, guesses }. Server: buat ulang jawaban, periksa tebakan (kamus, tanpa ulangan, <= baris mode)
// dan papan terakhir baru selesai di tebakan terakhir. Skor 1 per menang, best = tebakan ekstra.
import { LEN, MODES, isWord, pickAnswers } from "../../multidle";
import { rng } from "../../rng";
import { MIN_MS_PER_GUESS, isObj, strings } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 2048,
  verify(data, ctx) {
    if (!isObj(data) || typeof data.mode !== "number" || !Number.isInteger(data.mode)) return null;
    const m = MODES[data.mode];
    if (!m) return null;
    const guesses = strings(data.guesses, m.boards, m.rows, (w) => w.length === LEN && isWord(w));
    if (!guesses || new Set(guesses).size !== guesses.length) return null;
    if (ctx.ageMs < guesses.length * MIN_MS_PER_GUESS) return null;
    const answers = pickAnswers(m.boards, rng(ctx.seed));
    // Tebakan unik: kalau tebakan terakhir sebuah jawaban, papan itu baru selesai di sana.
    if (!answers.every((a) => guesses.includes(a)) || !answers.includes(guesses[guesses.length - 1])) return null;
    return { score: 1, best: guesses.length - m.boards };
  },
};

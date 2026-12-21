// Verifier papan peringkat untuk "numberle".
//
// Klien: persamaan = makeTarget(rng(ticket.seed)); saat menang mengirim { guesses }. Server: buat ulang
// persamaan, periksa tiap tebakan persamaan sah dan jawaban baru tertebak di tebakan terakhir.
// Skor 1 per menang (mode "add"), best = jumlah tebakan.
import { ROWS, checkEquation, makeTarget } from "../../numberle";
import { rng } from "../../rng";
import { MIN_MS_PER_GUESS, isObj, strings, wonAtEnd } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 2048,
  verify(data, ctx) {
    if (!isObj(data)) return null;
    const guesses = strings(data.guesses, 1, ROWS, (g) => checkEquation(g) === "ok");
    if (!guesses || ctx.ageMs < guesses.length * MIN_MS_PER_GUESS) return null;
    if (!wonAtEnd(guesses, makeTarget(rng(ctx.seed)))) return null;
    return { score: 1, best: guesses.length };
  },
};

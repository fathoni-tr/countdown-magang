// Verifier papan peringkat untuk "crosswordle".
//
// Klien: kotak + petunjuk awal = makeRound(rng(ticket.seed)); saat menang mengirim
// { guesses: [garis, kata][] }. Server: buat ulang ronde, putar ulang tiap tebakan (garis belum selesai,
// kata di kamus) dan kotak baru penuh di tebakan terakhir. Skor 1 per menang, best = jumlah tebakan.
import { LINES, MAX_GUESSES, N, allSolved, applyGuess, isWord, lineDone, makeRound } from "../../crosswordle";
import { rng } from "../../rng";
import { MIN_MS_PER_GUESS, isObj } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 2048,
  verify(data, ctx) {
    if (!isObj(data)) return null;
    const g = data.guesses;
    if (!Array.isArray(g) || g.length < 1 || g.length > MAX_GUESSES) return null;
    for (const x of g) {
      if (!Array.isArray(x) || x.length !== 2) return null;
      const [line, word] = x as unknown[];
      if (typeof line !== "number" || !Number.isInteger(line) || line < 0 || line >= LINES) return null;
      if (typeof word !== "string" || word.length !== N || !isWord(word)) return null;
    }
    if (ctx.ageMs < g.length * MIN_MS_PER_GUESS) return null;
    const round = makeRound(rng(ctx.seed));
    let solved = round.solved;
    for (const [line, word] of g as [number, string][]) {
      if (allSolved(solved) || lineDone(solved, line)) return null;
      solved = applyGuess(round.sq, solved, line, word).solved;
    }
    return allSolved(solved) ? { score: 1, best: g.length } : null;
  },
};

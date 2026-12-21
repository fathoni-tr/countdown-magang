// Verifier papan peringkat untuk "georiddle". Klien mengirim { moves: [sel, kode negara][] } (urut
// kronologis). Server membuat ulang soal dari seed tiket (newGeoRiddle(rng(seed))) dan memutar ulang
// tebakan dengan aturan komponen (playMoves): menang = 9 sel terisi -> skor 1, best = jumlah salah.
import { MIN_MS_PER_GUESS } from "../../geo/run";
import { newGeoRiddle, playMoves, readMoves } from "../../georiddle";
import { rng } from "../../rng";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 4096,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const moves = readMoves((data as { moves?: unknown }).moves);
    if (!moves || ctx.ageMs < moves.length * MIN_MS_PER_GUESS) return null;
    const r = playMoves(newGeoRiddle(rng(ctx.seed)), moves);
    if (!r || (!r.won && !r.lost)) return null;
    return r.won ? { score: 1, best: r.wrongs } : { score: 0 };
  },
};

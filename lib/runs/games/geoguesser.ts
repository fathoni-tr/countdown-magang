// Verifier papan peringkat untuk "geoguesser". Klien mengirim { pins: [lat, lng][] } untuk 5 ronde.
// Server membuat ulang 5 tempat dari seed tiket (placesFromSeed) dan menghitung sendiri poin tiap pin
// (scorePins). Skor = total poin satu permainan (mode "max").
import { ROUNDS, scorePins } from "../../geoguesser";
import type { Verifier } from "../types";

/** Tercepat yang masuk akal per ronde: lihat foto, klik peta, Tebak, Ronde berikutnya. */
export const MIN_MS_PER_ROUND = 2000;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 50,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    if (ctx.ageMs < ROUNDS * MIN_MS_PER_ROUND) return null;
    const score = scorePins(ctx.seed, (data as { pins?: unknown }).pins);
    return score === null ? null : { score };
  },
};

// Verifier papan peringkat untuk "puzzle15". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Hanya papan 4x4. Klien mengacak papan dengan shuffle(4, rng(ticket.seed)), merekam index ubin
// yang digeser, dan saat menang mengirim { taps }. Server memutar ulang: skor 1 (menang),
// best = jumlah ubin berpindah hasil pemutaran ulang.
import { RANKED_SIZE, replayTaps } from "../../puzzle15";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Geser tercepat yang masuk akal (pemain cepat dengan keyboard), ms per ketukan. */
const MIN_MS_PER_TAP = 60;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 48 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const taps = (data as { taps?: unknown }).taps;
    if (!Array.isArray(taps) || ctx.ageMs + 1000 < taps.length * MIN_MS_PER_TAP) return null;
    const moves = replayTaps(RANKED_SIZE, taps, rng(ctx.seed));
    return moves === null ? null : { score: 1, best: moves };
  },
};

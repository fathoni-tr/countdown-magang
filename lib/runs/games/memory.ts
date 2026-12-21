// Verifier papan peringkat untuk "memory". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Hanya papan 4x4. Klien membagi kartu dengan deal(4x4, rng(ticket.seed)), merekam index kartu yang
// diketuk (hanya yang mengubah papan), dan saat menang mengirim { taps }. Server memutar ulang:
// skor 1 (menang), best = jumlah langkah hasil pemutaran ulang.
import { RANKED_SIZE, replayTaps } from "../../memory";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Ketukan kartu tercepat yang masuk akal, ms per kartu. */
const MIN_MS_PER_TAP = 150;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 8 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const taps = (data as { taps?: unknown }).taps;
    if (!Array.isArray(taps) || ctx.ageMs + 1000 < taps.length * MIN_MS_PER_TAP) return null;
    const moves = replayTaps(RANKED_SIZE, taps, rng(ctx.seed));
    return moves === null ? null : { score: 1, best: moves };
  },
};

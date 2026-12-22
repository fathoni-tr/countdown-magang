// Verifier papan peringkat untuk "puzzle15". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien mengacak papan dengan shuffle(size, rng(ticket.seed)), merekam index ubin yang digeser, dan
// saat menang mengirim { size, taps } (size = 3 / 4 / 5; tanpa size = klien lama, 4). Server memutar ulang: skor 1 (menang),
// best = jumlah ubin berpindah hasil pemutaran ulang.
import { replayTaps, SIZES } from "../../puzzle15";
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
    const { size = 4, taps } = data as { size?: unknown; taps?: unknown };
    const n = SIZES.find((s) => s === size);
    if (!n || !Array.isArray(taps) || ctx.ageMs + 1000 < taps.length * MIN_MS_PER_TAP) return null;
    const moves = replayTaps(n, taps, rng(ctx.seed));
    return moves === null ? null : { score: 1, best: moves, level: `${n}x${n}` };
  },
};

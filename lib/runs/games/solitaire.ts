// Verifier papan peringkat untuk "solitaire". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien membagi kartu dengan deal(ticket.seed, draw), merekam langkah pemain (lib/solitaire.ts
// encodeMove; undo membuang langkah terakhir dari rekaman) dan saat menang mengirim { draw, log }.
// Server memutar ulang dari pembagian yang sama. Skor 1 (menang); best = detik jam server sejak
// tiket dibuat (kartu dibagikan begitu tiket tiba).
import { replayLog } from "../../solitaire";
import type { Verifier } from "../types";

/** Perpindahan kartu tercepat yang masuk akal (klik = pindah otomatis), ms per langkah. */
const MIN_MS_PER_MOVE = 150;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 48 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { draw?: unknown; log?: unknown };
    if (d.draw !== 1 && d.draw !== 3) return null;
    const res = replayLog(ctx.seed, d.draw, d.log);
    if (!res || ctx.ageMs + 1000 < res.cardMoves * MIN_MS_PER_MOVE) return null;
    return { score: 1, best: Math.max(1, Math.floor(ctx.ageMs / 1000)) };
  },
};

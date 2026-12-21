// Verifier papan peringkat untuk "minesweeper". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: tiket diminta saat klik pertama (ronde belum punya papan), ranjau dipasang dari
// rng(ticket.seed) + sel pertama itu. Tiap aksi yang mengubah papan direkam (lib/minesweeper.ts
// encodeMove). Saat menang klien mengirim { level, moves }. Server memutar ulang dengan aturan yang
// sama; hanya ronde menang yang sah. Waktu = jam server sejak tiket (= klik pertama) dibuat.
import { LEVELS, replayMoves, rng } from "../../minesweeper";
import type { Verifier } from "../types";

/** Aksi (klik / bendera) tercepat yang masuk akal untuk manusia, ms per aksi. */
const MIN_MS_PER_MOVE = 80;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 32 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { level?: unknown; moves?: unknown };
    const lv = LEVELS.find((l) => l.id === d.level);
    if (!lv || !Array.isArray(d.moves)) return null;
    // Murah dulu: jumlah aksi mustahil dalam waktu nyata sejak tiket dibuat.
    if (ctx.ageMs + 1000 < d.moves.length * MIN_MS_PER_MOVE) return null;
    const res = replayMoves(lv, d.moves, rng(ctx.seed));
    if (!res?.won) return null;
    if (lv.id !== "sulit") return { score: 1, level: lv.id };
    return { score: 1, level: lv.id, best: Math.max(1, Math.floor(ctx.ageMs / 1000)) };
  },
};

// Verifier papan peringkat untuk "tictacgo". Kontrak: lib/runs/types.ts.
//
// Hanya mode lawan komputer (mode 2 pemain tidak mengambil tiket). Klien = X, komputer = O;
// langkah komputer ke-i dipilih bestMove(..., cpuRand(seed, i), seen). Saat pemain menang klien
// mengirim { level, first, moves } -- moves = kotak (0-8) semua langkah ronde, bergantian mulai dari
// `first` ("X" = pemain, "O" = komputer).
// Server: memutar ulang ronde dengan aturan & AI yang sama (termasuk hitungan posisi berulang).
// Langkah pemain harus sah, tiap langkah komputer harus sama persis, ronde harus selesai tepat di
// langkah terakhir. Skor = 1 kalau pemain menang (mode add).
//
// Biaya CPU: pencarian level sulit (kedalaman 9) memakai bentuk ringkas di lib/tictacgo.ts
// (rata-rata < 1 ms per langkah). Ronde dibatasi MAX_RUN_PLIES langkah + batas waktu pengaman.
import {
  AI_DELAY,
  bestMove,
  cpuRand,
  keyOf,
  MAX_RUN_PLIES,
  newGame,
  place,
  REPEAT_DRAW,
  winner,
  type Mark,
  type TtgLevel,
} from "../../tictacgo";
import type { Verifier } from "../types";

const LEVELS: readonly TtgLevel[] = ["mudah", "sedang", "sulit"];
const MIN_MY_MS = 100;
const BUDGET_MS = 400;

export type TtgRunData = { level: TtgLevel; first: Mark; moves: string };

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { level?: unknown; first?: unknown; moves?: unknown };
    const level = LEVELS.find((l) => l === d.level);
    if (!level || (d.first !== "X" && d.first !== "O")) return null;
    if (typeof d.moves !== "string" || d.moves.length < 5 || d.moves.length > MAX_RUN_PLIES || !/^[0-8]+$/.test(d.moves)) return null;
    const moves = [...d.moves].map(Number);
    const cpu = moves.filter((_, i) => (i % 2 === 0) === (d.first === "O")).length;
    if (ctx.ageMs + 1000 < cpu * AI_DELAY * 0.9 + (moves.length - cpu) * MIN_MY_MS) return null;

    const t0 = performance.now();
    let s = newGame(d.first);
    const seen = new Map<string, number>([[keyOf(s), 1]]);
    for (let i = 0; i < moves.length; i++) {
      const c = moves[i]!;
      if (s.turn === "O") {
        if (bestMove(s, level, cpuRand(ctx.seed, i), seen) !== c) return null;
        if (performance.now() - t0 > BUDGET_MS) return null;
      }
      try {
        s = place(s, c); // melempar kalau kotak terisi
      } catch {
        return null;
      }
      const k = keyOf(s);
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      const over = winner(s) !== null || n >= REPEAT_DRAW;
      if (over !== (i === moves.length - 1)) return null;
    }
    return { score: winner(s) === "X" ? 1 : 0, level };
  },
};

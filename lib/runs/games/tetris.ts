// Verifier papan peringkat untuk "tetris". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/pacman.ts.
//
// Klien: TetrisGame(rng(ticket.seed)) -- urutan 7-bag sepenuhnya dari seed. Simulasi maju dalam
// langkah tetap STEP, aksi pemain tiap langkah direkam padat (InputLog, LOG_SPEC). Saat GAME OVER
// klien mengirim { steps, log }. Server: tolak kalau jumlah langkah mustahil dalam waktu nyata
// sejak tiket dibuat, lalu putar ulang dengan step() yang sama -> skor = hasil pemutaran ulang.
import { plausibleSteps } from "../../inputlog";
import { MAX_LOG, MAX_STEPS, STEP_MS, replay } from "../../tetris";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 40,
  maxBytes: MAX_LOG + 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { steps?: unknown; log?: unknown };
    if (!plausibleSteps(d.steps, STEP_MS, MAX_STEPS, ctx.ageMs)) return null;
    const g = replay(ctx.seed, d.steps, d.log);
    return g ? { score: g.score } : null;
  },
};

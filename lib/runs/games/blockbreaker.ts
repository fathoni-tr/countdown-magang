// Verifier papan peringkat untuk "blockbreaker". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: newGame(rng(ticket.seed)) (seed = posisi bola di papan + power-up), simulasi maju dalam
// langkah tetap STEP, input tiap langkah [kiri, kanan, tujuan mouse, paritas luncur] direkam
// (InputLog, LOG_SPEC). Saat bola habis klien mengirim { steps, log }. Server: tolak kalau jumlah
// langkah mustahil dalam waktu nyata sejak tiket dibuat, lalu putar ulang (lib/blockbreaker.ts
// replay) -> skor = skor hasil pemutaran ulang.
import { MAX_LOG, MAX_STEPS, STEP_MS, replay } from "../../blockbreaker";
import { plausibleSteps } from "../../inputlog";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 60,
  maxBytes: MAX_LOG + 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { steps?: unknown; log?: unknown };
    if (!plausibleSteps(d.steps, STEP_MS, MAX_STEPS, ctx.ageMs)) return null;
    const g = replay(ctx.seed, d.steps, d.log);
    return g ? { score: g.score } : null;
  },
};

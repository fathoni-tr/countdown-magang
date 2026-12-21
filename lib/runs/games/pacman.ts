// Verifier papan peringkat untuk "pacman". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: createGame(ticket.seed) (seed menggerakkan arah acak hantu yang takut), simulasi maju
// dalam langkah tetap STEP, tiap tekanan arah direkam per langkah (InputLog, LOG_SPEC). Saat TAMAT
// klien mengirim { steps, log }. Server: tolak kalau jumlah langkah mustahil dalam waktu nyata
// sejak tiket dibuat, lalu putar ulang (lib/pacman.ts replay) -> skor = skor hasil pemutaran ulang.
import { plausibleSteps } from "../../inputlog";
import { MAX_LOG, MAX_STEPS, STEP_MS, replay } from "../../pacman";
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

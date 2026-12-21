// Verifier papan peringkat untuk "spaceinvaders". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: createGame(ticket.seed) (seed menggerakkan jadwal UFO dan tembakan alien), simulasi maju
// dalam langkah tetap STEP, tiap langkah merekam arah meriam + tekanan tembak (InputLog, LOG_SPEC).
// Saat TAMAT klien mengirim { steps, log }. Server: tolak kalau jumlah langkah mustahil dalam waktu
// nyata sejak tiket dibuat, lalu putar ulang (lib/spaceinvaders.ts replay) -> skor = skor hasil
// pemutaran ulang. Angka skor dari klien tidak pernah dibaca.
import { plausibleSteps } from "../../inputlog";
import { MAX_LOG, MAX_STEPS, STEP_MS, replay } from "../../spaceinvaders";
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

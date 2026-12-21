// Verifier papan peringkat untuk "flappyrupiah". Kontrak: lib/runs/types.ts.
//
// Klien: candle dibuat dengan makeFlappy(ticket.seed) (rng, bukan data kurs sungguhan); tiap langkah
// tetap 1/60 detik jumlah kepakan kumulatif direkam (InputLog) lalu dijalankan stepLogged(). Saat burung
// jatuh klien mengirim { steps, log }.
// Server: tolak kalau jumlah langkah mustahil dalam waktu nyata sejak tiket dibuat (plausibleSteps),
// lalu putar ulang rekaman dengan logika yang sama (lib/flappy.ts) -> skor hasil pemutaran ulang.
import { MAX_STEPS, STEP_MS, replay } from "../../flappy";
import { plausibleSteps } from "../../inputlog";
import type { Verifier } from "../types";

/** Plafon skor papan (GAMES.flappyrupiah.max). */
const MAX_SCORE = 1_000_000;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  maxBytes: 256 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { steps?: unknown; log?: unknown };
    if (!plausibleSteps(d.steps, STEP_MS, MAX_STEPS, ctx.ageMs)) return null;
    const score = replay(d, ctx.seed);
    return score === null || score < 1 ? null : { score: Math.min(MAX_SCORE, score) };
  },
};

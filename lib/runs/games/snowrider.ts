// Verifier papan peringkat untuk "snowrider". Kontrak: lib/runs/types.ts.
//
// Klien: rintangan dibuat dengan createRun(ticket.seed); tiap langkah tetap 1/60 detik input belok
// [arah tombol, mode sentuh, titik sentuh x1000] direkam (InputLog) lalu dijalankan stepLogged(). Saat
// menabrak klien mengirim { steps, log }.
// Server: tolak kalau jumlah langkah mustahil dalam waktu nyata sejak tiket dibuat (plausibleSteps),
// lalu putar ulang rekaman dengan logika yang sama (lib/snowrider.ts) -> skor hasil pemutaran ulang.
import { MAX_STEPS, STEP_MS, replay } from "../../snowrider";
import { plausibleSteps } from "../../inputlog";
import type { Verifier } from "../types";

/** Plafon skor papan (GAMES.snowrider.max). */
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

// Verifier papan peringkat untuk "dinorun". Kontrak: lib/runs/types.ts.
//
// Klien: dunia dibuat dengan createWorld(lebar, ticket.seed); tiap bingkai 60 fps input [lompat ditahan,
// bawah ditahan, jumlah tekan lompat, dunia lebar] direkam (InputLog) lalu dijalankan stepLogged(). Saat
// menabrak klien mengirim { steps, log }.
// Server: tolak kalau jumlah langkah mustahil dalam waktu nyata sejak tiket dibuat (plausibleSteps),
// lalu putar ulang rekaman dengan logika yang sama (lib/dinorun.ts) -> skor hasil pemutaran ulang.
import { MAX_STEPS, STEP_MS, replay } from "../../dinorun";
import { plausibleSteps } from "../../inputlog";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  maxBytes: 256 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { steps?: unknown; log?: unknown };
    if (!plausibleSteps(d.steps, STEP_MS, MAX_STEPS, ctx.ageMs)) return null;
    const score = replay(d, ctx.seed);
    return score === null || score < 1 ? null : { score: score };
  },
};

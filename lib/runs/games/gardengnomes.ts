// Verifier papan peringkat untuk "gardengnomes". Kontrak: lib/runs/types.ts.
//
// Klien: taman dibuat dengan createCourse(ticket.seed); tiap lemparan memakai sudut derajat bulat dan
// tenaga persen bulat. Di akhir sesi (5 lemparan, atau saat sesi diulang / ditinggal) klien mengirim
// { throws: [[sudut, tenaga%], ...] }.
// Server: simulasikan ulang semua lemparan di taman yang sama (replayThrows, langkah fisika tetap) ->
// skor = lemparan terjauh dibulatkan ke meter. Total waktu terbang tidak boleh melebihi waktu nyata.
import { DT, MAX_TIME, THROWS, replayThrows } from "../../gardengnomes";
import { plausibleSteps } from "../../inputlog";
import type { Verifier } from "../types";

/** Plafon skor papan (GAMES.gardengnomes.max). */
const MAX_SCORE = 1000;
const MAX_STEPS = THROWS * (Math.ceil(MAX_TIME / DT) + 2);

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 100,
  maxBytes: 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const r = replayThrows((data as { throws?: unknown }).throws, ctx.seed);
    if (!r || !plausibleSteps(r.steps, DT * 1000, MAX_STEPS, ctx.ageMs)) return null;
    const score = Math.min(MAX_SCORE, Math.round(r.best));
    return score < 1 ? null : { score };
  },
};

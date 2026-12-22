// Verifier papan peringkat untuk "snake" -- CONTOH ACUAN untuk game lain.
//
// Klien: apel diletakkan dengan seededRandom(ticket.seed); tiap langkah grid dicatat, belokan yang
// dipakai langkah itu direkam (encodeTurn). Di akhir ronde klien mengirim { size, wrap, ticks, turns }.
// Server: tolak kalau jumlah langkah mustahil dalam waktu nyata sejak tiket dibuat, lalu putar ulang
// dengan logika yang sama (lib/snake.ts) -> skor = apel hasil pemutaran ulang.
import { MAX_TICKS, SPEEDS, replay } from "../../snake";
import type { Verifier } from "../types";

/** Langkah tercepat yang mungkin di klien, dengan kelonggaran 10% untuk timer browser. */
const MIN_MS_PER_TICK = Math.min(...Object.values(SPEEDS).map((s) => s.ms)) * 0.9;

export const verifier: Verifier | null = {
  mode: "max",
  maxBytes: 256 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { size?: unknown; wrap?: unknown; ticks?: unknown; turns?: unknown };
    if (typeof d.ticks !== "number" || !Number.isInteger(d.ticks) || d.ticks < 1 || d.ticks > MAX_TICKS) return null;
    // Murah dulu: +1 detik karena langkah pertama terjadi seketika dan jam tidak persis sama.
    if (ctx.ageMs + 1000 < d.ticks * MIN_MS_PER_TICK) return null;
    const apples = replay(d, ctx.seed);
    return apples === null ? null : { score: apples, level: `${d.size as string}${d.wrap ? "-tembus" : ""}` };
  },
};

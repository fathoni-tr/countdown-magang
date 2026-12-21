// Verifier papan peringkat untuk "weaver". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: pasangan kata dibuat dengan makePair(weaverGraph(), rng(ticket.seed)); saat menang klien mengirim
// { steps } = kata-kata tangga setelah kata awal (terakhir = kata tujuan). Server membuat ulang pasangan dan
// memeriksa tiap langkah dengan checkStep. Skor 1 = menang, best = jumlah langkah.
import { rng } from "../../rng";
import { checkStep, makePair, weaverGraph } from "../../weaver";
import type { Verifier } from "../types";

/** Tangga terpanjang yang diterima (optimal 3..6; sisanya kelonggaran untuk jalan memutar). */
const MAX_STEPS = 60;
/** Langkah tercepat yang masuk akal untuk manusia (ketik 4 huruf + kirim), ms. */
const MIN_MS_PER_STEP = 1000;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 4096,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const steps = (data as { steps?: unknown }).steps;
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > MAX_STEPS) return null;
    if (ctx.ageMs + 1000 < steps.length * MIN_MS_PER_STEP) return null;
    const g = weaverGraph();
    const pair = makePair(g, rng(ctx.seed));
    let prev = pair.start;
    for (let i = 0; i < steps.length; i++) {
      const w = steps[i];
      if (typeof w !== "string" || w.length !== 4 || checkStep(g, prev, w) !== "ok") return null;
      // UI berhenti begitu kata tujuan tercapai.
      if ((w === pair.target) !== (i === steps.length - 1)) return null;
      prev = w;
    }
    return { score: 1, best: steps.length };
  },
};

// Verifier papan peringkat untuk "bluepuzzle". Kontrak: lib/runs/types.ts.
//
// Klien: tiap papan (level) memakai tiket sendiri dan diacak scramble(n, level, rng(seed)).
// Saat papan selesai klien mengirim { level, clicks } -- clicks = indeks sel (baris * n + kolom)
// semua klik, berurutan. Server membuat ulang papan dari seed, menerapkan klik, dan memeriksa
// papan baru biru semua tepat di klik terakhir. Skor = level (mode max).
// Catatan: urutan buka level (level N baru boleh setelah N-1) hanya dijaga klien; server hanya
// memastikan papan level itu benar-benar diselesaikan.
import { flip, gridSize, MAX_LEVEL, scramble, solved } from "../../bluepuzzle";
import { rng } from "../../rng";
import type { Verifier } from "../types";

export const MAX_CLICKS = 3000;
/** Klik tercepat yang masuk akal untuk manusia (ms per klik, rata-rata). */
const MIN_MS_PER_CLICK = 80;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  maxBytes: 24 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { level?: unknown; clicks?: unknown };
    const level = d.level;
    if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > MAX_LEVEL) return null;
    const n = gridSize(level);
    const clicks = d.clicks;
    if (!Array.isArray(clicks) || clicks.length < 1 || clicks.length > MAX_CLICKS) return null;
    if (!clicks.every((c) => typeof c === "number" && Number.isInteger(c) && c >= 0 && c < n * n)) return null;
    if (ctx.ageMs + 1000 < clicks.length * MIN_MS_PER_CLICK) return null;
    let g = scramble(n, level, rng(ctx.seed));
    for (let i = 0; i < clicks.length; i++) {
      g = flip(g, Math.floor(clicks[i] / n), clicks[i] % n);
      if (solved(g) !== (i === clicks.length - 1)) return null;
    }
    return { score: level };
  },
};

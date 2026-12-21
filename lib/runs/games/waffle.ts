// Verifier papan peringkat untuk "waffle". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: soal dibuat dengan makePuzzle(rng(ticket.seed)); saat menang klien mengirim { swaps } = daftar
// pertukaran [a, b] berurutan. Server membuat ulang soal, memutar ulang pertukaran, dan memeriksa grid
// baru selesai tepat di pertukaran terakhir. Skor 1 = menang, best = jumlah tukar.
import { rng } from "../../rng";
import { isHole, isSolved, makePuzzle, MAX_SWAPS, N, swap } from "../../waffle";
import type { Verifier } from "../types";

/** Satu tukar = dua ketukan; tercepat yang masuk akal untuk manusia, ms. */
const MIN_MS_PER_SWAP = 400;

const cell = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < N * N && !isHole(x as number);

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const swaps = (data as { swaps?: unknown }).swaps;
    if (!Array.isArray(swaps) || swaps.length < 1 || swaps.length > MAX_SWAPS) return null;
    if (ctx.ageMs + 1000 < swaps.length * MIN_MS_PER_SWAP) return null;
    const pz = makePuzzle(rng(ctx.seed));
    let g = pz.grid;
    for (let i = 0; i < swaps.length; i++) {
      const s: unknown = swaps[i];
      if (!Array.isArray(s) || s.length !== 2 || !cell(s[0]) || !cell(s[1]) || s[0] === s[1]) return null;
      g = swap(g, s[0], s[1]);
      // UI berhenti begitu grid selesai: selesai harus tepat di tukar terakhir.
      if (isSolved(g, pz.solution) !== (i === swaps.length - 1)) return null;
    }
    return { score: 1, best: swaps.length };
  },
};

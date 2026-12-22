// Verifier papan peringkat untuk "blocade". Kontrak: lib/runs/types.ts.
//
// Hanya permainan lawan komputer (mode 2 pemain tidak pernah mengirim). Saat pemain menang klien
// mengirim { level, first, moves } -- moves = semua langkah ronde (angka 0..208, lihat
// lib/blocade.ts), bergantian mulai dari `first` (1 = pemain, 2 = komputer), setelah Batalkan.
// Server memutar ulang: langkah pemain harus sah, tiap langkah komputer harus sama dengan bestMove
// + PRNG tiket yang sama, dan ronde selesai tepat di langkah terakhir. Skor = 1 kalau menang.
import { AI_DELAY, apply, bestMove, cpuRand, isLegal, newState, winner, type BlocadeLevel, type Player } from "../../blocade";
import type { Verifier } from "../types";

const LEVELS: readonly BlocadeLevel[] = ["mudah", "sedang", "sulit"];
/** Ronde sepanjang ini (langkah gabungan) tidak masuk akal; membatasi kerja CPU. */
export const MAX_MOVES = 300;
/** Langkah pemain tercepat yang masuk akal (ms). */
const MIN_MY_MS = 100;
/** Pengaman CPU: jauh di atas ronde terberat yang diukur (tes: tests/test-blocade.ts). */
const BUDGET_MS = 2000;

export type BlocadeRunData = { level: BlocadeLevel; first: Player; moves: number[] };

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { level?: unknown; first?: unknown; moves?: unknown };
    const level = LEVELS.find((l) => l === d.level);
    if (!level || (d.first !== 1 && d.first !== 2)) return null;
    const moves = d.moves;
    // Menang butuh minimal 7 langkah pion (dengan lompatan) plus balasan lawan.
    if (!Array.isArray(moves) || moves.length < 13 || moves.length > MAX_MOVES) return null;
    const mine = d.first === 1 ? Math.ceil(moves.length / 2) : Math.floor(moves.length / 2);
    if (ctx.ageMs + 1000 < (moves.length - mine) * AI_DELAY * 0.9 + mine * MIN_MY_MS) return null;

    const t0 = performance.now();
    let s = newState(d.first);
    for (let i = 0; i < moves.length; i++) {
      const m: unknown = moves[i];
      if (typeof m !== "number" || !isLegal(s, m)) return null;
      if (s.turn === 2) {
        if (bestMove(s, level, cpuRand(ctx.seed, i)) !== m) return null;
        if (performance.now() - t0 > BUDGET_MS) return null;
      }
      s = apply(s, m);
      if ((winner(s) !== null) !== (i === moves.length - 1)) return null;
    }
    return { score: winner(s) === 1 ? 1 : 0, level };
  },
};

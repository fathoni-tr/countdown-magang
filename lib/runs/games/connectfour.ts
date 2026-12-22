// Verifier papan peringkat untuk "connectfour". Kontrak: lib/runs/types.ts.
//
// Klien: tiap ronde lawan komputer memakai tiket sendiri; langkah komputer ke-i dipilih
// searchMove(..., cpuRand(seed, i)). Saat pemain menang klien mengirim
// { level, first, moves } -- moves = kolom (0-6) semua langkah ronde, bergantian mulai dari `first`
// (1 = pemain, 2 = komputer), setelah Batalkan diterapkan.
// Server: memutar ulang seluruh ronde. Langkah pemain harus sah; tiap langkah komputer harus sama
// dengan bestMove AI yang sama + PRNG yang sama (jadi klien tidak bisa memalsukan komputer yang
// lemah). Ronde harus selesai tepat di langkah terakhir. Skor = 1 kalau pemain menang (mode add).
// Mode 2 pemain tidak mengambil tiket, jadi tidak pernah sampai ke sini.
//
// Biaya CPU: level sulit (kedalaman 8) memakai evaluasi bertahap di lib/connectfour.ts; ronde
// terberat yang diukur < 100 ms (paling banyak 21 langkah komputer). Batas waktu replay di bawah
// tetap ada sebagai pengaman.
import { AI_DELAY, bestMove, canDrop, COLS, cpuRand, drop, emptyBoard, isFull, winCells, type C4Level, type Player } from "../../connectfour";
import type { Verifier } from "../types";

const LEVELS: readonly C4Level[] = ["mudah", "sedang", "sulit"];
/** Langkah pemain tercepat yang masuk akal (ms). */
const MIN_MY_MS = 100;
/** Pengaman CPU: replay yang lebih lama dari ini ditolak (jauh di atas ronde terberat yang diukur). */
const BUDGET_MS = 400;

export type C4RunData = { level: C4Level; first: Player; moves: string };

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  maxBytes: 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const d = data as { level?: unknown; first?: unknown; moves?: unknown };
    const level = LEVELS.find((l) => l === d.level);
    if (!level || (d.first !== 1 && d.first !== 2)) return null;
    if (typeof d.moves !== "string" || !/^[0-6]{7,42}$/.test(d.moves)) return null;
    const moves = [...d.moves].map(Number);
    let p: Player = d.first;
    let cpu = 0;
    for (let i = 0; i < moves.length; i++) if ((i % 2 === 0) === (p === 2)) cpu++;
    // Komputer selalu menunggu AI_DELAY; pemain butuh waktu untuk tiap klik.
    if (ctx.ageMs + 1000 < cpu * AI_DELAY * 0.9 + (moves.length - cpu) * MIN_MY_MS) return null;

    const t0 = performance.now();
    let b = emptyBoard();
    for (let i = 0; i < moves.length; i++) {
      const c = moves[i]!;
      if (c >= COLS || !canDrop(b, c)) return null;
      if (p === 2) {
        if (bestMove(b, 2, level, cpuRand(ctx.seed, i)) !== c) return null;
        if (performance.now() - t0 > BUDGET_MS) return null;
      }
      b = drop(b, c, p).board;
      const over = winCells(b) !== null || isFull(b);
      if (over !== (i === moves.length - 1)) return null;
      p = p === 1 ? 2 : 1;
    }
    return { score: winCells(b)?.player === 1 ? 1 : 0, level };
  },
};

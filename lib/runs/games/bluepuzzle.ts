// Verifier papan peringkat untuk "bluepuzzle". Kontrak: lib/runs/types.ts.
//
// Sesi TERSEGEL: satu tiket = satu sesi mulai level 1. Papan tiap level dibuat server dari seed rahasia
// (view = papan level 1, umpan balik tiap langkah = papan level berikutnya). Langkah ke-N = level N
// selesai (klik bersih sebagai hex, lib/bluepuzzle.ts sealedLevel), jadi level N mustahil diklaim tanpa
// menyelesaikan level 1..N-1 lebih dulu di sesi yang sama. Melompat langsung ke level 99 tidak bisa.
//
// Laju: minStepMs = minimum per level menurut jam server; verify juga meminta umur sesi >= jumlah
// (MIN_LEVEL_MS + MS_PER_CLICK * klik bersih) semua level. Skor = level tertinggi yang selesai di sesi
// (mode max); tiap level dikirim sekali (round = sesi + level).
import { applyClicks, boardHex, levelBoard, MAX_LEVEL, sealedLevel, solved } from "../../bluepuzzle";
import type { Verifier } from "../types";

/** Waktu minimum satu level menurut jam server (ms). */
export const MIN_LEVEL_MS = 2000;
/** Tambahan minimum per klik bersih (ms). */
export const MS_PER_CLICK = 120;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  // Sesi panjang: level tinggi butuh waktu lama.
  ttlMs: 12 * 60 * 60 * 1000,
  sealed: {
    maxMoves: MAX_LEVEL,
    minStepMs: MIN_LEVEL_MS,
    // Jeda per level menurut isi langkah (klik bersih level itu): sesi tidak bisa dipercepat dengan
    // menimbun tiket lalu menyelesaikan semua level sekaligus.
    stepMs: (_opt, moves, move) => {
      const res = applyClicks(levelBoard(0, moves.length + 1), move);
      return MIN_LEVEL_MS + MS_PER_CLICK * (res?.clicks ?? 0);
    },
    view: (seed) => ({ lv: 1, b: boardHex(levelBoard(seed, 1)) }),
    step: (seed, _opt, moves, move) => sealedLevel(seed, moves, move),
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const moves = (data as { moves?: unknown }).moves;
    if (!Array.isArray(moves) || moves.length < 1 || moves.length > MAX_LEVEL) return null;
    let need = 0;
    for (let i = 0; i < moves.length; i++) {
      const res = applyClicks(levelBoard(ctx.seed, i + 1), moves[i]);
      if (!res || !solved(res.grid)) return null;
      need += MIN_LEVEL_MS + MS_PER_CLICK * res.clicks;
    }
    if (ctx.ageMs < need) return null;
    return { score: moves.length, round: `${ctx.issuedAt.toString(36)}:${moves.length}` };
  },
};

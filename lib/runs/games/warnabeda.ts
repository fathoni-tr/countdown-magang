// Verifier papan peringkat untuk "warnabeda". Kontrak: lib/runs/types.ts.
//
// Sesi TERSEGEL: satu tiket = satu sesi mulai level 1. Papan tiap level dibuat server dari seed rahasia
// (view = warna papan level 1, umpan balik pilihan benar = warna papan berikutnya; lib/kotakwarna.ts
// sealedPick). Langkah ke-N = pilihan di level N, jadi level N mustahil tanpa level 1..N-1 di sesi yang
// sama. Skor = level tempat sesi berakhir (salah pilih) = jumlah pilihan, sama dengan "Terbaik" di
// layar. Klien menunggu 380 ms sebelum papan berikutnya; jeda minimum antar-pilihan = jam server.
import { kotakView, MAX_RUN_LEVEL, replayPicks, sealedPick } from "../../kotakwarna";
import type { Verifier } from "../types";

/** Jeda antar-level di klien (380 ms) + waktu melihat dan mengetuk. */
export const MIN_MS_PER_LEVEL = 450;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 200,
  sealed: {
    view: (seed) => kotakView(seed, 1),
    maxMoves: MAX_RUN_LEVEL,
    minStepMs: MIN_MS_PER_LEVEL,
    step: (seed, _opt, moves, move) => sealedPick(seed, moves, move),
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const picks = (data as { moves?: unknown }).moves;
    if (!Array.isArray(picks) || ctx.ageMs + 1000 < (picks.length - 1) * MIN_MS_PER_LEVEL) return null;
    const lv = replayPicks(ctx.seed, picks);
    return lv === null ? null : { score: lv };
  },
};

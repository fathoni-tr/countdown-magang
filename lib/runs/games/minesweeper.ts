// Verifier papan peringkat untuk "minesweeper". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL (opt = tingkat): tiket diminta saat klik pertama, ranjau dipasang di server dari seed
// rahasia + sel pertama itu (tetap aman). Tiap gali / chord dikirim sebagai satu langkah dan server
// membalas sel yang terbuka + angkanya (lib/minesweeper.ts sealedStep); posisi ranjau baru dikirim saat
// ronde selesai. Bendera hanya di klien (chord menyertakan mask bendera tetangga). Hanya ronde menang
// yang sah. Waktu = jam server sejak tiket (= klik pertama) dibuat.
import { LEVELS, replaySealed, sealedStep } from "../../minesweeper";
import type { Verifier } from "../types";

/** Jeda minimum antar-aksi menurut jam server (ms). */
export const MIN_STEP_MS = 100;

const levelOf = (id: unknown) => LEVELS.find((l) => l.id === id);

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 100,
  sealed: {
    opt: (raw) => (levelOf(raw) ? raw : null),
    // Tiap aksi membuka >= 1 sel aman, jadi aksi <= jumlah sel papan terbesar.
    maxMoves: Math.max(...LEVELS.map((l) => l.w * l.h)),
    minStepMs: MIN_STEP_MS,
    step(seed, opt, moves, move) {
      const lv = levelOf(opt);
      return lv ? sealedStep(lv, seed, moves, move) : null;
    },
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { opt?: unknown; moves?: unknown };
    const lv = levelOf(d.opt);
    if (!lv || !Array.isArray(d.moves) || !d.moves.length) return null;
    const res = replaySealed(lv, ctx.seed, d.moves);
    if (!res?.won) return null;
    if (lv.id !== "sulit") return { score: 1, level: lv.id };
    return { score: 1, level: lv.id, best: Math.max(1, Math.floor(ctx.ageMs / 1000)) };
  },
};

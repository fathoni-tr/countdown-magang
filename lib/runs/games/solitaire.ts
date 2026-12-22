// Verifier papan peringkat untuk "solitaire". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL (opt = aturan ambil "1" / "3"): kartu dibagi dari seed rahasia di server. Tiket hanya
// berisi kartu terbuka + pegangan kartu tertutup (lib/solitaire.ts sealedView); tiap langkah (pindah,
// tarik stock, undo, ulang, selesai otomatis) dinilai server dan umpan baliknya = kartu yang baru
// terbuka. Bot tidak bisa membaca kartu tertutup / urutan stock dari seed. Skor 1 (menang); best = detik
// jam server sejak tiket dibuat (kartu dibagikan begitu tiket tiba).
import { MAX_SEALED_MOVES, sealedReplay, sealedStep, sealedView } from "../../solitaire";
import type { Verifier } from "../types";

/** Jeda minimum antar-langkah menurut jam server (ms). Klik = pindah otomatis. */
export const MIN_STEP_MS = 150;

const drawOf = (opt: unknown): 1 | 3 | null => (opt === "1" ? 1 : opt === "3" ? 3 : null);

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  sealed: {
    opt: (raw) => (drawOf(raw) ? raw : null),
    view: (seed, opt) => sealedView(seed, drawOf(opt) ?? 1),
    maxMoves: MAX_SEALED_MOVES,
    minStepMs: MIN_STEP_MS,
    step(seed, opt, moves, move) {
      const draw = drawOf(opt);
      return draw ? sealedStep(seed, draw, moves, move) : null;
    },
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { opt?: unknown; moves?: unknown };
    const draw = drawOf(d.opt);
    if (!draw || !Array.isArray(d.moves) || !d.moves.length) return null;
    const res = sealedReplay(ctx.seed, draw, d.moves);
    if (!res?.won || ctx.ageMs + 1000 < res.cardMoves * MIN_STEP_MS) return null;
    return { score: 1, best: Math.max(1, Math.floor(ctx.ageMs / 1000)), level: String(draw) };
  },
};

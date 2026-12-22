// Verifier papan peringkat untuk "phrazle" (mode add: 1 = menang, best = baris salah). TERSEGEL.
//
// Frasa dipilih server dari seed rahasia + bank khusus server (lib/runs/bank.ts) dan disegel di token; klien hanya
// menerima view { lens, cat } (panjang tiap kata + kategori). Tiap langkah lewat /api/run/step:
// baris tebakan -> warna per huruf, HINT ("?") -> satu huruf (maks. MAX_HINTS, tidak memengaruhi skor).
// Frasa baru dikirim saat ronde selesai. verify() memutar ulang langkah DARI TOKEN.
import { bank } from "../bank";
import { MAX_HINTS, ROWS, phrazleReplay, phrazleStep, pickPhrase, wordLengths, type Phrase } from "../../phrazle";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Jeda minimum antar-langkah (mengetik seluruh frasa + ENTER), ms jam server. */
export const MIN_MS_PER_ROW = 1000;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 40,
  sealed: {
    draw: async (seed) => pickPhrase(await bank("phrazle"), rng(seed)),
    view: (_seed, _opt, q) => {
      const p = q as Phrase;
      return { lens: wordLengths(p.text), cat: p.hint };
    },
    step(seed, _opt, moves, move, q) {
      const fb = phrazleStep((q as Phrase).text, seed, moves, move);
      if (!fb) return null;
      return { feedback: fb, ...(fb.k === "row" && fb.done ? { done: true } : {}) };
    },
    maxMoves: ROWS + MAX_HINTS,
    minStepMs: MIN_MS_PER_ROW,
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien. Replay menolak petunjuk > MAX_HINTS.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const moves = (data as { moves?: unknown }).moves;
    if (!Array.isArray(moves) || moves.length > ROWS + MAX_HINTS) return null;
    const st = phrazleReplay((ctx.q as Phrase).text, ctx.seed, moves);
    if (!st?.done) return null;
    return st.won ? { score: 1, best: st.rows.length - 1 } : { score: 0 };
  },
};

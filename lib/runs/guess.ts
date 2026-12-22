// Bantuan ronde TERSEGEL untuk game "tebak satu jawaban dalam maksimal N tebakan" (Wordle-like,
// Worldle, Globle, Flagle, Townle, ...). Jawaban dibuat dari seed rahasia di server; tiap tebakan
// dinilai server lewat /api/run/step, dan skor dihitung dari langkah DI DALAM token (lib/runs/sealed.ts).
//
// Klien offline (tiket lokal) memakai fungsi murni yang sama (answer/feedback/solved) dengan seed lokal.
import type { Seed } from "../rng";
import type { Verifier } from "./types";

export type GuessFeedback<F> = {
  /** Umpan balik tebakan ini (warna, jarak, ...). */
  f: F;
  /** Tebakan ini benar. */
  won: boolean;
  /** Ronde selesai (benar atau kesempatan habis). */
  done: boolean;
  /** Jawaban, HANYA saat ronde selesai. */
  answer?: unknown;
};

export type GuessSpec<A, G, F> = {
  /** Jawaban dari seed (boleh async: mis. butuh data besar). */
  answer(seed: Seed, opt: string): A | Promise<A>;
  /** Tebakan sah dan kanonik? (`prev` = tebakan sebelumnya; tolak ulangan di sini bila perlu). */
  valid(move: unknown, opt: string, prev: readonly G[]): move is G;
  feedback(answer: A, guess: G, opt: string): F | Promise<F>;
  solved(answer: A, guess: G, opt: string): boolean;
  /** Jumlah tebakan maksimum untuk pilihan ronde ini. */
  max(opt: string): number;
  /** Batas mutlak (semua pilihan) untuk SealedSpec.maxMoves. */
  maxMoves: number;
  /** Bentuk jawaban yang ditampilkan saat ronde selesai (default: jawaban apa adanya). */
  reveal?(answer: A, opt: string): unknown;
  opt?(raw: string): string | null;
  view?(seed: Seed, opt: string): unknown | Promise<unknown>;
  minStepMs: number;
  dailyCap?: number;
  /** Nilai `best` untuk ronde menang (default: jumlah tebakan). */
  best?(guesses: readonly G[], opt: string): number;
  /** Kunci ronde (default: nonce tiket). */
  round?(opt: string): string | undefined;
};

/** Nilai ulang langkah dari token: menang = hanya tebakan terakhir yang benar; kalah = `max` tebakan. */
export async function judgeSealed<A, G, F>(s: GuessSpec<A, G, F>, seed: Seed, opt: string, moves: readonly unknown[]) {
  const max = s.max(opt);
  if (moves.length < 1 || moves.length > max) return null;
  const ans = await s.answer(seed, opt);
  const prev: G[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!s.valid(m, opt, prev)) return null;
    const hit = s.solved(ans, m, opt);
    if (hit) return i === moves.length - 1 ? { won: true, guesses: [...prev, m] } : null;
    prev.push(m);
  }
  return moves.length >= max ? { won: false, guesses: prev } : null;
}

export function sealedGuessVerifier<A, G, F>(s: GuessSpec<A, G, F>): Verifier {
  return {
    mode: "add",
    dailyCap: s.dailyCap ?? 60,
    sealed: {
      opt: s.opt,
      view: s.view,
      maxMoves: s.maxMoves,
      minStepMs: s.minStepMs,
      async step(seed, opt, moves, move): Promise<{ feedback: GuessFeedback<F>; done?: boolean } | null> {
        const max = s.max(opt);
        if (moves.length >= max) return null;
        const prev = moves as G[];
        if (!s.valid(move, opt, prev)) return null;
        const ans = await s.answer(seed, opt);
        const won = s.solved(ans, move, opt);
        const done = won || moves.length + 1 >= max;
        const f = await s.feedback(ans, move, opt);
        return {
          feedback: { f, won, done, ...(done ? { answer: s.reveal ? s.reveal(ans, opt) : ans } : {}) },
          done,
        };
      },
    },
    // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
    async verify(data, ctx) {
      if (typeof data !== "object" || data === null) return null;
      const { opt, moves } = data as { opt?: unknown; moves?: unknown };
      if (typeof opt !== "string" || !Array.isArray(moves)) return null;
      const r = await judgeSealed(s, ctx.seed, opt, moves);
      if (!r) return null;
      const round = s.round?.(opt);
      const extra = round ? { round } : {};
      return r.won ? { score: 1, best: s.best ? s.best(r.guesses, opt) : r.guesses.length, ...extra } : { score: 0, ...extra };
    },
  };
}

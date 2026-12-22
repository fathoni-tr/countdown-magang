// Logika Flagle: bendera negara misteri tertutup 6 ubin (2x3); tiap tebakan salah membuka satu ubin.
// 6 tebakan. Ronde tersegel: umpan balik (jarak/arah, nomor ubin, petunjuk benua) dari server; potongan
// gambar ubin ditambahkan server (lib/runs/games/flagle.ts) supaya URL bendera (berisi kode negara) tidak
// sampai ke klien sebelum ronde selesai.
import { COUNTRIES, byCode } from "./geo/countries";
import { guessRow } from "./geo/guess";
import { MIN_MS_PER_GUESS, freshCode, withStep } from "./geo/run";
import { rng, type Seed } from "./rng";
import { sealedGuessVerifier, type GuessFeedback } from "./runs/guess";
import { isRow, type Row } from "./worldle";

export const MAX_GUESSES = 6;
export const TILES = 6;
/** Petunjuk benua terbuka setelah sekian tebakan. */
export const HINT_AFTER = 3;

export type FlagleState = { code: string; order: number[] };

/** Acak Fisher-Yates (salinan). */
export function shuffle<T>(a: readonly T[], rand = Math.random): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Soal baru: negara acak (bukan `prev`) + urutan buka ubin acak. */
export function newFlagle(prev: string | null = null, rand = Math.random): FlagleState {
  const pool = COUNTRIES.filter((c) => c.code !== prev);
  const c = pool[Math.floor(rand() * pool.length)];
  return { code: c.code, order: shuffle([0, 1, 2, 3, 4, 5], rand) };
}

/** Soal ronde dari seed (server; klien hanya untuk tiket lokal): negara + urutan ubin. */
export const flagleFromSeed = (seed: Seed): FlagleState => newFlagle(null, rng(seed));

/** Umpan balik satu tebakan: jarak/arah/kedekatan + ubin yang baru terbuka (+ gambarnya, dari server) + petunjuk. */
export type FlagleF = Row & { tile?: number; src?: string; hint?: string };

const base = sealedGuessVerifier<string, string, FlagleF>({
  answer: (seed) => flagleFromSeed(seed).code,
  valid: (m, _o, prev): m is string => freshCode(m, prev),
  feedback: (a, g) => {
    const r = guessRow(byCode.get(g)!, byCode.get(a)!);
    return { km: Math.round(r.km), deg: Math.round(r.deg) % 360, pct: r.pct };
  },
  solved: (a, g) => a === g,
  max: () => MAX_GUESSES,
  maxMoves: MAX_GUESSES,
  minStepMs: MIN_MS_PER_GUESS,
  dailyCap: 60,
});

/** Ronde Flagle: tebakan salah ke-k membuka ubin order[k]; petunjuk benua mulai tebakan ke-HINT_AFTER. */
export const FLAGLE = withStep(base, (seed, moves, r) => {
  const fb = r.feedback as GuessFeedback<FlagleF>;
  if (fb.done) return r;
  const s = flagleFromSeed(seed);
  fb.f.tile = s.order[moves.length];
  if (moves.length + 1 >= HINT_AFTER) fb.f.hint = byCode.get(s.code)!.region;
  return r;
});

export const isFlagleF = (f: unknown): f is FlagleF => {
  const x = f as FlagleF;
  return (
    isRow(f) &&
    (x.tile === undefined || (Number.isInteger(x.tile) && x.tile >= 0 && x.tile < TILES)) &&
    (x.src === undefined || (typeof x.src === "string" && x.src.startsWith("data:image/png;base64,"))) &&
    (x.hint === undefined || typeof x.hint === "string")
  );
};

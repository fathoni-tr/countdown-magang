// Logika Globle: tebak negara misteri; tiap tebakan diwarnai makin "panas" makin dekat.
// Ronde tersegel: jarak batas dihitung server (peta dimuat di server); jawaban dibuka saat menang/menyerah.
import { COUNTRIES, type Country } from "./geo/countries";
import { borderDistanceKm, loadWorld } from "./geo/map";
import { MIN_MS_PER_GUESS, freshCode } from "./geo/run";
import { rng, type Seed } from "./rng";
import { sealedGuessVerifier } from "./runs/guess";
import type { Verifier } from "./runs/types";

/** Negara lebih kecil dari ini (km²) tidak dijadikan soal. */
export const GLOBLE_MIN_AREA = 1000;

/** Kumpulan soal = playable(world, GLOBLE_MIN_AREA) tanpa memuat peta (diuji di tests/test-globle.ts). */
export const GLOBLE_POOL: readonly Country[] = COUNTRIES.filter((c) => c.area >= GLOBLE_MIN_AREA);

/** Jawaban ronde dari seed (server; klien hanya untuk tiket lokal). */
export const globleAnswer = (seed: Seed): string => GLOBLE_POOL[Math.floor(rng(seed)() * GLOBLE_POOL.length)].code;

/** Langkah menyerah: ronde selesai, jawaban dibuka; ronde ini tidak bisa dikirim ke papan. */
export const GIVE_UP = "?";

export type Guess = { code: string; km: number };

/** Sisipkan tebakan (jarak dari server) ke daftar terurut (terdekat dulu), tanpa duplikat. */
export function addGuess(list: Guess[], code: string, km: number): Guess[] {
  if (list.some((g) => g.code === code)) return list;
  return [...list, { code, km }].sort((a, b) => a.km - b.km);
}

/** Label jarak untuk daftar tebakan. */
export function kmLabel(km: number, hit: boolean): string {
  if (hit) return "Ketemu!";
  if (km < 1) return "Berbatasan";
  return `${Math.round(km).toLocaleString("id-ID")} km`;
}

/** Tambah langkah GIVE_UP: membuka jawaban; judgeSealed menolaknya, jadi ronde menyerah tidak bisa dikirim. */
export const withGiveUp = (base: Verifier, answer: (seed: Seed, opt: string) => string): Verifier => ({
  ...base,
  sealed: {
    ...base.sealed!,
    step: (seed, opt, moves, move) =>
      move === GIVE_UP
        ? { feedback: { f: null, won: false, done: true, answer: answer(seed, opt) }, done: true }
        : base.sealed!.step(seed, opt, moves, move),
  },
});

const base = sealedGuessVerifier<string, string, number>({
  answer: globleAnswer,
  valid: (m, _o, prev): m is string => freshCode(m, prev),
  // Jarak batas-ke-batas (0 = bertetangga), km bulat.
  feedback: async (a, g) => Math.round(borderDistanceKm(await loadWorld(), g, a)),
  solved: (a, g) => a === g,
  // Tanpa batas praktis: paling banyak semua negara.
  max: () => COUNTRIES.length,
  maxMoves: COUNTRIES.length,
  minStepMs: MIN_MS_PER_GUESS,
  dailyCap: 60,
});

export const GLOBLE: Verifier = withGiveUp(base, globleAnswer);

/** Umpan balik Globle yang sah: km, atau null untuk langkah menyerah. */
export const isGlobleF = (f: unknown): f is number | null => f === null || (typeof f === "number" && Number.isFinite(f) && f >= 0);

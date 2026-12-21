// Logika Flagle: bendera negara misteri tertutup 6 ubin (2x3); tiap tebakan
// salah membuka satu ubin. 6 tebakan.
import { COUNTRIES, byCode } from "./geo/countries";
import { rng } from "./rng";

export const MAX_GUESSES = 6;
export const TILES = 6;

export type FlagleState = { code: string; order: number[]; guesses: string[] };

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
  return { code: c.code, order: shuffle([0, 1, 2, 3, 4, 5], rand), guesses: [] };
}

/** Soal ronde dari seed tiket (klien & server): negara + urutan ubin. */
export const flagleFromSeed = (seed: number): FlagleState => newFlagle(null, rng(seed));

export const isWon = (s: FlagleState) => s.guesses.includes(s.code);
export const isOver = (s: FlagleState) => isWon(s) || s.guesses.length >= MAX_GUESSES;

/** Ubin yang sudah terbuka: satu per tebakan salah; semua saat permainan selesai. */
export function revealed(s: FlagleState): Set<number> {
  if (isOver(s)) return new Set(s.order);
  const wrong = s.guesses.filter((g) => g !== s.code).length;
  return new Set(s.order.slice(0, wrong));
}

/** Validasi state tersimpan; null bila rusak. */
export function parseFlagle(raw: string | null): FlagleState | null {
  try {
    const s = JSON.parse(raw ?? "") as FlagleState;
    if (typeof s?.code !== "string" || !byCode.has(s.code)) return null;
    if (!Array.isArray(s.order) || s.order.length !== TILES || [...s.order].sort().join() !== "0,1,2,3,4,5") return null;
    if (!Array.isArray(s.guesses) || s.guesses.length > MAX_GUESSES) return null;
    if (!s.guesses.every((g) => typeof g === "string" && byCode.has(g))) return null;
    if (new Set(s.guesses).size !== s.guesses.length) return null;
    return { code: s.code, order: s.order, guesses: s.guesses };
  } catch {
    return null;
  }
}

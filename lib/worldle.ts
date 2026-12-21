// Logika Worldle: tebak negara dari siluetnya dalam 6 kali.
import { COUNTRIES, type Country } from "./geo/countries";
import { bearingDeg, haversineKm, proximity } from "./geo/map";
import { rng } from "./rng";

export const MAX_GUESSES = 6;
/** Negara lebih kecil dari ini (km²) tidak dijadikan soal: siluetnya cuma titik. */
export const WORLDLE_MIN_AREA = 2500;

/**
 * Kumpulan soal. Sama dengan playable(world, WORLDLE_MIN_AREA) (hanya Tuvalu yang tak punya bentuk di
 * peta, dan ia jauh di bawah batas luas; diuji di tests/test-worldle.ts), tapi tanpa memuat peta supaya
 * server bisa membuat ulang jawaban dari seed tiket.
 */
export const WORLDLE_POOL: readonly Country[] = COUNTRIES.filter((c) => c.area >= WORLDLE_MIN_AREA);

/** Jawaban ronde dari seed tiket (klien & server). */
export const worldleAnswer = (seed: number): string => WORLDLE_POOL[Math.floor(rng(seed)() * WORLDLE_POOL.length)].code;

export type Row = { code: string; km: number; deg: number; pct: number };

/** Jarak, arah (dari tebakan ke jawaban), dan kedekatan untuk satu tebakan. */
export function rowFor(guess: Country, target: Country): Row {
  if (guess.code === target.code) return { code: guess.code, km: 0, deg: 0, pct: 100 };
  const km = haversineKm(guess, target);
  return { code: guess.code, km, deg: bearingDeg(guess, target), pct: proximity(km) };
}

export type Saved = { code: string; guesses: string[] };

/** Validasi state tersimpan; null bila rusak. */
export function parseSaved(raw: string | null, valid: (code: string) => boolean): Saved | null {
  try {
    const s = JSON.parse(raw ?? "") as Saved;
    if (typeof s?.code !== "string" || !valid(s.code) || !Array.isArray(s.guesses)) return null;
    if (!s.guesses.every((g) => typeof g === "string" && valid(g))) return null;
    return { code: s.code, guesses: s.guesses };
  } catch {
    return null;
  }
}

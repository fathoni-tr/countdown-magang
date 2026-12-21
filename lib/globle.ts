// Logika Globle: tebak negara misteri; tiap tebakan diwarnai makin "panas" makin dekat.
import { COUNTRIES, type Country } from "./geo/countries";
import { borderDistanceKm, type World } from "./geo/map";
import { rng } from "./rng";

/** Negara lebih kecil dari ini (km²) tidak dijadikan soal. */
export const GLOBLE_MIN_AREA = 1000;

/** Kumpulan soal = playable(world, GLOBLE_MIN_AREA) tanpa memuat peta (diuji di tests/test-globle.ts). */
export const GLOBLE_POOL: readonly Country[] = COUNTRIES.filter((c) => c.area >= GLOBLE_MIN_AREA);

/** Jawaban ronde dari seed tiket (klien & server). */
export const globleAnswer = (seed: number): string => GLOBLE_POOL[Math.floor(rng(seed)() * GLOBLE_POOL.length)].code;

export type Guess = { code: string; km: number };

/** Hitung jarak batas tebakan ke jawaban lalu sisipkan ke daftar terurut (terdekat dulu). */
export function addGuess(w: World, list: Guess[], code: string, target: string): Guess[] {
  if (list.some((g) => g.code === code)) return list;
  const km = borderDistanceKm(w, code, target);
  return [...list, { code, km }].sort((a, b) => a.km - b.km);
}

/** Label jarak untuk daftar tebakan. */
export function kmLabel(km: number, hit: boolean): string {
  if (hit) return "Ketemu!";
  if (km < 1) return "Berbatasan";
  return `${Math.round(km).toLocaleString("id-ID")} km`;
}

// Logika Globle: tebak negara misteri; tiap tebakan diwarnai makin "panas" makin dekat.
import { borderDistanceKm, type World } from "./geo/map";

/** Negara lebih kecil dari ini (km²) tidak dijadikan soal. */
export const GLOBLE_MIN_AREA = 1000;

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

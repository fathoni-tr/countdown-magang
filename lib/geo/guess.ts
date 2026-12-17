// Helper tebak-negara bersama (Flagle, Geo Riddle). Pencarian nama, jarak, dan
// arah sudah ada di ./map (dipakai Worldle & Globle) -- di sini cukup
// diekspor ulang plus panah arah dan baris hasil tebakan.
import type { Country } from "./countries";
import { bearingDeg, haversineKm, proximity } from "./map";

export { bearingDeg, direction8, findCountry, haversineKm, normalizeName, proximity, searchCountries } from "./map";

const ARROWS = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
/** Panah 8 arah untuk sudut 0..360 (0 = utara). */
export const arrow8 = (deg: number) => ARROWS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export type GuessRow = { code: string; km: number; deg: number; pct: number };

/** Jarak (km), arah dari tebakan ke jawaban, dan kedekatan (%) untuk satu tebakan. */
export function guessRow(guess: Country, target: Country): GuessRow {
  if (guess.code === target.code) return { code: guess.code, km: 0, deg: 0, pct: 100 };
  const km = haversineKm(guess, target);
  return { code: guess.code, km, deg: bearingDeg(guess, target), pct: proximity(km) };
}

/** URL gambar bendera (flagcdn), lebar 20/40/80/160/320/640 px. */
export const flagUrl = (code: string, w: 40 | 80 | 160 | 320 | 640 = 640) => `https://flagcdn.com/w${w}/${code.toLowerCase()}.png`;

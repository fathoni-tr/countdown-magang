// Logika Townle: tebak kota misteri dari bank kota di ./geo/cities.
// Tiap tebakan dibandingkan jarak + arah, selisih populasi, negara, dan benua.
import { byCode } from "./geo/countries";
import { CITIES, cityByName, type City } from "./geo/cities";
import { bearingDeg, haversineKm, normalizeName } from "./geo/map";
import { rng } from "./rng";

export const MAX_GUESSES = 6;

/** Kedekatan kota: skala kota, bukan skala negara — meluruh ~e^(−km/2500). */
const cityProximity = (km: number) => Math.round(100 * Math.exp(-km / 2500));
/** Petunjuk (negara kota misteri) boleh dibuka setelah sekian tebakan salah. */
export const HINT_AFTER = 3;

/** "naik" = populasi kota misteri lebih besar dari kota yang ditebak. */
export type PopHint = "naik" | "turun" | "sama";

export type CityRow = {
  city: City;
  /** Jarak kota tebakan ke kota misteri, km. */
  km: number;
  /** Arah dari kota tebakan ke kota misteri, derajat (0 = utara). */
  deg: number;
  /** Kedekatan 0..100 %. */
  pct: number;
  pop: PopHint;
  sameCountry: boolean;
  sameContinent: boolean;
  /** Nama negara tempat kota itu. */
  countryName: string;
};

// ---------- indeks nama (nama Indonesia + ejaan lain) ----------

const KEYS = new Map<string, string[]>();
for (const c of CITIES) {
  KEYS.set(
    c.name,
    [c.name, ...(c.alt ?? [])].map(normalizeName),
  );
}

/** Kota yang namanya (atau ejaan lainnya) persis sama dengan q. */
export function findCity(q: string): City | null {
  const n = normalizeName(q);
  if (!n) return null;
  for (const [name, keys] of KEYS) if (keys.includes(n)) return cityByName.get(name)!;
  return null;
}

/** Saran autocomplete: awalan nama dulu, lalu awalan kata, lalu mengandung. */
export function searchCities(q: string, limit = 6, exclude?: Set<string>): City[] {
  const n = normalizeName(q);
  if (!n) return [];
  const scored: { c: City; s: number }[] = [];
  for (const [name, keys] of KEYS) {
    if (exclude?.has(name)) continue;
    let s = 9;
    for (const k of keys) {
      if (k === n) s = Math.min(s, 0);
      else if (k.startsWith(n)) s = Math.min(s, 2);
      else if (k.split(" ").some((w) => w.startsWith(n))) s = Math.min(s, 4);
      else if (n.length >= 3 && k.includes(n)) s = Math.min(s, 6);
    }
    if (s < 9) scored.push({ c: cityByName.get(name)!, s });
  }
  // Seri: kota yang lebih besar (lebih terkenal) di atas.
  scored.sort((a, b) => a.s - b.s || b.c.population - a.c.population || a.c.name.localeCompare(b.c.name, "id"));
  return scored.slice(0, limit).map((x) => x.c);
}

/** Kota acak untuk soal baru; `avoid` = nama kota soal sebelumnya. */
export function pickCity(avoid: string | null = null, rand = Math.random): City {
  const pool = CITIES.filter((c) => c.name !== avoid);
  return pool[Math.floor(rand() * pool.length)];
}

/** Kota misteri ronde dari seed tiket (klien & server). */
export const townleAnswer = (seed: number): string => pickCity(null, rng(seed)).name;

// ---------- perbandingan ----------

export const countryNameOf = (c: City) => byCode.get(c.country)?.name ?? c.country;
/** Benua memakai region negara (Asia, Eropa, Afrika, Amerika, Oseania). */
export const continentOf = (c: City) => byCode.get(c.country)?.region ?? "";

/** Petunjuk populasi: arah dari tebakan menuju jawaban. */
export function popHint(guess: City, target: City): PopHint {
  return target.population > guess.population ? "naik" : target.population < guess.population ? "turun" : "sama";
}

/** Satu baris hasil tebakan kota. */
export function cityRow(guess: City, target: City): CityRow {
  const sameCountry = guess.country === target.country;
  const base = {
    city: guess,
    pop: popHint(guess, target),
    sameCountry,
    sameContinent: continentOf(guess) === continentOf(target),
    countryName: countryNameOf(guess),
  };
  if (guess.name === target.name) return { ...base, km: 0, deg: 0, pct: 100, pop: "sama" };
  const km = haversineKm(guess, target);
  return { ...base, km, deg: bearingDeg(guess, target), pct: cityProximity(km) };
}

/** Jarak untuk ditampilkan: "tepat", "< 1 km", atau "1.234 km". */
export const fmtKm = (km: number) =>
  km === 0 ? "tepat" : km < 1 ? "< 1 km" : `${Math.round(km).toLocaleString("id-ID")} km`;

/** Petunjuk sudah boleh dibuka? Dihitung dari tebakan salah. */
export const hintOpen = (guesses: string[], answer: string) =>
  guesses.filter((g) => g !== answer).length >= HINT_AFTER;

export type Saved = { name: string; guesses: string[] };

/** Validasi state tersimpan; null bila rusak. */
export function parseSaved(raw: string | null): Saved | null {
  try {
    const s = JSON.parse(raw ?? "") as Saved;
    if (typeof s?.name !== "string" || !cityByName.has(s.name)) return null;
    if (!Array.isArray(s.guesses) || s.guesses.length > MAX_GUESSES) return null;
    if (!s.guesses.every((g) => typeof g === "string" && cityByName.has(g))) return null;
    if (new Set(s.guesses).size !== s.guesses.length) return null;
    return { name: s.name, guesses: s.guesses };
  } catch {
    return null;
  }
}

// Logika GeoGuesser: 5 ronde menebak lokasi sebuah foto panorama di peta dunia.
//
// Foto, bukan Street View: embed Street View tanpa kunci API
// (maps?layer=c&cbll=..&output=svembed) sekarang dialihkan Google ke
// maps/embed biasa dan parameter panorama-nya dibuang, jadi yang tampil cuma
// peta datar. Karena itu dipakai foto landmark dari Wikimedia Commons yang
// URL-nya sudah diverifikasi ada (lihat tests/test-geoguesser.ts).
//
// Ronde tersegel (GEOGUESSER): tempat dipilih server dari bank di branch `soal` (lib/runs/bank.ts, hanya
// server); foto dikirim lewat /api/run/photo (URL Wikimedia tidak sampai ke klien), pin tiap ronde dinilai
// server dan lokasi asli baru dibuka setelah menebak. PRACTICE di sini hanya untuk main offline.
import { haversineKm } from "./geo/map";
import { rng, type Seed } from "./rng";
import type { Verifier } from "./runs/types";

export const ROUNDS = 5;
/** Poin maksimum satu ronde (tepat di titik lokasi). */
export const MAX_ROUND_POINTS = 5000;
export const MAX_TOTAL = ROUNDS * MAX_ROUND_POINTS;

const W = "https://upload.wikimedia.org/wikipedia/commons";

export type Place = {
  id: string;
  /** Nama tempat dalam bahasa Indonesia. */
  name: string;
  /** Kode negara alpha-2 (untuk ditampilkan setelah ronde selesai). */
  country: string;
  lat: number;
  lng: number;
  /** Foto lanskap/landmark dari Wikimedia Commons (URL terverifikasi). */
  photo: string;
};

/** Tempat latihan offline (publik, tidak berperingkat; tidak ada di bank server). Fotonya di public/latihan/<id>.jpg. */
export const PRACTICE: Place[] = [
  { id: "eiffel", name: "Menara Eiffel", country: "FR", lat: 48.8584, lng: 2.2945, photo: `${W}/thumb/8/85/Tour_Eiffel_Wikimedia_Commons_%28cropped%29.jpg/960px-Tour_Eiffel_Wikimedia_Commons_%28cropped%29.jpg` },
  { id: "colosseum", name: "Colosseum", country: "IT", lat: 41.8902, lng: 12.4922, photo: `${W}/thumb/d/de/Colosseo_2020.jpg/960px-Colosseo_2020.jpg` },
  { id: "tajmahal", name: "Taj Mahal", country: "IN", lat: 27.1751, lng: 78.0421, photo: `${W}/thumb/1/1d/Taj_Mahal_%28Edited%29.jpeg/960px-Taj_Mahal_%28Edited%29.jpeg` },
  { id: "sydneyopera", name: "Opera House Sydney", country: "AU", lat: -33.8568, lng: 151.2153, photo: `${W}/thumb/3/38/Sydney_opera_house_side_view.jpg/960px-Sydney_opera_house_side_view.jpg` },
  { id: "borobudur", name: "Candi Borobudur", country: "ID", lat: -7.6079, lng: 110.2038, photo: `${W}/thumb/2/25/Pradaksina.jpg/960px-Pradaksina.jpg` },
  { id: "bromo", name: "Gunung Bromo", country: "ID", lat: -7.9425, lng: 112.953, photo: `${W}/thumb/8/8e/Bromo-Semeru-Batok-Widodaren.jpg/960px-Bromo-Semeru-Batok-Widodaren.jpg` },
  { id: "uyuni", name: "Salar de Uyuni", country: "BO", lat: -20.1338, lng: -67.4891, photo: `${W}/4/4a/Salar_Uyuni_au01.jpg` },
  { id: "giza", name: "Piramida Giza", country: "EG", lat: 29.9792, lng: 31.1342, photo: `${W}/thumb/9/96/Pyramids_of_the_Giza_Necropolis.jpg/960px-Pyramids_of_the_Giza_Necropolis.jpg` },
];

/** Halaman Commons (atribusi) dari URL foto. */
export function commonsPage(photo: string): string {
  const parts = new URL(photo).pathname.split("/");
  const i = parts.indexOf("thumb");
  const file = i > 0 ? parts[i + 3] : parts[parts.length - 1];
  return `https://commons.wikimedia.org/wiki/File:${file ?? ""}`;
}

export type Guess = { lat: number; lng: number };
export type Answer = Guess & { km: number; points: number };

/** Poin satu ronde: 5000 saat tepat, meluruh ~e^(1) tiap 2000 km. */
export const roundScore = (km: number) => Math.round(MAX_ROUND_POINTS * Math.exp(-Math.max(0, km) / 2000));

/** Jarak & poin untuk satu tebakan. */
export function scoreGuess(place: Place, guess: Guess): Answer {
  const km = haversineKm(guess, place);
  return { lat: guess.lat, lng: guess.lng, km, points: roundScore(km) };
}

export const totalPoints = (answers: Answer[]) => answers.reduce((s, a) => s + a.points, 0);

/** Acak Fisher-Yates (salinan). */
export function shuffle<T>(a: readonly T[], rand = Math.random): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Lima tempat satu permainan dari seed tiket: bank server, atau latihan kalau offline. */
export const placesFromSeed = (seed: Seed, list: readonly Place[] = PRACTICE): Place[] => shuffle(list, rng(seed)).slice(0, ROUNDS);

/** Batas pin yang bisa dibuat UI (klik & panah menjepit lintang ke ±85). */
export const PIN_LAT = 85;

/**
 * Total poin dari pin pemain (urut ronde) untuk tempat-tempat ronde itu. Poin dihitung ulang di sini,
 * bukan dipercaya dari klien. null bila jumlah/rentang koordinat tidak sah.
 */
export function scorePins(places: readonly Place[], pins: unknown): number | null {
  if (!Array.isArray(pins) || pins.length !== ROUNDS) return null;
  let total = 0;
  for (let k = 0; k < ROUNDS; k++) {
    const p = pins[k] as unknown;
    if (p === NO_PIN) continue;
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [lat, lng] = p as unknown[];
    if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > PIN_LAT || Math.abs(lng) > 180) return null;
    total += scoreGuess(places[k], { lat, lng }).points;
  }
  return total;
}

/** Tercepat yang masuk akal per ronde (jam server): lihat foto, klik peta, Tebak, Ronde berikutnya. */
export const MIN_MS_PER_ROUND = 2000;

/** Pin [lat, lng] dalam batas UI. */
export const isPin = (m: unknown): m is [number, number] =>
  Array.isArray(m) &&
  m.length === 2 &&
  typeof m[0] === "number" &&
  typeof m[1] === "number" &&
  Number.isFinite(m[0]) &&
  Number.isFinite(m[1]) &&
  Math.abs(m[0]) <= PIN_LAT &&
  Math.abs(m[1]) <= 180;

/** Langkah tanpa pin (waktu habis): 0 poin, lokasi asli tetap dibuka. */
export const NO_PIN = "?";

/** Hasil satu ronde: jarak & poin pin + lokasi asli tempatnya (dibuka setelah menebak). Tanpa pin: km & poin 0. */
export type RoundF = { km: number; points: number; lat: number; lng: number; name: string; country: string; page: string };

export const isRoundF = (f: unknown): f is RoundF => {
  const x = f as RoundF | null;
  return (
    typeof x === "object" &&
    x !== null &&
    [x.km, x.points, x.lat, x.lng].every((n) => Number.isFinite(n)) &&
    [x.name, x.country, x.page].every((t) => typeof t === "string")
  );
};

/** Tempat ronde ini: dari token (server), atau latihan dari seed lokal (offline). */
const roundPlaces = (seed: Seed, q: unknown) => (q as Place[] | undefined) ?? placesFromSeed(seed);

/** Ronde GeoGuesser tersegel: 5 langkah pin; skor = total poin dihitung server (mode "max"). */
export const GEOGUESSER: Verifier = {
  mode: "max",
  dailyCap: 50,
  sealed: {
    maxMoves: ROUNDS,
    minStepMs: MIN_MS_PER_ROUND,
    step(seed, _opt, moves, move, q) {
      if (moves.length >= ROUNDS || (move !== NO_PIN && !isPin(move))) return null;
      const p = roundPlaces(seed, q)[moves.length];
      const a = move === NO_PIN ? { km: 0, points: 0 } : scoreGuess(p, { lat: move[0], lng: move[1] });
      const f: RoundF = { km: a.km, points: a.points, lat: p.lat, lng: p.lng, name: p.name, country: p.country, page: commonsPage(p.photo) };
      return { feedback: f, done: moves.length + 1 >= ROUNDS };
    },
  },
  // data = { opt, moves } dari token tersegel.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const score = scorePins(roundPlaces(ctx.seed, ctx.q), (data as { moves?: unknown }).moves);
    return score === null ? null : { score };
  },
};

/** Koordinat untuk ditampilkan: "6,2°S 106,8°T". */
export function fmtCoord(lat: number, lng: number): string {
  const ns = lat < 0 ? "S" : "U";
  const ew = lng < 0 ? "B" : "T";
  const f = (n: number) => Math.abs(n).toFixed(1).replace(".", ",");
  return `${f(lat)}°${ns} ${f(lng)}°${ew}`;
}

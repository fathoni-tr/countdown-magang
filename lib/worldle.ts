// Logika Worldle: tebak negara dari siluetnya dalam 6 kali.
// Ronde tersegel (lib/runs/guess.ts): jawaban dibuat dari seed rahasia di server; klien hanya menerima siluet
// (view) dan umpan balik tiap tebakan. Tiket lokal (offline) memakai WORLDLE yang sama dengan seed lokal.
import { geoCentroid, geoMercator, geoPath, geoTransform, type GeoStream } from "d3-geo";
import { COUNTRIES, byCode, type Country } from "./geo/countries";
import { bearingDeg, haversineKm, loadWorld, mainShape, proximity, type World } from "./geo/map";
import { MIN_MS_PER_GUESS, freshCode } from "./geo/run";
import { rng, type Seed } from "./rng";
import { sealedGuessVerifier } from "./runs/guess";

export const MAX_GUESSES = 6;
/** Negara lebih kecil dari ini (km²) tidak dijadikan soal: siluetnya cuma titik. */
export const WORLDLE_MIN_AREA = 2500;
/** Ukuran kotak siluet (viewBox SVG). */
export const SIL_W = 300;
export const SIL_H = 200;

/**
 * Kumpulan soal. Sama dengan playable(world, WORLDLE_MIN_AREA) (hanya Tuvalu yang tak punya bentuk di
 * peta, dan ia jauh di bawah batas luas; diuji di tests/test-worldle.ts), tapi tanpa memuat peta.
 */
export const WORLDLE_POOL: readonly Country[] = COUNTRIES.filter((c) => c.area >= WORLDLE_MIN_AREA);

/** Jawaban ronde dari seed (server; klien hanya untuk tiket lokal). */
export const worldleAnswer = (seed: Seed): string => WORLDLE_POOL[Math.floor(rng(seed)() * WORLDLE_POOL.length)].code;

export type Row = { km: number; deg: number; pct: number };

/** Jarak (km, bulat), arah (dari tebakan ke jawaban, derajat bulat), dan kedekatan untuk satu tebakan. */
export function rowFor(guess: Country, target: Country): Row {
  if (guess.code === target.code) return { km: 0, deg: 0, pct: 100 };
  const km = haversineKm(guess, target);
  return { km: Math.round(km), deg: Math.round(bearingDeg(guess, target)) % 360, pct: proximity(km) };
}

/**
 * Siluet negara sebagai path SVG (viewBox SIL_W x SIL_H): bentuk utama, Mercator berpusat di negara itu.
 * `rand` memberi goyangan kecil (putar ±8°, regang ±6%, tepi) supaya path tidak bisa dicocokkan persis
 * dengan gambar peta milik klien; koordinat dibulatkan 1 desimal, titik rapat dibuang.
 */
export function silhouette(w: World, code: string, rand: () => number = Math.random): string | null {
  const shape = w.shapes.get(code);
  if (!shape) return null;
  const s = mainShape(shape);
  const pad = 12 + rand() * 6;
  const proj = geoMercator()
    .rotate([-geoCentroid(s)[0], 0])
    .angle((rand() - 0.5) * 16)
    .fitExtent([[pad, pad], [SIL_W - pad, SIL_H - pad]], s);
  const sx = 1 + (rand() - 0.5) * 0.12;
  const sy = 1 + (rand() - 0.5) * 0.12;
  // Regang + buang titik yang < 0,5 px dari titik sebelumnya (path besar seperti Kanada jadi jauh lebih kecil).
  let lx = NaN, ly = NaN;
  const stretch = geoTransform({
    lineStart(this: { stream: GeoStream }) {
      lx = ly = NaN;
      this.stream.lineStart();
    },
    point(this: { stream: GeoStream }, x: number, y: number) {
      const px = SIL_W / 2 + (x - SIL_W / 2) * sx;
      const py = SIL_H / 2 + (y - SIL_H / 2) * sy;
      if (Math.abs(px - lx) + Math.abs(py - ly) < 0.5) return;
      lx = px;
      ly = py;
      this.stream.point(px, py);
    },
  });
  return geoPath({ stream: (out: GeoStream) => proj.stream(stretch.stream(out)) }).digits(1)(s);
}

/** Path siluet yang sah dari server / localStorage. */
export const isSilhouette = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 400_000 && /^[MLZ\d.,-]+$/.test(v);

/** Ronde Worldle: umpan balik = jarak, arah, kedekatan; view = siluet (tanpa kode negara). */
export const WORLDLE = sealedGuessVerifier<string, string, Row>({
  answer: worldleAnswer,
  valid: (m, _o, prev): m is string => freshCode(m, prev),
  feedback: (a, g) => rowFor(byCode.get(g)!, byCode.get(a)!),
  solved: (a, g) => a === g,
  max: () => MAX_GUESSES,
  maxMoves: MAX_GUESSES,
  view: async (seed) => silhouette(await loadWorld(), worldleAnswer(seed)),
  minStepMs: MIN_MS_PER_GUESS,
  dailyCap: 60,
});

/** Umpan balik baris Worldle/Flagle yang sah. */
export const isRow = (f: unknown): f is Row => {
  const r = f as Row | null;
  return typeof r === "object" && r !== null && Number.isFinite(r.km) && Number.isFinite(r.deg) && Number.isFinite(r.pct);
};

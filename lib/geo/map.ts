// Helper peta bersama untuk game geografi (Worldle, Globle): memuat topojson
// world-atlas, mencari fitur negara, jarak, arah, warna panas, dan pencarian nama.
import { feature, neighbors } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { geoArea, geoCentroid, geoDistance } from "d3-geo";
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import { COUNTRIES, byCode, byNum, type Country } from "./countries";

export const EARTH_R = 6371;
/** Jarak terjauh yang mungkin di permukaan bumi (setengah keliling), km. */
export const MAX_KM = Math.PI * EARTH_R;

export type Shape = Feature<Polygon | MultiPolygon>;
export type World = {
  /** code alpha-2 -> bentuk negara. */
  shapes: Map<string, Shape>;
  /** Fitur yang bukan negara di COUNTRIES (wilayah, Antartika, dll.) untuk latar. */
  others: Shape[];
  /** Pasangan negara yang bersentuhan (data borders + topologi bersama). */
  adjacent: Map<string, Set<string>>;
  /** Cache titik sampel batas (vektor satuan xyz) per negara. */
  samples: Map<string, Float64Array>;
};

/** Bangun World dari topojson world-atlas (objek `countries`). */
export function buildWorld(topo: Topology): World {
  const obj = topo.objects.countries as GeometryCollection;
  const fc = feature(topo, obj) as unknown as FeatureCollection<Polygon | MultiPolygon | null>;
  const shapes = new Map<string, Shape>();
  const others: Shape[] = [];
  const codeAt: (string | null)[] = [];
  fc.features.forEach((f) => {
    const c = f.id != null ? byNum.get(String(f.id)) : undefined;
    codeAt.push(c && f.geometry ? c.code : null);
    if (!f.geometry) return;
    if (c && !shapes.has(c.code)) shapes.set(c.code, f as Shape);
    else others.push(f as Shape);
  });
  const adjacent = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === b) return;
    if (!adjacent.has(a)) adjacent.set(a, new Set());
    if (!adjacent.has(b)) adjacent.set(b, new Set());
    adjacent.get(a)!.add(b);
    adjacent.get(b)!.add(a);
  };
  for (const c of COUNTRIES) for (const b of c.borders) if (byCode.has(b)) link(c.code, b);
  neighbors(obj.geometries).forEach((list, i) => {
    const a = codeAt[i];
    if (a) for (const j of list) if (codeAt[j]) link(a, codeAt[j]!);
  });
  return { shapes, others, adjacent, samples: new Map() };
}

// Dimuat sekali per sesi; JSON besar dipecah jadi chunk terpisah lewat import().
let world50: Promise<World> | null = null;
let world110: Promise<World> | null = null;
const unwrap = (m: unknown) => ((m as { default?: unknown }).default ?? m) as Topology;

/** Peta detail 1:50m (semua negara kecil ada). */
export function loadWorld(): Promise<World> {
  world50 ??= import("world-atlas/countries-50m.json").then((m) => buildWorld(unwrap(m)));
  world50.catch(() => (world50 = null));
  return world50;
}

/** Peta kasar 1:110m untuk latar yang digambar ulang tiap frame. */
export function loadWorldLite(): Promise<World> {
  world110 ??= import("world-atlas/countries-110m.json").then((m) => buildWorld(unwrap(m)));
  world110.catch(() => (world110 = null));
  return world110;
}

/**
 * Bentuk untuk peta datar (MapLibre): ring yang melompat dari 180 ke -180 (Rusia, Fiji) diteruskan melewati
 * 180 supaya tidak jadi garis melintang. Ring yang mengelilingi kutub (Antartika) ditutup lewat kutub selatan.
 */
export function unwrapShape(s: Shape): Shape {
  const ring = (r: Position[]): Position[] => {
    let off = 0;
    const out = r.map(([lng, lat], i) => {
      const d = i ? lng - r[i - 1][0] : 0;
      if (d > 180) off -= 360;
      else if (d < -180) off += 360;
      return [lng + off, lat];
    });
    return off ? [...out, [out[out.length - 1][0], -90], [out[0][0], -90], out[0]] : out;
  };
  const g = s.geometry;
  return {
    ...s,
    geometry: g.type === "Polygon" ? { ...g, coordinates: g.coordinates.map(ring) } : { ...g, coordinates: g.coordinates.map((p) => p.map(ring)) },
  };
}

// ---------- jarak & arah ----------

type LatLng = { lat: number; lng: number };
const rad = (d: number) => (d * Math.PI) / 180;

/** Jarak lingkaran besar antar dua titik, km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Arah awal dari a ke b, derajat 0..360 (0 = utara, 90 = timur). */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const DIRS = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];
/** Nama arah mata angin (8 arah) dalam bahasa Indonesia. */
export const direction8 = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Kedekatan 0..100 %: 100 = tepat, 0 = sisi lain bumi. */
export const proximity = (km: number) => Math.round(Math.max(0, 1 - km / MAX_KM) * 100);

// ---------- jarak batas-ke-batas (Globle) ----------

export const ringsOf = (s: Shape): Position[][] => (s.geometry.type === "Polygon" ? s.geometry.coordinates : s.geometry.coordinates.flat());

/** Titik batas sebagai vektor satuan [x,y,z,...]; dijarangkan sampai ±max titik, tiap ring minimal satu titik. */
export function sampleShape(s: Shape, max = 1500): Float64Array {
  const rings = ringsOf(s);
  const total = rings.reduce((n, r) => n + r.length, 0);
  const step = Math.max(1, Math.ceil(total / max));
  const out: number[] = [];
  for (const r of rings) {
    for (let i = 0; i < r.length; i += step) {
      const lng = rad(r[i][0]), lat = rad(r[i][1]);
      out.push(Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat));
    }
  }
  return Float64Array.from(out);
}

/** Jarak minimum antar dua himpunan titik (vektor satuan), km. */
export function minPointsKm(a: Float64Array, b: Float64Array): number {
  let best = -1;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    for (let j = 0; j < b.length; j += 3) {
      const d = x * b[j] + y * b[j + 1] + z * b[j + 2];
      if (d > best) best = d;
    }
  }
  return Math.acos(Math.min(1, Math.max(-1, best))) * EARTH_R;
}

/** Jarak batas-ke-batas antar dua negara (0 bila sama atau bertetangga), km. */
export function borderDistanceKm(w: World, a: string, b: string): number {
  if (a === b || w.adjacent.get(a)?.has(b)) return 0;
  const get = (c: string) => {
    let s = w.samples.get(c);
    if (!s) {
      const shape = w.shapes.get(c);
      s = shape ? sampleShape(shape) : new Float64Array();
      w.samples.set(c, s);
    }
    return s;
  };
  const sa = get(a), sb = get(b);
  if (!sa.length || !sb.length) return haversineKm(byCode.get(a)!, byCode.get(b)!);
  return minPointsKm(sa, sb);
}

/** Warna dingin (`max` km ke atas, kuning pucat) -> panas (dekat, merah tua). */
export function heatColor(km: number, max = 12000): string {
  const t = 1 - Math.sqrt(Math.min(Math.max(km, 0), max) / max);
  const h = Math.round(55 * (1 - t));
  const l = Math.round(88 - 58 * t);
  return `hsl(${h} 90% ${l}%)`;
}

// ---------- siluet (Worldle) ----------

/**
 * Bentuk utama negara untuk siluet: poligon yang jauh dari "daratan inti" dan
 * kecil (mis. Guyana Prancis untuk Prancis, Hawaii) dibuang supaya tidak
 * mengecilkan gambar. Gugus pulau yang berdekatan tetap dipertahankan.
 */
export function mainShape(s: Shape, clusterKm = 900): Shape {
  if (s.geometry.type === "Polygon") return s;
  const polys = s.geometry.coordinates.map((coordinates) => {
    const g: Polygon = { type: "Polygon", coordinates };
    return { coordinates, area: geoArea(g), c: geoCentroid(g) };
  });
  const maxArea = Math.max(...polys.map((p) => p.area));
  const keep = polys.map((p) => p.area >= maxArea * 0.3);
  const lim = clusterKm / EARTH_R;
  for (let grew = true; grew; ) {
    grew = false;
    polys.forEach((p, i) => {
      if (keep[i]) return;
      if (polys.some((q, j) => keep[j] && geoDistance(p.c, q.c) < lim)) keep[i] = grew = true;
    });
  }
  const coordinates = polys.filter((_, i) => keep[i]).map((p) => p.coordinates);
  return { ...s, geometry: { type: "MultiPolygon", coordinates } };
}

// ---------- pencarian nama ----------

/** Huruf kecil, tanpa aksen/tanda baca: "Côte d’Ivoire" -> "cote d ivoire". */
export const normalizeName = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const ALIASES: Record<string, string[]> = {
  US: ["USA", "AS", "Amerika", "America"],
  GB: ["UK", "Inggris", "Britania Raya", "Great Britain", "England"],
  AE: ["UEA", "UAE", "Emirat"],
  CD: ["RD Kongo", "Republik Demokratik Kongo", "Congo Kinshasa", "DRC"],
  CG: ["Republik Kongo", "Congo Brazzaville"],
  CN: ["Cina", "China", "RRT"],
  CI: ["Pantai Gading", "Cote d Ivoire"],
  CZ: ["Republik Ceko", "Czech Republic"],
  MM: ["Burma"],
  TR: ["Turkey", "Turkiye"],
  NL: ["Holland", "Nederland"],
  TL: ["Timor Timur", "East Timor"],
  SZ: ["Swaziland"],
  MK: ["Makedonia", "Macedonia"],
  KR: ["Korsel"],
  KP: ["Korut"],
  VA: ["Vatican"],
  CV: ["Cabo Verde"],
  PG: ["Papua New Guinea", "PNG"],
};

/** Tempat + semua namanya (sudah dinormalkan; yang pertama = nama utama). */
export type NameEntry<T> = { c: T; keys: string[] };
const INDEX: NameEntry<Country>[] = COUNTRIES.map((c) => ({
  c,
  keys: [c.name, c.en, ...(ALIASES[c.code] ?? [])].map(normalizeName),
}));

/** Tempat yang salah satu namanya persis sama dengan q; nama kembar (Kab./Kota Bogor) -> yang belum di `exclude` dulu. */
export function findIn<T extends { code: string }>(index: readonly NameEntry<T>[], q: string, exclude?: Set<string>): T | null {
  const n = normalizeName(q);
  if (!n) return null;
  const hits = index.filter((e) => e.keys.includes(n)).map((e) => e.c);
  return hits.find((c) => !exclude?.has(c.code)) ?? hits[0] ?? null;
}

/** Negara menurut nama Indonesia, Inggris, atau alias. */
export const findCountry = (q: string) => findIn(INDEX, q);

/** Saran autocomplete: awalan nama dulu, lalu awalan kata, lalu mengandung. */
export function searchIn<T extends { code: string; name: string }>(index: readonly NameEntry<T>[], q: string, limit = 6, exclude?: Set<string>): T[] {
  const n = normalizeName(q);
  if (!n) return [];
  const scored: { c: T; s: number }[] = [];
  for (const e of index) {
    if (exclude?.has(e.c.code)) continue;
    let s = 9;
    e.keys.forEach((k, i) => {
      const alias = i > 0 ? 1 : 0; // nama Indonesia diutamakan
      if (k === n) s = Math.min(s, 0 + alias);
      else if (k.startsWith(n)) s = Math.min(s, 2 + alias);
      else if (k.split(" ").some((w) => w.startsWith(n))) s = Math.min(s, 4 + alias);
      else if (n.length >= 3 && k.includes(n)) s = Math.min(s, 6 + alias);
    });
    if (s < 9) scored.push({ c: e.c, s });
  }
  scored.sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name, "id"));
  return scored.slice(0, limit).map((x) => x.c);
}

export const searchCountries = (q: string, limit?: number, exclude?: Set<string>) => searchIn(INDEX, q, limit, exclude);

// ---------- pemilihan soal ----------

/** Negara yang layak jadi soal: punya bentuk di peta dan luasnya minimal minArea km². */
export const playable = (w: World, minArea: number) => COUNTRIES.filter((c) => c.area >= minArea && w.shapes.has(c.code));

export function pickRandom<T>(list: T[], avoid?: (x: T) => boolean): T {
  const pool = avoid ? list.filter((x) => !avoid(x)) : list;
  const from = pool.length ? pool : list;
  return from[Math.floor(Math.random() * from.length)];
}

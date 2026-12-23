// 38 provinsi Indonesia untuk Globle mode Indonesia: nama, pencarian, bentuk, dan jarak batas.
// code = kode wilayah Kemendagri. Bentuk (provinces-topo.json, disederhanakan) dari
// github.com/denyherianto/indonesia-geojson-topojson-maps-with-38-provinces (CC BY 4.0);
// diubah: properti dibuang dan id diganti kode Kemendagri (aslinya ganda di Tanah Papua).
import { feature, neighbors } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { findIn, minPointsKm, normalizeName, ringsOf, searchIn, type NameEntry, type Shape } from "./map";

export type Province = { code: string; name: string };

// kode, nama, alias
const ROWS: [string, string, ...string[]][] = [
  ["11", "Aceh", "NAD", "Nanggroe Aceh Darussalam"],
  ["12", "Sumatera Utara", "Sumut", "Sumatra Utara"],
  ["13", "Sumatera Barat", "Sumbar", "Sumatra Barat"],
  ["14", "Riau"],
  ["15", "Jambi"],
  ["16", "Sumatera Selatan", "Sumsel", "Sumatra Selatan"],
  ["17", "Bengkulu"],
  ["18", "Lampung"],
  ["19", "Kepulauan Bangka Belitung", "Babel", "Bangka Belitung"],
  ["21", "Kepulauan Riau", "Kepri"],
  ["31", "DKI Jakarta", "Jakarta", "DKJ", "Daerah Khusus Jakarta"],
  ["32", "Jawa Barat", "Jabar"],
  ["33", "Jawa Tengah", "Jateng"],
  ["34", "DI Yogyakarta", "DIY", "Yogyakarta", "Jogja", "Yogya", "Jogjakarta", "Daerah Istimewa Yogyakarta"],
  ["35", "Jawa Timur", "Jatim"],
  ["36", "Banten"],
  ["51", "Bali"],
  ["52", "Nusa Tenggara Barat", "NTB"],
  ["53", "Nusa Tenggara Timur", "NTT"],
  ["61", "Kalimantan Barat", "Kalbar"],
  ["62", "Kalimantan Tengah", "Kalteng"],
  ["63", "Kalimantan Selatan", "Kalsel"],
  ["64", "Kalimantan Timur", "Kaltim"],
  ["65", "Kalimantan Utara", "Kaltara"],
  ["71", "Sulawesi Utara", "Sulut"],
  ["72", "Sulawesi Tengah", "Sulteng"],
  ["73", "Sulawesi Selatan", "Sulsel"],
  ["74", "Sulawesi Tenggara", "Sultra"],
  ["75", "Gorontalo"],
  ["76", "Sulawesi Barat", "Sulbar"],
  ["81", "Maluku"],
  ["82", "Maluku Utara", "Malut"],
  ["91", "Papua"],
  ["92", "Papua Barat"],
  ["93", "Papua Selatan"],
  ["94", "Papua Tengah"],
  ["95", "Papua Pegunungan"],
  ["96", "Papua Barat Daya"],
];

export const PROVINCES: readonly Province[] = ROWS.map(([code, name]) => ({ code, name }));
export const provinceByCode: ReadonlyMap<string, Province> = new Map(PROVINCES.map((p) => [p.code, p]));

const INDEX: NameEntry<Province>[] = ROWS.map(([, ...names], i) => ({ c: PROVINCES[i], keys: names.map(normalizeName) }));
export const findProvince = (q: string) => findIn(INDEX, q);
export const searchProvinces = (q: string, limit?: number, exclude?: Set<string>) => searchIn(INDEX, q, limit, exclude);

export type ProvinceMap = {
  shapes: Map<string, Shape>;
  /** Provinsi yang berbatasan darat (berbagi garis di topologi). */
  adjacent: Map<string, Set<string>>;
  /** Cache titik batas (vektor satuan xyz) per provinsi. */
  samples: Map<string, Float64Array>;
};

let map: Promise<ProvinceMap> | null = null;

/** Dimuat sekali; JSON-nya jadi chunk terpisah lewat import(). */
export function loadProvinces(): Promise<ProvinceMap> {
  map ??= import("./provinces-topo.json").then((m) => {
    const topo = m.default as unknown as Topology;
    const obj = topo.objects.provinces as GeometryCollection;
    const { features } = feature(topo, obj) as unknown as FeatureCollection<Polygon | MultiPolygon>;
    const codes = features.map((f) => String(f.id));
    return {
      shapes: new Map(features.map((f, i) => [codes[i], f])),
      adjacent: new Map(neighbors(obj.geometries).map((l, i) => [codes[i], new Set(l.map((j) => codes[j]))])),
      samples: new Map(),
    };
  });
  map.catch(() => (map = null));
  return map;
}

/** Jarak antar titik sampel batas, derajat (±3 km). */
const STEP = 0.03;

/** Garis pantai sederhana punya sisi panjang: isi titik di sepanjang sisi supaya selat sempit tidak terukur kejauhan. */
function samplesOf(m: ProvinceMap, code: string): Float64Array {
  const old = m.samples.get(code);
  if (old) return old;
  const out: number[] = [];
  for (const r of ringsOf(m.shapes.get(code)!)) {
    for (let i = 1; i < r.length; i++) {
      const [x0, y0] = r[i - 1], [x1, y1] = r[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / STEP));
      for (let k = 0; k < n; k++) {
        const lng = ((x0 + ((x1 - x0) * k) / n) * Math.PI) / 180;
        const lat = ((y0 + ((y1 - y0) * k) / n) * Math.PI) / 180;
        out.push(Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat));
      }
    }
  }
  const s = Float64Array.from(out);
  m.samples.set(code, s);
  return s;
}

/** Jarak batas-ke-batas, km bulat. 0 = sama atau berbatasan darat; terpisah laut minimal 1. */
export function provinceKm(m: ProvinceMap, a: string, b: string): number {
  if (a === b || m.adjacent.get(a)?.has(b)) return 0;
  return Math.max(1, Math.round(minPointsKm(samplesOf(m, a), samplesOf(m, b))));
}

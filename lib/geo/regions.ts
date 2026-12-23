// Peta wilayah Indonesia (provinsi atau kabupaten/kota) untuk Globle mode Indonesia: bentuk, tetangga, jarak batas.
import { feature, mesh, neighbors } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { FeatureCollection, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { minPointsKm, ringsOf, type Shape } from "./map";

/** code = kode Kemendagri (dua angka pertama = provinsi); sub = keterangan, mis. nama provinsi sebuah kabupaten. */
export type Region = { code: string; name: string; sub?: string };

export type RegionMap = {
  shapes: Map<string, Shape>;
  /** Garis batas antarprovinsi. */
  borders: MultiLineString;
  /** Wilayah yang berbatasan darat (berbagi garis di topologi). */
  adjacent: Map<string, Set<string>>;
  /** Cache titik batas (vektor satuan xyz) per wilayah. */
  samples: Map<string, Float64Array>;
};

function buildRegions(topo: Topology): RegionMap {
  const obj = Object.values(topo.objects)[0] as GeometryCollection;
  const { features } = feature(topo, obj) as unknown as FeatureCollection<Polygon | MultiPolygon>;
  const codes = features.map((f) => String(f.id));
  const prov = (g: { id?: string | number }) => String(g.id).slice(0, 2);
  return {
    shapes: new Map(features.map((f, i) => [codes[i], f])),
    borders: mesh(topo, obj, (a, b) => prov(a as { id?: string }) !== prov(b as { id?: string })),
    adjacent: new Map(neighbors(obj.geometries).map((l, i) => [codes[i], new Set(l.map((j) => codes[j]))])),
    samples: new Map(),
  };
}

/** Pemuat sekali per sesi; `get` = import() JSON-nya supaya jadi chunk terpisah. */
export function regionLoader(get: () => Promise<{ default: unknown }>): () => Promise<RegionMap> {
  let map: Promise<RegionMap> | null = null;
  return () => {
    map ??= get().then((m) => buildRegions(m.default as Topology));
    map.catch(() => (map = null));
    return map;
  };
}

/** Jarak antar titik sampel batas, derajat (±3 km). */
const STEP = 0.03;

/** Garis pantai sederhana punya sisi panjang: isi titik di sepanjang sisi supaya selat sempit tidak terukur kejauhan. */
function samplesOf(m: RegionMap, code: string): Float64Array {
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
export function regionKm(m: RegionMap, a: string, b: string): number {
  if (a === b || m.adjacent.get(a)?.has(b)) return 0;
  return Math.max(1, Math.round(minPointsKm(samplesOf(m, a), samplesOf(m, b))));
}

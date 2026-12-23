// Buat peta & daftar 514 kabupaten/kota (lib/geo/regencies-topo.json, lib/geo/regencies-data.ts).
// Jalankan ulang: node scripts/gen-regencies.mjs (butuh internet; mapshaper diambil lewat npx).
// Sumber: Badan Informasi Geospasial (BIG), Edisi 2026 Semester 1, lewat github.com/dmxsan/indonesia-admin-boundaries.
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { geoArea } from "d3-geo";

const URL_ = "https://raw.githubusercontent.com/dmxsan/indonesia-admin-boundaries/v2026.06/processed-data/simplified/03-districts/indonesia_districts.geojson";
/** Pulau lebih kecil dari ini (km²) dibuang, kecuali yang ukurannya berarti untuk daerahnya sendiri. */
const MIN_ISLAND = 12;

const { features } = await (await fetch(URL_)).json();
if (features.length !== 514) throw new Error(`${features.length} daerah, harusnya 514`);

const km2 = (coordinates) => {
  const a = geoArea({ type: "Polygon", coordinates: [coordinates[0]] });
  return Math.min(a, 4 * Math.PI - a) * 6371 ** 2; // arah putaran cincin tidak penting
};
const nameOf = (raw) => {
  const s = raw.trim().replace(/\s+/g, " ").replace(" Dan ", " dan ");
  if (/^(Kota )?Administrasi /.test(s)) return s.replace(/^(Kota )?Administrasi /, "");
  return s.startsWith("Kota ") ? s : `Kab. ${s}`;
};

const rows = [];
const out = features.map((f) => {
  const { KDPKAB: id, WADMKK } = f.properties;
  if (!/^\d\d\.\d\d$/.test(id)) throw new Error(`kode aneh: ${id} ${WADMKK}`);
  rows.push([id, nameOf(WADMKK)]);
  const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map((c) => ({ c, a: km2(c) }));
  const top = Math.max(...polys.map((p) => p.a));
  return { type: "Feature", id, properties: {}, geometry: { type: "MultiPolygon", coordinates: polys.filter((p) => p.a >= Math.min(MIN_ISLAND, top * 0.3)).map((p) => p.c) } };
});
rows.sort((a, b) => a[0].localeCompare(b[0]));
if (new Set(rows.map((r) => r[0])).size !== 514) throw new Error("kode ganda");

const dir = mkdtempSync(join(tmpdir(), "regencies-"));
writeFileSync(join(dir, "regencies.json"), JSON.stringify({ type: "FeatureCollection", features: out }));
execSync("npx -y mapshaper@0.6 regencies.json -simplify visvalingam weighted interval=1200 keep-shapes -clean -o topo.json format=topojson quantization=20000 id-field=id", { cwd: dir, stdio: "inherit" });

const topo = JSON.parse(readFileSync(join(dir, "topo.json"), "utf8"));
const geometries = topo.objects.regencies.geometries.map(({ type, id, arcs }) => ({ type, id, arcs }));
if (geometries.length !== 514 || geometries.some((g) => !g.arcs?.length || !g.id)) throw new Error("ada daerah tanpa bentuk");
writeFileSync("lib/geo/regencies-topo.json", JSON.stringify({ ...topo, objects: { regions: { type: "GeometryCollection", geometries } } }) + "\n");
writeFileSync(
  "lib/geo/regencies-data.ts",
  `// DIBUAT OTOMATIS oleh scripts/gen-regencies.mjs dari data BIG. Jangan diedit manual.
// Kode Kemendagri (dua angka pertama = provinsi) dan nama 514 kabupaten/kota.
export const REGENCY_ROWS: readonly (readonly [code: string, name: string])[] = [
${rows.map((r) => `  ${JSON.stringify(r)},`).join("\n")}
];
`,
);
console.log(`${rows.length} daerah, ${topo.arcs.length} garis`);

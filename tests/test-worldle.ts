import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { geoArea, geoMercator, geoPath } from "d3-geo";
import type { Topology } from "topojson-specification";
import { byCode } from "../lib/geo/countries";
import {
  bearingDeg,
  buildWorld,
  direction8,
  findCountry,
  haversineKm,
  mainShape,
  normalizeName,
  playable,
  proximity,
} from "../lib/geo/map";
import { WORLDLE, WORLDLE_MIN_AREA, WORLDLE_POOL, MAX_GUESSES, isRow, isSilhouette, rowFor, silhouette, worldleAnswer, type Row } from "../lib/worldle";
import type { GuessFeedback } from "../lib/runs/guess";

const topo = JSON.parse(readFileSync("node_modules/world-atlas/countries-50m.json", "utf8")) as Topology;
const world = buildWorld(topo);
const C = (code: string) => byCode.get(code)!;

// Jarak & arah.
assert.equal(haversineKm(C("ID"), C("ID")), 0);
const jktSyd = haversineKm({ lat: -6.2, lng: 106.8 }, { lat: -33.87, lng: 151.21 });
assert.ok(Math.abs(jktSyd - 5500) < 100, `Jakarta-Sydney ${jktSyd}`);
assert.ok(Math.abs(bearingDeg({ lat: 0, lng: 0 }, { lat: 10, lng: 0 }) - 0) < 1e-9);
assert.ok(Math.abs(bearingDeg({ lat: 0, lng: 0 }, { lat: 0, lng: 10 }) - 90) < 1e-9);
assert.ok(Math.abs(bearingDeg({ lat: 0, lng: 0 }, { lat: -10, lng: 0 }) - 180) < 1e-9);
assert.equal(direction8(0), "utara");
assert.equal(direction8(44), "timur laut");
assert.equal(direction8(359), "utara");
assert.equal(direction8(225), "barat daya");
assert.equal(proximity(0), 100);
assert.equal(proximity(1e9), 0);

// Pencarian nama: tanpa aksen, nama Inggris, alias.
assert.equal(normalizeName("Côte d’Ivoire"), "cote d ivoire");
assert.equal(findCountry("jepang")?.code, "JP");
assert.equal(findCountry("Japan")?.code, "JP");
assert.equal(findCountry("  JERMAN ")?.code, "DE");
assert.equal(findCountry("cote d'ivoire")?.code, "CI");
assert.equal(findCountry("sao tome dan principe")?.code, "ST");
assert.equal(findCountry("USA")?.code, "US");
assert.equal(findCountry("xyz"), null);

// Baris tebakan.
const hit = rowFor(C("FR"), C("FR"));
assert.equal(hit.km, 0);
assert.equal(hit.pct, 100);
const row = rowFor(C("ID"), C("JP"));
assert.ok(row.km > 4000 && row.km < 7000);
assert.equal(direction8(row.deg), "utara");
assert.equal(MAX_GUESSES, 6);

// Semua negara soal punya siluet yang layak.
const pool = playable(world, WORLDLE_MIN_AREA);
assert.ok(pool.length > 150, `pool ${pool.length}`);
// Kumpulan soal tanpa peta (dipakai server untuk membuat ulang jawaban) = kumpulan dari peta.
assert.deepEqual(WORLDLE_POOL.map((c) => c.code), pool.map((c) => c.code));
assert.equal(worldleAnswer(123), worldleAnswer(123));
assert.ok(world.shapes.has(worldleAnswer(456)));
for (const c of pool) {
  const s = mainShape(world.shapes.get(c.code)!);
  const km2 = geoArea(s) * 6371 ** 2;
  assert.ok(km2 > 1000, `${c.code} luas siluet ${km2}`);
  // Arah lilitan salah akan membuat luasnya hampir seluruh bola.
  assert.ok(km2 < Math.max(c.area * 2, 100000), `${c.code} luas siluet ${km2} vs ${c.area}`);
  const p = geoMercator().fitExtent([[10, 10], [290, 190]], s);
  const [[x0, y0], [x1, y1]] = geoPath(p).bounds(s);
  assert.ok(x1 - x0 > 50 || y1 - y0 > 50, `${c.code} siluet terlalu kecil`);
  assert.ok(geoPath(p)(s)!.length > 20);
}
// Prancis tanpa Guyana: siluet utama di Eropa.
const fr = mainShape(world.shapes.get("FR")!);
assert.ok(fr.geometry.type === "MultiPolygon" && fr.geometry.coordinates.every((poly) => poly[0][0][1] > 35), "Prancis hanya Eropa");
// Indonesia tetap satu gugus besar (pulau-pulau timur tidak hilang).
const idAll = world.shapes.get("ID")!;
const idMain = mainShape(idAll);
assert.ok(geoArea(idMain) / geoArea(idAll) > 0.97, "Indonesia utuh");

// Siluet untuk view: path SVG sah, tanpa kode negara, berbeda tiap ronde (goyangan acak) dan berbeda dari
// gambar tanpa goyangan (pencocokan string persis dengan gambar klien gagal).
const mid = () => 0.5;
for (const code of ["ID", "FR", "BR", "CA", "JP"]) {
  const a = silhouette(world, code)!;
  const b = silhouette(world, code)!;
  assert.ok(isSilhouette(a) && isSilhouette(b), code);
  assert.notEqual(a, b, `${code}: goyangan acak`);
  assert.notEqual(a, silhouette(world, code, mid), `${code}: beda dari tanpa goyangan`);
  assert.ok(a.length < 120_000, `${code}: path ${a.length}`);
}
assert.equal(isSilhouette("<script>"), false);
assert.equal(isSilhouette(""), false);

// Ronde (server tersegel & klien offline memakai WORLDLE yang sama).
async function rounds() {
  const sp = WORLDLE.sealed!;
  assert.ok(sp.minStepMs >= 1000 && sp.maxMoves === MAX_GUESSES && WORLDLE.dailyCap === 60);
  const seed = 8080;
  const ans = worldleAnswer(seed);
  const v = await sp.view!(seed, "");
  assert.ok(isSilhouette(v), "view = siluet saja (tanpa kode negara)");
  const step = async (moves: string[], m: unknown) => (await sp.step(seed, "", moves, m))?.feedback as GuessFeedback<Row> | undefined;
  const wrong = WORLDLE_POOL.map((c) => c.code).filter((c) => c !== ans);
  const a = (await step([], wrong[0]))!;
  assert.ok(isRow(a.f) && !a.won && !a.done && a.answer === undefined, "jawaban tidak bocor");
  assert.deepEqual(a.f, rowFor(C(wrong[0]), C(ans)));
  assert.ok(Number.isInteger(a.f.km) && Number.isInteger(a.f.deg));
  assert.equal(await step([wrong[0]], wrong[0]), undefined, "tebakan ulang ditolak");
  assert.equal(await step([], "ZZ"), undefined);
  const win = (await step([wrong[0]], ans))!;
  assert.deepEqual([win.won, win.done, win.answer, win.f.km], [true, true, ans, 0]);
  const lose = (await step(wrong.slice(0, 5), wrong[5]))!;
  assert.deepEqual([lose.won, lose.done, lose.answer], [false, true, ans]);
  assert.equal(await step(wrong.slice(0, 6), ans), undefined, "setelah kesempatan habis ditolak");
  console.log(`pool Worldle: ${pool.length} negara`);
  console.log("semua tes Worldle lulus");
}
void rounds();

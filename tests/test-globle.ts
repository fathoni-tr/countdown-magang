import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Topology } from "topojson-specification";
import { COUNTRIES } from "../lib/geo/countries";
import { borderDistanceKm, buildWorld, heatColor, playable, searchCountries } from "../lib/geo/map";
import { GIVE_UP, GLOBLE, GLOBLE_MIN_AREA, GLOBLE_POOL, addGuess, globleAnswer, isGlobleF, kmLabel } from "../lib/globle";
import type { GuessFeedback } from "../lib/runs/guess";

const topo = JSON.parse(readFileSync("node_modules/world-atlas/countries-50m.json", "utf8")) as Topology;
const world = buildWorld(topo);

// Hampir semua negara punya bentuk di peta 50m (Tuvalu tidak ada).
assert.ok(world.shapes.size >= COUNTRIES.length - 2, `shapes ${world.shapes.size}`);

// Bertetangga = 0, sama = 0.
const d = (a: string, b: string) => borderDistanceKm(world, a, b);
assert.equal(d("ID", "ID"), 0);
assert.equal(d("ID", "MY"), 0);
assert.equal(d("ID", "TL"), 0);
assert.equal(d("FR", "DE"), 0);
assert.equal(d("ID", "PG"), 0);

// Tidak bertetangga: jarak batas masuk akal & simetris.
const t0 = Date.now();
const idAu = d("ID", "AU");
assert.ok(idAu > 100 && idAu < 700, `ID-AU ${idAu}`);
const gbFr = d("GB", "FR");
assert.ok(gbFr > 10 && gbFr < 80, `GB-FR ${gbFr}`);
const jpKr = d("JP", "KR");
assert.ok(jpKr > 20 && jpKr < 250, `JP-KR ${jpKr}`);
assert.ok(Math.abs(d("AU", "ID") - idAu) < 1e-6, "simetris");
const ruUs = d("RU", "US"); // Selat Bering
assert.ok(ruUs < 150, `RU-US ${ruUs}`);
const far = d("ES", "NZ");
assert.ok(far > 15000, `ES-NZ ${far}`);
console.log(`jarak: ID-AU ${idAu | 0}, GB-FR ${gbFr | 0}, JP-KR ${jpKr | 0}, RU-US ${ruUs | 0}, ES-NZ ${far | 0} (${Date.now() - t0}ms)`);

// Kecepatan: 30 tebakan acak ke satu jawaban.
const t1 = Date.now();
for (const c of COUNTRIES.slice(0, 30)) d(c.code, "BR");
assert.ok(Date.now() - t1 < 3000, "terlalu lambat");

// Daftar tebakan terurut terdekat dulu, tanpa duplikat.
let list = addGuess([], "CN", d("CN", "TH"));
list = addGuess(list, "LA", d("LA", "TH"));
list = addGuess(list, "BR", d("BR", "TH"));
list = addGuess(list, "LA", 123);
assert.deepEqual(list.map((g) => g.code), ["LA", "CN", "BR"]);
assert.equal(list[0].km, 0);
assert.equal(kmLabel(0, false), "Berbatasan");
assert.equal(kmLabel(0, true), "Ketemu!");

// Warna: makin dekat makin merah/gelap.
assert.equal(heatColor(0), "hsl(0 90% 30%)");
assert.equal(heatColor(99999), "hsl(55 90% 88%)");

// Autocomplete.
assert.equal(searchCountries("kor")[0].code, "KR");
assert.deepEqual(searchCountries("kor").map((c) => c.code).sort(), ["KP", "KR"]);
assert.equal(searchCountries("germ")[0].code, "DE");
assert.equal(searchCountries("swe")[0].code, "SE");
assert.ok(searchCountries("ind", 6, new Set(["ID"])).every((c) => c.code !== "ID"));
assert.equal(searchCountries("").length, 0);

assert.ok(playable(world, GLOBLE_MIN_AREA).length > 160);
// Kumpulan soal tanpa peta (dipakai server) = kumpulan dari peta.
assert.deepEqual(GLOBLE_POOL.map((c) => c.code), playable(world, GLOBLE_MIN_AREA).map((c) => c.code));
assert.equal(globleAnswer(99), globleAnswer(99));

// Ronde (server tersegel & klien offline memakai GLOBLE yang sama): jarak batas dihitung di step.
async function rounds() {
  const sp = GLOBLE.sealed!;
  assert.ok(sp.minStepMs >= 1000 && sp.maxMoves === COUNTRIES.length && GLOBLE.dailyCap === 60);
  const step = async (seed: number, moves: string[], m: unknown) =>
    (await sp.step(seed, "", moves, m))?.feedback as GuessFeedback<number | null> | undefined;
  const seed = 2024;
  const ans = globleAnswer(seed);
  const wrong = COUNTRIES.map((c) => c.code).filter((c) => c !== ans);
  const a = (await step(seed, [], wrong[0]))!;
  assert.ok(isGlobleF(a.f) && !a.done && a.answer === undefined);
  assert.equal(a.f, Math.round(d(wrong[0], ans)), "jarak batas dari server");
  assert.equal(await step(seed, [wrong[0]], wrong[0]), undefined, "tebakan ulang ditolak");
  const win = (await step(seed, [wrong[0]], ans))!;
  assert.deepEqual([win.f, win.won, win.done, win.answer], [0, true, true, ans]);
  // Menyerah: jawaban dibuka, tapi ronde tidak sah untuk papan.
  const gu = (await step(seed, [wrong[0]], GIVE_UP))!;
  assert.deepEqual(gu, { f: null, won: false, done: true, answer: ans });
  const v = (data: unknown) => GLOBLE.verify(data, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.equal(await v({ opt: "", moves: [wrong[0], GIVE_UP] }), null, "menyerah tidak dihitung");
  assert.deepEqual(await v({ opt: "", moves: [wrong[0], wrong[1], ans] }), { score: 1, best: 3 });
  assert.equal(await v({ opt: "", moves: [wrong[0]] }), null, "belum selesai");
  console.log("semua tes Globle lulus");
}
void rounds();

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { byCode } from "../lib/geo/countries";
import { haversineKm } from "../lib/geo/map";
import {
  GEOGUESSER,
  MIN_MS_PER_ROUND,
  NO_PIN,
  isPin,
  isRoundF,
  placesFromSeed,
  type RoundF,
  MAX_ROUND_POINTS,
  MAX_TOTAL,
  PRACTICE,
  ROUNDS,
  commonsPage,
  fmtCoord,
  roundScore,
  scoreGuess,
  shuffle,
  totalPoints,
} from "../lib/geoguesser";
import { loadWorldLite, ringsOf, unwrapShape } from "../lib/geo/map";
import { BUNDLED } from "../lib/runs/bank";

const PLACES = [...BUNDLED.geoguesser, ...PRACTICE];
const placeById = new Map(PLACES.map((p) => [p.id, p]));

// ---------- data tempat ----------
assert.ok(PLACES.length >= 40, `jumlah tempat ${PLACES.length}`);
assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length, "id ganda");
assert.equal(new Set(PLACES.map((p) => p.name)).size, PLACES.length, "nama ganda");
assert.equal(new Set(PLACES.map((p) => p.photo)).size, PLACES.length, "foto ganda");
assert.ok(PLACES.filter((p) => p.country === "ID").length >= 5, "perlu beberapa tempat di Indonesia");

for (const p of PLACES) {
  assert.ok(p.lat >= -85 && p.lat <= 85, `${p.id} lat ${p.lat}`);
  assert.ok(p.lng >= -180 && p.lng <= 180, `${p.id} lng ${p.lng}`);
  assert.ok(byCode.has(p.country), `${p.id} negara ${p.country} tidak ada`);
  assert.ok(p.photo.startsWith("https://upload.wikimedia.org/"), `${p.id} bukan Wikimedia: ${p.photo}`);
  assert.ok(/\.(jpe?g|png)$/i.test(p.photo), `${p.id} bukan berkas gambar: ${p.photo}`);
  // commonsPage harus menghasilkan halaman File:, bukan "undefined".
  const page = commonsPage(p.photo);
  assert.ok(page.startsWith("https://commons.wikimedia.org/wiki/File:"), `${p.id}: ${page}`);
  assert.ok(!page.includes("undefined"), `${p.id}: ${page}`);
  assert.ok(page.length > "https://commons.wikimedia.org/wiki/File:".length + 3, `${p.id}: ${page}`);
}
assert.equal(commonsPage(placeById.get("eiffel")!.photo), "https://commons.wikimedia.org/wiki/File:Tour_Eiffel_Wikimedia_Commons_%28cropped%29.jpg");
assert.equal(commonsPage(placeById.get("uyuni")!.photo), "https://commons.wikimedia.org/wiki/File:Salar_Uyuni_au01.jpg");

// ---------- skor ----------
assert.equal(ROUNDS, 5);
assert.equal(MAX_ROUND_POINTS, 5000);
assert.equal(MAX_TOTAL, 25000);
assert.equal(roundScore(0), 5000);
assert.equal(roundScore(-3), 5000, "jarak negatif dianggap 0");
const r2000 = roundScore(2000);
assert.ok(Math.abs(r2000 - Math.round(5000 * Math.exp(-1))) <= 1, `2000 km -> ${r2000}`);
let prev = Infinity;
for (const km of [0, 1, 10, 100, 500, 2000, 5000, 10000, 20000]) {
  const s = roundScore(km);
  assert.ok(Number.isInteger(s), `bukan bulat: ${km}`);
  assert.ok(s <= prev, `tidak menurun di ${km}`);
  assert.ok(s >= 0 && s <= MAX_ROUND_POINTS, `di luar rentang: ${km} -> ${s}`);
  prev = s;
}

const eiffel = placeById.get("eiffel")!;
const tepat = scoreGuess(eiffel, { lat: eiffel.lat, lng: eiffel.lng });
assert.equal(tepat.km, 0);
assert.equal(tepat.points, 5000);
const meleset = scoreGuess(eiffel, { lat: eiffel.lat + 1, lng: eiffel.lng });
assert.ok(meleset.km > 100 && meleset.km < 120, `1 derajat lintang ${meleset.km}`);
assert.ok(meleset.points < 5000 && meleset.points > 4000, `poin ${meleset.points}`);
assert.equal(meleset.points, roundScore(meleset.km));
// Jarak dihitung dari tebakan ke tempat, bukan sebaliknya (simetris).
const jkt = { lat: -6.2088, lng: 106.8456 };
const borobudur = placeById.get("borobudur")!;
assert.ok(Math.abs(haversineKm(jkt, borobudur) - scoreGuess(borobudur, jkt).km) < 1e-6);

assert.equal(totalPoints([]), 0);
assert.equal(totalPoints([{ lat: 0, lng: 0, km: 0, points: 5000 }, { lat: 0, lng: 0, km: 1, points: 4999 }]), 9999);

// ---------- pemilihan soal ----------
const base = [1, 2, 3, 4, 5];
const copy = shuffle(base);
assert.deepEqual(base, [1, 2, 3, 4, 5], "shuffle tidak boleh mengubah aslinya");
assert.deepEqual([...copy].sort(), base, "shuffle harus permutasi");

for (let i = 0; i < 30; i++) {
  for (const list of [BUNDLED.geoguesser, PRACTICE]) {
    const picked = placesFromSeed(i, list);
    assert.equal(new Set(picked.map((p) => p.id)).size, ROUNDS, "lima tempat berbeda dalam satu sesi");
    assert.ok(picked.every((p) => list.includes(p)));
  }
}
for (const p of PRACTICE) assert.ok(existsSync(`public/latihan/${p.id}.jpg`), `foto latihan ${p.id}`);

// ---------- format koordinat ----------
assert.equal(fmtCoord(0, 0), "0,0°U 0,0°T");
assert.equal(fmtCoord(-6.2088, 106.8456), "6,2°S 106,8°T");
assert.equal(fmtCoord(48.8584, -2.2945), "48,9°U 2,3°B");

// ---------- ronde (server tersegel & klien offline memakai GEOGUESSER yang sama) ----------
async function rounds() {
  const sp = GEOGUESSER.sealed!;
  assert.ok(sp.minStepMs === MIN_MS_PER_ROUND && MIN_MS_PER_ROUND >= 2000 && sp.maxMoves === ROUNDS);
  assert.ok(GEOGUESSER.mode === "max" && GEOGUESSER.dailyCap === 50 && sp.view === undefined, "tanpa view: foto lewat proxy");
  const seed = 555;
  const places = placesFromSeed(seed);
  const pins: [number, number][] = places.map((p, k) => [p.lat + k, p.lng]);
  let total = 0;
  for (let k = 0; k < ROUNDS; k++) {
    const r = (await sp.step(seed, "", pins.slice(0, k), pins[k]))!;
    const f = r.feedback as RoundF;
    assert.ok(isRoundF(f));
    assert.deepEqual([f.lat, f.lng, f.name, f.country], [places[k].lat, places[k].lng, places[k].name, places[k].country]);
    assert.equal(f.points, scoreGuess(places[k], { lat: pins[k][0], lng: pins[k][1] }).points);
    assert.equal(f.page, commonsPage(places[k].photo));
    assert.equal(!!r.done, k === ROUNDS - 1);
    total += f.points;
  }
  assert.equal(await sp.step(seed, "", pins, [0, 0]), null, "lebih dari 5 ronde ditolak");
  for (const bad of [null, [1], [91, 0], [0, 181], ["1", 0], [NaN, 0], { lat: 0, lng: 0 }, [1, 2, 3]]) {
    assert.equal(isPin(bad), false);
    assert.equal(await sp.step(seed, "", [], bad), null);
  }
  // Waktu habis tanpa pin: 0 poin, lokasi asli tetap dibuka, ronde lain tetap dihitung.
  const skip = (await sp.step(seed, "", [], NO_PIN))!.feedback as RoundF;
  assert.ok(isRoundF(skip));
  assert.deepEqual([skip.points, skip.name], [0, places[0].name]);
  assert.equal(await sp.step(seed, "", pins, NO_PIN), null, "lebih dari 5 ronde ditolak");
  const v = (data: unknown) => GEOGUESSER.verify(data, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.deepEqual(await v({ opt: "", moves: pins }), { score: total });
  assert.deepEqual(await v({ opt: "", moves: [NO_PIN, ...pins.slice(1)] }), { score: total - scoreGuess(places[0], { lat: pins[0][0], lng: pins[0][1] }).points });
  assert.deepEqual(await v({ opt: "", moves: Array(ROUNDS).fill(NO_PIN) }), { score: 0 });
  assert.equal(await v({ opt: "", moves: pins.slice(0, 4) }), null, "belum selesai");
  // Server: soal dari token (q), bukan soal latihan.
  const q = BUNDLED.geoguesser.slice(0, ROUNDS);
  assert.equal(((await sp.step(seed, "", [], [0, 0], q))!.feedback as RoundF).name, q[0].name);
  assert.deepEqual(await GEOGUESSER.verify({ moves: q.map((p) => [p.lat, p.lng]) }, { seed, issuedAt: 0, now: 1, ageMs: 1, q }), { score: MAX_TOTAL });
}

// Peta cadangan offline: tidak ada sisi poligon yang melintang dari ujung ke ujung peta.
void loadWorldLite().then((w) => {
  for (const s of [...w.shapes.values(), ...w.others].map(unwrapShape))
    for (const r of ringsOf(s)) {
      assert.deepEqual(r[0], r[r.length - 1], "ring tertutup");
      for (let k = 1; k < r.length; k++) assert.ok(Math.abs(r[k][0] - r[k - 1][0]) <= 180 || r[k][1] === -90, "lompatan bujur");
    }
});

console.log(`tempat GeoGuesser: ${PLACES.length} (${PLACES.filter((p) => p.country === "ID").length} Indonesia)`);
void rounds().then(() => console.log("semua tes GeoGuesser lulus"));

import assert from "node:assert/strict";
import { byCode } from "../lib/geo/countries";
import { haversineKm } from "../lib/geo/map";
import {
  MAX_ROUND_POINTS,
  MAX_TOTAL,
  PLACES,
  ROUNDS,
  commonsPage,
  fmtCoord,
  pickPlaces,
  placeById,
  roundScore,
  scoreGuess,
  shuffle,
  totalPoints,
} from "../lib/geoguesser";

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
  const picked = pickPlaces();
  assert.equal(picked.length, ROUNDS);
  assert.equal(new Set(picked.map((p) => p.id)).size, ROUNDS, "tempat ganda dalam satu sesi");
}
const avoid = PLACES.slice(0, 3).map((p) => p.id);
for (let i = 0; i < 30; i++) {
  const picked = pickPlaces(ROUNDS, avoid);
  assert.ok(picked.every((p) => !avoid.includes(p.id)), "tempat yang dihindari tetap terpilih");
}
assert.equal(pickPlaces(500).length, 500 > PLACES.length ? PLACES.length : 500);

// ---------- format koordinat ----------
assert.equal(fmtCoord(0, 0), "0,0°U 0,0°T");
assert.equal(fmtCoord(-6.2088, 106.8456), "6,2°S 106,8°T");
assert.equal(fmtCoord(48.8584, -2.2945), "48,9°U 2,3°B");

console.log(`tempat GeoGuesser: ${PLACES.length} (${PLACES.filter((p) => p.country === "ID").length} Indonesia)`);
console.log("semua tes GeoGuesser lulus");

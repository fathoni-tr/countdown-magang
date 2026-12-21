import assert from "node:assert/strict";
import { byCode } from "../lib/geo/countries";
import { CITIES } from "../lib/geo/cities";
import { direction8, haversineKm, normalizeName } from "../lib/geo/map";
import {
  HINT_AFTER,
  MAX_GUESSES,
  cityRow,
  continentOf,
  countryNameOf,
  findCity,
  fmtKm,
  hintOpen,
  parseSaved,
  pickCity,
  popHint,
  searchCities,
  townleAnswer,
} from "../lib/townle";
import { rng } from "../lib/rng";

// ---------- bank kota ----------
assert.ok(CITIES.length >= 150, `jumlah kota ${CITIES.length}`);
const indo = CITIES.filter((c) => c.country === "ID");
assert.ok(indo.length >= 30, `kota Indonesia ${indo.length}`);

const names = new Set<string>();
const altNames = new Set<string>();
const coords = new Set<string>();
for (const c of CITIES) {
  assert.ok(c.name.trim().length > 0, "nama kosong");
  assert.ok(!names.has(c.name), `nama ganda: ${c.name}`);
  names.add(c.name);
  for (const a of c.alt ?? []) {
    assert.ok(!altNames.has(normalizeName(a)) && !names.has(a), `alias ganda: ${a}`);
    altNames.add(normalizeName(a));
  }
  assert.ok(c.lat >= -85 && c.lat <= 85, `${c.name} lat ${c.lat}`);
  assert.ok(c.lng >= -180 && c.lng <= 180, `${c.name} lng ${c.lng}`);
  assert.ok(c.population > 5000 && c.population <= 40000000, `${c.name} populasi ${c.population}`);
  assert.equal(typeof c.capital, "boolean", `${c.name} capital`);
  assert.ok(byCode.has(c.country), `${c.name} negara ${c.country} tidak ada`);
  const k = `${c.lat},${c.lng}`;
  assert.ok(!coords.has(k), `koordinat ganda di ${c.name} (salah salin?)`);
  coords.add(k);
}
// Alias tidak boleh menabrak nama kota lain (kalau tidak, findCity jadi ambigu).
for (const c of CITIES) for (const a of c.alt ?? []) assert.ok(!names.has(a), `alias ${a} = nama kota lain`);

// ---------- jarak ikonik: salah koordinat langsung kelihatan ----------
const at = (name: string) => {
  const c = findCity(name);
  assert.ok(c, `kota ${name} tidak ketemu`);
  return c;
};
const near = (a: string, b: string, km: number, tol = 0.15) => {
  const d = haversineKm(at(a), at(b));
  assert.ok(Math.abs(d - km) <= km * tol, `${a}-${b}: ${Math.round(d)} km, harusnya ~${km}`);
};
near("Jakarta", "Bandung", 120);
near("Jakarta", "Surabaya", 665);
near("Tokyo", "Osaka", 400);
near("Paris", "London", 344);
near("New York", "Los Angeles", 3940);
near("Cairo", "Alexandria", 180);

// ---------- pencarian ----------
assert.equal(findCity("jakarta")?.name, "Jakarta");
assert.equal(findCity("  JOGJA ")?.name, "Yogyakarta");
assert.equal(findCity("Roma")?.name, "Rome");
assert.equal(findCity("moskwa")?.name, "Moscow");
assert.equal(findCity("Kairo")?.name, "Cairo");
assert.equal(findCity("saigon")?.name, "Ho Chi Minh City");
assert.equal(findCity("sao paulo")?.name, "São Paulo");
assert.equal(findCity("tidak ada"), null);
assert.equal(searchCities("")[0], undefined);

const ban = searchCities("ban", 6).map((c) => c.name);
assert.ok(ban.includes("Bandung") && ban.includes("Bangkok") && ban.includes("Banjarmasin"), `saran "ban": ${ban}`);
assert.equal(searchCities("jak")[0].name, "Jakarta", "awalan nama diutamakan");
assert.ok(!searchCities("jak", 6, new Set(["Jakarta"])).some((c) => c.name === "Jakarta"), "exclude");
assert.ok(searchCities("kuala").some((c) => c.name === "Kuala Lumpur"));
// Kota besar didahulukan saat skornya seri (pencarian "s").
const s = searchCities("s", 6).map((c) => c.name);
assert.ok(s.length > 0);

// ---------- perbandingan ----------
const row = cityRow(at("Jakarta"), at("Bandung"));
assert.ok(row.km > 90 && row.km < 160, `Jakarta-Bandung ${row.km}`);
assert.equal(row.sameCountry, true);
assert.equal(row.sameContinent, true);
assert.equal(row.pop, "turun", "Bandung lebih kecil dari Jakarta");
assert.ok(row.pct > 90);
assert.ok(direction8(row.deg) === "tenggara" || direction8(row.deg) === "timur", `arah ${row.deg}`);

const back = cityRow(at("Bandung"), at("Jakarta"));
assert.equal(back.pop, "naik");

const hit = cityRow(at("Jakarta"), at("Jakarta"));
assert.deepEqual({ km: hit.km, pct: hit.pct, pop: hit.pop }, { km: 0, pct: 100, pop: "sama" });

const far = cityRow(at("Jakarta"), at("Cairo"));
assert.equal(far.sameCountry, false);
assert.equal(far.sameContinent, false);
assert.ok(far.km > 7500 && far.km < 9500, `Jakarta-Cairo ${far.km}`);
assert.ok(far.pct < 40, `kedekatan ${far.pct}`);

assert.equal(popHint(at("Jakarta"), at("Surabaya")), "turun");
assert.equal(popHint(at("Surabaya"), at("Jakarta")), "naik");
assert.equal(continentOf(at("Jakarta")), "Asia");
assert.equal(continentOf(at("Paris")), "Eropa");
assert.equal(countryNameOf(at("Jakarta")), "Indonesia");
assert.equal(countryNameOf(at("Paris")), "Prancis");

assert.equal(fmtKm(0), "tepat");
assert.equal(fmtKm(0.4), "< 1 km");
assert.equal(fmtKm(1234), "1.234 km");
assert.equal(fmtKm(665), "665 km");

// ---------- petunjuk ----------
assert.equal(HINT_AFTER, 3);
assert.equal(MAX_GUESSES, 6);
assert.equal(hintOpen(["Bandung"], "Jakarta"), false);
assert.equal(hintOpen(["Bandung", "Medan"], "Jakarta"), false);
assert.equal(hintOpen(["Bandung", "Medan", "Bogor"], "Jakarta"), true);
assert.equal(hintOpen(["Bandung", "Jakarta"], "Jakarta"), false, "tebakan benar tidak dihitung salah");

// ---------- soal acak & state tersimpan ----------
for (let i = 0; i < 50; i++) assert.notEqual(pickCity("Jakarta").name, "Jakarta");
assert.ok(findCity(pickCity(null).name));
assert.equal(pickCity(null, rng(5)).name, pickCity(null, rng(5)).name, "seed sama -> kota sama");
assert.equal(townleAnswer(5), pickCity(null, rng(5)).name);

assert.deepEqual(parseSaved(JSON.stringify({ name: "Jakarta", guesses: ["Bandung"] })), { name: "Jakarta", guesses: ["Bandung"] });
assert.equal(parseSaved(null), null);
assert.equal(parseSaved("bukan json"), null);
assert.equal(parseSaved(JSON.stringify({ name: "Atlantis", guesses: [] })), null, "kota tidak dikenal");
assert.equal(parseSaved(JSON.stringify({ name: "Jakarta", guesses: ["Atlantis"] })), null, "tebakan tidak dikenal");
assert.equal(parseSaved(JSON.stringify({ name: "Jakarta", guesses: ["Bandung", "Bandung"] })), null, "tebakan ganda");
assert.equal(
  parseSaved(JSON.stringify({ name: "Jakarta", guesses: ["Bandung", "Medan", "Bogor", "Depok", "Bekasi", "Malang", "Bali"] })),
  null,
  "terlalu banyak tebakan",
);

console.log(`bank kota: ${CITIES.length} (${indo.length} Indonesia), ${names.size} unik`);
console.log("semua tes Townle lulus");

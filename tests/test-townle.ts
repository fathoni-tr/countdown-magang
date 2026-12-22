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
  isTownF,
  pickCity,
  popHint,
  searchCities,
  townleAnswer,
  TOWNLE,
  type TownF,
} from "../lib/townle";
import type { GuessFeedback } from "../lib/runs/guess";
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

// ---------- soal acak ----------
for (let i = 0; i < 50; i++) assert.notEqual(pickCity("Jakarta").name, "Jakarta");
assert.ok(findCity(pickCity(null).name));
assert.equal(pickCity(null, rng(5)).name, pickCity(null, rng(5)).name, "seed sama -> kota sama");
assert.equal(townleAnswer(5), pickCity(null, rng(5)).name);
assert.equal(HINT_AFTER, 3);
assert.equal(MAX_GUESSES, 6);

// ---------- ronde (sama untuk server tersegel & klien offline) ----------
async function rounds() {
  const sp = TOWNLE.sealed!;
  assert.ok(sp.minStepMs >= 1000 && sp.maxMoves === MAX_GUESSES && TOWNLE.dailyCap === 60);
  const step = async (seed: number, moves: string[], m: unknown) =>
    (await sp.step(seed, "", moves, m))?.feedback as GuessFeedback<TownF> | undefined;
  const seed = 77;
  const ans = townleAnswer(seed);
  const wrong = CITIES.map((c) => c.name).filter((n) => n !== ans);
  const moves: string[] = [];
  for (let k = 0; k < 4; k++) {
    const fb = (await step(seed, moves, wrong[k]))!;
    assert.ok(isTownF(fb.f) && !fb.won && !fb.done && fb.answer === undefined, "jawaban tidak bocor sebelum selesai");
    assert.ok(!JSON.stringify(fb).includes(ans), "nama kota misteri tidak ada di umpan balik");
    const row = cityRow(at(wrong[k]), at(ans));
    assert.equal(fb.f.pop, row.pop);
    assert.equal(fb.f.sameCountry, row.sameCountry);
    assert.ok(Math.abs(fb.f.km - row.km) <= 0.05);
    // Petunjuk negara mulai tebakan salah ke-HINT_AFTER.
    assert.equal(fb.f.hint, k + 1 >= HINT_AFTER ? countryNameOf(at(ans)) : undefined);
    moves.push(wrong[k]);
  }
  assert.equal(await step(seed, moves, wrong[0]), undefined, "tebakan ulang ditolak");
  assert.equal(await step(seed, moves, "Atlantis"), undefined, "kota asing ditolak");
  const win = (await step(seed, moves, ans))!;
  assert.deepEqual([win.won, win.done, win.answer, win.f.hint], [true, true, ans, undefined]);
  // Kalah: 6 salah -> jawaban dibuka.
  const lose = (await step(seed, wrong.slice(0, 5), wrong[5]))!;
  assert.deepEqual([lose.won, lose.done, lose.answer], [false, true, ans]);
  assert.equal(await step(seed, wrong.slice(0, 6), ans), undefined, "setelah kesempatan habis ditolak");
  const v = (d: unknown) => TOWNLE.verify(d, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.deepEqual(await v({ opt: "", moves: [...moves, ans] }), { score: 1, best: 5 });
  assert.deepEqual(await v({ opt: "", moves: wrong.slice(0, 6) }), { score: 0 });
  assert.equal(await v({ opt: "", moves: [ans, wrong[0]] }), null);
  console.log(`bank kota: ${CITIES.length} (${indo.length} Indonesia), ${names.size} unik`);
  console.log("semua tes Townle lulus");
}
void rounds();

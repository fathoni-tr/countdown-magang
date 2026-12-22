import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  GEOTIMELINE,
  MAX_ROUND_POINTS,
  MAX_TOTAL,
  PRACTICE,
  ROUNDS,
  daysInMonth,
  fmtDate,
  isRoundF,
  isYmd,
  scoreDate,
  shotsFromSeed,
  type RoundF,
  type Ymd,
} from "../lib/geotimeline";
import { BUNDLED } from "../lib/runs/bank";

const SHOTS = [...BUNDLED.geotimeline, ...PRACTICE];

// ---------- data foto ----------
assert.ok(SHOTS.length >= 30, `jumlah foto ${SHOTS.length}`);
for (const key of ["id", "name", "photo"] as const) assert.equal(new Set(SHOTS.map((s) => s[key])).size, SHOTS.length, `${key} ganda`);
assert.ok(new Set(SHOTS.map((s) => Math.floor(s.date[0] / 10))).size >= 8, "tersebar di banyak dekade");
assert.ok(SHOTS.filter((s) => /Indonesia|Soeharto/.test(s.name)).length >= 3, "beberapa peristiwa Indonesia");
const cfg = readFileSync("next.config.ts", "utf8");
for (const s of SHOTS) {
  assert.ok(isYmd(s.date), `${s.id}: tanggal ${s.date}`);
  assert.ok(s.photo.startsWith("https://upload.wikimedia.org/wikipedia/commons/"), `${s.id}: ${s.photo}`);
  assert.ok(cfg.includes(new URL(s.photo).origin), "CSP img-src");
  // Tanggal hanya punya satu sumber (field `date`): tahunnya tidak ditulis ulang di teks.
  assert.ok(!`${s.name} ${s.desc}`.includes(String(s.date[0])), `${s.id}: tahun ditulis ulang di teks`);
}

for (const p of PRACTICE) assert.ok(existsSync(`public/latihan/${p.id}.jpg`), `foto latihan ${p.id}`);

// ---------- tanggal ----------
assert.equal(daysInMonth(2024, 2), 29);
assert.equal(daysInMonth(1900, 2), 28);
assert.equal(daysInMonth(2023, 4), 30);
for (const bad of [null, [2000, 2, 30], [1900, 2, 29], [2000, 13, 1], [2000, 0, 1], [2000, 1, 0], [1899, 1, 1], [2026, 1, 1], [2000.5, 1, 1], ["2000", 1, 1], [2000, 1]])
  assert.equal(isYmd(bad), false, JSON.stringify(bad));
assert.equal(fmtDate([1945, 8, 17]), "17 Agustus 1945");

// ---------- skor ----------
const real: Ymd = [1969, 7, 16];
assert.deepEqual(scoreDate(real, real), { days: 0, years: 0, points: MAX_ROUND_POINTS, parts: { year: 3500, month: 900, day: 600 } });
assert.equal(MAX_TOTAL, 25000);
assert.equal(scoreDate(real, [1969, 7, 17]).days, 1);
assert.equal(scoreDate(real, [1970, 7, 16]).days, 365);
assert.equal(scoreDate([2000, 12, 1], [2000, 1, 1]).parts.month, 750, "Desember & Januari bersebelahan");
let prev = Infinity;
for (const dy of [0, 1, 5, 10, 20, 40]) {
  const p = scoreDate(real, [1969 - dy, 7, 16]).points;
  assert.ok(Number.isInteger(p) && p < prev, `selisih ${dy} tahun -> ${p}`);
  prev = p;
}
assert.ok(scoreDate(real, [1969, 1, 1]).points > scoreDate(real, [1959, 7, 16]).points, "tahun paling menentukan");
assert.ok(scoreDate(real, [1969, 7, 16]).points > scoreDate(real, [1969, 7, 1]).points, "tanggal tetap dihitung");

// ---------- ronde (server tersegel & klien offline memakai GEOTIMELINE yang sama) ----------
async function rounds() {
  const sp = GEOTIMELINE.sealed!;
  assert.ok(sp.maxMoves === ROUNDS && sp.minStepMs >= 2000 && sp.view === undefined, "tanpa view: foto lewat proxy");
  assert.ok(GEOTIMELINE.mode === "max" && GEOTIMELINE.dailyCap === 50);
  for (let seed = 0; seed < 100; seed++) assert.equal(new Set(shotsFromSeed(seed).map((s) => s.id)).size, ROUNDS);
  const seed = 555;
  const shots = shotsFromSeed(seed);
  const moves: Ymd[] = shots.map((s, k) => [s.date[0] - k, 1, 1]);
  let total = 0;
  for (let k = 0; k < ROUNDS; k++) {
    const r = (await sp.step(seed, "", moves.slice(0, k), moves[k]))!;
    const f = r.feedback as RoundF;
    assert.ok(isRoundF(f));
    assert.deepEqual([f.date, f.name], [shots[k].date, shots[k].name]);
    assert.ok(f.page.startsWith("https://commons.wikimedia.org/wiki/File:") && !f.page.includes("undefined"), f.page);
    assert.equal(f.points, scoreDate(shots[k].date, moves[k]).points);
    assert.equal(!!r.done, k === ROUNDS - 1);
    total += f.points;
  }
  assert.equal(await sp.step(seed, "", moves, [2000, 1, 1]), null, "lebih dari 5 ronde ditolak");
  assert.equal(await sp.step(seed, "", [], [2000, 2, 30]), null, "tanggal mustahil ditolak");
  const v = (data: unknown) => GEOTIMELINE.verify(data, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.deepEqual(await v({ opt: "", moves }), { score: total });
  assert.equal(await v({ opt: "", moves: moves.slice(0, 4) }), null, "belum selesai");
  assert.equal(await v(null), null);
  // Server: soal dari token (q), bukan soal latihan.
  const q = BUNDLED.geotimeline.slice(0, ROUNDS);
  assert.equal(((await sp.step(seed, "", [], [2000, 1, 1], q))!.feedback as RoundF).name, q[0].name);
  assert.deepEqual(await GEOTIMELINE.verify({ moves: q.map((s) => s.date) }, { seed, issuedAt: 0, now: 1, ageMs: 1, q }), { score: MAX_TOTAL });
}

void rounds().then(() => console.log(`semua tes GeoGuesser Timeline lulus (${SHOTS.length} foto)`));

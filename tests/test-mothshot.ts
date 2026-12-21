// Self-check Mothshot. Jalankan: npx tsx tests/test-mothshot.ts
import assert from "node:assert/strict";
import { FACTS, LEVELS, MAX_POINTS, ROUND, STEPS, altitude, fmt, judge, parseGuess, pickRound, shareText } from "../lib/mothshot";

// Bank soal
assert.ok(FACTS.length >= 60, `bank soal >= 60 (sekarang ${FACTS.length})`);
assert.equal(new Set(FACTS.map((f) => f.q)).size, FACTS.length, "soal tidak dobel");
for (const f of FACTS) {
  assert.ok(f.a > 0 && Number.isFinite(f.a), f.q);
  assert.ok(f.q.endsWith("?") && f.unit && f.note && f.cat, f.q);
  assert.ok(/^[A-Z-]+$/.test(f.cat), `kategori huruf besar: ${f.cat}`);
}
assert.ok(new Set(FACTS.map((f) => f.cat)).size >= ROUND, "kategori cukup beragam");

// parseGuess: format Indonesia
assert.equal(parseGuess("17.504"), 17504);
assert.equal(parseGuess("1.904.569"), 1904569);
assert.equal(parseGuess("661,5"), 661.5);
assert.equal(parseGuess("1.234,5"), 1234.5);
assert.equal(parseGuess("149.6"), 149.6);
assert.equal(parseGuess(" 8 000 "), 8000);
assert.equal(parseGuess("132"), 132);
// akhiran
assert.equal(parseGuess("2,5rb"), 2500);
assert.equal(parseGuess("2.5k"), 2500);
assert.equal(parseGuess("2,5 K"), 2500);
assert.equal(parseGuess("12ribu"), 12000);
assert.equal(parseGuess("3jt"), 3_000_000);
assert.equal(parseGuess("1,5 juta"), 1_500_000);
assert.equal(parseGuess("1,2M"), 1_200_000_000);
assert.equal(parseGuess("4 miliar"), 4e9);
assert.equal(parseGuess("2T"), 2e12);
assert.equal(parseGuess("1.500rb"), 1_500_000);
// notasi e
assert.equal(parseGuess("1,2e6"), 1_200_000);
assert.equal(parseGuess("1.2e6"), 1_200_000);
assert.equal(parseGuess("3E-2"), 0.03);
assert.equal(parseGuess("5e2k"), 500_000);
// tidak valid
assert.equal(parseGuess("0"), null);
assert.equal(parseGuess("0rb"), null);
assert.equal(parseGuess("-5"), null);
assert.equal(parseGuess("abc"), null);
assert.equal(parseGuess(""), null);
assert.equal(parseGuess("rb"), null);
assert.equal(parseGuess("5m"), null, "m kecil ambigu");
assert.equal(parseGuess("1e"), null);
assert.equal(parseGuess("1e9999"), null);
assert.equal(parseGuess("2,5,5"), null);

// Ketinggian
assert.equal(LEVELS.length, 9);
assert.equal(STEPS.length, LEVELS.length - 1);
assert.equal(altitude(1), 8);
assert.equal(altitude(1.03), 8);
assert.equal(altitude(2), 4, "tepat 2x -> Awan");
assert.equal(altitude(10), 1, "tepat 10x -> Atap");
assert.equal(altitude(100), 0);
assert.equal(altitude(1e6), 0);
for (let k = 1; k < STEPS.length; k++) assert.ok(Math.abs(altitude(STEPS[k - 1]) - k) < 1e-9, `batas tingkat ${k}`);
let prev = 9;
for (let r = 1; r < 200; r *= 1.01) {
  const a = altitude(r);
  assert.ok(a <= prev + 1e-9 && a >= 0 && a <= 8, `monoton di rasio ${r}`);
  prev = a;
}

// judge
const exact = judge(132, 132);
assert.equal(exact.level, 8);
assert.equal(exact.points, MAX_POINTS);
assert.equal(exact.acc, 100);
assert.equal(exact.dir, "exact");
assert.equal(judge(100, 132).dir, "up");
assert.equal(judge(200, 132).dir, "down");
assert.deepEqual(judge(66, 132), { ...judge(264, 132), dir: "up" }, "simetris");
assert.equal(judge(66, 132).acc, 50);
assert.equal(judge(66, 132).level, 4); // 2x -> Awan
assert.equal(judge(1, 132).level, 0);
assert.equal(judge(1, 132).points, 0);
assert.equal(judge(129, 132).level, 8); // 2,3% -> Bulan
assert.equal(judge(125, 132).level, 7); // 5,6% -> Orbit
for (const g of [1, 13, 70, 120, 131, 132, 500, 1e5]) {
  const s = judge(g, 132);
  assert.ok(Number.isInteger(s.points) && s.points >= 0 && s.points <= MAX_POINTS, `poin ${g}`);
  assert.equal(s.level, Math.floor(s.alt + 1e-9));
}

// pickRound
const all = FACTS.map((_, i) => i);
const r = pickRound([]);
assert.equal(r.length, ROUND);
assert.equal(new Set(r).size, ROUND, "soal tidak dobel dalam satu ronde");
assert.equal(new Set(r.map((i) => FACTS[i].cat)).size, ROUND, "kategori beragam");
assert.deepEqual(pickRound(all.slice(1), 1), [0], "utamakan yang belum keluar");
const re = pickRound(all);
assert.equal(new Set(re).size, ROUND, "semua sudah keluar -> tetap 5 soal berbeda");
assert.ok(pickRound([], ROUND, () => 0.999999).every((i) => i >= 0 && i < FACTS.length));
for (let t = 0; t < 200; t++) {
  const x = pickRound(all.slice(0, FACTS.length - 3));
  assert.equal(new Set(x).size, ROUND);
  assert.ok(x.filter((i) => i >= FACTS.length - 3).length === 3, "tiga soal sisa ikut keluar");
}

// fmt & share
assert.equal(fmt(1904569), "1.904.569");
assert.equal(fmt(661.5), "661,5");
assert.equal(fmt(2e20), "2,00e20");
const txt = shareText([judge(132, 132), judge(66, 132)], 300);
assert.ok(txt.startsWith("Mothshot · 300/400 poin"), txt);
assert.ok(txt.includes("1. ▮▮▮▮▮▮▮▮▮ Bulan · 100%") && txt.includes("2. ▮▮▮▮▮▯▯▯▯ Awan · 50%"), txt);

console.log("test-mothshot OK", FACTS.length, "soal");

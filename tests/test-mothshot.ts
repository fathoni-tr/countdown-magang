// Self-check Mothshot. Jalankan: npx tsx tests/test-mothshot.ts
import assert from "node:assert/strict";
import { BANDS, FACTS, judge, parseGuess, pickFact, roundPoints } from "../lib/mothshot";

assert.ok(FACTS.length >= 60, `bank soal >= 60 (sekarang ${FACTS.length})`);
assert.equal(new Set(FACTS.map((f) => f.q)).size, FACTS.length, "soal tidak dobel");
for (const f of FACTS) {
  assert.ok(f.a > 0 && Number.isFinite(f.a), f.q);
  assert.ok(f.q.endsWith("?") && f.unit && f.note, f.q);
}

assert.equal(parseGuess("17.504"), 17504);
assert.equal(parseGuess("1.904.569"), 1904569);
assert.equal(parseGuess("661,5"), 661.5);
assert.equal(parseGuess("1.234,5"), 1234.5);
assert.equal(parseGuess("149.6"), 149.6);
assert.equal(parseGuess(" 8 000 "), 8000);
assert.equal(parseGuess("132"), 132);
assert.equal(parseGuess("0"), null);
assert.equal(parseGuess("-5"), null);
assert.equal(parseGuess("abc"), null);
assert.equal(parseGuess(""), null);

assert.equal(judge(132, 132).dir, "hit");
assert.equal(judge(126, 132).band, "hit"); // 4,5%
assert.equal(judge(100, 132).dir, "up");
assert.equal(judge(200, 132).dir, "down");
assert.equal(judge(120, 132).band, "hot");
assert.equal(judge(100, 132).band, "warm");
assert.equal(judge(70, 132).band, "cool");
assert.equal(judge(1, 132).band, "cold");
assert.equal(judge(300, 132).band, "frozen");
assert.equal(judge(132, 132).close, 1);
assert.equal(judge(132 * 20, 132).close, 0);
assert.ok(Math.abs(judge(66, 132).close - judge(264, 132).close) < 1e-9, "simetris");
assert.equal(BANDS.at(-1)!.max, Infinity);

assert.equal(roundPoints(true, 1, 1), 100);
assert.equal(roundPoints(true, 6, 1), 25);
assert.equal(roundPoints(false, 6, 0), 0);
assert.equal(roundPoints(false, 6, 1), 20);

const all = FACTS.map((_, i) => i);
assert.equal(pickFact(all.slice(1)), 0, "sisa satu soal");
assert.ok(all.includes(pickFact(all)), "semua sudah -> ulang");
console.log("test-mothshot OK", FACTS.length, "soal");

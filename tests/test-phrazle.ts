// Self-check data & logika Phrazle. Jalankan: npx tsx tests/test-phrazle.ts
import assert from "node:assert/strict";
import { PHRASES, isSolved, lettersOf, lettersOnly, pickHintLetter, pickHintPos, scorePhrase, wordLengths, wrongOf } from "../lib/phrazle";

assert.ok(PHRASES.length >= 60, "minimal 60 frasa");
const seen = new Set<string>();
for (const { text, hint } of PHRASES) {
  assert.match(text, /^[A-Z]+( [A-Z]+)*$/, `"${text}" harus huruf kapital & spasi tunggal`);
  const n = text.split(" ").length;
  assert.ok(n >= 3 && n <= 6, `"${text}" harus 3-6 kata (${n})`);
  assert.ok(hint.trim(), `"${text}" tanpa petunjuk`);
  assert.ok(!seen.has(text), `"${text}" ganda`);
  seen.add(text);
}

assert.deepEqual(lettersOf("ADA GULA").sort(), ["A", "D", "G", "L", "U"]);
assert.deepEqual(wrongOf("ADA", ["A", "Z", "Q"]), ["Z", "Q"]);
assert.ok(!isSolved("ADA", ["A"]));
assert.ok(isSolved("ADA", ["D", "A"]));
assert.equal(pickHintLetter("ADA", ["A", "D"]), null);
assert.equal(pickHintLetter("ADA", ["A"]), "D");

// Mode baris (gaya Wordle): huruf tanpa spasi, dinilai terhadap seluruh frasa.
assert.equal(lettersOnly("ADA GULA"), "ADAGULA");
assert.deepEqual(wordLengths("ADA GULA ADA SEMUT"), [3, 4, 3, 5]);
assert.deepEqual(scorePhrase("ADAGULA", "ADA GULA"), Array(7).fill("hit"));
assert.deepEqual(scorePhrase("GULAADA", "ADA GULA"), ["near", "near", "near", "near", "near", "near", "hit"]);
assert.deepEqual(scorePhrase("ZZZZZZZ", "ADA GULA"), Array(7).fill("miss"));
assert.equal(pickHintPos("ADA", ["ADA"], []), null);
assert.equal(pickHintPos("ADA", ["ADZ"], [0]), 2);

console.log(`test-phrazle OK (${PHRASES.length} frasa)`);

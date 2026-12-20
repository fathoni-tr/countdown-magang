// Self-check Combinations. Jalankan: npx tsx tests/test-combinations.ts
import assert from "node:assert/strict";
import { canMake, makeRound, maxScore, scoreWord, solutions } from "../lib/combinations";
import { ANSWERS } from "../lib/words";

assert.equal(scoreWord("abcd"), 1);
assert.equal(scoreWord("abcde"), 2);
assert.equal(scoreWord("abcdef"), 9);
assert.ok(canMake("kata", [..."takaxy"]));
assert.ok(!canMake("kata", [..."takxyz"])); // hanya satu a
for (let n = 0; n < 40; n++) {
  const r = makeRound();
  assert.equal(r.tiles.length, 6);
  assert.ok(ANSWERS[6].includes(r.base));
  assert.deepEqual([...r.tiles].sort(), [...r.base].sort());
  assert.ok(r.words.includes(r.base), "kata 6 huruf ada");
  assert.ok(r.words.length >= 6);
  assert.deepEqual(solutions(r.tiles), r.words);
  assert.ok(maxScore(r.words) >= scoreWord(r.base));
}
console.log("test-combinations OK");

// Self-check Waffle. Jalankan: npx tsx tests/test-waffle.ts
import assert from "node:assert/strict";
import { isHole, isSolved, isValid, makePuzzle, makeSolution, marks, MAX_SCRAMBLE, MAX_SWAPS, playable } from "../lib/waffle";

for (let i = 0; i < 50; i++) {
  const sol = makeSolution();
  assert.ok(isValid(sol));
  assert.equal(playable(sol).length, 21);
  const { solution, grid } = makePuzzle();
  assert.ok(isValid(solution));
  assert.ok(!isSolved(grid, solution));
  assert.deepEqual([...grid].sort(), [...solution].sort(), "huruf sama");
  grid.forEach((ch, k) => assert.equal(isHole(k), ch === ""));
}
// Acakan dibuat dari <=10 swap, jadi selalu bisa dibalik dalam <=15.
for (let i = 0; i < 200; i++) assert.ok(makePuzzle().swaps <= MAX_SCRAMBLE && MAX_SCRAMBLE <= MAX_SWAPS);
const s = makeSolution();
assert.ok(marks(s, s).every((m) => m === null || m === "hit"));
console.log("test-waffle OK");


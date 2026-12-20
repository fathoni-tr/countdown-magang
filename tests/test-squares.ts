// Self-check Squares. Jalankan: npx tsx tests/test-squares.ts
import assert from "node:assert/strict";
import { CELLS, isAdjacent, makeBoard, neighbors, solve, validPath } from "../lib/squares";
import { WORDS } from "../lib/words";

assert.equal(neighbors(0).length, 3);
assert.equal(neighbors(5).length, 8);
assert.ok(isAdjacent(0, 5) && !isAdjacent(0, 2));
assert.ok(validPath([0, 1, 6]) && !validPath([0, 1, 0]) && !validPath([0, 2]));

// Grid tetap: baris pertama k-a-t-a membentuk 'kata'; sel dipakai sekali saja ('atas' tak bisa dari 1 's').
const g = "katazzzzzzzzzzzz".split("");
assert.ok(solve(g).includes("kata"));
assert.ok(!solve("kazazzzzzzzzzzzz".split("")).includes("kata"));
for (let n = 0; n < 40; n++) {
  const b = makeBoard();
  assert.equal(b.grid.length, CELLS);
  assert.ok(b.words.length >= 8, "total >= 8");
  const dict = new Set([...WORDS[4], ...WORDS[5], ...WORDS[6]]);
  for (const w of b.words) assert.ok(dict.has(w) && w.length >= 4 && w.length <= 6);
  assert.deepEqual(solve(b.grid), b.words);
}
console.log("test-squares OK");


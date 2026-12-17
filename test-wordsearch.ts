import assert from "node:assert/strict";
import { LEVELS, SIZE, lineCells, makeBoard, matchWord, occurrences, type Difficulty } from "./lib/wordsearch";

// Garis lurus.
assert.deepEqual(lineCells(0, 3), [0, 1, 2, 3]);
assert.deepEqual(lineCells(3, 0), [3, 2, 1, 0]);
assert.deepEqual(lineCells(0, 22), [0, 11, 22]);
assert.deepEqual(lineCells(20, 2), [20, 11, 2]);
assert.deepEqual(lineCells(5, 5), [5]);
assert.equal(lineCells(0, 12), null);

for (const diff of Object.keys(LEVELS) as Difficulty[]) {
  const lv = LEVELS[diff];
  const t0 = Date.now();
  for (let i = 0; i < 200; i++) {
    const b = makeBoard(diff);
    assert.equal(b.grid.length, SIZE * SIZE);
    assert.ok(b.grid.every((ch) => /^[a-z]$/.test(ch)), "grid harus penuh huruf");
    assert.equal(b.words.length, lv.count, `${diff}: jumlah kata`);
    for (const w of b.words) {
      assert.equal(w.cells.map((c) => b.grid[c]).join(""), w.word, `${diff}: ${w.word} salah letak`);
      const line = lineCells(w.cells[0], w.cells[w.cells.length - 1]);
      assert.deepEqual(line, w.cells, `${diff}: ${w.word} tidak lurus`);
      // Arah sesuai tingkat.
      const dr = Math.sign(Math.floor(w.cells[1] / SIZE) - Math.floor(w.cells[0] / SIZE));
      const dc = Math.sign((w.cells[1] % SIZE) - (w.cells[0] % SIZE));
      assert.ok(lv.dirs.some(([r, c]) => r === dr && c === dc), `${diff}: arah ${dr},${dc} tidak boleh`);
      assert.equal(matchWord(b, w.cells), w.word);
      assert.equal(matchWord(b, [...w.cells].reverse()), w.word, "pilihan terbalik juga cocok");
      assert.equal(matchWord(b, w.cells, [w.word]), null, "kata yang sudah ketemu tidak dihitung lagi");
      assert.ok(occurrences(b.grid, w.word) >= 1);
    }
  }
  console.log(`${diff}: ok (${Date.now() - t0}ms / 200 papan)`);
}
console.log("semua tes Word Search lulus");

// Self-check data & logika Connect. Jalankan: npx tsx tests/test-connect.ts
import assert from "node:assert/strict";
import { COLORS, PUZZLES, allWords, judge, pickPuzzle, shuffle } from "../lib/connect";

assert.ok(PUZZLES.length >= 25, "minimal 25 teka-teki");
PUZZLES.forEach((p, i) => {
  assert.equal(p.length, 4, `puzzle ${i}: 4 grup`);
  assert.deepEqual(p.map((g) => g.color), COLORS, `puzzle ${i}: urutan warna`);
  for (const g of p) {
    assert.ok(g.title.trim(), `puzzle ${i}: judul kosong`);
    assert.equal(g.words.length, 4, `puzzle ${i} ${g.title}: 4 kata`);
    for (const w of g.words) {
      assert.match(w, /^[A-Z]+$/, `puzzle ${i}: kata "${w}" harus huruf kapital`);
      assert.ok(w.length <= 11, `puzzle ${i}: "${w}" terlalu panjang untuk ubin`);
    }
  }
  const all = allWords(p);
  assert.equal(all.length, 16, `puzzle ${i}: 16 kata`);
  assert.equal(new Set(all).size, 16, `puzzle ${i}: ada kata ganda`);
});

// judge
const p = PUZZLES[0];
assert.equal(judge(p, p[0].words, []).kind, "correct");
assert.equal(judge(p, [...p[0].words.slice(0, 3), p[1].words[0]], []).kind, "oneaway");
assert.equal(judge(p, [...p[0].words.slice(0, 2), ...p[1].words.slice(0, 2)], []).kind, "wrong");
assert.equal(judge(p, p[0].words, ["kuning"]).kind, "wrong", "grup terpecahkan diabaikan");

// shuffle: permutasi, tidak mengubah asal
const src = [1, 2, 3, 4, 5, 6];
assert.deepEqual([...shuffle(src)].sort(), src);
assert.deepEqual(src, [1, 2, 3, 4, 5, 6]);

// pickPuzzle: tak mengulang sampai habis, lalu putaran baru
let used: number[] = [];
const seen = new Set<number>();
for (let i = 0; i < PUZZLES.length; i++) {
  const r = pickPuzzle(used);
  assert.ok(!seen.has(r.index), "tidak boleh berulang");
  seen.add(r.index);
  used = r.used;
}
assert.equal(seen.size, PUZZLES.length);
assert.deepEqual(pickPuzzle(used).used.length, 1, "putaran baru");
assert.equal(pickPuzzle([99, -1]).used.length, 1, "indeks tak valid dibuang");

console.log(`test-connect OK (${PUZZLES.length} puzzle)`);

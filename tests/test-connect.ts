// Self-check data & logika Connect. Jalankan: npx tsx tests/test-connect.ts
import assert from "node:assert/strict";
import { COLORS, HINT, MAX_MISTAKES, PRACTICE, allWords, connectReplay, connectStep, decodeUsed, encodeUsed, judge, pickPuzzle, shuffle } from "../lib/connect";
import { BUNDLED } from "../lib/runs/bank";

const PUZZLES = BUNDLED.connect;

assert.ok(PUZZLES.length >= 20, "bank server minimal 20 teka-teki");
assert.ok(PRACTICE.length >= 3, "bank latihan minimal 3 teka-teki");
const sets = new Set<string>();
[...PUZZLES, ...PRACTICE].forEach((p, i) => {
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
  const k = [...all].sort().join(" ");
  assert.ok(!sets.has(k), `puzzle ${i}: ganda (bank latihan & server tidak boleh beririsan)`);
  sets.add(k);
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
  const r = pickPuzzle(used, PUZZLES.length);
  assert.ok(!seen.has(r.index), "tidak boleh berulang");
  seen.add(r.index);
  used = r.used;
}
assert.equal(seen.size, PUZZLES.length);
assert.deepEqual(pickPuzzle(used, PUZZLES.length).used.length, 1, "putaran baru");
assert.equal(pickPuzzle([99, -1], PUZZLES.length).used.length, 1, "indeks tak valid dibuang");

// Daftar terpakai <-> pilihan ronde (?o=).
assert.equal(encodeUsed([]), "");
assert.equal(encodeUsed([0, 1, 2, 3, 5]), "f2");
assert.deepEqual(decodeUsed("f2"), [0, 1, 2, 3, 5]);
assert.deepEqual(decodeUsed(encodeUsed([20, 3, 7])), [3, 7, 20]);
assert.equal(encodeUsed([4, 999, 128, -1, 1.5]), "01", "indeks aneh dibuang");
assert.deepEqual(decodeUsed(encodeUsed([64, 127])), [64, 127], "bank boleh tumbuh sampai 128 soal");

// Langkah ronde (dipakai server & klien offline).
const wrong = [...p[0].words.slice(0, 3), p[1].words[0]];
assert.deepEqual(connectStep(p, [], wrong), { k: "oneaway", done: false }, "salah: tanpa jawaban");
assert.deepEqual(connectStep(p, [], HINT), { k: "hint", color: "kuning", title: p[0].title });
assert.deepEqual(connectStep(p, [HINT], HINT), { k: "hint", color: "hijau", title: p[1].title }, "petunjuk berikutnya");
assert.deepEqual(connectStep(p, [], p[2].words), { k: "correct", color: "biru", title: p[2].title, words: p[2].words, done: false });
assert.equal(connectStep(p, [wrong], [...wrong].reverse()), null, "tebakan sama tidak dihitung dua kali");
assert.equal(connectStep(p, [p[0].words], [p[0].words[0], ...p[1].words.slice(0, 3)]), null, "ubin grup terpecahkan");
assert.equal(connectStep(p, [], ["A", "B", "C", "D"]), null, "kata asing");
assert.equal(connectStep(p, [], [p[0].words[0], ...p[0].words.slice(0, 3)]), null, "kata kembar");
assert.equal(connectStep(p, [], "x"), null);
const win = p.map((g) => g.words);
assert.deepEqual(connectStep(p, win.slice(0, 3), win[3]), { k: "correct", color: "ungu", title: p[3].title, words: p[3].words, done: true });
assert.equal(connectStep(p, win, HINT), null, "langkah setelah menang");
const loses = p[1].words.map((w) => [...p[0].words.slice(0, 3), w]);
assert.deepEqual(connectStep(p, loses.slice(0, MAX_MISTAKES - 1), loses[MAX_MISTAKES - 1]), { k: "oneaway", done: true, answer: p }, "kalah: semua grup ikut");
assert.deepEqual(connectReplay(p, [wrong, HINT, ...win]), { solved: [...COLORS], mistakes: 1, hints: ["kuning"], tried: [wrong, ...win].map((m) => [...m].sort().join(" ")), done: true });
assert.equal(connectReplay(p, [...win, wrong]), null);

console.log(`test-connect OK (${PUZZLES.length} puzzle server, ${PRACTICE.length} latihan)`);

import assert from "node:assert/strict";
import { byCode } from "../lib/geo/countries";
import { MAX_GUESSES, TILES, isOver, isWon, newFlagle, parseFlagle, revealed, shuffle, type FlagleState } from "../lib/flagle";

const mulberry32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

assert.equal(MAX_GUESSES, 6);
assert.equal(TILES, 6);

// Acak tetap permutasi yang sah.
const acak = shuffle([0, 1, 2, 3, 4, 5], mulberry32(3));
assert.deepEqual([...acak].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5]);

// Soal baru: bukan negara sebelumnya, 6 ubin, belum ada tebakan.
for (let i = 0; i < 100; i++) {
  const s = newFlagle("ID", mulberry32(i + 1));
  assert.notEqual(s.code, "ID");
  assert.ok(byCode.has(s.code));
  assert.deepEqual([...s.order].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(s.guesses, []);
  assert.equal(revealed(s).size, 0);
  assert.equal(isOver(s), false);
}

// Ubin terbuka bertambah satu tiap tebakan salah, sesuai urutan `order`.
const s: FlagleState = { code: "JP", order: [3, 1, 5, 0, 2, 4], guesses: [] };
assert.deepEqual([...revealed(s)], []);
const satu = { ...s, guesses: ["ID"] };
assert.deepEqual([...revealed(satu)], [3]);
const dua = { ...s, guesses: ["ID", "FR"] };
assert.deepEqual([...revealed(dua)], [3, 1]);
assert.equal(isWon(dua), false);
assert.equal(isOver(dua), false);

// Menang: semua ubin terbuka walau baru satu tebakan.
const menang = { ...s, guesses: ["JP"] };
assert.equal(isWon(menang), true);
assert.equal(isOver(menang), true);
assert.equal(revealed(menang).size, TILES);

// Kalah: 6 tebakan salah -> permainan berakhir dan semua ubin terbuka.
const salah = { ...s, guesses: ["ID", "FR", "DE", "BR", "EG", "AU"] };
assert.equal(isWon(salah), false);
assert.equal(isOver(salah), true);
assert.equal(revealed(salah).size, TILES);
assert.equal(isOver({ ...s, guesses: salah.guesses.slice(0, 5) }), false);

// Simpan -> pulihkan (round-trip).
const round = parseFlagle(JSON.stringify(dua));
assert.deepEqual(round, dua);
assert.deepEqual(parseFlagle(JSON.stringify({ ...s, guesses: [] })), { ...s, guesses: [] });

// State rusak ditolak.
assert.equal(parseFlagle(null), null);
assert.equal(parseFlagle(""), null);
assert.equal(parseFlagle("bukan json"), null);
assert.equal(parseFlagle("{}"), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, code: "ZZ" })), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, order: [0, 1, 2, 3, 4] })), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, order: [0, 1, 2, 3, 4, 6] })), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, order: [0, 1, 1, 3, 4, 5] })), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, guesses: ["ID", "ID"] })), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, guesses: ["ZZ"] })), null);
assert.equal(parseFlagle(JSON.stringify({ ...s, guesses: ["ID", "FR", "DE", "BR", "EG", "AU", "JP"] })), null);

console.log("semua tes Flagle lulus");

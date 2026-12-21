import assert from "node:assert/strict";
import { closeOpen, deal, FACE_COUNT, flip, isMismatch, isWon, SIZES, sizeOf, type MemState } from "../lib/memory";

/* ---------- Pembagian ---------- */

for (const size of SIZES) {
  const s = deal(size);
  assert.equal(s.cards.length, size.cols * size.rows, size.id);
  const counts = new Map<number, number>();
  for (const c of s.cards) counts.set(c.face, (counts.get(c.face) ?? 0) + 1);
  assert.ok([...counts.values()].every((n) => n === 2), `${size.id}: tiap gambar tepat dua`);
  assert.ok([...counts.keys()].every((f) => f >= 0 && f < FACE_COUNT));
  assert.ok(s.cards.every((c) => !c.matched) && s.moves === 0);
}
assert.ok(SIZES.every((z) => (z.cols * z.rows) / 2 <= FACE_COUNT), "gambar cukup untuk ukuran terbesar");
assert.equal(sizeOf("6x4").cols, 6);
assert.equal(sizeOf("ngawur").id, "4x4", "bawaan 4x4");

/* ---------- Membalik ---------- */

const fixed: MemState = {
  cards: [0, 1, 0, 1].map((face) => ({ face, matched: false })),
  open: [],
  moves: 0,
};

let s = flip(fixed, 0);
assert.deepEqual(s.open, [0]);
assert.equal(s.moves, 0, "satu kartu belum satu langkah");
assert.equal(flip(s, 0), s, "kartu terbuka diabaikan");

s = flip(s, 1); // salah
assert.ok(isMismatch(s));
assert.equal(s.moves, 1);
assert.deepEqual(s.open, [0, 1]);

// Ketuk kartu ketiga saat pasangan salah masih terbuka: tutup dulu, buka yang baru.
s = flip(s, 2);
assert.deepEqual(s.open, [2]);
s = flip(s, 0); // cocok
assert.deepEqual(s.open, []);
assert.ok(s.cards[0].matched && s.cards[2].matched);
assert.equal(s.moves, 2);
assert.equal(flip(s, 0), s, "kartu cocok tidak bisa dibuka lagi");
assert.ok(!isWon(s));

s = flip(flip(s, 1), 3);
assert.ok(isWon(s));
assert.equal(s.moves, 3);
assert.equal(closeOpen(s), s);

/* ---------- Main sampai habis dengan ingatan sempurna ---------- */

for (const size of SIZES) {
  let g = deal(size);
  const pairs = g.cards.length / 2;
  const seen = new Map<number, number>();
  for (let i = 0; i < g.cards.length; i++) {
    if (g.cards[i].matched) continue;
    const f = g.cards[i].face;
    if (seen.has(f)) {
      g = flip(flip(g, seen.get(f)!), i);
    } else {
      seen.set(f, i);
    }
  }
  assert.ok(isWon(g), size.id);
  assert.equal(g.moves, pairs, `${size.id}: tepat ${pairs} langkah kalau ingat semua`);
}

console.log("memory ok");

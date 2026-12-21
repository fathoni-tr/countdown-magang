import assert from "node:assert/strict";
import {
  applyPenalty,
  bestMove,
  clearBonus,
  click,
  COLORS,
  EMPTY,
  generate,
  hasMoves,
  isCleared,
  removable,
  scan,
  SIZES,
  sizeOf,
  tileCount,
  type Board,
} from "../lib/colortiles";

// Papan dari gambar teks: "." kosong, angka = warna.
function parse(rows: string[]): Board {
  return { w: rows[0].length, h: rows.length, cells: rows.join("").split("").map((ch) => (ch === "." ? EMPTY : Number(ch))) };
}
const at = (b: Board, x: number, y: number) => y * b.w + x;

/* ---------- Pembuatan papan ---------- */

let seed = 7;
const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
for (const s of SIZES) {
  for (let t = 0; t < 20; t++) {
    const b = generate(s.w, s.h, rng);
    assert.equal(b.cells.length, s.w * s.h);
    const tiles = b.cells.filter((c) => c !== EMPTY);
    assert.equal(tiles.length, tileCount(s.w, s.h), `${s.id}: ~2/3 terisi`);
    const n = Array(COLORS).fill(0);
    for (const c of tiles) n[c]++;
    assert.ok(n.every((k) => k % 2 === 0 && k > 0), `${s.id}: tiap warna genap: ${n}`);
    assert.ok(hasMoves(b), "papan baru selalu punya langkah");
  }
}
assert.equal(tileCount(23, 15), 230);
assert.equal(tileCount(15, 11), 110);
assert.equal(sizeOf("ringkas").w, 15);
assert.equal(sizeOf("ngawur").id, "besar");

/* ---------- Aturan penghapusan ---------- */

// Klik tengah (2,2): atas=1, bawah=1, kiri=2, kanan=3 -> dua petak warna 1 hilang.
let b = parse([
  "..1..",
  ".....",
  "2...3",
  ".....",
  "..1..",
]);
const mid = at(b, 2, 2);
assert.equal(scan(b, mid).length, 4);
let r = click(b, mid);
assert.equal(r.kind, "hit");
if (r.kind !== "hit") throw 0;
assert.deepEqual([...r.removed].sort((a, c) => a - c), [at(b, 2, 0), at(b, 2, 4)]);
assert.equal(r.points, 2);
assert.equal(r.board.cells[at(b, 0, 2)], 2, "warna tunggal tetap");
assert.equal(b.cells[at(b, 2, 0)], 1, "papan lama tidak diubah");

// Hanya petak TERDEKAT yang dihitung: petak 1 di belakang petak 4 tidak terlihat.
b = parse([
  "..1..",
  "..4..",
  "1....",
  ".....",
  ".....",
]);
assert.deepEqual(removable(b, at(b, 2, 2)), [], "terhalang");
r = click(b, at(b, 2, 2));
assert.equal(r.kind, "miss", "klik tanpa hapus = salah");

// Empat warna sama: keempatnya hilang (4 poin). 2+2: dua pasangan sekaligus.
b = parse([".5.", "5.5", ".5."]);
r = click(b, at(b, 1, 1));
assert.ok(r.kind === "hit" && r.points === 4 && isCleared(r.board));
b = parse([".6.", "7.7", ".6."]);
r = click(b, at(b, 1, 1));
assert.ok(r.kind === "hit" && r.points === 4);
// 3 sama + 1 lain: tiga hilang.
b = parse([".8.", "8.8", ".9."]);
r = click(b, at(b, 1, 1));
assert.ok(r.kind === "hit" && r.points === 3 && r.board.cells[at(b, 1, 2)] === 9);

// Mengklik petak berwarna diabaikan (tanpa penalti); juga di luar papan.
assert.equal(click(b, at(b, 1, 0)).kind, "ignored");
assert.equal(click(b, -1).kind, "ignored");
// Sel kosong tanpa petak sama sekali di keempat arah = salah.
b = parse(["...", "...", "..1"]);
assert.equal(click(b, 0).kind, "miss");

/* ---------- Penalti dan bonus ---------- */

assert.equal(applyPenalty(120_000), 110_000);
assert.equal(applyPenalty(4_000), 0, "tidak negatif");
assert.equal(clearBonus(12_300), 13);
assert.equal(clearBonus(-5), 0);

/* ---------- Deteksi buntu ---------- */

assert.ok(!hasMoves(parse(["1.2", "...", "3.4"])), "semua warna beda");
assert.ok(hasMoves(parse(["1.", ".1"])), "diagonal: sel kosong di pojok melihat keduanya");
assert.ok(!hasMoves(parse(["11", "22"])), "papan penuh tanpa sel kosong");
assert.ok(hasMoves(parse(["1...1"])), "satu baris, ada sel di antara");
assert.ok(!hasMoves(parse(["1221"])), "terhalang: tak ada sel kosong");
assert.ok(!hasMoves(parse(["....", "...."])), "papan kosong");
assert.equal(bestMove(parse(["1.2", "...", "3.4"])), -1);

// Main rakus sampai habis: tiap langkah sah, skor = petak terhapus, berakhir bersih atau buntu.
for (const s of SIZES) {
  for (let t = 0; t < 10; t++) {
    let g = generate(s.w, s.h, rng);
    let score = 0;
    for (;;) {
      const m = bestMove(g);
      if (m < 0) break;
      const res = click(g, m);
      assert.equal(res.kind, "hit");
      if (res.kind !== "hit") break;
      score += res.points;
      g = res.board;
    }
    assert.ok(!hasMoves(g));
    assert.equal(score, tileCount(s.w, s.h) - g.cells.filter((c) => c !== EMPTY).length);
  }
}

console.log("colortiles ok");

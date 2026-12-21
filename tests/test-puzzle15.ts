import assert from "node:assert/strict";
import {
  inversions,
  isSolvable,
  isSolved,
  placed,
  shuffle,
  slideAt,
  solved,
  tileForDir,
  type Board,
  type Dir,
} from "../lib/puzzle15";

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- dasar ---------- */

assert.deepEqual(solved(3), [1, 2, 3, 4, 5, 6, 7, 8, 0]);
assert.ok(isSolved(solved(4)));
assert.ok(!isSolved([1, 2, 3, 4, 5, 6, 8, 7, 0]));
assert.equal(inversions(solved(5)), 0);
assert.equal(inversions([2, 1, 3, 0]), 1);
assert.equal(placed(solved(4)), 15);

/* ---------- paritas vs. ruang keadaan sungguhan (2x2 dan 3x3, BFS penuh) ---------- */

function neighbours(b: Board, n: number): Board[] {
  const hole = b.indexOf(0);
  const out: Board[] = [];
  for (const d of ["up", "down", "left", "right"] as Dir[]) {
    const i = tileForDir(b, n, d);
    if (i >= 0) out.push(slideAt(b, n, i)!.board);
  }
  assert.ok(out.length >= 2 && hole >= 0);
  return out;
}

function reachable(n: number): Set<string> {
  const start = solved(n);
  const seen = new Set([start.join(",")]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    for (const nb of neighbours(queue[q]!, n)) {
      const k = nb.join(",");
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(nb);
      }
    }
  }
  return seen;
}

function permutations(xs: number[]): number[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

for (const n of [2, 3]) {
  const reach = reachable(n);
  const all = permutations(solved(n));
  assert.equal(reach.size * 2, all.length, `${n}x${n}: tepat separuh susunan bisa dicapai`);
  for (const p of all) assert.equal(isSolvable(p, n), reach.has(p.join(",")), `${n}x${n} ${p.join("")}`);
}

/* ---------- 4x4 & 5x5: jalan acak dari papan urut selalu solvable; tukar dua ubin tidak ---------- */

for (const n of [4, 5]) {
  const rng = seeded(n);
  let b = solved(n);
  for (let s = 0; s < 3000; s++) {
    const dirs = (["up", "down", "left", "right"] as Dir[]).filter((d) => tileForDir(b, n, d) >= 0);
    b = slideAt(b, n, tileForDir(b, n, dirs[Math.floor(rng() * dirs.length)]!))!.board;
    if (s % 50 === 0) {
      assert.ok(isSolvable(b, n), `${n}x${n} jalan acak langkah ${s}`);
      const swapped = [...b];
      const [p, q] = swapped.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
      [swapped[p!], swapped[q!]] = [swapped[q!]!, swapped[p!]!];
      assert.ok(!isSolvable(swapped, n), `${n}x${n} tukar dua ubin = mustahil`);
    }
  }
}
// Contoh terkenal Sam Loyd: 14 dan 15 tertukar tidak bisa diselesaikan.
assert.ok(!isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0], 4));

/* ---------- shuffle ---------- */

for (const n of [3, 4, 5]) {
  for (let s = 1; s <= 300; s++) {
    const b = shuffle(n, seeded(s * 7 + n));
    assert.equal(b.length, n * n);
    assert.deepEqual([...b].sort((x, y) => x - y), [...solved(n)].sort((x, y) => x - y), "permutasi lengkap");
    assert.ok(isSolvable(b, n), `${n}x${n} seed ${s} solvable`);
    assert.ok(!isSolved(b), "tidak pernah langsung urut");
  }
}
{
  // Paritas lubang tidak bias: lubang muncul di berbagai baris.
  const rows = new Set<number>();
  for (let s = 1; s <= 200; s++) rows.add(Math.floor(shuffle(4, seeded(s)).indexOf(0) / 4));
  assert.equal(rows.size, 4);
}

/* ---------- geser ---------- */
{
  const n = 4;
  const b = solved(n); // lubang di index 15
  assert.equal(slideAt(b, n, 15), null, "klik lubang");
  assert.equal(slideAt(b, n, 0), null, "tidak sebaris/sekolom");
  const r = slideAt(b, n, 12)!; // baris bawah paling kiri: geser 3 ubin
  assert.equal(r.moved, 3);
  assert.deepEqual(r.board.slice(12), [0, 13, 14, 15]);
  const c = slideAt(b, n, 3)!; // kolom kanan paling atas
  assert.equal(c.moved, 3);
  assert.deepEqual([c.board[3], c.board[7], c.board[11], c.board[15]], [0, 4, 8, 12]);
  const one = slideAt(b, n, 14)!;
  assert.equal(one.moved, 1);
  assert.deepEqual(one.board.slice(12), [13, 14, 0, 15]);
  assert.deepEqual(b, solved(n), "papan asli tidak diubah");
}
{
  const n = 3;
  const b = [1, 2, 3, 4, 0, 5, 6, 7, 8]; // lubang di tengah
  assert.equal(tileForDir(b, n, "left"), 5, "panah kiri: ubin kanan lubang");
  assert.equal(tileForDir(b, n, "right"), 3);
  assert.equal(tileForDir(b, n, "up"), 7, "panah atas: ubin di bawah lubang");
  assert.equal(tileForDir(b, n, "down"), 1);
  const corner = solved(3);
  assert.equal(tileForDir(corner, n, "left"), -1, "tidak ada ubin di kanan lubang pojok");
  assert.equal(tileForDir(corner, n, "up"), -1);
  assert.equal(tileForDir(corner, n, "right"), 7);
  assert.equal(tileForDir(corner, n, "down"), 5);
}

console.log("puzzle15: ok");

import assert from "node:assert/strict";
import {
  CLEAR_DELAY,
  COLS,
  HIDDEN,
  LOCK_DELAY,
  LOCK_RESETS,
  PIECES,
  TOTAL_ROWS,
  TetrisGame,
  emptyBoard,
  fullRows,
  gravityFor,
  kicksFor,
  lineScore,
  newBag,
  removeRows,
  shapeOf,
  type Cell,
  type PieceType,
} from "../lib/tetris";

/** RNG deterministik (mulberry32). */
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

const sorted = (xs: readonly PieceType[]) => [...xs].sort().join("");
const ALL = sorted(PIECES);

/* ---------- bentuk SRS ---------- */

assert.deepEqual(shapeOf("T", 1), [[2, 1], [1, 0], [1, 1], [1, 2]], "T posisi R: tegak, tonjolan kanan");
assert.deepEqual(shapeOf("I", 1).map(([x]) => x), [2, 2, 2, 2], "I posisi R di kolom ke-3 kotaknya");
assert.deepEqual(shapeOf("I", 3).map(([x]) => x), [1, 1, 1, 1], "I posisi L di kolom ke-2 kotaknya");
for (const t of PIECES) for (const r of [0, 1, 2, 3] as const) assert.equal(shapeOf(t, r).length, 4);

/* ---------- 7-bag ---------- */

for (let s = 1; s <= 50; s++) assert.equal(sorted(newBag(seeded(s))), ALL, "satu kantong berisi tujuh bidak");
{
  const g = new TetrisGame(seeded(3));
  const seen: PieceType[] = [g.active!.type];
  for (let i = 0; i < 139; i++) {
    g.board = emptyBoard();
    g.hardDrop();
    if (g.clearing.length) g.tick(1);
    seen.push(g.active!.type);
  }
  for (let i = 0; i < seen.length; i += 7) assert.equal(sorted(seen.slice(i, i + 7)), ALL, `kantong ke-${i / 7}`);
  // Jarak antar bidak yang sama paling jauh 12 (akhir kantong ke awal kantong berikutnya + 5).
  for (const t of PIECES) {
    let last = -1;
    seen.forEach((p, i) => {
      if (p !== t) return;
      if (last >= 0) assert.ok(i - last <= 13, `${t} tidak absen terlalu lama`);
      last = i;
    });
  }
  assert.ok(g.queue.length >= 7, "antrian selalu cukup untuk pratinjau");
}

/* ---------- spawn ---------- */
{
  const g = new TetrisGame(seeded(1));
  const a = g.active!;
  assert.equal(a.rot, 0);
  const ys = g.cells().map(([, y]) => y);
  assert.ok(Math.max(...ys) === HIDDEN, "bidak muncul lalu turun satu baris ke baris teratas yang terlihat");
}

/* ---------- SRS wall kick ---------- */

function gameWith(type: PieceType, x: number, y: number, rot: 0 | 1 | 2 | 3 = 0, board?: Cell[][]): TetrisGame {
  const g = new TetrisGame(seeded(9));
  g.board = board ?? emptyBoard();
  g.active = { type, rot, x, y };
  return g;
}

// Kick tabel JLSTZ disimpan y-ke-atas lalu dibalik.
assert.deepEqual(kicksFor("T", 0, 1), [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]]);
assert.deepEqual(kicksFor("I", 0, 1), [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]]);
assert.deepEqual(kicksFor("O", 0, 1), [[0, 0]]);

{
  // T tegak menempel dinding kiri, putar R->2: uji 1 gagal (keluar), uji 2 (+1,0) berhasil.
  const g = gameWith("T", -1, 5, 1);
  assert.ok(g.rotate(1));
  assert.deepEqual(g.active, { type: "T", rot: 2, x: 0, y: 5 });
}
{
  // I mendatar di lantai, putar 0->R: lolos di uji ke-5 (+1,+2 versi wiki) -> x+1, y-2.
  const g = gameWith("I", 0, TOTAL_ROWS - 2);
  assert.ok(g.rotate(1));
  assert.deepEqual(g.active, { type: "I", rot: 1, x: 1, y: TOTAL_ROWS - 4 });
  const xs = g.cells().map(([x]) => x);
  assert.deepEqual(xs, [3, 3, 3, 3]);
}
{
  // I tegak di dinding kanan (kolom 9), putar R->2: uji 1 keluar papan, uji 2 (-1,0) muat.
  const g = gameWith("I", COLS - 3, 10, 1);
  assert.ok(g.rotate(1));
  assert.equal(g.active!.rot, 2);
  for (const [x] of g.cells()) assert.ok(x >= 0 && x < COLS);
  assert.deepEqual([g.active!.x, g.active!.y], [COLS - 4, 10]);
}
{
  // Kick ke-5: papan penuh kecuali posisi awal T dan satu kantong dua baris di bawahnya.
  // 0->3 uji 1-4 tertutup, uji 5 (+1,-2 versi wiki = turun dua baris) muat.
  const open = new Set(["5,17", "4,18", "5,18", "6,18", "6,19", "5,20", "6,20", "6,21"]);
  const b = emptyBoard();
  for (let y = 0; y < TOTAL_ROWS; y++) for (let x = 0; x < COLS; x++) if (!open.has(`${x},${y}`)) b[y]![x] = "Z";
  const g = gameWith("T", 4, 17, 0, b);
  assert.ok(g.rotate(-1), "T masuk lewat kick terakhir");
  assert.deepEqual(g.active, { type: "T", rot: 3, x: 5, y: 19 });
}
{
  // Tidak ada kick yang muat: rotasi gagal dan bidak tidak bergeser.
  const b = emptyBoard();
  for (let y = 0; y < TOTAL_ROWS; y++) for (let x = 0; x < COLS; x++) if (!(y === 10 && x >= 3 && x <= 6)) b[y]![x] = "Z";
  const g = gameWith("I", 3, 9, 0, b);
  assert.ok(!g.rotate(1));
  assert.deepEqual(g.active, { type: "I", rot: 0, x: 3, y: 9 });
}
{
  const g = gameWith("O", 4, 5);
  assert.ok(g.rotate(1));
  assert.deepEqual(g.cells().sort(), [[4, 5], [4, 6], [5, 5], [5, 6]], "O tidak bergeser saat diputar");
}

/* ---------- hapus baris & skor ---------- */

assert.deepEqual([1, 2, 3, 4].map((n) => lineScore(n, 1)), [100, 300, 500, 800]);
assert.equal(lineScore(4, 3), 2400);
assert.equal(lineScore(0, 5), 0);
{
  const b = emptyBoard();
  b[TOTAL_ROWS - 1] = Array(COLS).fill("J");
  b[TOTAL_ROWS - 2]![0] = "L";
  assert.deepEqual(fullRows(b), [TOTAL_ROWS - 1]);
  const after = removeRows(b, [TOTAL_ROWS - 1]);
  assert.equal(after.length, TOTAL_ROWS);
  assert.equal(after[TOTAL_ROWS - 1]![0], "L", "baris di atasnya turun");
  assert.ok(after[0]!.every((c) => c === null));
}
{
  // Tetris: 4 baris bawah penuh kecuali kolom 0, I tegak dijatuhkan ke kolom 0.
  const b = emptyBoard();
  for (let y = TOTAL_ROWS - 4; y < TOTAL_ROWS; y++) for (let x = 1; x < COLS; x++) b[y]![x] = "S";
  b[TOTAL_ROWS - 5]![5] = "O"; // sisa di atas, harus turun 4 baris
  const g = gameWith("I", -2, 2, 1, b);
  const d = g.hardDrop();
  assert.equal(d, TOTAL_ROWS - 4 - 2, "jarak hard drop");
  assert.equal(g.score, 800 + 2 * d, "tetris 800 + hard drop 2/sel");
  assert.equal(g.lines, 4);
  assert.equal(g.lastClear?.count, 4);
  assert.equal(g.clearing.length, 4, "baris ditahan dulu untuk animasi");
  assert.equal(g.active, null);
  g.tick(CLEAR_DELAY / 2);
  assert.equal(g.clearing.length, 4);
  g.tick(CLEAR_DELAY);
  assert.equal(g.clearing.length, 0);
  assert.ok(g.active, "bidak berikutnya muncul setelah animasi");
  assert.equal(g.board[TOTAL_ROWS - 1]![5], "O", "blok sisa turun");
  assert.equal(g.board.flat().filter(Boolean).length, 1);
}
{
  // Naik level: skor memakai level sebelum naik.
  const b = emptyBoard();
  for (let y = TOTAL_ROWS - 2; y < TOTAL_ROWS; y++) for (let x = 0; x < COLS - 1; x++) b[y]![x] = "S";
  const g = gameWith("I", COLS - 3, 5, 1, b);
  g.lines = 9;
  g.score = 0;
  g.hardDrop();
  assert.equal(g.lines, 11);
  assert.equal(g.level, 2, "level naik tiap 10 baris");
  assert.ok(g.lastClear?.levelUp);
  assert.equal(g.score, 300 * 1 + 2 * (TOTAL_ROWS - 4 - 5), "double di level 1");
}

/* ---------- gravitasi ---------- */

assert.equal(gravityFor(1), 1);
assert.ok(Math.abs(gravityFor(2) - 0.793) < 1e-9);
for (let l = 1; l < 20; l++) assert.ok(gravityFor(l + 1) < gravityFor(l), "makin tinggi makin cepat");
{
  const g = gameWith("T", 3, 2);
  g.tick(0.99);
  assert.equal(g.active!.y, 2);
  g.tick(0.02);
  assert.equal(g.active!.y, 3, "level 1: satu baris per detik");
}
{
  // Soft drop: 20x lebih cepat, +1 per sel.
  const g = gameWith("T", 3, 2);
  g.score = 0;
  for (let i = 0; i < 10; i++) g.tick(0.05, true);
  assert.equal(g.active!.y, 12);
  assert.equal(g.score, 10);
}

/* ---------- lock delay ---------- */
{
  const floorY = TOTAL_ROWS - 2;
  const g = gameWith("T", 3, floorY);
  g.tick(LOCK_DELAY - 0.1);
  assert.ok(g.active, "belum terkunci");
  assert.ok(g.move(1), "geser di lantai");
  g.tick(LOCK_DELAY - 0.1);
  assert.ok(g.active, "geser mereset timer");
  g.tick(0.15);
  assert.equal(g.board[TOTAL_ROWS - 1]![5], "T", "terkunci setelah 0,5 s tanpa gerak");
}
{
  // Batas move reset: setelah 15 reset, bidak langsung terkunci saat menyentuh lantai.
  const g = gameWith("T", 3, TOTAL_ROWS - 2);
  for (let i = 0; i < LOCK_RESETS; i++) {
    assert.ok(g.move(i % 2 ? -1 : 1));
    g.tick(0.1);
    assert.ok(g.active, `reset ke-${i + 1} masih boleh`);
  }
  g.tick(0.01);
  assert.ok(!g.active || g.active.type !== "T" || g.board[TOTAL_ROWS - 1]!.some((c) => c === "T"), "terkunci");
  assert.ok(g.board[TOTAL_ROWS - 1]!.includes("T"), "habis jatah reset -> kunci");
}

/* ---------- hold ---------- */
{
  const g = new TetrisGame(seeded(5));
  const first = g.active!.type;
  const next = g.queue[0];
  assert.ok(g.holdPiece());
  assert.equal(g.hold, first);
  assert.equal(g.active!.type, next);
  assert.ok(!g.holdPiece(), "hold hanya sekali per bidak");
  g.hardDrop();
  if (g.clearing.length) g.tick(1);
  const cur = g.active!.type;
  assert.ok(g.holdPiece(), "boleh lagi setelah mengunci");
  assert.equal(g.active!.type, first, "bidak tersimpan keluar");
  assert.equal(g.hold, cur);
  assert.equal(g.active!.rot, 0);
}

/* ---------- game over ---------- */
{
  const g = new TetrisGame(seeded(2));
  for (let y = 0; y < TOTAL_ROWS; y++) for (let x = 0; x < COLS; x++) if (x !== 0) g.board[y]![x] = "Z";
  g.active = null;
  g.spawn();
  assert.ok(g.over, "tidak ada ruang untuk muncul = selesai");
  const before = g.score;
  g.tick(1);
  assert.ok(!g.move(1) && !g.rotate(1) && g.hardDrop() === 0);
  assert.equal(g.score, before);
}
{
  // Main acak sampai selesai: tidak pernah melempar, skor tidak turun.
  for (let s = 1; s <= 20; s++) {
    const rng = seeded(100 + s);
    const g = new TetrisGame(rng);
    let last = 0;
    let n = 0;
    while (!g.over && n < 5000) {
      const r = rng();
      if (r < 0.3) g.move(rng() < 0.5 ? -1 : 1);
      else if (r < 0.5) g.rotate(rng() < 0.5 ? -1 : 1);
      else if (r < 0.55) g.holdPiece();
      else if (r < 0.65) g.hardDrop();
      else g.tick(0.05, rng() < 0.3);
      assert.ok(g.score >= last);
      last = g.score;
      for (const [x, y] of g.cells()) {
        assert.ok(x >= 0 && x < COLS && y < TOTAL_ROWS);
        if (y >= 0) assert.equal(g.board[y]![x], null, "bidak aktif tidak menimpa blok");
      }
      n++;
    }
    assert.ok(g.over || n === 5000);
  }
}

console.log("tetris: ok");

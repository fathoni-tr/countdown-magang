// Self-check PAC-MAN. Jalankan: npx tsx tests/test-pacman.ts
import assert from "node:assert/strict";
import {
  BLINKY,
  CLYDE,
  COLS,
  CORNERS,
  DOWN,
  INKY,
  LEFT,
  MAZE,
  NONE,
  PINKY,
  RIGHT,
  ROWS,
  UP,
  WALL,
  DOOR,
  advance,
  chaseTarget,
  chooseDir,
  createGame,
  fruitFor,
  idx,
  input,
  isOpen,
  modeAt,
  parseMaze,
  pacDecide,
  steer,
  tileAt,
  update,
  wallLinks,
  type Dir,
  type Pac,
} from "../lib/pacman";

// ---- labirin ----
const m = parseMaze();
assert.equal(MAZE.length, ROWS);
assert.equal(m.total, 244, "240 titik + 4 titik besar");
let big = 0;
for (const d of m.dots) if (d === 2) big++;
assert.equal(big, 4);
assert.equal(tileAt(m, 13, 12), DOOR);
assert.equal(tileAt(m, 0, 0), WALL);
assert.ok(isOpen(m, -1, 14) && isOpen(m, COLS, 14), "terowongan membungkus");
assert.ok(!isOpen(m, 0, -1), "di luar baris = dinding");
// Simetris kiri-kanan.
for (const row of MAZE) assert.equal(row, [...row].reverse().join(""));
assert.throws(() => parseMaze(MAZE.slice(1)));
assert.throws(() => parseMaze(MAZE.map((r, i) => (i === 5 ? r.slice(1) : r))));
// Semua titik terjangkau dari posisi awal Pac-Man.
{
  const seen = new Set<number>([idx(13, 23)]);
  const q = [[13, 23]];
  while (q.length) {
    const [c, r] = q.pop()!;
    for (let d = 0; d < 4; d++) {
      const nc = (c! + [0, -1, 0, 1][d]! + COLS) % COLS;
      const nr = r! + [-1, 0, 1, 0][d]!;
      if (!isOpen(m, nc, nr) || seen.has(idx(nc, nr))) continue;
      seen.add(idx(nc, nr));
      q.push([nc, nr]);
    }
  }
  for (let i = 0; i < m.dots.length; i++) if (m.dots[i]) assert.ok(seen.has(i), `titik ${i} tak terjangkau`);
  assert.ok(!seen.has(idx(13, 14)), "rumah hantu tertutup bagi Pac-Man");
}
// Garis dinding: blok tebal jadi cincin (tidak bersambung ke dalam), pojok luar melengkung.
{
  const { links, outer } = wallLinks(m);
  assert.equal(links[idx(0, 0)], (1 << RIGHT) | (1 << DOWN));
  assert.equal(links[idx(3, 3)], 0, "tengah blok 4x3 tidak bergaris");
  assert.ok(outer[idx(0, 0)] && outer[idx(27, 30)] && !outer[idx(2, 2)]);
  assert.ok(links[idx(12, 12)]! & (1 << RIGHT), "dinding rumah tersambung ke pintu");
  assert.ok(links[idx(0, 13)]! & (1 << LEFT), "mulut terowongan diteruskan ke tepi");
}

// ---- gerak + pra-belok ----
{
  // Pac-Man di (6,5) bergerak ke kanan di koridor baris 5; tekan bawah lebih awal.
  const pac: Pac = { x: 6.6, y: 5, dir: RIGHT, face: RIGHT, next: NONE, anim: 0 };
  steer(pac, DOWN);
  assert.equal(pac.dir, RIGHT, "belokan disangga, belum dieksekusi");
  // Ubin (7,5): bawahnya dinding -> lanjut lurus, tetap tersangga.
  advance(pac, 0.5, (c, r) => pacDecide(m, pac, c, r));
  assert.equal(pac.dir, RIGHT);
  assert.equal(pac.next, DOWN);
  // Maju sampai persimpangan (9,5) yang punya jalan ke bawah: belok di sana.
  advance(pac, 2.4, (c, r) => pacDecide(m, pac, c, r));
  assert.equal(pac.x, 9);
  assert.equal(pac.dir, DOWN);
  assert.equal(pac.next, NONE);
  assert.ok(Math.abs(pac.y - 5.5) < 1e-9);
  // Balik arah berlaku seketika di tengah ubin.
  steer(pac, UP);
  assert.equal(pac.dir, UP);
  // Berhenti di dinding.
  const p2: Pac = { x: 2.5, y: 1, dir: LEFT, face: LEFT, next: NONE, anim: 0 };
  advance(p2, 3, (c, r) => pacDecide(m, p2, c, r));
  assert.equal(p2.dir, NONE);
  assert.equal(p2.x, 1);
  // Terowongan: keluar kiri, muncul kanan.
  const p3: Pac = { x: 1, y: 14, dir: LEFT, face: LEFT, next: NONE, anim: 0 };
  advance(p3, 3, (c, r) => pacDecide(m, p3, c, r));
  assert.ok(Math.abs(p3.x - 26) < 1e-9, `x=${p3.x}`);
  assert.equal(p3.dir, LEFT);
}

// ---- target hantu ----
{
  const pac = { c: 14, r: 23, dir: LEFT as Dir };
  assert.deepEqual(chaseTarget(BLINKY, pac, { c: 0, r: 0 }, { c: 0, r: 0 }), [14, 23]);
  assert.deepEqual(chaseTarget(PINKY, pac, { c: 0, r: 0 }, { c: 0, r: 0 }), [10, 23]);
  // Bug arcade: menghadap atas -> 4 atas DAN 4 kiri.
  assert.deepEqual(chaseTarget(PINKY, { c: 14, r: 23, dir: UP }, { c: 0, r: 0 }, { c: 0, r: 0 }), [10, 19]);
  // Inky: pivot 2 di depan, lalu vektor dari Blinky digandakan.
  assert.deepEqual(chaseTarget(INKY, { c: 10, r: 20, dir: RIGHT }, { c: 8, r: 18 }, { c: 0, r: 0 }), [16, 22]);
  // Clyde: jauh (>8 ubin) mengejar, dekat lari ke pojoknya.
  assert.deepEqual(chaseTarget(CLYDE, pac, { c: 0, r: 0 }, { c: 1, r: 1 }), [14, 23]);
  assert.deepEqual(chaseTarget(CLYDE, pac, { c: 0, r: 0 }, { c: 12, r: 23 }), CORNERS[CLYDE]);
  // chooseDir: tanpa putar balik, seri -> atas dulu.
  const r = () => 0;
  assert.equal(chooseDir(m, 6, 5, RIGHT, [6, -10], r, true), UP);
  assert.notEqual(chooseDir(m, 6, 5, RIGHT, [0, 5], r, true), LEFT, "tidak boleh putar balik");
  // Zona larangan naik di atas rumah hantu.
  assert.notEqual(chooseDir(m, 12, 11, LEFT, [12, 0], r, true), UP);
  assert.equal(chooseDir(m, 12, 11, LEFT, [12, 0], r, false), UP);
}

// ---- jadwal & tabel ----
assert.equal(modeAt(1, 0), "scatter");
assert.equal(modeAt(1, 8), "chase");
assert.equal(modeAt(1, 28), "scatter");
assert.equal(modeAt(1, 10_000), "chase");
assert.equal(fruitFor(1), 0);
assert.equal(fruitFor(3), 2);
assert.equal(fruitFor(30), 7);

// ---- simulasi game utuh ----
{
  const g = createGame(42);
  assert.equal(g.phase, "ready");
  update(g, 2.01);
  assert.equal(g.phase, "play");
  // Pinky langsung keluar, Inky menunggu 30 titik di level 1.
  for (let i = 0; i < 120; i++) update(g, 1 / 60);
  assert.notEqual(g.ghosts[PINKY]!.state, "house");
  assert.equal(g.ghosts[INKY]!.state, "house");
  assert.ok(g.score > 0, "Pac-Man memakan titik di jalur awal");
  // Main acak sampai mati; nyawa berkurang, lalu game berakhir.
  const g2 = createGame(7);
  const rng = (() => {
    let s = 1;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  })();
  let over = false;
  for (let f = 0; f < 60 * 60 * 10 && !over; f++) {
    if (f % 20 === 0) input(g2, Math.floor(rng() * 4) as 0 | 1 | 2 | 3);
    for (const e of update(g2, 1 / 60)) if (e.kind === "over") over = true;
  }
  assert.ok(over, "game berakhir");
  assert.equal(g2.lives, 0);
  // Titik besar membuat hantu takut dan berbalik.
  const g3 = createGame(3);
  update(g3, 2.01);
  g3.pac.y = 3;
  g3.pac.dir = DOWN;
  const before = g3.ghosts[BLINKY]!.dir;
  g3.pac.x = 1;
  update(g3, 1 / 120);
  assert.ok(g3.fright > 0, "mode takut aktif");
  assert.ok(g3.ghosts[BLINKY]!.fright);
  assert.notEqual(g3.ghosts[BLINKY]!.dir, before);
}

console.log("test-pacman OK");

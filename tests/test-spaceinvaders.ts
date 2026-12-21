// Self-check Space Invaders. Jalankan: npx tsx tests/test-spaceinvaders.ts
import assert from "node:assert/strict";
import {
  BUNKER_COUNT,
  BUNKER_H,
  BUNKER_W,
  CELL_W,
  COLS,
  CRAB,
  DROP,
  INVADE_Y,
  KIND_POINTS,
  KIND_SPRITES,
  MARGIN,
  OCTO,
  PLAYER,
  ROWS,
  ROW_KIND,
  SHOTS,
  SQUID,
  STEP_X,
  UFO,
  W,
  aliveBounds,
  aliveCount,
  alienRect,
  bottomAlien,
  bunkerHit,
  bunkerPixels,
  erode,
  hitAlien,
  newBunkers,
  newFormation,
  scrape,
  sprite,
  stepFormation,
  stepInterval,
  ufoPoints,
  waveStartY,
} from "../lib/spaceinvaders";

// ------------------------------------------------------------------ sprite
for (const pair of [SQUID, CRAB, OCTO]) {
  assert.equal(pair.length, 2, "dua frame animasi");
  assert.equal(pair[0].w, pair[1].w);
  assert.equal(pair[0].h, 8);
  assert.notDeepEqual(pair[0].bits, pair[1].bits, "frame berbeda");
  assert.ok(pair[0].w <= CELL_W - 2, "muat di sel dengan jarak");
}
assert.deepEqual([SQUID[0].w, CRAB[0].w, OCTO[0].w], [8, 11, 12]);
assert.equal(PLAYER.w, 13);
assert.equal(UFO.w, 16);
for (const s of SHOTS) assert.equal(s.w, 3);
assert.throws(() => sprite(["##", "#"]), "baris sprite beda panjang ditolak");
assert.deepEqual(Array.from(sprite(["#.", ".#"]).bits), [1, 0, 0, 1]);
assert.deepEqual(ROW_KIND, [0, 1, 1, 2, 2]);
assert.deepEqual(KIND_POINTS, [30, 20, 10]);

// ------------------------------------------------------------- formasi
{
  const f = newFormation(1);
  assert.equal(aliveCount(f), ROWS * COLS);
  assert.equal(ROWS * COLS, 55);
  const b0 = aliveBounds(f)!;
  assert.ok(b0.left >= MARGIN && b0.right <= W - MARGIN, "formasi awal di dalam layar");
  // Simetris di tengah layar (kecuali selisih sprite ganjil).
  assert.ok(Math.abs(b0.left - (W - b0.right)) <= 2);

  // Langkah ke samping: geser STEP_X, frame bergantian, y tetap.
  const y0 = f.y;
  assert.equal(stepFormation(f), "side");
  assert.equal(f.frame, 1);
  assert.equal(aliveBounds(f)!.left, b0.left + STEP_X);
  assert.equal(f.y, y0);
  assert.equal(stepFormation(f), "side");
  assert.equal(f.frame, 0);

  // Terus melangkah sampai tepi kanan: turun DROP dan berbalik.
  let steps = 0;
  while (stepFormation(f) === "side") {
    steps++;
    assert.ok(aliveBounds(f)!.right <= W - MARGIN, "tidak pernah lewat tepi kanan");
    assert.ok(steps < 500);
  }
  assert.equal(f.y, y0 + DROP);
  assert.equal(f.dir, -1);
  const right = aliveBounds(f)!.right;
  assert.ok(right + STEP_X > W - MARGIN, "berbalik tepat di tepi");
  // Langkah berikutnya ke kiri.
  assert.equal(stepFormation(f), "side");
  assert.equal(aliveBounds(f)!.right, right - STEP_X);
  // Lalu sampai tepi kiri: turun lagi, arah kanan.
  while (stepFormation(f) === "side") assert.ok(aliveBounds(f)!.left >= MARGIN);
  assert.equal(f.y, y0 + 2 * DROP);
  assert.equal(f.dir, 1);
}

// Kolom tepi mati: formasi boleh melangkah lebih jauh sebelum berbalik.
{
  const full = newFormation(1);
  const thin = newFormation(1);
  for (let r = 0; r < ROWS; r++) {
    thin.alive[r * COLS + COLS - 1] = false;
    thin.alive[r * COLS + COLS - 2] = false;
  }
  let a = 0;
  let b = 0;
  while (stepFormation(full) === "side") a++;
  while (stepFormation(thin) === "side") b++;
  assert.equal(b - a, (2 * CELL_W) / STEP_X, "dua kolom kosong = 16 langkah ekstra");
}

// Kecepatan barisan naik saat alien berkurang.
assert.ok(stepInterval(55) > stepInterval(30));
assert.ok(stepInterval(30) > stepInterval(1));
assert.equal(stepInterval(1), 1 / 60);
assert.equal(stepInterval(0), 1 / 60);

// Gelombang baru mulai lebih rendah, ada batasnya.
assert.ok(waveStartY(2) > waveStartY(1));
assert.ok(waveStartY(3) > waveStartY(2));
assert.equal(waveStartY(50), waveStartY(7));
{
  // Bahkan gelombang terendah masih menyisakan beberapa kali turun.
  const f = newFormation(99);
  const drops = Math.floor((INVADE_Y - aliveBounds(f)!.bottom) / DROP);
  assert.ok(drops >= 6, `sisa turun ${drops}`);
}

// Penembak = alien terbawah di kolom.
{
  const f = newFormation(1);
  assert.equal(bottomAlien(f, 3), ROWS - 1);
  f.alive[4 * COLS + 3] = false;
  f.alive[3 * COLS + 3] = false;
  assert.equal(bottomAlien(f, 3), 2);
  for (let r = 0; r < ROWS; r++) f.alive[r * COLS + 3] = false;
  assert.equal(bottomAlien(f, 3), null);
}

// Kena alien: kotak peluru di tengah sprite kena, di celah antar alien tidak.
{
  const f = newFormation(1);
  const a = alienRect(f, 4, 5);
  assert.equal(hitAlien(f, a.x + a.w / 2, a.y + 3, 1, 4), 4 * COLS + 5);
  // Celah antar kolom (sel 16 px, gurita 12 px).
  const gapX = a.x + a.w + 1;
  assert.equal(hitAlien(f, gapX, a.y, 1, 4), -1);
  // Peluru dari bawah kena baris terbawah dulu, bukan yang di atasnya.
  assert.equal(hitAlien(f, a.x + 5, a.y - 12, 1, 30), 4 * COLS + 5);
  // Alien mati tidak bisa kena.
  f.alive[4 * COLS + 5] = false;
  assert.equal(hitAlien(f, a.x + a.w / 2, a.y + 3, 1, 4), -1);
}
assert.equal(aliveBounds({ ...newFormation(1), alive: Array(55).fill(false) }), null);

// --------------------------------------------------------------- bunker
{
  const bs = newBunkers();
  assert.equal(bs.length, BUNKER_COUNT);
  for (let i = 1; i < bs.length; i++) assert.ok(bs[i].x >= bs[i - 1].x + BUNKER_W + 8, "bunker tidak berdempetan");
  assert.ok(bs[0].x > 0 && bs[bs.length - 1].x + BUNKER_W < W);
  const b = bs[0];
  const full = bunkerPixels(b);
  assert.ok(full > 250 && full < BUNKER_W * BUNKER_H, "bentuk bunker berlengkung");
  // Kolong bunker kosong: peluru dari bawah di tengah kena atap kolong.
  const cx = b.x + BUNKER_W / 2;
  const hit = bunkerHit(b, cx, b.y + 10, 1, 8, true)!;
  assert.ok(hit, "kena bagian bawah atap");
  assert.equal(hit.y, 11, "piksel terbawah di atas kolong");
  // Peluru dari atas kena piksel teratas.
  const top = bunkerHit(b, cx, b.y - 4, 1, 8, false)!;
  assert.equal(top.y, 0);
  // Pojok atas yang memang kosong tidak kena.
  assert.equal(bunkerHit(b, b.x, b.y, 2, 2, false), null);
  assert.equal(bunkerHit(b, b.x - 10, b.y, 3, 8, false), null, "di luar bunker");

  // Erosi: setiap ledakan menghapus piksel di sekitar titik kena, dan
  // tembakan beruntun di kolom yang sama akhirnya membuat lubang tembus.
  const removed = erode(b, hit.x, hit.y);
  assert.ok(removed > 10, `ledakan menghapus ${removed} piksel`);
  assert.equal(bunkerPixels(b), full - removed);
  assert.equal(b.px[hit.y * BUNKER_W + hit.x], 0, "titik kena terhapus");
  assert.equal(erode(b, hit.x, hit.y), 0, "titik yang sama sudah kosong");
  let shots = 1;
  for (;;) {
    const h2 = bunkerHit(b, cx, b.y - 2, 1, BUNKER_H + 4, true);
    if (!h2) break;
    erode(b, h2.x, h2.y);
    shots++;
    assert.ok(shots < 10, "lubang harus terbentuk");
  }
  assert.ok(shots >= 2, `butuh ${shots} tembakan untuk tembus`);
  for (let y = 0; y < BUNKER_H; y++) assert.equal(b.px[y * BUNKER_W + (cx - b.x)], 0, "kolom bolong");
  // Bunker lain utuh.
  assert.equal(bunkerPixels(bs[1]), full);
  // Erosi di tepi tidak keluar batas array.
  erode(bs[1], 0, 0);
  erode(bs[1], BUNKER_W - 1, BUNKER_H - 1);
  assert.equal(bs[1].px.length, BUNKER_W * BUNKER_H);
  // Alien yang lewat menggerus semua piksel di bawahnya.
  const n = scrape(bs[2], bs[2].x, bs[2].y, BUNKER_W, 4);
  assert.ok(n > 0);
  for (let y = 0; y < 4; y++) for (let x = 0; x < BUNKER_W; x++) assert.equal(bs[2].px[y * BUNKER_W + x], 0);
  assert.ok(bunkerPixels(bs[2]) > 0, "bagian bawah masih ada");
}

// ------------------------------------------------------------------ UFO
assert.equal(ufoPoints(8), 300);
assert.equal(ufoPoints(23), 300);
for (let s = 0; s < 100; s++) assert.ok([50, 100, 150, 300].includes(ufoPoints(s)));

// Semua sprite alien di rect yang sama untuk dua frame.
for (let r = 0; r < ROWS; r++) {
  const s = KIND_SPRITES[ROW_KIND[r]];
  assert.equal(s[0].w, s[1].w);
}

console.log("test-spaceinvaders OK: formasi, bunker, sprite, UFO");

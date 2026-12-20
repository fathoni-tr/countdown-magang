import assert from "node:assert/strict";
import {
  GAP_DRIFT,
  MAX_SPEED,
  MIN_GAP,
  OBSTACLE_HALF,
  OBSTACLE_HEIGHT,
  POINT_PER_GIFT,
  POINT_PER_METRE,
  ROAD_HALF,
  ROW_GAP_MIN,
  SLED_HALF,
  SPEED_RAMP,
  START_SPEED,
  STEER_SPEED,
  clampSled,
  collides,
  collects,
  createSpawner,
  freeCorridor,
  obstacleCountFor,
  scoreFor,
  spawnAhead,
  speedAt,
  type Gift,
  type Obstacle,
} from "../lib/snowrider";

/* ---------- kecepatan ---------- */

assert.equal(speedAt(0), START_SPEED, "awal = START_SPEED");
assert.equal(speedAt(100), START_SPEED + 100 * SPEED_RAMP);
for (let d = 0; d < 6000; d += 100) {
  assert.ok(speedAt(d + 100) >= speedAt(d), `kecepatan tidak pernah turun di ${d}`);
}
assert.ok(speedAt(500) > speedAt(100), "makin jauh makin cepat");
assert.equal(speedAt(1e6), MAX_SPEED, "kecepatan mentok di MAX_SPEED");
assert.ok(speedAt(-50) >= START_SPEED, "jarak negatif tidak memperlambat");

/* ---------- skor ---------- */

assert.equal(scoreFor(0, 0), 0);
assert.equal(scoreFor(12.9, 0), Math.floor(12.9 * POINT_PER_METRE));
assert.equal(scoreFor(100, 3), 100 * POINT_PER_METRE + 3 * POINT_PER_GIFT);
assert.ok(Number.isInteger(scoreFor(1234.567, 2)), "skor selalu bulat");
for (const [d, g] of [[0, 0], [98.7, 0], [1.5, 5], [41, 1]] as const) {
  assert.ok(Number.isInteger(scoreFor(d, g)), `skor bulat untuk ${d},${g}`);
}
assert.ok(scoreFor(100, 1) > scoreFor(100, 0), "kado menambah skor");
assert.ok(scoreFor(101, 0) > scoreFor(100, 0), "jarak menambah skor");
assert.ok(scoreFor(-10, -2) === 0, "skor tidak pernah negatif");

/* ---------- tingkat kesulitan ---------- */

assert.equal(obstacleCountFor(0), 1);
assert.equal(obstacleCountFor(499), 1);
assert.equal(obstacleCountFor(500), 2);
assert.equal(obstacleCountFor(1000), 3);
assert.equal(obstacleCountFor(99999), 3, "kepadatan rintangan dibatasi 3");

/* ---------- clamp ---------- */

assert.equal(clampSled(0), 0);
assert.equal(clampSled(99), ROAD_HALF - SLED_HALF, "kereta berhenti di tepi jalan");
assert.equal(clampSled(-99), -(ROAD_HALF - SLED_HALF));
assert.equal(clampSled(0.37), 0.37);

/* ---------- koridor ---------- */

assert.deepEqual(freeCorridor([]), { x0: -ROAD_HALF, x1: ROAD_HALF }, "jalan kosong selebar penuh");
const one: Obstacle = { id: 1, kind: "tree", x: 0, dist: 10, halfW: 0.2 };
const oneGap = freeCorridor([one]);
assert.ok(Math.abs(oneGap.x1 - oneGap.x0 - (ROAD_HALF - 0.2)) < 1e-9, "satu rintangan di tengah");
const two: Obstacle[] = [
  { id: 2, kind: "rock", x: -0.6, dist: 10, halfW: 0.15 },
  { id: 3, kind: "snowman", x: 0.6, dist: 10, halfW: 0.17 },
];
const mid = freeCorridor(two);
assert.ok(Math.abs(mid.x0 - -0.45) < 1e-9, "celah mulai di tepi rintangan kiri");
assert.ok(Math.abs(mid.x1 - 0.43) < 1e-9, "celah berakhir di tepi rintangan kanan");
assert.ok(mid.x1 - mid.x0 > SLED_HALF * 2, "celah lebih lebar dari kereta");

/* ---------- tabrakan ---------- */

const tree: Obstacle = { id: 4, kind: "tree", x: 0, dist: 100, halfW: 0.2 };
assert.ok(collides(0, 99.5, 100.5, tree), "satu jalur = tabrakan");
assert.ok(!collides(0.6, 99.5, 100.5, tree), "geser = lolos");
assert.ok(collides(0.31, 99, 101, tree), "tepi kena (0.2 + 0.12)");
assert.ok(!collides(0.33, 99, 101, tree), "sedikit di luar tepi = lolos");
assert.ok(collides(0, 95, 100.5, tree), "sapuan menangkap lompatan 5 meter");
assert.ok(!collides(0, 80, 90, tree), "belum sampai");
assert.ok(!collides(0, 101, 110, tree), "sudah lewat");
// Kereta yang bergerak ke samping dalam satu frame tetap memakai x terakhir.
assert.ok(collides(0.2, 99, 100, tree));

/* ---------- kado ---------- */

const gift: Gift = { id: 5, x: 0.2, dist: 100 };
assert.ok(collects(0.2, 98, 102, gift), "kado terambil");
assert.ok(!collects(0.8, 98, 102, gift), "kado di jalur lain tidak terambil");
assert.ok(!collects(0.2, 70, 80, gift), "belum sampai");
assert.ok(!collects(0.2, 110, 120, gift), "sudah lewat");

/* ---------- generator: celah selalu bisa dilewati ---------- */

const SEEDS = 40;
const ROW_STEP = 5;
const STEPS = 400; // 2000 meter per seed

let rowCount = 0;
let giftCount = 0;

for (let seed = 1; seed <= SEEDS; seed++) {
  const s = createSpawner(seed);
  const rows = new Map<number, Obstacle[]>();
  const gifts = new Map<number, Gift>();
  const seenIds = new Set<number>();
  let travelled = 0;

  for (let step = 0; step < STEPS; step++) {
    travelled += ROW_STEP;
    const spawned = spawnAhead(s, travelled);
    for (const o of spawned.obstacles) {
      assert.ok(!seenIds.has(o.id), `id ${o.id} unik`);
      seenIds.add(o.id);
      assert.ok(o.dist > travelled, "rintangan selalu di depan, tidak pernah menimpa kereta");
      assert.ok(Math.abs(o.x) + o.halfW <= ROAD_HALF + 1e-9, `rintangan ${o.x} masih di jalan`);
      assert.ok(o.halfW === OBSTACLE_HALF[o.kind], "setengah lebar sesuai jenis");
      assert.ok(OBSTACLE_HEIGHT[o.kind] > 0);
      const list = rows.get(o.dist) ?? [];
      list.push(o);
      rows.set(o.dist, list);
    }
    for (const g of spawned.gifts) {
      assert.ok(!seenIds.has(g.id), `id kado ${g.id} unik`);
      seenIds.add(g.id);
      assert.ok(g.dist > travelled, "kado di depan");
      assert.ok(Math.abs(g.x) <= ROAD_HALF - 0.15 + 1e-9, "kado di dalam jalan");
      assert.ok(!gifts.has(g.dist), "satu kado per baris");
      gifts.set(g.dist, g);
      giftCount++;
    }
  }

  const dists = [...rows.keys()].sort((a, b) => a - b);
  assert.ok(dists.length >= 60, `seed ${seed}: cukup banyak baris (${dists.length})`);
  rowCount += dists.length;

  // Jarak antar baris tidak pernah lebih rapat dari ROW_GAP_MIN.
  for (let i = 1; i < dists.length; i++) {
    assert.ok(dists[i]! - dists[i - 1]! >= ROW_GAP_MIN - 1e-6, `seed ${seed}: baris terlalu rapat`);
  }

  const corridors: { dist: number; gap: ReturnType<typeof freeCorridor> }[] = [];
  for (const dist of dists) {
    const row = rows.get(dist)!;
    const gap = freeCorridor(row);
    const width = gap.x1 - gap.x0;
    assert.ok(width >= MIN_GAP - 1e-9, `seed ${seed} @${dist}: celah ${width.toFixed(2)} < ${MIN_GAP}`);
    assert.ok(gap.x0 >= -ROAD_HALF - 1e-9 && gap.x1 <= ROAD_HALF + 1e-9, "celah di dalam jalan");
    corridors.push({ dist, gap });

    // Kereta di tengah celah tidak menabrak satu pun rintangan baris itu.
    const centre = (gap.x0 + gap.x1) / 2;
    for (const o of row) {
      assert.ok(!collides(centre, dist - 8, dist + 8, o), `seed ${seed} @${dist}: kereta di celah kena rintangan`);
    }
    // Kado (kalau ada) bisa diambil dari celah yang sama, dan tidak menempel
    // rintangan mana pun.
    const g = gifts.get(dist);
    if (g) {
      assert.ok(collects(centre, dist - 6, dist + 6, g), `seed ${seed} @${dist}: kado di luar celah`);
      for (const o of row) assert.ok(Math.abs(o.x - g.x) > o.halfW + 0.15, `seed ${seed} @${dist}: kado menempel rintangan`);
    }
  }

  // Celah selalu terjangkau: geseran koridor antar baris masih bisa dikejar
  // dengan STEER_SPEED pada kecepatan tertinggi sekalipun.
  for (let i = 1; i < corridors.length; i++) {
    const prev = corridors[i - 1]!;
    const cur = corridors[i]!;
    const required =
      cur.gap.x0 > prev.gap.x1 ? cur.gap.x0 - prev.gap.x1 : prev.gap.x0 > cur.gap.x1 ? prev.gap.x0 - cur.gap.x1 : 0;
    assert.ok(required <= GAP_DRIFT + 1e-9, `seed ${seed} @${cur.dist}: celah bergeser ${required}`);
    const time = (cur.dist - prev.dist) / speedAt(cur.dist);
    assert.ok(required <= STEER_SPEED * time, `seed ${seed} @${cur.dist}: celah tak terjangkau`);
  }
}

assert.ok(rowCount > 2000, `total baris yang diperiksa ${rowCount}`);
assert.ok(giftCount > 0, "ada kado yang dibuat");
assert.ok(
  STEER_SPEED * (ROW_GAP_MIN / MAX_SPEED) > GAP_DRIFT,
  "geseran koridor terkejar bahkan pada kecepatan maksimum dan baris terapat",
);

/* ---------- generator: deterministik & tidak mengulang ---------- */

const a = createSpawner(7);
const b = createSpawner(7);
assert.deepEqual(spawnAhead(a, 300), spawnAhead(b, 300), "seed sama = susunan sama");
assert.notDeepEqual(spawnAhead(createSpawner(7), 300), spawnAhead(createSpawner(8), 300), "seed beda = susunan beda");

// Jarak di bawah jendela spawn = tidak ada yang dibuat.
const idle = createSpawner(11);
assert.deepEqual(spawnAhead(idle, -200, 60), { obstacles: [], gifts: [] }, "belum waktunya spawn");
assert.equal(idle.nextRow, 110, "jadwal tidak maju kalau belum waktunya");

// Panggilan berturut-turut tidak pernah mengulang id yang sama.
const once = createSpawner(13);
const first = spawnAhead(once, 400);
const second = spawnAhead(once, 400);
assert.deepEqual(second, { obstacles: [], gifts: [] }, "jendela yang sama tidak spawn ulang");
assert.ok(first.obstacles.length > 0);
const ids = [...first.obstacles, ...first.gifts].map((it) => it.id);
assert.equal(new Set(ids).size, ids.length, "id unik dalam satu jendela");

console.log(`snowrider: ok (${rowCount} baris, ${giftCount} kado, ${SEEDS} seed)`);

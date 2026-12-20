// Self-check Drift Boss. Jalankan: npx tsx tests/test-driftboss.ts
import assert from "node:assert/strict";
import {
  COIN_POINTS,
  DIRS,
  HELD_TURN,
  SPEED,
  START_CAR,
  TURN_RATE,
  TURN_RADIUS,
  W,
  coinsHit,
  dirAngle,
  makeTrack,
  onPlatform,
  scoreOf,
  stepCar,
  tileKey,
  tilesOf,
  type Rect,
  type Segment,
  type Vec,
} from "../lib/driftboss";

const inside = (r: Rect, p: Vec) =>
  p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1;

const overlap = (a: Rect, b: Rect) => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return w > 0 && h > 0 ? w * h : 0;
};

/** Sudut terkecil antara dua heading (rad). */
const angleDiff = (a: number, b: number) => {
  const d = (((a - b) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.min(d, Math.PI * 2 - d);
};

/** Lebar dan panjang persegi segmen harus konsisten dengan arahnya. */
function checkShape(s: Segment) {
  const horizontal = s.dir % 2 === 0;
  const along = horizontal ? s.rect.x1 - s.rect.x0 : s.rect.z1 - s.rect.z0;
  const across = horizontal ? s.rect.z1 - s.rect.z0 : s.rect.x1 - s.rect.x0;
  assert.ok(Math.abs(across - W) < 1e-9, `lebar segmen ${across}`);
  assert.ok(Math.abs(along - (s.len + W)) < 1e-9, `panjang segmen ${along} vs ${s.len + W}`);
  // Titik masuk/keluar ada di garis tengah.
  const mid = horizontal ? (s.rect.z0 + s.rect.z1) / 2 : (s.rect.x0 + s.rect.x1) / 2;
  assert.ok(Math.abs((horizontal ? s.entry.z : s.entry.x) - mid) < 1e-9);
  assert.ok(Math.abs(s.len - Math.hypot(s.exit.x - s.entry.x, s.exit.z - s.entry.z)) < 1e-9);
}

assert.ok(TURN_RADIUS <= W, "jari-jari busur harus muat di lebar jalan");

const TRACKS = 200;

// ---------------------------------------------------------------- 200 lintasan
for (let seed = 1; seed <= TRACKS; seed++) {
  const track = makeTrack(seed);
  const segs = track.segments;
  assert.ok(segs.length >= 100, `segmen cukup (${segs.length})`);

  // Lurus awal: mobil di tengah segmen pertama, menghadap maju.
  assert.equal(segs[0].dir, 0, "segmen pertama lurus +x");
  assert.ok(segs[0].len >= 9, "lurus awal panjang");
  assert.ok(onPlatform(track, START_CAR), "mobil mulai di atas platform");
  assert.ok(inside(segs[0].rect, START_CAR), "mobil mulai di segmen pertama");

  for (const s of segs) checkShape(s);

  for (let k = 1; k < segs.length; k++) {
    const a = segs[k - 1];
    const b = segs[k];

    // Titik sudut dipakai bersama PERSIS (bukan cuma berdekatan).
    assert.equal(b.entry.x, a.exit.x, `seed ${seed} seg ${k}: x sudut`);
    assert.equal(b.entry.z, a.exit.z, `seed ${seed} seg ${k}: z sudut`);

    // Selalu belok 90°, tidak pernah lurus terus atau U-turn.
    const turn = (b.dir - a.dir + 4) % 4;
    assert.ok(turn === 1 || turn === 3, `seed ${seed} seg ${k}: bukan 90°`);

    // Tidak ada celah: kedua segmen memuat persegi sudut W×W yang sama,
    // dan luas irisannya tepat W².
    const h = W / 2;
    const corner = a.exit;
    for (const p of [
      { x: corner.x - h, z: corner.z - h },
      { x: corner.x + h, z: corner.z - h },
      { x: corner.x - h, z: corner.z + h },
      { x: corner.x + h, z: corner.z + h },
    ]) {
      assert.ok(inside(a.rect, p), `seed ${seed} seg ${k}: persegi sudut tidak di segmen A`);
      assert.ok(inside(b.rect, p), `seed ${seed} seg ${k}: persegi sudut tidak di segmen B`);
    }
    assert.ok(
      Math.abs(overlap(a.rect, b.rect) - W * W) < 1e-9,
      `seed ${seed} seg ${k}: irisan ${overlap(a.rect, b.rect)}`,
    );
    assert.ok(onPlatform(track, corner), `seed ${seed} seg ${k}: sudut bukan platform`);

    // Busur 90° dengan jari-jari TURN_RADIUS harus tetap di atas platform.
    const sign = turn === 1 ? 1 : -1;
    const u = DIRS[a.dir];
    const v = DIRS[b.dir];
    let car = {
      x: corner.x - u.x * TURN_RADIUS,
      z: corner.z - u.z * TURN_RADIUS,
      heading: dirAngle(a.dir),
    };
    assert.ok(inside(a.rect, car), `seed ${seed} seg ${k}: awal busur di luar segmen A`);

    const duration = Math.PI / 2 / TURN_RATE;
    const dt = 0.01;
    for (let t = 0; t < duration; t += dt) {
      assert.ok(
        inside(a.rect, car) || inside(b.rect, car),
        `seed ${seed} seg ${k}: busur keluar platform di t=${t.toFixed(2)}`,
      );
      car = stepCar(car, sign === HELD_TURN, dt);
    }
    // Selesai belok: heading sejajar segmen baru dan posisinya di segmen itu.
    assert.ok(
      angleDiff(car.heading, dirAngle(b.dir)) < TURN_RATE * dt + 1e-9,
      `seed ${seed} seg ${k}: heading akhir ${car.heading}`,
    );
    assert.ok(inside(b.rect, car), `seed ${seed} seg ${k}: ujung busur di luar segmen B`);
    assert.ok(
      Math.hypot(car.x - (corner.x + v.x * TURN_RADIUS), car.z - (corner.z + v.z * TURN_RADIUS)) < 0.05,
      `seed ${seed} seg ${k}: ujung busur tidak R setelah sudut`,
    );
  }

  // Koin selalu ada di atas jalan.
  for (const c of track.coins) {
    assert.ok(onPlatform(track, c), `seed ${seed}: koin di luar jalan (${c.x},${c.z})`);
  }
}

// ------------------------------------------------------------------- ubin
for (const seed of [1, 7, 42, 99, 200]) {
  const track = makeTrack(seed);
  const tiles = tilesOf(track);
  assert.ok(tiles.length > 200, `ubin cukup (${tiles.length})`);
  const keys = new Set(tiles.map(tileKey));
  assert.equal(keys.size, tiles.length, "ubin tidak dobel");
  assert.ok(keys.has("0,0"), "ubin awal ada");
  for (const t of tiles) assert.ok(onPlatform(track, { x: t.i, z: t.j }), `ubin ${t.i},${t.j} di luar jalan`);
  // Urutan gambar: belakang (i+j kecil) dulu.
  for (let k = 1; k < tiles.length; k++) {
    assert.ok(tiles[k - 1].i + tiles[k - 1].j <= tiles[k].i + tiles[k].j);
  }
}

// -------------------------------------------------------------- off-platform
const track = makeTrack(3);
assert.equal(onPlatform(track, { x: 0, z: W }), false);
assert.equal(onPlatform(track, { x: 500, z: -500 }), false);
assert.equal(onPlatform(track, { x: 2, z: 0 }), true);

// ------------------------------------------------------------------- kemudi
assert.equal(SPEED, 4.2);
assert.equal(TURN_RATE, 1.6);
const held = stepCar(START_CAR, true, 0.5);
const free = stepCar(START_CAR, false, 0.5);
assert.ok(Math.abs(held.heading - TURN_RATE * 0.5) < 1e-12, "tahan = putar +");
assert.ok(Math.abs(free.heading + TURN_RATE * 0.5) < 1e-12, "lepas = putar -");
assert.ok(held.z > 0 && free.z < 0, "dua arah berlawanan");
const tiny = stepCar(START_CAR, true, 1e-6);
assert.ok(Math.hypot(tiny.x - START_CAR.x, tiny.z - START_CAR.z) > 0, "mobil maju");
assert.ok(Math.abs(Math.hypot(held.x, held.z) - SPEED * 0.5) < 0.02, "jarak tempuh = kecepatan * waktu");

// -------------------------------------------------------------------- skor
assert.equal(scoreOf(0, 0), 0);
assert.equal(scoreOf(123.9, 3), 123 + 3 * COIN_POINTS);
assert.equal(scoreOf(10, 0), 10);
assert.equal(COIN_POINTS, 100);

// -------------------------------------------------------------------- koin
const coins = [{ x: 2, z: 0 }, { x: 20, z: 0 }, { x: 2.5, z: 0 }];
assert.deepEqual(coinsHit(coins, new Set(), { x: 0, z: 0 }), []);
assert.deepEqual(coinsHit(coins, new Set(), { x: 1, z: 0 }), [0]);
assert.deepEqual(coinsHit(coins, new Set([0]), { x: 1, z: 0 }), []);
assert.deepEqual(coinsHit(coins, new Set(), { x: 1.5, z: 0 }), [0, 2]);
assert.deepEqual(coinsHit(coins, new Set(), { x: 20, z: 0 }, 0.1), [1]);

console.log(`test-driftboss OK: ${TRACKS} lintasan, ${makeTrack(1).segments.length} segmen/lintasan`);

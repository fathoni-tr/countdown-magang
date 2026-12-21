import assert from "node:assert/strict";
import {
  CACTUS_LARGE,
  CACTUS_SMALL,
  CLEAR_TIME,
  CLOUD,
  DINO_DEAD,
  DINO_DUCK_A,
  DINO_DUCK_B,
  DINO_RUN_A,
  DINO_RUN_B,
  DINO_STAND,
  DINO_X,
  GRAVITY,
  GROUND_Y,
  HITBOX,
  JUMP_VELOCITY,
  MAX_DUPLICATION,
  MAX_JUMP_HEIGHT,
  MAX_SPEED,
  MIN_JUMP_HEIGHT,
  OBSTACLE_TYPES,
  PTERO_DOWN,
  PTERO_UP,
  START_SPEED,
  collides,
  createWorld,
  dinoBoxes,
  gapRange,
  makeObstacle,
  pickKind,
  pressJump,
  scoreOf,
  speedAfter,
  step,
  stepDino,
  type Dino,
  type Obstacle,
  type ObstacleKind,
  type Sprite,
  type SpriteBox,
} from "../lib/dinorun";

/* ---------- sprite rapi & kotak tabrakan di dalam piksel ---------- */

const sprites: Record<string, Sprite> = {
  DINO_STAND, DINO_RUN_A, DINO_RUN_B, DINO_DEAD, DINO_DUCK_A, DINO_DUCK_B,
  CACTUS_SMALL, CACTUS_LARGE, PTERO_UP, PTERO_DOWN, CLOUD,
};
for (const [name, s] of Object.entries(sprites)) {
  const w = s[0]!.length;
  for (const row of s) {
    assert.equal(row.length, w, `${name}: semua baris sama lebar`);
    assert.match(row, /^[.#]+$/, `${name}: hanya . dan #`);
  }
}
assert.equal(DINO_RUN_A.length, DINO_STAND.length, "bingkai lari setinggi bingkai berdiri");
assert.equal(DINO_DUCK_A.length, DINO_DUCK_B.length);
assert.equal(PTERO_UP.length, PTERO_DOWN.length);

const fill = (s: Sprite, [x, y, w, h]: SpriteBox) => {
  let on = 0;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (s[j]?.[i] === "#") on++;
  return on / (w * h);
};
const boxSprites: [readonly SpriteBox[], Sprite, string][] = [
  [HITBOX.stand, DINO_STAND, "stand"],
  [HITBOX.duck, DINO_DUCK_A, "duck"],
  [HITBOX.small, CACTUS_SMALL, "small"],
  [HITBOX.large, CACTUS_LARGE, "large"],
  [HITBOX.pteroUp, PTERO_UP, "pteroUp"],
  [HITBOX.pteroDown, PTERO_DOWN, "pteroDown"],
];
for (const [boxes, s, name] of boxSprites) {
  assert.ok(boxes.length >= 2, `${name}: lebih dari satu kotak`);
  for (const b of boxes) {
    assert.ok(b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= s[0]!.length && b[1] + b[3] <= s.length, `${name}: kotak ${b} di dalam sprite`);
    assert.ok(fill(s, b) >= 0.55, `${name}: kotak ${b} terisi ${fill(s, b).toFixed(2)} (harus >= 0.55, adil)`);
  }
}

/* ---------- tabrakan ---------- */

const dino = (over: Partial<Dino> = {}): Dino => ({
  lift: 0, vy: 0, jumping: false, reachedMin: false, speedDrop: false, ducking: false, jumpBuffer: 0, ...over,
});
const rnd0 = () => 0;
const at = (kind: ObstacleKind, x: number, size = 1, lane = 0): Obstacle => {
  const o = makeObstacle(kind, size, x, START_SPEED, rnd0);
  if (kind === "ptero") {
    const ys = [106, 82, 50];
    o.lane = lane;
    o.y = ys[lane]!;
  }
  return o;
};

assert.ok(collides(dino(), at("small", DINO_X + 10)), "kaktus kecil di kaki = tabrakan");
assert.ok(collides(dino(), at("large", DINO_X + 4, 3)), "kaktus besar berjejer = tabrakan");
assert.ok(!collides(dino(), at("small", DINO_X + 200)), "kaktus jauh = aman");
assert.ok(!collides(dino({ lift: 40, jumping: true }), at("small", DINO_X + 10)), "melompat di atas kaktus kecil");
assert.ok(!collides(dino({ lift: 56, jumping: true }), at("large", DINO_X + 10)), "melompat di atas kaktus besar");
assert.ok(collides(dino({ lift: 20, jumping: true }), at("large", DINO_X + 10)), "lompatan terlalu rendah kena kaktus besar");
// Sudut kotak luar menyentuh, tapi piksel tidak: ujung ekor vs duri kaktus.
assert.ok(!collides(dino(), at("small", DINO_X - 14)), "kaktus di belakang ekor tidak dihitung");
// Ujung kepala dino hampir menyentuh lengan kaktus besar yang jauh di depan.
assert.ok(!collides(dino({ lift: 30, jumping: true }), at("large", DINO_X + 44)), "kotak luar bersinggungan, kotak detail tidak");

for (const t of [0, 10]) {
  assert.ok(collides(dino(), at("ptero", DINO_X + 20, 1, 0), t), "ptero rendah kena dino berdiri");
  assert.ok(collides(dino(), at("ptero", DINO_X + 20, 1, 1), t), "ptero tengah kena dino berdiri");
  assert.ok(!collides(dino({ ducking: true }), at("ptero", DINO_X + 20, 1, 1), t), "merunduk lolos ptero tengah");
  assert.ok(!collides(dino(), at("ptero", DINO_X + 20, 1, 2), t), "ptero tinggi lewat di atas kepala");
  assert.ok(collides(dino({ lift: 40, jumping: true }), at("ptero", DINO_X + 20, 1, 2), t), "melompat ke ptero tinggi = tabrakan");
}
const duck = dinoBoxes(dino({ ducking: true }));
const stand = dinoBoxes(dino());
assert.ok(Math.min(...duck.map((b) => b.y)) > Math.min(...stand.map((b) => b.y)), "merunduk lebih rendah");

/* ---------- fisika lompat ---------- */

function jumpPeak(holdFrames: number, speed = START_SPEED) {
  const d = dino();
  const w = createWorld(600, 1);
  w.dino = d;
  w.speed = speed;
  pressJump(w);
  let peak = 0;
  let frames = 0;
  while (d.jumping && frames < 500) {
    stepDino(d, 1, { jumpHeld: frames < holdFrames, downHeld: false }, speed);
    peak = Math.max(peak, d.lift);
    frames++;
  }
  return { peak, frames };
}
const full = jumpPeak(999);
const short = jumpPeak(0);
const v0 = JUMP_VELOCITY + START_SPEED / 10;
assert.ok(full.peak > MAX_JUMP_HEIGHT && full.peak < (v0 * v0) / (2 * GRAVITY), `tinggi lompat penuh ${full.peak.toFixed(1)} dibatasi`);
assert.ok(full.peak > 56 + 10, "lompat penuh cukup untuk kaktus besar");
assert.ok(short.peak >= MIN_JUMP_HEIGHT, "lompat pendek tetap melewati tinggi minimum");
assert.ok(short.peak < full.peak * 0.75, `lompat pendek lebih rendah (${short.peak.toFixed(1)} vs ${full.peak.toFixed(1)})`);
assert.ok(short.peak > 50, "lompat pendek cukup untuk kaktus kecil");
assert.ok(short.frames < full.frames, "lompat pendek lebih singkat");
{
  // Tekan bawah di udara = jatuh cepat.
  const d = dino();
  const w = createWorld(600, 1);
  w.dino = d;
  pressJump(w);
  for (let i = 0; i < 8; i++) stepDino(d, 1, { jumpHeld: true, downHeld: false }, START_SPEED);
  let n = 0;
  while (d.jumping && n < 500) {
    stepDino(d, 1, { jumpHeld: false, downHeld: true }, START_SPEED);
    n++;
  }
  assert.ok(n < full.frames - 8, "jatuh cepat lebih singkat dari lompatan penuh");
  assert.equal(d.ducking, true, "mendarat langsung merunduk kalau bawah masih ditahan");
}
{
  // Lompatan yang ditekan tepat sebelum mendarat ditabung.
  const w = createWorld(600, 1);
  pressJump(w);
  let frames = 0;
  while (w.dino.lift > 3 || frames < 5) {
    stepDino(w.dino, 1, { jumpHeld: true, downHeld: false }, START_SPEED);
    frames++;
  }
  pressJump(w);
  for (let i = 0; i < 4; i++) stepDino(w.dino, 1, { jumpHeld: true, downHeld: false }, START_SPEED);
  assert.ok(w.dino.jumping && w.dino.lift > 0, "lompatan buffer langsung terpakai saat mendarat");
}

/* ---------- kecepatan & skor ---------- */

assert.equal(speedAfter(0), START_SPEED);
assert.equal(speedAfter(1e7), MAX_SPEED);
{
  const w = createWorld(600, 3);
  for (let i = 0; i < 60; i++) step(w, 1, { jumpHeld: false, downHeld: false });
  assert.equal(w.obstacles.length, 0, "awal permainan bebas rintangan");
  assert.ok(scoreOf(w) > 5 && scoreOf(w) < 12, `skor ~9 per detik di awal (${scoreOf(w)})`);
}

/* ---------- pembuat rintangan ---------- */

for (let i = 0; i < 2000; i++) {
  const r = Math.random;
  const k = pickKind(["small", "small"], 10, r);
  assert.notEqual(k, "small", "tidak lebih dari 2 jenis sama berturut-turut");
  assert.notEqual(pickKind([], 7, r), "ptero", "ptero belum muncul saat masih lambat");
}
for (const kind of ["small", "large", "ptero"] as const) {
  const [lo, hi] = gapRange(kind, 40, 8);
  assert.ok(lo >= OBSTACLE_TYPES[kind].minGap * 0.6 && hi > lo, `${kind}: rentang jarak masuk akal`);
}

/* ---------- simulasi: jarak antar rintangan & bot ---------- */

/**
 * Bot yang bermain seperti manusia cermat: lompat selambat mungkin, tahan
 * tombol hanya setinggi yang perlu, jatuh cepat setelah lewat, merunduk untuk
 * ptero tengah, abaikan ptero tinggi. Kalau bot ini sering mati, generator
 * membuat susunan yang tidak adil.
 */
function riseFrames(speed: number, need: number) {
  const w = createWorld(600, 1);
  w.speed = speed;
  pressJump(w);
  let n = 0;
  while (w.dino.lift < need && n < 60) {
    stepDino(w.dino, 1, { jumpHeld: true, downHeld: false }, speed);
    n++;
    if (w.dino.vy < 0) return 99;
  }
  return n;
}
function bot(w: ReturnType<typeof createWorld>) {
  const d = w.dino;
  const input = { jumpHeld: false, downHeld: false };
  const o = w.obstacles.find((x) => x.x + x.w > DINO_X + 2);
  if (!o) {
    input.downHeld = d.jumping;
    return input;
  }
  const dist = o.x - (DINO_X + 42);
  if (o.kind === "ptero" && o.lane === 2) {
    input.downHeld = d.jumping;
    return input;
  }
  if (o.kind === "ptero" && o.lane === 1) {
    input.downHeld = dist < w.speed * 30;
    return input;
  }
  const need = (o.kind === "ptero" ? GROUND_Y - o.y : o.h) + 4;
  if (d.jumping) {
    if (dist > 0 && d.vy <= 0 && dist < w.speed * 30) input.downHeld = true;
    else input.jumpHeld = d.lift < need + 8;
    return input;
  }
  if (dist <= w.speed * (riseFrames(w.speed, need) + 1)) {
    pressJump(w);
    input.jumpHeld = true;
  }
  return input;
}

const SEEDS = 60;
let survived = 0;
let spawned = 0;
let pteros = 0;
for (let seed = 1; seed <= SEEDS; seed++) {
  const w = createWorld(600, seed);
  let prevCount = 0;
  let kinds: ObstacleKind[] = [];
  let crashed = false;
  for (let f = 0; f < 60 * 120 && !crashed; f++) {
    const before = w.obstacles.slice();
    const tailBefore = w.tail ? { ...w.tail } : null;
    const speedBefore = w.speed;
    crashed = step(w, 1, bot(w));
    if (w.obstacles.length > 0 && w.time < CLEAR_TIME) assert.fail("rintangan muncul sebelum CLEAR_TIME");
    const fresh = w.obstacles.filter((o) => !before.includes(o));
    for (const o of fresh) {
      spawned++;
      kinds.push(o.kind);
      if (o.kind === "ptero") {
        pteros++;
        assert.ok(w.speed >= OBSTACLE_TYPES.ptero.minSpeed, "ptero hanya setelah cukup cepat");
        assert.equal(o.size, 1);
      } else {
        assert.ok(o.size >= 1 && o.size <= 3);
        if (w.speed < OBSTACLE_TYPES[o.kind].multipleSpeed) assert.equal(o.size, 1, "belum boleh berjejer");
        assert.equal(o.y + o.h, 140, "kaktus berdiri di tanah");
      }
      const [lo, hi] = gapRange(o.kind, o.w, speedBefore);
      assert.ok(o.gap >= lo && o.gap <= hi, `seed ${seed}: gap ${o.gap} di [${lo}, ${hi}]`);
      if (tailBefore) {
        // Jarak dari tepi kanan rintangan sebelumnya (walau sudah keluar layar).
        const space = o.x - (tailBefore.end - speedBefore);
        assert.ok(space >= tailBefore.gap - 1e-6, `seed ${seed}: jarak ${space.toFixed(0)} >= gap ${tailBefore.gap}`);
      }
      const prev = before[before.length - 1];
      if (prev) {
        const space = o.x - (prev.x + prev.w);
        // Selalu ada waktu mendarat lalu lompat lagi pada kecepatan saat itu.
        const v = JUMP_VELOCITY + w.speed / 10;
        const air = (2 * v) / GRAVITY;
        assert.ok(space > w.speed * air * 0.45, `seed ${seed}: celah ${space.toFixed(0)} cukup untuk lompat ulang`);
      }
    }
    if (kinds.length > MAX_DUPLICATION) {
      const tail = kinds.slice(-(MAX_DUPLICATION + 1));
      assert.ok(!tail.every((k) => k === tail[0]), `seed ${seed}: ${tail.join(",")} berulang`);
    }
    prevCount = w.obstacles.length;
  }
  void prevCount;
  kinds = [];
  if (!crashed) survived++;
}
assert.ok(spawned > 1000, `cukup banyak rintangan dibuat (${spawned})`);
assert.ok(pteros > 20, `ptero muncul (${pteros})`);
assert.ok(survived >= SEEDS * 0.9, `bot sederhana bertahan 2 menit di ${survived}/${SEEDS} seed (permainan adil)`);

console.log(`dinorun: ok (${spawned} rintangan, ${pteros} ptero, bot lolos ${survived}/${SEEDS})`);
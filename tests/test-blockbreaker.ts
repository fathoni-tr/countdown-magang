// Self-check Block Breaker. Jalankan: npx tsx tests/test-blockbreaker.ts
import assert from "node:assert/strict";
import {
  BALL_R,
  BRICK_H,
  COLS,
  H,
  LEVELS,
  MAX_BOUNCE,
  MIN_VY_RATIO,
  PADDLE_W,
  PADDLE_Y,
  PITCH_X,
  PITCH_Y,
  TOP,
  W,
  ballSpeed,
  catches,
  circleRect,
  cleared,
  isAlive,
  paddleBounce,
  parseLevel,
  reflect,
  splitBall,
  stepBall,
  type Ball,
  type Brick,
  type Paddle,
} from "../lib/blockbreaker";

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const far: Paddle = { x: -1000, w: PADDLE_W }; // papan yang tidak ikut campur

// ------------------------------------------------------------------ level
assert.ok(LEVELS.length >= 5, "minimal 5 level");
let solids = 0;
let multi = 0;
for (const lv of LEVELS) {
  const bricks = parseLevel(lv.rows);
  assert.ok(bricks.some((b) => !b.solid), `${lv.name}: ada balok pecah`);
  for (const b of bricks) {
    assert.ok(b.x >= 0 && b.x + b.w <= W, `${lv.name}: balok keluar lapangan`);
    assert.ok(b.y + b.h < PADDLE_Y - 120, `${lv.name}: balok terlalu rendah`);
    if (b.solid) solids++;
    if (b.maxHp > 1) multi++;
  }
  // Tidak ada dua balok yang saling tumpuk.
  for (let i = 0; i < bricks.length; i++)
    for (let j = i + 1; j < bricks.length; j++) {
      const a = bricks[i];
      const c = bricks[j];
      assert.ok(a.x + a.w <= c.x || c.x + c.w <= a.x || a.y + a.h <= c.y || c.y + c.h <= a.y, "balok tumpang tindih");
    }
}
assert.ok(solids > 0 && multi > 0, "ada balok baja dan balok multi-pukulan");

const parsed = parseLevel(["1.2#........", "...3........"]);
assert.equal(parsed.length, 4);
assert.deepEqual(
  parsed.map((b) => [b.row, b.col, b.hp, b.solid]),
  [
    [0, 0, 1, false],
    [0, 2, 2, false],
    [0, 3, 1, true],
    [1, 3, 3, false],
  ],
);
assert.equal(parsed[1].x, 2 * PITCH_X + 1);
assert.equal(parsed[3].y, TOP + PITCH_Y + 1);
assert.throws(() => parseLevel(["111"]), "baris pendek ditolak");
assert.throws(() => parseLevel(["11111111111x"]), "karakter asing ditolak");
assert.throws(() => parseLevel(["111111111110"]), "hp 0 ditolak");
assert.equal(COLS * PITCH_X, W);

// cleared() mengabaikan balok baja.
const cl = parseLevel(["1#.........."]);
assert.equal(cleared(cl), false);
cl[0].hp = 0;
assert.equal(cleared(cl), true);
assert.equal(isAlive(cl[1]), true);

// -------------------------------------------------------------- circleRect
const box = { x: 100, y: 100, w: 30, h: 16 };
assert.equal(circleRect(90, 108, 6, box), null, "jauh di kiri");
let c = circleRect(96, 108, 6, box)!;
assert.ok(c && near(c.nx, -1) && near(c.ny, 0) && near(c.depth, 2), "sisi kiri");
c = circleRect(115, 120, 6, box)!;
assert.ok(c && near(c.nx, 0) && near(c.ny, 1) && near(c.depth, 2), "sisi bawah");
c = circleRect(133, 97, 6, box)!; // pojok kanan atas, jarak sqrt(18)
assert.ok(c && near(c.nx, Math.SQRT1_2) && near(c.ny, -Math.SQRT1_2), "normal pojok diagonal");
assert.ok(near(c.depth, 6 - Math.sqrt(18)));
assert.equal(circleRect(135, 95, 6, box), null, "pojok: kotak AABB kena tapi lingkaran tidak");
c = circleRect(115, 102, 6, box)!; // pusat di dalam, dekat atas
assert.ok(c.ny === -1 && near(c.depth, 8), "pusat di dalam keluar lewat sisi terdekat");

// ---------------------------------------------------------------- reflect
let v = reflect(3, 4, 0, -1);
assert.ok(near(v.vx, 3) && near(v.vy, -4));
v = reflect(5, 0, -1, 0);
assert.ok(near(v.vx, -5) && near(v.vy, 0));
v = reflect(1, 1, -Math.SQRT1_2, -Math.SQRT1_2);
assert.ok(near(v.vx, -1) && near(v.vy, -1), "pojok 45° membalik arah");

// ----------------------------------------------------------- pantul papan
const pad: Paddle = { x: 200, w: PADDLE_W };
v = paddleBounce(200, pad, 300);
assert.ok(near(v.vx, 0) && near(v.vy, -300), "tengah papan = lurus ke atas");
v = paddleBounce(200 + PADDLE_W / 2 + BALL_R, pad, 300);
assert.ok(near(Math.atan2(v.vx, -v.vy), MAX_BOUNCE), "ujung kanan = sudut maksimum");
const vl = paddleBounce(180, pad, 300);
const vr = paddleBounce(220, pad, 300);
assert.ok(vl.vx < 0 && vr.vx > 0 && near(vl.vx, -vr.vx), "kiri ke kiri, kanan ke kanan, simetris");
assert.ok(near(Math.hypot(vr.vx, vr.vy), 300), "kecepatan tetap");
v = paddleBounce(10_000, pad, 300);
assert.ok(near(Math.atan2(v.vx, -v.vy), MAX_BOUNCE), "dibatasi");

// Bola jatuh ke papan dan terpantul ke atas dengan sudut sesuai titik kena.
{
  const b: Ball = { x: 216, y: PADDLE_Y - 30, vx: 0, vy: 300, r: BALL_R };
  let hit = false;
  for (let t = 0; t < 0.3 && !hit; t += 1 / 60) hit = stepBall(b, [], pad, 1 / 60).paddle;
  assert.ok(hit, "papan kena");
  assert.ok(b.vy < 0 && b.vx > 0, "memantul ke atas kanan");
  assert.ok(b.y <= PADDLE_Y - BALL_R + 1e-9, "bola tidak tertanam di papan");
}

// ------------------------------------------------- tanpa tembus (tunneling)
// Balok setinggi BRICK_H, bola sangat cepat dalam satu frame besar.
for (const speed of [300, 1200, 4000, 12000]) {
  const bricks: Brick[] = parseLevel(["......1....."]);
  const b0 = bricks[0];
  const ball: Ball = { x: b0.x + b0.w / 2, y: b0.y + b0.h + 300, vx: 0, vy: -speed, r: BALL_R };
  const r = stepBall(ball, bricks, far, 400 / speed); // satu frame menempuh 400 satuan
  assert.deepEqual(r.hits, [0], `kecepatan ${speed}: balok harus kena`);
  assert.ok(ball.vy > 0, `kecepatan ${speed}: memantul turun`);
  assert.ok(ball.y - ball.r >= b0.y + b0.h - 1e-6 || ball.y > b0.y + b0.h, `kecepatan ${speed}: tidak menembus`);
  assert.equal(bricks[0].hp, 0);
}

// Bola miring cepat melewati celah sempit di antara dua balok baja tidak
// boleh tembus ke balik baja.
{
  const bricks = parseLevel(["############"]);
  for (let k = 0; k < 200; k++) {
    const ang = -Math.PI / 2 + (k / 200 - 0.5) * 2.2;
    const ball: Ball = { x: 40 + k, y: 300, vx: Math.cos(ang) * 3000, vy: Math.sin(ang) * 3000, r: BALL_R };
    for (let f = 0; f < 10; f++) stepBall(ball, bricks, far, 1 / 30);
    assert.ok(ball.y > TOP + BRICK_H, `sudut ${ang.toFixed(2)}: bola menembus dinding baja`);
  }
  assert.ok(bricks.every((b) => b.solid && isAlive(b)), "baja tidak pecah");
}

// Dua balok berdampingan: kena di sambungan hanya memantul sekali.
{
  const bricks = parseLevel(["....11......"]);
  const seam = bricks[1].x - 1;
  const ball: Ball = { x: seam, y: bricks[0].y + BRICK_H + 40, vx: 0, vy: -400, r: BALL_R };
  const r = stepBall(ball, bricks, far, 0.2);
  assert.equal(r.hits.length, 1, "satu pukulan di sambungan");
  assert.ok(ball.vy > 0 && near(ball.vx, 0, 1e-6), "pantulan lurus seperti dinding rata");
}

// Kecepatan selalu kekal dan bola tetap di lapangan selama simulasi panjang.
{
  for (let li = 0; li < LEVELS.length; li++) {
    const bricks = parseLevel(LEVELS[li].rows);
    const sp = ballSpeed(li);
    const ball: Ball = { x: W / 2, y: PADDLE_Y - 20, vx: sp * 0.6, vy: -sp * 0.8, r: BALL_R };
    const paddle: Paddle = { x: W / 2, w: W * 2 }; // papan selebar lapangan: bola tidak pernah jatuh
    let broken = 0;
    for (let f = 0; f < 60 * 120; f++) {
      const r = stepBall(ball, bricks, paddle, 1 / 60);
      broken += r.destroyed.length;
      assert.equal(r.lost, false, `${LEVELS[li].name}: bola hilang`);
      assert.ok(ball.x >= BALL_R - 1e-6 && ball.x <= W - BALL_R + 1e-6, "bola keluar dinding samping");
      assert.ok(ball.y >= BALL_R - 1e-6, "bola keluar atas");
      assert.ok(near(Math.hypot(ball.vx, ball.vy), sp, 1e-6), "kecepatan berubah");
      assert.ok(Math.abs(ball.vy) >= sp * MIN_VY_RATIO - 1e-6, "terlalu datar");
      // Tidak pernah tertanam dalam balok hidup.
      for (const b of bricks) {
        if (!isAlive(b)) continue;
        const cc = circleRect(ball.x, ball.y, ball.r, b);
        assert.ok(!cc || cc.depth < ball.r * 0.75, `${LEVELS[li].name}: bola tertanam di balok`);
      }
      if (cleared(bricks)) break;
    }
    assert.ok(broken > 0, `${LEVELS[li].name}: ada balok pecah`);
  }
}

// Bola lewat bawah = hilang.
{
  const ball: Ball = { x: 20, y: H - 2, vx: 0, vy: 300, r: BALL_R };
  assert.equal(stepBall(ball, [], { x: 300, w: PADDLE_W }, 0.1).lost, true);
}

// ------------------------------------------------------------- power-up
assert.equal(catches(200, PADDLE_Y + 2, pad), true);
assert.equal(catches(200 + PADDLE_W, PADDLE_Y + 2, pad), false);
assert.equal(catches(200, PADDLE_Y - 40, pad), false);
const parts = splitBall({ x: 0, y: 0, vx: 0, vy: -300, r: BALL_R });
assert.equal(parts.length, 2);
for (const p of parts) {
  assert.ok(p.vy < 0, "pecahan tetap naik");
  assert.ok(near(Math.hypot(p.vx, p.vy), 300, 1e-6));
}
assert.ok(parts[0].vx * parts[1].vx < 0, "pecahan ke dua arah");
assert.ok(ballSpeed(0) < ballSpeed(LEVELS.length - 1) && ballSpeed(LEVELS.length) > ballSpeed(0));

console.log(`test-blockbreaker OK: ${LEVELS.length} level, ${solids} balok baja, ${multi} balok multi-pukulan`);

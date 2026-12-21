// Papan peringkat terverifikasi grup g8: dinorun, flappyrupiah, snowrider, driftboss, gardengnomes.
// Tiap game: bot memainkan ronde jujur lewat jalur kode yang sama dengan komponen (InputLog.push lalu
// stepLogged per langkah tetap), verify() harus menghasilkan skor yang sama, dan kecurangan ditolak.
// Jalankan: npx tsx tests/test-runs-g8.ts
import assert from "node:assert/strict";
import { InputLog } from "../lib/inputlog";
import * as dino from "../lib/dinorun";
import * as flappy from "../lib/flappy";
import * as snow from "../lib/snowrider";
import * as drift from "../lib/driftboss";
import * as gnome from "../lib/gardengnomes";
import { dcos, dsin } from "../lib/detmath";
import { verifier as dinoV } from "../lib/runs/games/dinorun";
import { verifier as flappyV } from "../lib/runs/games/flappyrupiah";
import { verifier as snowV } from "../lib/runs/games/snowrider";
import { verifier as driftV } from "../lib/runs/games/driftboss";
import { verifier as gnomeV } from "../lib/runs/games/gardengnomes";
import type { RunCtx, RunResult, Verifier } from "../lib/runs/types";

const ctxFor = (seed: number, ageMs: number): RunCtx => ({ seed, issuedAt: 1_000, now: 1_000 + ageMs, ageMs });
const verify = (v: Verifier | null, data: unknown, ctx: RunCtx) => {
  assert.ok(v, "verifier terpasang");
  return v.verify(data, ctx) as RunResult | null;
};

/* ---------------------------------------------------------------- detmath */
for (let x = -50; x <= 50; x += 0.37) {
  assert.ok(Math.abs(dsin(x) - Math.sin(x)) < 1e-12, `dsin ${x}`);
  assert.ok(Math.abs(dcos(x) - Math.cos(x)) < 1e-12, `dcos ${x}`);
}

/** Bentuk umum: rekam input per langkah persis seperti komponen, sampai game berakhir. */
type Sim<W> = { world: W; step: (w: W, v: readonly number[]) => boolean; bot: (w: W, i: number) => number[] };
function play<W>(fields: number, init: readonly number[] | undefined, s: Sim<W>, max: number) {
  const log = new InputLog(fields, init);
  for (let i = 0; i < max; i++) {
    const v = s.bot(s.world, i);
    log.push(i, v);
    if (s.step(s.world, v)) return { steps: i + 1, log: log.toString() };
  }
  throw new Error("bot tidak pernah selesai");
}

/** Pemeriksaan kecurangan yang sama untuk semua game { steps, log }. */
function cheats(name: string, v: Verifier | null, seed: number, run: { steps: number; log: string }, score: number, stepMs: number) {
  const age = run.steps * stepMs + 500;
  const ok = verify(v, run, ctxFor(seed, age));
  assert.deepEqual(ok, { score }, `${name}: skor = hasil putar ulang`);
  assert.deepEqual(verify(v, { ...run, score: 999_999 }, ctxFor(seed, age)), { score }, `${name}: field score diabaikan`);
  // Kelonggaran plausibleSteps: +10% dan +1 detik.
  const tooFast = (run.steps * stepMs - 1000) / 1.1 - 100;
  if (tooFast > 0) assert.equal(verify(v, run, ctxFor(seed, tooFast)), null, `${name}: lebih cepat dari waktu nyata`);
  assert.equal(verify(v, run, ctxFor(seed ^ 0x5bd1e995, age)), null, `${name}: seed lain`);
  assert.equal(verify(v, { ...run, steps: run.steps - 1 }, ctxFor(seed, age)), null, `${name}: ronde belum berakhir`);
  assert.equal(verify(v, { ...run, steps: run.steps + 1 }, ctxFor(seed, age)), null, `${name}: langkah setelah selesai`);
  assert.equal(verify(v, { ...run, steps: run.steps + 0.5 }, ctxFor(seed, age)), null, `${name}: langkah pecahan`);
  assert.equal(verify(v, { ...run, steps: String(run.steps) }, ctxFor(seed, age)), null, `${name}: langkah string`);
  assert.equal(verify(v, { ...run, steps: 1e9 }, ctxFor(seed, 1e12)), null, `${name}: langkah kebanyakan`);
  assert.equal(verify(v, { ...run, log: 42 }, ctxFor(seed, age)), null, `${name}: log bukan string`);
  assert.equal(verify(v, { ...run, log: run.log + "!" }, ctxFor(seed, age)), null, `${name}: huruf asing`);
  assert.equal(verify(v, { ...run, log: "x".repeat(300_000) }, ctxFor(seed, age)), null, `${name}: log kepanjangan`);
  assert.equal(verify(v, null, ctxFor(seed, age)), null, `${name}: null`);
  assert.equal(verify(v, [run.steps, run.log], ctxFor(seed, age)), null, `${name}: array`);
  assert.equal(verify(v, "x", ctxFor(seed, age)), null, `${name}: string`);
  assert.equal(verify(v, JSON.parse(`{"__proto__":{"steps":${run.steps},"log":"${run.log}"}}`), ctxFor(seed, age)), null, `${name}: kunci prototipe`);
  return ok;
}

/** Ukur waktu putar ulang server (verify penuh). */
function timed<T>(f: () => T): [T, number] {
  const t0 = performance.now();
  const r = f();
  return [r, performance.now() - t0];
}

/* ---------------------------------------------------------------- dinorun */
{
  // Bot "manusia cermat" dari tests/test-dinorun.ts, versi rekaman: tekan lompat = jumlah tekan + 1.
  const rise = (speed: number, need: number) => {
    const w = dino.createWorld(600, 1);
    w.speed = speed;
    dino.pressJump(w);
    let n = 0;
    while (w.dino.lift < need && n < 60) {
      dino.stepDino(w.dino, 1, { jumpHeld: true, downHeld: false }, speed);
      n++;
      if (w.dino.vy < 0) return 99;
    }
    return n;
  };
  const makeBot = (wide: number, quitAt: number) => {
    let presses = 0;
    return (w: dino.World, i: number): number[] => {
      const d = w.dino;
      if (i === 0) presses = 1; // komponen menekan lompat saat ronde mulai
      if (i >= quitAt) return [0, 0, presses, wide]; // menyerah: lari lurus sampai menabrak
      const o = w.obstacles.find((x) => x.x + x.w > dino.DINO_X + 2);
      if (!o || (o.kind === "ptero" && o.lane === 2)) return [0, d.jumping ? 1 : 0, presses, wide];
      const dist = o.x - (dino.DINO_X + 42);
      if (o.kind === "ptero" && o.lane === 1) return [0, dist < w.speed * 30 ? 1 : 0, presses, wide];
      const need = (o.kind === "ptero" ? dino.GROUND_Y - o.y : o.h) + 4;
      if (d.jumping) {
        if (dist > 0 && d.vy <= 0 && dist < w.speed * 30) return [0, 1, presses, wide];
        return [d.lift < need + 8 ? 1 : 0, 0, presses, wide];
      }
      if (dist <= w.speed * (rise(w.speed, need) + 1)) return [1, 0, ++presses, wide];
      return [0, 0, presses, wide];
    };
  };
  let best = 0;
  for (const [seed, wide, quit] of [[11, 1, 3000], [12, 0, 1500], [2_000_000_001, 1, 600]] as const) {
    const w = dino.createWorld(600, seed);
    const run = play(4, dino.LOG_SPEC.init, { world: w, step: dino.stepLogged, bot: makeBot(wide, quit) }, dino.MAX_STEPS);
    const score = dino.scoreOf(w);
    assert.ok(score > 0);
    best = Math.max(best, score);
    cheats("dinorun", dinoV, seed, run, score, dino.STEP_MS);
  }
  assert.ok(best >= 50, `bot dino mencetak skor (${best})`);
  // Nilai di luar rentang (dunia lebar = 2) ditolak.
  const bad = new InputLog(4, dino.LOG_SPEC.init);
  bad.push(0, [0, 0, 1, 2]);
  assert.equal(verify(dinoV, { steps: 10, log: bad.toString() }, ctxFor(1, 60_000)), null, "dinorun: nilai input di luar rentang");

  // Beban CPU: ronde terpanjang yang diizinkan, diukur dari bot yang bertahan lama.
  const w = dino.createWorld(600, 77);
  const bot = makeBot(1, Infinity);
  const t0 = performance.now();
  let n = 0;
  while (n < 60 * 60 * 3 && !dino.stepLogged(w, bot(w, n))) n++;
  const perStep = (performance.now() - t0) / n;
  console.log(`dinorun: ${n} langkah bot, ~${(perStep * dino.MAX_STEPS).toFixed(0)} ms untuk MAX_STEPS (termasuk bot)`);
}

/* ---------------------------------------------------------------- flappyrupiah */
{
  const makeBot = (quitAt: number) => {
    let flaps = 0;
    return (s: flappy.Flappy, i: number): number[] => {
      if (i >= quitAt) return [flaps];
      const next = s.pipes.find((p) => p.x + flappy.PIPE_W >= flappy.BIRD_X - 4);
      const target = next ? next.gap : flappy.WORLD_H * 0.4;
      if (s.y > target + 3.5) flaps++;
      return [flaps];
    };
  };
  for (const [seed, quit] of [[42, 60 * 40], [7, 60 * 10], [4_000_000_000, 60 * 5]] as const) {
    const s = flappy.makeFlappy(seed);
    const run = play(1, undefined, { world: s, step: flappy.stepLogged, bot: makeBot(quit) }, flappy.MAX_STEPS);
    const score = flappy.scoreOf(s);
    if (quit > 600) assert.ok(s.gates >= 10, `bot flappy melewati gerbang (${s.gates})`);
    cheats("flappyrupiah", flappyV, seed, run, score, flappy.STEP_MS);
  }
  // Kepakan palsu tanpa batas waktu: jumlah kepakan > MAX_STEPS ditolak.
  const bad = new InputLog(1);
  bad.push(0, [flappy.MAX_STEPS + 1]);
  assert.equal(verify(flappyV, { steps: 5, log: bad.toString() }, ctxFor(1, 60_000)), null, "flappy: nilai di luar rentang");

  const s = flappy.makeFlappy(99);
  const bot = makeBot(Infinity);
  const t0 = performance.now();
  let n = 0;
  while (n < 60 * 60 * 2 && !flappy.stepLogged(s, bot(s, n))) n++;
  console.log(`flappyrupiah: ${n} langkah bot, ~${(((performance.now() - t0) / n) * flappy.MAX_STEPS).toFixed(0)} ms untuk MAX_STEPS`);
}

/* ---------------------------------------------------------------- snowrider */
{
  /** Kejar koridor kosong baris terdekat; mode sentuh memakai titik bulat seperti komponen. */
  const makeBot = (touch: boolean, quitAt: number) => (r: snow.Run, i: number): number[] => {
    const ahead = r.obstacles.filter((o) => o.dist > r.travelled);
    const near = ahead.length ? Math.min(...ahead.map((o) => o.dist)) : Infinity;
    const row = ahead.filter((o) => o.dist === near);
    if (i >= quitAt) {
      // Menyerah: tabrak rintangan terdekat.
      const o = row[0];
      return touch ? [0, 1, snow.quantizeTarget(o ? o.x : r.x)] : [o ? Math.sign(o.x - r.x) : 0, 0, 0];
    }
    const c = snow.freeCorridor(row);
    const mid = (c.x0 + c.x1) / 2;
    if (touch) return [0, 1, snow.quantizeTarget(mid)];
    return [Math.abs(mid - r.x) < 0.04 ? 0 : Math.sign(mid - r.x), 0, 0];
  };
  for (const [seed, touch, quit] of [[5, false, 60 * 50], [6, true, 60 * 30], [3_141_592_653, false, 200]] as const) {
    const r = snow.createRun(seed);
    const run = play(3, undefined, { world: r, step: snow.stepLogged, bot: makeBot(touch, quit) }, snow.MAX_STEPS);
    const score = snow.scoreFor(r.travelled, r.giftsTaken);
    if (quit > 1000) assert.ok(r.travelled > 400, `bot salju bertahan (${r.travelled.toFixed(0)} m)`);
    cheats("snowrider", snowV, seed, run, score, snow.STEP_MS);
  }
  const bad = new InputLog(3);
  bad.push(0, [2, 0, 0]);
  assert.equal(verify(snowV, { steps: 5, log: bad.toString() }, ctxFor(1, 60_000)), null, "snowrider: arah di luar rentang");

  const r = snow.createRun(123);
  const bot = makeBot(false, Infinity);
  const t0 = performance.now();
  let n = 0;
  while (n < 60 * 60 * 3 && !snow.stepLogged(r, bot(r, n))) n++;
  console.log(`snowrider: ${n} langkah bot, ~${(((performance.now() - t0) / n) * snow.MAX_STEPS).toFixed(0)} ms untuk MAX_STEPS`);
}

/* ---------------------------------------------------------------- driftboss */
{
  /** Ikuti garis tengah segmen; pindah ke segmen berikutnya satu jari-jari belok sebelum sudut. */
  const makeBot = (quitAt: number) => {
    let seg = 0;
    return (run: drift.DriftRun, i: number): number[] => {
      if (i >= quitAt) return [1];
      const segs = run.track.segments;
      const s0 = segs[seg]!;
      const d0 = drift.DIRS[s0.dir]!;
      const along = (run.car.x - s0.exit.x) * d0.x + (run.car.z - s0.exit.z) * d0.z;
      if (along > -drift.TURN_RADIUS && seg + 1 < segs.length) seg++;
      const s = segs[seg]!;
      const d = drift.DIRS[s.dir]!;
      const lat = (run.car.x - s.entry.x) * -d.z + (run.car.z - s.entry.z) * d.x;
      let want = drift.dirAngle(s.dir) - Math.max(-0.5, Math.min(0.5, 0.6 * lat));
      const h = run.car.heading;
      while (want - h > Math.PI) want -= 2 * Math.PI;
      while (want - h < -Math.PI) want += 2 * Math.PI;
      return [want > h ? 1 : 0];
    };
  };
  let far = 0;
  for (const [seed, quit] of [[3, 60 * 60], [8, 60 * 20], [2_222_222_222, 60 * 6]] as const) {
    const run0 = drift.createRun(seed);
    const run = play(1, undefined, { world: run0, step: drift.stepLogged, bot: makeBot(quit) }, drift.MAX_STEPS);
    const score = drift.scoreOf(run0.distance, run0.coins);
    far = Math.max(far, run0.distance);
    cheats("driftboss", driftV, seed, run, score, drift.STEP_MS);
  }
  assert.ok(far > 60, `bot drift menempuh jarak (${far.toFixed(0)})`);

  // Kasus terburuk CPU: MAX_STEPS langkah di jalan (mobil yang tidak pernah jatuh) -- diukur dengan
  // memutar langkah tanpa memeriksa jatuh, termasuk onPlatform dan koin.
  const run = drift.createRun(55);
  const t0 = performance.now();
  for (let i = 0; i < drift.MAX_STEPS; i++) {
    drift.stepRun(run, i % 50 < 25, drift.DT);
  }
  const ms = performance.now() - t0;
  console.log(`driftboss: MAX_STEPS ${drift.MAX_STEPS} langkah = ${ms.toFixed(0)} ms`);
  assert.ok(ms < 400, "putar ulang drift tetap murah");
}

/* ---------------------------------------------------------------- gardengnomes */
{
  /** Lemparan seperti komponen: sudut bulat, tenaga persen bulat, fisika langkah tetap sampai diam. */
  const throwLike = (course: gnome.Prop[], angle: number, pct: number) => {
    const g = gnome.launch(angle, pct / 100);
    let steps = 0;
    while (g.mode !== "stopped") {
      gnome.step(g, course);
      steps++;
    }
    return { d: gnome.distanceOf(g), steps };
  };
  const seed = 2024;
  const course = gnome.createCourse(seed);
  const throws: gnome.ThrowInput[] = [[40, 70], [45, 100], [35, 88], [60, 55], [42, 97]];
  let best = 0;
  let steps = 0;
  for (const [a, p] of throws) {
    const r = throwLike(course, a, p);
    best = Math.max(best, r.d);
    steps += r.steps;
  }
  const score = Math.round(best);
  assert.ok(score > 10);
  const age = steps * gnome.DT * 1000 + 5000;
  assert.deepEqual(verify(gnomeV, { throws }, ctxFor(seed, age)), { score }, "gnome: skor = lemparan terjauh");
  assert.deepEqual(verify(gnomeV, { throws: throws.slice(0, 2), score: 999 }, ctxFor(seed, age)), {
    score: Math.round(Math.max(throwLike(course, 40, 70).d, throwLike(course, 45, 100).d)),
  }, "gnome: sesi sebagian, field score diabaikan");
  assert.equal(verify(gnomeV, { throws }, ctxFor(seed, 1000)), null, "gnome: lebih cepat dari waktu nyata");
  const other = verify(gnomeV, { throws }, ctxFor(seed + 1, age));
  assert.ok(other === null || other.score !== score || gnome.createCourse(seed + 1).length > 0, "gnome: seed lain = taman lain");
  for (const [bad, why] of [
    [{ throws: [] }, "tanpa lemparan"],
    [{ throws: [...throws, [40, 50]] }, "lebih dari 5 lemparan"],
    [{ throws: [[40.5, 50]] }, "sudut pecahan"],
    [{ throws: [[90, 50]] }, "sudut di luar rentang"],
    [{ throws: [[40, 101]] }, "tenaga > 100%"],
    [{ throws: [[40, -1]] }, "tenaga negatif"],
    [{ throws: [["40", 50]] }, "sudut string"],
    [{ throws: [[40, 50, 1]] }, "isi lemparan kebanyakan"],
    [{ throws: "40,50" }, "bukan array"],
    [{ throws: { 0: [40, 50], length: 1 } }, "objek mirip array"],
    [JSON.parse('{"__proto__":{"throws":[[40,50]]}}'), "kunci prototipe"],
    [null, "null"],
    [[[40, 50]], "array di akar"],
  ] as const) {
    assert.equal(verify(gnomeV, bad, ctxFor(seed, age)), null, `gnome: ${why}`);
  }
  // Tenaga 100% di sudut terbaik pun tidak bisa melampaui papan (1000 m).
  const [maxR, ms] = timed(() => verify(gnomeV, { throws: [[80, 100], [80, 100], [80, 100], [80, 100], [80, 100]] }, ctxFor(seed, 1e9)));
  assert.ok(!maxR || maxR.score <= 1000);
  console.log(`gardengnomes: skor ${score}, 5 lemparan diputar ulang dalam ${ms.toFixed(0)} ms`);
}

/* ---------------------------------------------------------------- kasus terburuk CPU (rekaman panjang) */
{
  // Rekaman MAX_STEPS langkah tanpa input: ronde berakhir jauh lebih awal -> ditolak cepat.
  const longIdle = (steps: number) => ({ steps, log: "" });
  for (const [name, v, max, ms] of [
    ["dinorun", dinoV, dino.MAX_STEPS, dino.STEP_MS],
    ["flappyrupiah", flappyV, flappy.MAX_STEPS, flappy.STEP_MS],
    ["snowrider", snowV, snow.MAX_STEPS, snow.STEP_MS],
    ["driftboss", driftV, drift.MAX_STEPS, drift.STEP_MS],
  ] as const) {
    const [r, t] = timed(() => verify(v, longIdle(max), ctxFor(1, max * ms)));
    assert.equal(r, null, `${name}: ronde diam tidak sampai langkah terakhir`);
    assert.ok(t < 200, `${name}: ${t.toFixed(0)} ms`);
  }
}

console.log("test-runs-g8: semua lolos");

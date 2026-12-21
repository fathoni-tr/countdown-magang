import assert from "node:assert/strict";
import {
  DT,
  GRAVITY,
  LAUNCH_Y,
  MAX_ANGLE,
  MAX_SPEED,
  MAX_TIME,
  MIN_ANGLE,
  MIN_SPEED,
  MUSH_H,
  MUSH_MIN_VY,
  RESTITUTION,
  createCourse,
  energyOf,
  fmtM,
  launch,
  previewPath,
  simulate,
  speedFor,
  step,
  surfaceAt,
  type Gnome,
  type Prop,
} from "../lib/gardengnomes";

const FLAT: Prop[] = [];

/* ---------- lontaran ---------- */

assert.equal(speedFor(0), MIN_SPEED);
assert.equal(speedFor(1), MAX_SPEED);
assert.equal(speedFor(2), MAX_SPEED, "tenaga dijepit ke 1");
{
  const g = launch(45, 1);
  assert.ok(Math.abs(g.vx - g.vy) < 1e-9, "45° = komponen sama");
  assert.equal(g.y, LAUNCH_Y);
  const lo = launch(-30, 0.5);
  const hi = launch(170, 0.5);
  assert.ok(Math.abs(Math.atan2(lo.vy, lo.vx) * (180 / Math.PI) - MIN_ANGLE) < 1e-9, "sudut dijepit bawah");
  assert.ok(Math.abs(Math.atan2(hi.vy, hi.vx) * (180 / Math.PI) - MAX_ANGLE) < 1e-9, "sudut dijepit atas");
}

/* ---------- determinisme ---------- */

const course = createCourse(1234);
assert.deepEqual(createCourse(1234), course, "seed sama = taman sama");
assert.notDeepEqual(createCourse(99), course, "seed beda = taman beda");
for (const [a, p] of [
  [45, 1],
  [30, 0.6],
  [70, 0.85],
  [15, 0.2],
] as const) {
  const r1 = simulate(a, p, course);
  const r2 = simulate(a, p, course);
  assert.equal(r1.distance, r2.distance, `lemparan ${a}°/${p} identik`);
  assert.equal(r1.steps, r2.steps);
  assert.deepEqual(r1.events, r2.events);
}

/* ---------- taman ---------- */

for (const seed of [1, 2, 3, 42, 777, 2026]) {
  const c = createCourse(seed);
  assert.ok(c[0]!.x >= 28, "benda pertama tidak terlalu dekat");
  for (let i = 1; i < c.length; i++) {
    assert.ok(c[i]!.x > c[i - 1]!.x + c[i - 1]!.w + 10, `benda ${seed}/${i} tidak bertumpuk`);
    if (c[i]!.kind === "pond") assert.ok(c[i]!.x >= 45, "kolam tidak di awal");
  }
  const kinds = new Set(c.map((p) => p.kind));
  assert.equal(kinds.size, 4, `semua jenis muncul (seed ${seed})`);
}
{
  const c: Prop[] = [
    { kind: "flowers", x: 10, w: 5 },
    { kind: "pond", x: 30, w: 4 },
  ];
  assert.equal(surfaceAt(c, 5), "grass");
  assert.equal(surfaceAt(c, 12), "flowers");
  assert.equal(surfaceAt(c, 31), "pond");
  assert.equal(surfaceAt(c, 40), "grass");
}

/* ---------- energi: tiap pantulan kehilangan energi ---------- */

{
  const g = launch(55, 1);
  let prevE = energyOf(g);
  let bounces = 0;
  let maxSeen = energyOf(g);
  let lastVy = 0;
  while (g.mode !== "stopped") {
    const before = energyOf(g);
    const vyBefore = g.vy;
    const ev = step(g, FLAT);
    // Di rumput datar energi tidak pernah naik.
    assert.ok(energyOf(g) <= before + 1e-9, "energi tidak bertambah");
    maxSeen = Math.max(maxSeen, energyOf(g));
    for (const e of ev) {
      if (e.type === "bounce") {
        bounces++;
        // Laju naik setelah pantulan = RESTITUTION × laju jatuh.
        assert.ok(Math.abs(g.vy - -vyBefore * RESTITUTION) < GRAVITY * DT * 2, "pantulan sesuai koefisien");
        const e2 = energyOf(g);
        assert.ok(e2 < prevE * 0.9, `pantulan ${bounces} membuang energi (${e2.toFixed(1)} < ${prevE.toFixed(1)})`);
        prevE = e2;
        if (lastVy) assert.ok(g.vy < lastVy, "pantulan makin rendah");
        lastVy = g.vy;
      }
    }
  }
  assert.ok(bounces >= 2, `memantul beberapa kali (${bounces})`);
  assert.equal(g.reason, "rest");
  assert.equal(energyOf(g), 0, "berhenti = energi nol di tanah");
  assert.ok(maxSeen <= energyOf(launch(55, 1)) + 1e-9);
}

/* ---------- jarak masuk akal & monoton terhadap tenaga ---------- */

{
  let prev = -1;
  for (let p = 0; p <= 1.0001; p += 0.1) {
    const d = simulate(40, p, FLAT).distance;
    assert.ok(d > prev, `tenaga ${p.toFixed(1)} lebih jauh (${d.toFixed(1)} > ${prev.toFixed(1)})`);
    prev = d;
  }
  const full = simulate(40, 1, FLAT).distance;
  assert.ok(full > 80 && full < 250, `lemparan penuh di rumput datar wajar: ${full.toFixed(1)} m`);
  const weak = simulate(40, 0, FLAT).distance;
  assert.ok(weak > 3 && weak < 28, `lemparan lemah tidak sampai benda pertama: ${weak.toFixed(1)} m`);
  // 45° lebih jauh dari sudut ekstrem.
  assert.ok(simulate(40, 1, FLAT).distance > simulate(MIN_ANGLE, 1, FLAT).distance);
  assert.ok(simulate(40, 1, FLAT).distance > simulate(MAX_ANGLE, 1, FLAT).distance);
}

/* ---------- benda taman ---------- */

{
  // Kolam menghentikan lemparan di dalam kolam.
  const free = simulate(45, 0.6, FLAT);
  const pond: Prop[] = [{ kind: "pond", x: 20, w: 200 }];
  const r = simulate(45, 0.6, pond);
  assert.equal(r.reason, "pond");
  assert.ok(r.distance >= 20 && r.distance < free.distance, "berhenti di kolam");
  assert.ok(r.events.some((e) => e.type === "splash"));
}
{
  // Bedeng bunga memperpendek jarak dibanding rumput.
  const free = simulate(45, 0.6, FLAT);
  const bed: Prop[] = [{ kind: "flowers", x: 10, w: 200 }];
  const r = simulate(45, 0.6, bed);
  assert.equal(r.reason, "rest");
  assert.ok(r.distance < free.distance, `bunga memperlambat (${r.distance.toFixed(1)} < ${free.distance.toFixed(1)})`);
  assert.ok(r.events.some((e) => e.type === "flowers"));
}
{
  // Jamur memantulkan ke atas dengan laju minimum dan menambah jarak.
  const free = simulate(45, 0.5, FLAT);
  const land = free.events.find((e) => e.type === "bounce")!.x;
  const mush: Prop[] = [{ kind: "mushroom", x: land - 2.4, w: 1.8 }];
  const g: Gnome = launch(45, 0.5);
  let hit = false;
  while (g.mode !== "stopped") {
    for (const e of step(g, mush)) {
      if (e.type === "mushroom") {
        hit = true;
        assert.equal(g.y, MUSH_H);
        assert.ok(g.vy >= MUSH_MIN_VY, "jamur melontar tinggi");
      }
    }
  }
  assert.ok(hit, "kurcaci mengenai jamur");
  assert.ok(g.x > free.distance, `jamur menambah jarak (${g.x.toFixed(1)} > ${free.distance.toFixed(1)})`);
}
{
  // Penyiram memberi dorongan sekali saja.
  const free = simulate(30, 0.3, FLAT);
  const spr: Prop[] = [{ kind: "sprinkler", x: free.distance - 4, w: 0.6 }];
  const r = simulate(30, 0.3, spr);
  assert.equal(r.events.filter((e) => e.type === "sprinkler").length, 1, "penyiram sekali pakai");
  assert.ok(r.distance > free.distance + 10, "penyiram mendorong jauh");
}

/* ---------- selalu berhenti ---------- */

{
  const limit = Math.ceil(MAX_TIME / DT) + 2;
  for (const seed of [3, 11, 58, 404, 9001]) {
    const c = createCourse(seed);
    for (let a = MIN_ANGLE; a <= MAX_ANGLE; a += 7) {
      for (let p = 0; p <= 1; p += 0.25) {
        const r = simulate(a, p, c);
        assert.ok(r.steps < limit, `berhenti (seed ${seed}, ${a}°, ${p})`);
        assert.ok(Number.isFinite(r.distance) && r.distance >= 0);
        assert.notEqual(r.reason, "timeout", `tidak kena batas waktu (seed ${seed}, ${a}°, ${p})`);
      }
    }
  }
  // Langkah setelah berhenti tidak mengubah apa pun.
  const g = launch(45, 1);
  while (g.mode !== "stopped") step(g, FLAT);
  const snap = JSON.stringify(g);
  assert.deepEqual(step(g, FLAT), []);
  assert.equal(JSON.stringify(g), snap);
  // Batas waktu mutlak.
  const stuck: Gnome = { ...launch(45, 1), t: MAX_TIME - DT / 2 };
  step(stuck, FLAT);
  assert.equal(stuck.reason, "timeout");
}

/* ---------- pratinjau ---------- */

{
  const pts = previewPath(45, 1);
  assert.ok(pts.length > 5);
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i]!.x > pts[i - 1]!.x, "pratinjau bergerak maju");
  assert.ok(pts.every((p) => p.y > 0));
}

assert.equal(fmtM(12.38), "12,3");
assert.equal(fmtM(0), "0,0");

console.log("gardengnomes OK");

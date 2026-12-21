// Fisika Garden Gnomes: kurcaci dilontarkan ketapel, terbang, memantul,
// menggelinding, dan berinteraksi dengan benda di taman. Semua satuan meter,
// detik, dan derajat (sudut lontaran). Langkah waktu tetap (DT) supaya hasil
// lemparan identik di setiap perangkat dan bisa dites.
//
// Papan peringkat: taman dibuat dari seed tiket; klien mengirim sudut (derajat bulat) dan tenaga
// (persen bulat) tiap lemparan, server mensimulasikan ulang dengan fungsi yang sama (replayThrows).
// Sinus/kosinus memakai lib/detmath.ts dan laju memakai Math.sqrt supaya hasilnya identik di semua
// mesin JS.
import { dcos, dsin } from "./detmath";

/* --------------------------------------------------------------- konstanta */

/** Langkah fisika tetap (detik). */
export const DT = 1 / 120;
/** Percepatan gravitasi (m/s²). Sedikit di atas bumi supaya terasa gesit. */
export const GRAVITY = 12;
/** Hambatan udara kuadratik (per meter). */
export const AIR_DRAG = 0.0035;

/** Titik lepas di ujung lengan ketapel. */
export const LAUNCH_X = 0;
export const LAUNCH_Y = 2.4;

export const MIN_ANGLE = 10;
export const MAX_ANGLE = 80;
/** Laju lontar pada tenaga 0 dan 1 (m/s). */
export const MIN_SPEED = 8;
export const MAX_SPEED = 32;

/** Jari-jari kurcaci saat menggelinding (meter). */
export const GNOME_R = 0.35;

/** Koefisien pantul di rumput: bagian laju vertikal yang tersisa. */
export const RESTITUTION = 0.46;
/** Bagian laju horizontal yang tersisa tiap kali menghantam rumput. */
export const IMPACT_KEEP = 0.8;
/** Perlambatan saat menggelinding di rumput (m/s²). */
export const ROLL_DECEL = 4.2;
/** Di bawah laju jatuh ini kurcaci berhenti memantul dan mulai menggelinding. */
export const SETTLE_VY = 1.4;
/** Di bawah laju ini kurcaci dianggap diam. */
export const STOP_VX = 0.08;
/** Batas aman: lemparan selalu berakhir paling lama setelah ini (detik). */
export const MAX_TIME = 90;

/** Bedeng bunga: pantulan lembek, gesekan besar. */
export const FLOWER_RESTITUTION = 0.22;
export const FLOWER_KEEP = 0.55;
export const FLOWER_DECEL = 15;

/** Jamur: topi kenyal setinggi MUSH_H, lebar MUSH_W. */
export const MUSH_H = 1.1;
export const MUSH_W = 1.8;
export const MUSH_E = 0.92;
export const MUSH_MIN_VY = 10;
export const MUSH_MIN_VX = 4;

/** Penyiram: semburan air sekali pakai yang mendorong ke depan-atas. */
export const SPRINKLER_REACH = 0.9;
export const SPRINKLER_H = 2.4;
export const SPRINKLER_VX = 7;
export const SPRINKLER_VY = 10;

export const THROWS = 5;
/** Panjang taman yang dibangkitkan (meter). */
export const COURSE_LEN = 1500;

/* ------------------------------------------------------------------- tipe */

export type PropKind = "mushroom" | "flowers" | "sprinkler" | "pond";
/** Benda di taman. `x` = tepi kiri, `w` = lebar (meter). */
export type Prop = { kind: PropKind; x: number; w: number };
export type Surface = "grass" | "flowers" | "pond";

export type Mode = "air" | "roll" | "stopped";
export type StopReason = "rest" | "pond" | "timeout";

export type Gnome = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Sudut gambar (radian, searah jarum jam). */
  angle: number;
  /** Putaran saat di udara (rad/s). */
  spin: number;
  t: number;
  mode: Mode;
  reason: StopReason | null;
  bounces: number;
  /** Indeks penyiram yang sudah terpakai. */
  used: number[];
};

export type GnomeEvent =
  | { type: "bounce"; x: number; speed: number }
  | { type: "flowers"; x: number }
  | { type: "mushroom"; x: number; prop: number }
  | { type: "sprinkler"; x: number; prop: number }
  | { type: "splash"; x: number }
  | { type: "stop"; x: number; reason: StopReason };

/* ------------------------------------------------------------- taman acak */

/** PRNG kecil dan deterministik (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Taman dari satu seed. Benda pertama di 28 m (lemparan lemah tetap mendarat
 * di rumput bersih), kolam tidak muncul sebelum 45 m, dan jarak antar benda
 * selalu lebih besar dari lebar benda sehingga tidak ada yang bertumpuk.
 */
export function createCourse(seed: number, length = COURSE_LEN): Prop[] {
  const r = rng(seed);
  const out: Prop[] = [];
  let x = 28;
  let last: PropKind | null = null;
  while (x < length) {
    let kind: PropKind;
    for (;;) {
      const p = r();
      kind = p < 0.3 ? "mushroom" : p < 0.58 ? "flowers" : p < 0.78 ? "sprinkler" : "pond";
      if (kind === "pond" && (x < 45 || last === "pond")) continue;
      break;
    }
    const w =
      kind === "mushroom"
        ? MUSH_W
        : kind === "sprinkler"
          ? 0.6
          : kind === "flowers"
            ? 5 + Math.floor(r() * 5)
            : 3.5 + Math.floor(r() * 4);
    out.push({ kind, x: Math.round(x * 10) / 10, w });
    last = kind;
    x += w + 12 + r() * 22;
  }
  return out;
}

/** Jenis permukaan tanah di titik x. */
export function surfaceAt(course: readonly Prop[], x: number): Surface {
  for (const p of course) {
    if (p.x > x) break;
    if (x <= p.x + p.w) {
      if (p.kind === "pond") return "pond";
      if (p.kind === "flowers") return "flowers";
    }
  }
  return "grass";
}

/* ----------------------------------------------------------------- lontar */

export const clampAngle = (deg: number) => Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, deg));
export const clampPower = (p: number) => Math.max(0, Math.min(1, p));
export const speedFor = (power: number) => MIN_SPEED + clampPower(power) * (MAX_SPEED - MIN_SPEED);

export function launch(angleDeg: number, power: number): Gnome {
  const a = (clampAngle(angleDeg) * Math.PI) / 180;
  const s = speedFor(power);
  return {
    x: LAUNCH_X,
    y: LAUNCH_Y,
    vx: s * dcos(a),
    vy: s * dsin(a),
    angle: 0,
    spin: 3 + clampPower(power) * 6,
    t: 0,
    mode: "air",
    reason: null,
    bounces: 0,
    used: [],
  };
}

/** Energi mekanik per satuan massa: kinetik + potensial. */
export const energyOf = (g: Gnome) => 0.5 * (g.vx * g.vx + g.vy * g.vy) + GRAVITY * g.y;

function stop(g: Gnome, reason: StopReason, ev: GnomeEvent[]) {
  g.mode = "stopped";
  g.reason = reason;
  g.vx = 0;
  g.vy = 0;
  g.spin = 0;
  ev.push({ type: "stop", x: g.x, reason });
}

/** Benda pemicu (jamur / penyiram) yang sedang disentuh. */
function triggers(g: Gnome, course: readonly Prop[], ev: GnomeEvent[]) {
  for (let i = 0; i < course.length; i++) {
    const p = course[i]!;
    if (p.x > g.x + 2) break;
    if (p.kind === "mushroom") {
      // Topi jamur dihantam dari atas atau ditabrak saat menggelinding:
      // kurcaci terpental naik. Saat masih naik (vy > 0), jamur diabaikan.
      if (g.vy <= 0 && g.y <= MUSH_H && g.x >= p.x && g.x <= p.x + p.w) {
        g.y = MUSH_H;
        g.vy = Math.max(-g.vy * MUSH_E, MUSH_MIN_VY);
        g.vx = Math.max(g.vx, MUSH_MIN_VX);
        g.spin = g.vx / GNOME_R / 2;
        g.mode = "air";
        ev.push({ type: "mushroom", x: g.x, prop: i });
      }
    } else if (p.kind === "sprinkler") {
      const c = p.x + p.w / 2;
      if (!g.used.includes(i) && Math.abs(g.x - c) <= SPRINKLER_REACH && g.y <= SPRINKLER_H) {
        g.used.push(i);
        g.vx += SPRINKLER_VX;
        g.vy = Math.max(g.vy, SPRINKLER_VY);
        g.spin = g.vx / GNOME_R / 2;
        g.mode = "air";
        ev.push({ type: "sprinkler", x: g.x, prop: i });
      }
    }
  }
}

/**
 * Satu langkah fisika. Mengubah `g` di tempat dan mengembalikan kejadian
 * (pantulan, jamur, cipratan, berhenti) untuk efek visual. Laju horizontal
 * tidak pernah negatif, jadi kurcaci hanya bergerak maju.
 */
export function step(g: Gnome, course: readonly Prop[], dt = DT): GnomeEvent[] {
  const ev: GnomeEvent[] = [];
  if (g.mode === "stopped") return ev;
  g.t += dt;
  if (g.t >= MAX_TIME) {
    stop(g, "timeout", ev);
    return ev;
  }

  if (g.mode === "air") {
    const sp = Math.sqrt(g.vx * g.vx + g.vy * g.vy);
    const drag = Math.min(1, AIR_DRAG * sp * dt);
    g.vx -= g.vx * drag;
    g.vy -= g.vy * drag;
    g.vy -= GRAVITY * dt;
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    g.angle += g.spin * dt;

    triggers(g, course, ev);
    if (g.mode !== "air" || g.y > 0) return ev;

    // Menyentuh tanah.
    g.y = 0;
    const s = surfaceAt(course, g.x);
    if (s === "pond") {
      ev.push({ type: "splash", x: g.x });
      stop(g, "pond", ev);
      return ev;
    }
    const soft = s === "flowers";
    if (soft) ev.push({ type: "flowers", x: g.x });
    const up = -g.vy * (soft ? FLOWER_RESTITUTION : RESTITUTION);
    g.vx *= soft ? FLOWER_KEEP : IMPACT_KEEP;
    if (up < SETTLE_VY) {
      g.vy = 0;
      g.mode = "roll";
    } else {
      ev.push({ type: "bounce", x: g.x, speed: -g.vy });
      g.vy = up;
      g.bounces += 1;
      g.spin = g.vx / GNOME_R / 2;
    }
    if (g.mode === "roll" && g.vx < STOP_VX) stop(g, "rest", ev);
    return ev;
  }

  // Menggelinding.
  const s = surfaceAt(course, g.x);
  if (s === "pond") {
    ev.push({ type: "splash", x: g.x });
    stop(g, "pond", ev);
    return ev;
  }
  g.vx = Math.max(0, g.vx - (s === "flowers" ? FLOWER_DECEL : ROLL_DECEL) * dt);
  g.x += g.vx * dt;
  g.angle += (g.vx / GNOME_R) * dt;
  triggers(g, course, ev);
  if (g.mode === "roll" && g.vx < STOP_VX) stop(g, "rest", ev);
  return ev;
}

/** Jarak skor lemparan (meter, ≥ 0). */
export const distanceOf = (g: Gnome) => Math.max(0, g.x);

export type ThrowResult = { distance: number; reason: StopReason; steps: number; bounces: number; events: GnomeEvent[] };

/** Jalankan lemparan sampai berhenti (dipakai tes dan simulasi). */
export function simulate(angleDeg: number, power: number, course: readonly Prop[], maxSteps = Math.ceil(MAX_TIME / DT) + 2): ThrowResult {
  const g = launch(angleDeg, power);
  const events: GnomeEvent[] = [];
  let steps = 0;
  while (g.mode !== "stopped" && steps < maxSteps) {
    events.push(...step(g, course));
    steps++;
  }
  return { distance: distanceOf(g), reason: g.reason ?? "timeout", steps, bounces: g.bounces, events };
}

/** Satu lemparan yang direkam: [sudut derajat bulat, tenaga persen bulat 0..100]. */
export type ThrowInput = [angle: number, powerPct: number];

/**
 * Simulasikan ulang lemparan satu sesi (data TIDAK tepercaya) di taman dari `seed`. Hasil: jarak
 * terjauh dan jumlah langkah fisika total (untuk batas waktu nyata), atau null kalau datanya tidak sah.
 * Paling banyak THROWS lemparan x ~10.800 langkah.
 */
export function replayThrows(throws: unknown, seed: number): { best: number; steps: number } | null {
  if (!Array.isArray(throws) || throws.length < 1 || throws.length > THROWS) return null;
  const course = createCourse(seed);
  let best = 0;
  let steps = 0;
  for (const t of throws as unknown[]) {
    if (!Array.isArray(t) || t.length !== 2) return null;
    const [a, p] = t as unknown[];
    if (!Number.isInteger(a) || !Number.isInteger(p)) return null;
    const angle = a as number;
    const pct = p as number;
    if (angle < MIN_ANGLE || angle > MAX_ANGLE || pct < 0 || pct > 100) return null;
    const r = simulate(angle, pct / 100, course);
    best = Math.max(best, r.distance);
    steps += r.steps;
  }
  return { best, steps };
}

/**
 * Titik pratinjau lintasan (hanya balistik, tanpa benda) untuk garis titik-titik
 * saat membidik. Berhenti di tanah atau setelah `seconds`.
 */
export function previewPath(angleDeg: number, power: number, seconds = 1.3, every = 8): { x: number; y: number }[] {
  const g = launch(angleDeg, power);
  const pts: { x: number; y: number }[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 1; i <= n; i++) {
    step(g, []);
    if (g.mode !== "air") break;
    if (i % every === 0) pts.push({ x: g.x, y: g.y });
  }
  return pts;
}

/** Format meter gaya Indonesia: 1 desimal, koma. */
export const fmtM = (m: number) => (Math.floor(m * 10) / 10).toFixed(1).replace(".", ",");

// Logika murni Snow Rider: jadwal rintangan, tabrakan, kecepatan, dan skor.
// Tanpa React/localStorage sama sekali supaya bisa diuji di tests/test-snowrider.ts.
//
// Papan peringkat: rintangan dibuat dari seed tiket; klien menjalankan stepLogged() dengan langkah
// tetap DT dan merekam input belok per langkah (lib/inputlog.ts); server memutar ulang rekaman yang
// sama lewat replay().
//
// Ruang dunia yang dipakai: jalan selebar 2 satuan (x dari -1 sampai 1), dan
// `dist` = jarak (meter) yang masih harus ditempuh sampai rintangan itu
// menyentuh kereta. Jadi rintangan "di depan" selalu o.dist > travelled.
//
// Jaminan utama generator: tiap baris rintangan menyisakan satu koridor kosong
// selebar MIN_GAP, dan koridornya hanya bergeser GAP_DRIFT per baris. Jadi
// selalu ada celah yang bisa dilewati, dan celahnya selalu terjangkau dengan
// kecepatan belok STEER_SPEED (lihat tests/test-snowrider.ts).
import { readLog, type LogSpec } from "./inputlog";

export const ROAD_HALF = 1;
/** Setengah lebar kereta untuk uji tabrakan. */
export const SLED_HALF = 0.12;
/** Setengah lebar kado untuk uji ambil. */
export const GIFT_HALF = 0.15;
/** Lebar koridor kosong yang dijamin ada di setiap baris rintangan. */
export const MIN_GAP = 0.6;
/** Geser maksimum pusat koridor antar baris (random walk). */
export const GAP_DRIFT = 0.4;
/** Toleransi kedalaman saat memeriksa tabrakan (meter). */
export const HIT_DEPTH = 0.9;
/** Toleransi kedalaman saat memeriksa kado (meter). */
export const COLLECT_DEPTH = 0.9;

export const START_SPEED = 12;
export const MAX_SPEED = 42;
/** Tambahan kecepatan (m/detik) per meter yang ditempuh. */
export const SPEED_RAMP = 0.014;

/** Kecepatan belok kereta, satuan dunia per detik. */
export const STEER_SPEED = 2.1;

/** Baris pertama muncul sejauh ini (meter), memberi jalan kosong di awal. */
export const SPAWN_START = 110;
/** Rintangan dibuat sejauh ini di depan pemain. */
export const SPAWN_AHEAD = 160;
export const ROW_GAP_MIN = 15;
export const ROW_GAP_MAX = 26;
/** Peluang tiap baris punya kado di tengah koridornya. */
export const GIFT_CHANCE = 0.45;

export const POINT_PER_METRE = 10;
export const POINT_PER_GIFT = 50;

export type ObstacleKind = "tree" | "snowman" | "rock";

/** Setengah lebar tiap jenis rintangan (satuan dunia). */
export const OBSTACLE_HALF: Record<ObstacleKind, number> = { tree: 0.2, snowman: 0.17, rock: 0.15 };
/** Tinggi tiap jenis rintangan (satuan dunia) -- dipakai penggambar. */
export const OBSTACLE_HEIGHT: Record<ObstacleKind, number> = { tree: 1.05, snowman: 0.62, rock: 0.34 };

export const OBSTACLE_KINDS: readonly ObstacleKind[] = ["tree", "snowman", "rock"];

export type Obstacle = {
  id: number;
  kind: ObstacleKind;
  /** Posisi lateral, -ROAD_HALF..ROAD_HALF. */
  x: number;
  /** Jarak absolut tempat rintangan menyentuh kereta. */
  dist: number;
  halfW: number;
};

export type Gift = {
  id: number;
  x: number;
  dist: number;
};

export type Spawner = {
  /** PRNG deterministik: seed sama = susunan rintangan sama. */
  rng: () => number;
  /** Jarak baris berikutnya yang belum dibuat. */
  nextRow: number;
  nextId: number;
  /** Pusat koridor baris terakhir (untuk random walk). */
  gap: number;
};

export type Interval = { x0: number; x1: number };

/** PRNG kecil dan deterministik, sama seperti yang dipakai lib/solitaire.ts. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Makin jauh, makin ramai: 1 -> 2 -> 3 rintangan per baris. */
export function obstacleCountFor(dist: number): number {
  return Math.min(3, 1 + Math.floor(Math.max(0, dist) / 500));
}

/** Kecepatan naik linear lalu mentok di MAX_SPEED. */
export function speedAt(dist: number): number {
  return Math.min(MAX_SPEED, START_SPEED + Math.max(0, dist) * SPEED_RAMP);
}

/** Skor: jarak (10 poin/meter) + kado (50 poin). Selalu bilangan bulat. */
export function scoreFor(distance: number, gifts: number): number {
  return Math.floor(Math.max(0, distance) * POINT_PER_METRE) + Math.max(0, gifts) * POINT_PER_GIFT;
}

/** Kereta tidak boleh keluar jalan. */
export function clampSled(x: number): number {
  const lim = ROAD_HALF - SLED_HALF;
  return Math.min(lim, Math.max(-lim, x));
}

export function createSpawner(seed = Math.floor(Math.random() * 0x100000000)): Spawner {
  return { rng: mulberry32(seed), nextRow: SPAWN_START, nextId: 1, gap: 0 };
}

/**
 * Koridor kosong terlebar di antara rintangan (sudah dikurangi setengah lebar
 * masing-masing rintangan). Dipakai generator sebagai jaring pengaman dan oleh
 * test untuk membuktikan celahnya selalu cukup lebar.
 */
export function freeCorridor(obstacles: Obstacle[]): Interval {
  if (obstacles.length === 0) return { x0: -ROAD_HALF, x1: ROAD_HALF };
  const spans = obstacles.map((o) => [o.x - o.halfW, o.x + o.halfW] as const).sort((a, b) => a[0] - b[0]);
  let best: Interval = { x0: 0, x1: 0 };
  let cursor = -ROAD_HALF;
  const keep = (from: number, to: number) => {
    const x1 = Math.min(to, ROAD_HALF);
    if (x1 > from && x1 - from > best.x1 - best.x0) best = { x0: from, x1 };
  };
  for (const [a, b] of spans) {
    keep(cursor, a);
    cursor = Math.max(cursor, b);
  }
  keep(cursor, ROAD_HALF);
  return best;
}

/** Susun satu baris rintangan dengan satu koridor kosong yang dijamin pas. */
function makeRow(s: Spawner, dist: number): { obstacles: Obstacle[]; gift: Gift | null } {
  const gapW = MIN_GAP + 0.1;
  // Pusat koridor bergeser sedikit tiap baris supaya selalu terjangkau.
  const limit = ROAD_HALF - gapW / 2 - 0.04;
  const center = Math.min(limit, Math.max(-limit, s.gap + (s.rng() * 2 - 1) * GAP_DRIFT));
  s.gap = center;
  const gap: Interval = { x0: center - gapW / 2, x1: center + gapW / 2 };

  const obstacles: Obstacle[] = [];
  const count = obstacleCountFor(dist);
  for (let i = 0; i < count; i++) {
    const kind = OBSTACLE_KINDS[Math.floor(s.rng() * OBSTACLE_KINDS.length)] ?? "tree";
    const hw = OBSTACLE_HALF[kind];
    // 16 percobaan posisi acak; yang menutup koridor atau menempel rintangan
    // lain dilewati. Kalau semuanya gagal, baris ini cukup tanpa rintangan
    // tambahan -- celah tetap aman.
    for (let k = 0; k < 16; k++) {
      const x = -ROAD_HALF + hw + s.rng() * (ROAD_HALF * 2 - hw * 2);
      if (x + hw > gap.x0 && x - hw < gap.x1) continue;
      if (obstacles.some((o) => Math.abs(o.x - x) < o.halfW + hw + 0.05)) continue;
      obstacles.push({ id: s.nextId++, kind, x, dist, halfW: hw });
      break;
    }
  }

  // Jaring pengaman: seharusnya tidak pernah jalan, tapi kalau ada kombinasi
  // yang menyempitkan koridor, buang rintangan yang paling dekat dengannya.
  for (let guard = 0; guard < count + 1; guard++) {
    const c = freeCorridor(obstacles);
    if (c.x1 - c.x0 >= MIN_GAP || obstacles.length === 0) break;
    let worst = 0;
    for (let i = 1; i < obstacles.length; i++) {
      if (Math.abs(obstacles[i]!.x - center) < Math.abs(obstacles[worst]!.x - center)) worst = i;
    }
    obstacles.splice(worst, 1);
  }

  // Kado ditaruh di tengah koridor kosong terlebar (bukan di pusat koridor
  // yang tadi dicadangkan): kalau rintangan hanya menumpuk di satu sisi, celah
  // terlebar bisa bergeser dan kado harus ikut pindah supaya tetap terambil.
  const corridor = freeCorridor(obstacles);
  const gift =
    s.rng() < GIFT_CHANCE ? { id: s.nextId++, x: (corridor.x0 + corridor.x1) / 2, dist } : null;
  return { obstacles, gift };
}

/**
 * Buat semua rintangan/kado yang sudah masuk jendela `travelled + ahead`.
 * Memajukan `s` (deterministik), jadi urutan pemanggilan harus sama dengan
 * perjalanan pemain.
 */
export function spawnAhead(
  s: Spawner,
  travelled: number,
  ahead = SPAWN_AHEAD,
): { obstacles: Obstacle[]; gifts: Gift[] } {
  const obstacles: Obstacle[] = [];
  const gifts: Gift[] = [];
  const limit = travelled + ahead;
  // Pengaman: jangan pernah mengulang baris tanpa batas kalau `travelled`
  // melompat jauh (mis. tab kembali dari background).
  for (let guard = 0; guard < 96 && s.nextRow <= limit; guard++) {
    const row = makeRow(s, s.nextRow);
    obstacles.push(...row.obstacles);
    if (row.gift) gifts.push(row.gift);
    s.nextRow += ROW_GAP_MIN + s.rng() * (ROW_GAP_MAX - ROW_GAP_MIN);
  }
  return { obstacles, gifts };
}

/**
 * Tabrakan memakai sapuan: kereta bergerak dari `from` ke `to` dalam satu
 * frame, jadi rintangan yang baru dilewati tetap terdeteksi walau kecepatannya
 * tinggi (dt maksimum 50 ms x 42 m/detik = 2,1 m, lebih lebar dari satu
 * toleransi HIT_DEPTH).
 */
export function collides(sledX: number, from: number, to: number, o: Obstacle): boolean {
  const lo = Math.min(from, to) - HIT_DEPTH;
  const hi = Math.max(from, to) + HIT_DEPTH;
  if (o.dist < lo || o.dist > hi) return false;
  return Math.abs(o.x - sledX) <= o.halfW + SLED_HALF;
}

/** Kado terambil kalau kereta melewatinya di jalur yang sama. */
export function collects(sledX: number, from: number, to: number, g: Gift): boolean {
  const lo = Math.min(from, to) - COLLECT_DEPTH;
  const hi = Math.max(from, to) + COLLECT_DEPTH;
  if (g.dist < lo || g.dist > hi) return false;
  return Math.abs(g.x - sledX) <= GIFT_HALF + SLED_HALF;
}

/* ------------------------------------------------------------ satu ronde */

export type Run = {
  spawner: Spawner;
  /** Meter yang sudah ditempuh. */
  travelled: number;
  /** Posisi lateral kereta. */
  x: number;
  /** Kemiringan visual kereta (-1..1). */
  lean: number;
  /** Arah tombol yang sedang ditahan. */
  steer: number;
  /** Titik yang dikejar jari (mode sentuh); null = pakai tombol. */
  targetX: number | null;
  obstacles: Obstacle[];
  gifts: Gift[];
  giftsTaken: number;
};

export function createRun(seed: number): Run {
  const spawner = createSpawner(seed);
  const first = spawnAhead(spawner, 0);
  return {
    spawner,
    travelled: 0,
    x: 0,
    lean: 0,
    steer: 0,
    targetX: null,
    obstacles: first.obstacles,
    gifts: first.gifts,
    giftsTaken: 0,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Satu langkah simulasi. Mengembalikan true kalau kereta menabrak. */
export function stepRun(r: Run, dt: number): boolean {
  const from = r.travelled;
  r.travelled += speedAt(r.travelled) * dt;

  // Belok: tombol menambah kecepatan lateral, jari mengejar titik yang disentuh.
  if (r.targetX !== null) {
    const diff = r.targetX - r.x;
    const max = STEER_SPEED * 1.8 * dt;
    r.x += clamp(diff, -max, max);
  } else {
    r.x += r.steer * STEER_SPEED * dt;
  }
  r.x = clampSled(r.x);
  const want = r.targetX !== null ? clamp(r.targetX - r.x, -0.8, 0.8) : r.steer;
  r.lean += (want - r.lean) * Math.min(1, dt * 10);

  // Rintangan baru masuk jendela pandang.
  const spawned = spawnAhead(r.spawner, r.travelled);
  if (spawned.obstacles.length) r.obstacles.push(...spawned.obstacles);
  if (spawned.gifts.length) r.gifts.push(...spawned.gifts);

  for (const o of r.obstacles) {
    if (collides(r.x, from, r.travelled, o)) return true;
  }
  for (let i = r.gifts.length - 1; i >= 0; i--) {
    const g = r.gifts[i]!;
    if (collects(r.x, from, r.travelled, g)) {
      r.giftsTaken += 1;
      r.gifts.splice(i, 1);
    }
  }

  const behind = r.travelled - 12;
  r.obstacles = r.obstacles.filter((o) => o.dist > behind);
  r.gifts = r.gifts.filter((g) => g.dist > behind);
  return false;
}

/* ------------------------------------------------- rekaman & putar ulang */

/** Langkah tetap simulasi (detik) = satu langkah rekaman. */
export const DT = 1 / 60;
export const STEP_MS = 1000 / 60;
/** Ronde terpanjang yang diterima papan peringkat: 30 menit main tanpa jeda (putar ulang < ~150 ms). */
export const MAX_STEPS = 60 * 60 * 30;
export const LOG_MAX_CHARS = 250_000;
/** Titik sentuh direkam dalam seperseribu satuan dunia (bilangan bulat). */
export const TARGET_SCALE = 1000;
/** Input per langkah: [arah tombol -1/0/1, mode sentuh 0/1, titik sentuh x 1000]. */
export const LOG_SPEC: LogSpec = { fields: 3, min: [-1, 0, -TARGET_SCALE], max: [1, 1, TARGET_SCALE] };

/** Titik sentuh (satuan dunia) -> bilangan bulat yang direkam. */
export const quantizeTarget = (x: number) => Math.round(clampSled(x) * TARGET_SCALE);

/** Satu langkah tetap dengan input rekaman. Mengembalikan true kalau kereta menabrak. */
export function stepLogged(r: Run, v: readonly number[]): boolean {
  r.steer = v[0]!;
  r.targetX = v[1] ? v[2]! / TARGET_SCALE : null;
  return stepRun(r, DT);
}

/**
 * Putar ulang satu ronde (data TIDAK tepercaya). Skor kalau kereta menabrak tepat di langkah
 * terakhir rekaman; null kalau rekaman rusak, terlalu panjang, atau ronde belum/sudah berakhir.
 */
export function replay(d: { steps?: unknown; log?: unknown }, seed: number): number | null {
  const steps = d.steps;
  if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) return null;
  const changes = readLog(d.log, LOG_SPEC, steps, LOG_MAX_CHARS);
  if (!changes) return null;
  const r = createRun(seed);
  let v: readonly number[] = [0, 0, 0];
  let k = 0;
  for (let i = 0; i < steps; i++) {
    if (changes[k]?.step === i) v = changes[k++]!.vals;
    if (stepLogged(r, v)) return i === steps - 1 ? scoreFor(r.travelled, r.giftsTaken) : null;
  }
  return null;
}

// Drift Boss: lintasan isometrik yang terus berbelok 90°, kemudi satu tombol,
// dan skor. Semua fungsi di sini murni (tanpa DOM) supaya bisa diuji:
//   - makeTrack/onPlatform: bentuk jalan dan uji "titik P di atas platform?"
//   - stepCar: heading berubah + saat ditahan, - saat dilepas
//   - coinsHit/scoreOf: pengumpulan koin dan skor
//
// Geometri jalan. Tiap segmen adalah persegi panjang selebar W yang membentang
// dari titik masuk ke titik keluar (keduanya di garis tengah) lalu DIPERBESAR
// W/2 di keempat sisi. Dua segmen berurutan selalu berbagi persegi W×W yang
// sama di titik sudutnya -- itulah yang membuat sambungannya rapat tanpa celah
// (lihat tests/test-driftboss.ts). Panjang busur belok R = SPEED / TURN_RATE dibuat
// lebih kecil dari W supaya busur 90° tetap muat di dalam siku jalan.

export type Vec = { x: number; z: number };
export type Rect = { x0: number; x1: number; z0: number; z1: number };
/** 0 = +x, 1 = +z, 2 = -x, 3 = -z (sumbu dunia, bukan layar). */
export type Dir = 0 | 1 | 2 | 3;
export type Segment = { dir: Dir; entry: Vec; exit: Vec; len: number; rect: Rect };
export type Coin = { x: number; z: number };
export type Track = { start: Vec; segments: Segment[]; coins: Coin[] };
export type Car = { x: number; z: number; heading: number };
export type Tile = { i: number; j: number };

/** Lebar jalan (satuan dunia). */
export const W = 3;
/** Kecepatan maju mobil, satuan dunia per detik. */
export const SPEED = 4.2;
/** Laju belok saat tombol ditahan (rad/detik). Lepas = laju yang sama, arah lawan. */
export const TURN_RATE = 1.6;
/** Jari-jari busur belok. Harus <= W supaya busur muat di siku jalan. */
export const TURN_RADIUS = SPEED / TURN_RATE;
export const COIN_R = 1;
export const COIN_POINTS = 100;
/** Tahan = putar ke +heading, lepas = putar ke -heading. */
export const HELD_TURN = 1;

export const DIRS: readonly Vec[] = [
  { x: 1, z: 0 },
  { x: 0, z: 1 },
  { x: -1, z: 0 },
  { x: 0, z: -1 },
];

/** Sudut heading yang sejajar dengan arah grid. */
export const dirAngle = (d: Dir): number => (d * Math.PI) / 2;

/** Titik awal: di tengah jalan, menghadap +x. */
export const START_CAR: Car = { x: 0, z: 0, heading: 0 };

export const tileKey = (t: Tile): string => `${t.i},${t.j}`;

/** PRNG kecil supaya lintasan bisa direproduksi dari seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Persegi panjang segmen: panjang + W, lebar W, berpusat di garis tengah. */
function rectFor(dir: Dir, entry: Vec, exit: Vec): Rect {
  const h = W / 2;
  if (dir % 2 === 0) {
    return {
      x0: Math.min(entry.x, exit.x) - h,
      x1: Math.max(entry.x, exit.x) + h,
      z0: entry.z - h,
      z1: entry.z + h,
    };
  }
  return {
    x0: entry.x - h,
    x1: entry.x + h,
    z0: Math.min(entry.z, exit.z) - h,
    z1: Math.max(entry.z, exit.z) + h,
  };
}

/**
 * Lintasan kontinu: satu lurus awal, lalu tiap ujung segmen berbelok 90° ke
 * kiri atau kanan (tidak pernah balik arah). Koin diletakkan di garis tengah
 * dengan jarak aman dari tikungan.
 */
export function makeTrack(seed: number, count = 120): Track {
  const rnd = rng(seed);
  const segments: Segment[] = [];
  const coins: Coin[] = [];
  let entry: Vec = { x: 0, z: 0 };
  let dir: Dir = 0;

  for (let k = 0; k < count; k++) {
    // Segmen pertama lebih panjang (jalan lurus awal), sisanya acak.
    const len = (k === 0 ? 9 : 5) + rnd() * 4;
    const d = DIRS[dir];
    const exit: Vec = { x: entry.x + d.x * len, z: entry.z + d.z * len };
    segments.push({ dir, entry, exit, len, rect: rectFor(dir, entry, exit) });

    // Koin: 0-2 per segmen, minimal 1.2 dari kedua ujung.
    const n = Math.floor(rnd() * 2.2);
    for (let c = 0; c < n; c++) {
      const t = 1.2 + rnd() * Math.max(0, len - 2.4);
      coins.push({ x: entry.x + d.x * t, z: entry.z + d.z * t });
    }

    // Belok 90°; selalu berganti sumbu, tidak pernah U-turn.
    const turn = rnd() < 0.5 ? 1 : 3;
    dir = ((dir + turn) % 4) as Dir;
    entry = exit;
  }

  return { start: { x: 0, z: 0 }, segments, coins };
}

/** Titik P ada di atas platform? */
export function onPlatform(track: Track, p: Vec): boolean {
  for (const s of track.segments) {
    const r = s.rect;
    if (p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1) return true;
  }
  return false;
}

/** Satu langkah: heading berubah sesuai tombol, posisi maju sepanjang heading. */
export function stepCar(car: Car, held: boolean, dt: number): Car {
  const heading = car.heading + (held ? HELD_TURN : -HELD_TURN) * TURN_RATE * dt;
  // Setengah langkah supaya busurnya mendekati lingkaran sebenarnya.
  const mid = car.heading + (heading - car.heading) / 2;
  return {
    x: car.x + Math.cos(mid) * SPEED * dt,
    z: car.z + Math.sin(mid) * SPEED * dt,
    heading,
  };
}

/** Indeks koin yang baru tersentuh (yang belum diambil saja). */
export function coinsHit(coins: readonly Coin[], taken: ReadonlySet<number>, p: Vec, r = COIN_R): number[] {
  const hits: number[] = [];
  for (let i = 0; i < coins.length; i++) {
    if (taken.has(i)) continue;
    const c = coins[i];
    if (Math.hypot(c.x - p.x, c.z - p.z) <= r) hits.push(i);
  }
  return hits;
}

/** Skor: jarak (dibulatkan ke bawah) + 100 per koin. */
export const scoreOf = (distance: number, coins: number): number =>
  Math.floor(distance) + coins * COIN_POINTS;

/**
 * Ubin yang perlu digambar, urut belakang -> depan (i+j kecil dulu) supaya
 * penimpaan isometriknya benar. Satu ubin = sel 1×1 berpusat di (i,j).
 */
export function tilesOf(track: Track): Tile[] {
  const seen = new Set<string>();
  const out: Tile[] = [];
  for (const s of track.segments) {
    const r = s.rect;
    const i0 = Math.ceil(r.x0 + 1e-9);
    const i1 = Math.floor(r.x1 - 1e-9);
    const j0 = Math.ceil(r.z0 + 1e-9);
    const j1 = Math.floor(r.z1 - 1e-9);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const key = `${i},${j}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ i, j });
      }
    }
  }
  out.sort((a, b) => a.i + a.j - (b.i + b.j) || a.i - b.i);
  return out;
}

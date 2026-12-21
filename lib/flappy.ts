// Flappy Rupiah: burung terbang melewati candle chart USD/IDR. Posisinya
// mewakili nilai tukar: naik = nilai tukar naik, turun = nilai tukar turun.
// Kenaikan sengaja lebih besar daripada penurunan, dan waktu juga mendorong
// nilai tukar naik pelan-pelan — jadi makin lama bertahan, nilainya makin
// tinggi. Skor akhir = nilai tukar tertinggi yang pernah dicapai.
//
// Semua angka dalam satuan dunia (lebar 100), bukan piksel, jadi kanvas bisa
// digambar di ukuran apa pun tanpa mengubah fisika.
//
// Fungsi di sini murni dan bisa disimulasikan tanpa browser (lihat
// tests/test-rupiah.ts, termasuk autopilot yang membuktikan gamenya bisa dimainkan).
//
// Papan peringkat: semua candle dibuat dari rng(seed tiket) -- tidak ada data kurs sungguhan.
// Klien menjalankan stepLogged() dengan langkah tetap DT dan merekam jumlah kepakan per langkah
// (lib/inputlog.ts); server memutar ulang rekaman yang sama lewat replay(). Hanya operasi dasar
// (+ - * / min max) di keadaan yang menentukan skor supaya hasilnya identik di semua mesin JS.
import { readLog, type LogSpec } from "./inputlog";
import { rng } from "./rng";

export const WORLD_W = 100;
export const WORLD_H = 62.5;
/** Garis tanah; burung menabrak kalau menyentuhnya. */
export const GROUND_Y = 57;
export const BIRD_X = 24;
export const BIRD_R = 1.9;
export const GRAVITY = 175;
export const FLAP_VY = -52;
export const MAX_VY = 95;
export const PIPE_W = 9;
export const GAP_H = 17;
export const PIPE_SPACING = 28;
export const SPEED0 = 26;
export const MAX_SPEED = 40;
/** Celah berikutnya tidak melompat jauh dari celah sebelumnya; ini yang
    membuat naik-turun masih bisa dikejar pemain. */
export const MAX_GAP_STEP = 8;

/** Nilai tukar awal: Rp 18.400 per 1 dolar AS. */
export const RATE0 = 18_400;
/** Rupiah per satuan dunia saat burung naik / turun. Naik lebih besar. */
export const RATE_UP = 26;
export const RATE_DOWN = 20;
/** Dorongan naik per detik supaya nilai tukar tidak pernah diam. */
export const RATE_DRIFT = 6;
/** Bonus nilai tukar per gerbang dan per lembaran rupiah di celah. */
export const GATE_BONUS = 100;
export const NOTE_VALUES = [25, 50, 100, 250, 500, 1_000] as const;

export type Pipe = {
  x: number;
  /** Pusat celah (y). */
  gap: number;
  passed: boolean;
  note: number | null;
  noteTaken: boolean;
};

export type Flappy = {
  y: number;
  vy: number;
  pipes: Pipe[];
  /** Detik sejak mulai; dipakai untuk menaikkan kecepatan. */
  t: number;
  speed: number;
  /** Nilai tukar USD/IDR saat ini (rupiah per dolar). */
  rate: number;
  /** Nilai tukar tertinggi yang pernah dicapai. */
  peak: number;
  gates: number;
  notes: number;
  alive: boolean;
  rand: () => number;
  /** Jumlah kepakan yang sudah diproses stepLogged (rekaman menyimpan jumlah kumulatif). */
  flaps: number;
};

const MIN_GAP = 7 + GAP_H / 2;
const MAX_GAP = GROUND_Y - 6 - GAP_H / 2;

const newPipe = (x: number, rand: () => number, prevGap?: number): Pipe => {
  const raw = MIN_GAP + rand() * (MAX_GAP - MIN_GAP);
  const gap = prevGap === undefined
    ? raw
    : Math.max(MIN_GAP, Math.min(MAX_GAP, Math.max(prevGap - MAX_GAP_STEP, Math.min(prevGap + MAX_GAP_STEP, raw))));
  return {
    x,
    gap,
    passed: false,
    note: rand() < 0.72 ? NOTE_VALUES[Math.floor(rand() * NOTE_VALUES.length)] : null,
    noteTaken: false,
  };
};

/** Keadaan awal. Beberapa gerbang sudah disiapkan di depan layar. */
export function makeFlappy(seed: number): Flappy {
  const rand = rng(seed);
  const pipes: Pipe[] = [];
  for (let i = 0; i < 3; i++) {
    pipes.push(newPipe(WORLD_W + 14 + i * PIPE_SPACING, rand, pipes[i - 1]?.gap));
  }
  return {
    y: WORLD_H * 0.36,
    vy: 0,
    pipes,
    t: 0,
    speed: SPEED0,
    rate: RATE0,
    peak: RATE0,
    gates: 0,
    notes: 0,
    alive: true,
    rand,
    flaps: 0,
  };
}

/** Satu kepakan. */
export function flap(s: Flappy): void {
  if (!s.alive) return;
  s.vy = FLAP_VY;
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Dua balok pipa: atas (0..celah atas) dan bawah (celah bawah..tanah). */
export function pipeRects(p: Pipe): [Rect, Rect] {
  const top = p.gap - GAP_H / 2;
  const bottom = p.gap + GAP_H / 2;
  return [
    { x: p.x, y: 0, w: PIPE_W, h: top },
    { x: p.x, y: bottom, w: PIPE_W, h: GROUND_Y - bottom },
  ];
}

/** Tabrakan lingkaran vs kotak. */
export function circleRect(cx: number, cy: number, r: number, rc: Rect): boolean {
  const nx = Math.max(rc.x, Math.min(cx, rc.x + rc.w));
  const ny = Math.max(rc.y, Math.min(cy, rc.y + rc.h));
  return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) <= r * r;
}

const hitsPipe = (s: Flappy): boolean =>
  s.pipes.some((p) => pipeRects(p).some((r) => circleRect(BIRD_X, s.y, BIRD_R, r)));

/** Jarak pusat burung ke pusat lembaran uang yang masih terambil. */
const NOTE_REACH = BIRD_R + 2.4;

/** Posisi lembaran uang di celah. */
export const notePos = (p: Pipe): [number, number] => [p.x + PIPE_W / 2, p.gap];

/**
 * Nilai tukar berikutnya setelah burung bergerak `dy` satuan dunia dalam
 * `dt` detik. Naik (dy negatif) dihargai lebih besar daripada turun.
 */
export function nextRate(rate: number, dy: number, dt: number): number {
  let next = rate + RATE_DRIFT * dt;
  if (dy < 0) next += -dy * RATE_UP;
  else if (dy > 0) next -= dy * RATE_DOWN;
  return Math.max(0, next);
}

/**
 * Satu langkah waktu (detik). Menghitung gerak, tabrakan, lalu skor. Keadaan
 * diubah di tempat dan dikembalikan supaya pemanggil bisa memakai hasilnya.
 */
export function step(s: Flappy, dt: number): Flappy {
  if (!s.alive || dt <= 0) return s;
  dt = Math.min(dt, 0.05); // frame yang menumpuk setelah tab disembunyikan

  s.t += dt;
  s.speed = Math.min(MAX_SPEED, SPEED0 + s.t * 0.4);
  const prevY = s.y;
  s.vy = Math.min(MAX_VY, s.vy + GRAVITY * dt);
  s.y += s.vy * dt;
  const dy = s.y - prevY;

  // Nilai tukar bergerak mengikuti burung: naik dapat lebih banyak daripada
  // turun, jadi flapping yang rapi menaikkan nilai tukar. Waktu juga menambah.
  s.rate = nextRate(s.rate, dy, dt);

  // Langit-langit: burung tidak boleh keluar layar.
  if (s.y - BIRD_R < 0) {
    s.y = BIRD_R;
    s.vy = 0;
  }

  const dx = s.speed * dt;
  for (const p of s.pipes) {
    p.x -= dx;
    if (!p.passed && p.x + PIPE_W < BIRD_X) {
      p.passed = true;
      s.gates++;
      s.rate += GATE_BONUS;
    }
    if (p.note !== null && !p.noteTaken) {
      const [nx, ny] = notePos(p);
      if ((nx - BIRD_X) * (nx - BIRD_X) + (ny - s.y) * (ny - s.y) <= NOTE_REACH * NOTE_REACH) {
        p.noteTaken = true;
        s.notes++;
        s.rate += p.note;
      }
    }
  }
  s.pipes = s.pipes.filter((p) => p.x + PIPE_W > -2);

  const last = s.pipes[s.pipes.length - 1];
  if (!last || last.x < WORLD_W - PIPE_SPACING) {
    // Muncul di luar layar kanan, bukan memotong tepi.
    s.pipes.push(newPipe(Math.max(WORLD_W + 1, (last?.x ?? WORLD_W) + PIPE_SPACING), s.rand, last?.gap));
  }

  if (s.y + BIRD_R >= GROUND_Y || hitsPipe(s)) s.alive = false;
  s.rate = Math.max(0, s.rate);
  s.peak = Math.max(s.peak, s.rate);
  return s;
}

/** Skor akhir = nilai tukar tertinggi (rupiah per dolar). */
export const scoreOf = (s: Flappy): number => Math.round(s.peak);

/* ------------------------------------------------- rekaman & putar ulang */

/** Langkah tetap simulasi (detik) = satu langkah rekaman. */
export const DT = 1 / 60;
export const STEP_MS = 1000 / 60;
/** Ronde terpanjang yang diterima papan peringkat: 30 menit main tanpa jeda (putar ulang < ~150 ms). */
export const MAX_STEPS = 60 * 60 * 30;
export const LOG_MAX_CHARS = 250_000;
/** Input per langkah: [jumlah kepakan kumulatif]. */
export const LOG_SPEC: LogSpec = { fields: 1, min: [0], max: [MAX_STEPS] };

/** Satu langkah tetap dengan input rekaman. Mengembalikan true kalau burung mati. */
export function stepLogged(s: Flappy, v: readonly number[]): boolean {
  if (v[0]! > s.flaps) {
    s.flaps = v[0]!;
    flap(s);
  }
  step(s, DT);
  return !s.alive;
}

/**
 * Putar ulang satu ronde (data TIDAK tepercaya). Skor kalau burung mati tepat di langkah
 * terakhir rekaman; null kalau rekaman rusak, terlalu panjang, atau ronde belum/sudah berakhir.
 */
export function replay(d: { steps?: unknown; log?: unknown }, seed: number): number | null {
  const steps = d.steps;
  if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) return null;
  const changes = readLog(d.log, LOG_SPEC, steps, LOG_MAX_CHARS);
  if (!changes) return null;
  const s = makeFlappy(seed);
  let v: readonly number[] = [0];
  let k = 0;
  for (let i = 0; i < steps; i++) {
    if (changes[k]?.step === i) v = changes[k++]!.vals;
    if (stepLogged(s, v)) return i === steps - 1 ? scoreOf(s) : null;
  }
  return null;
}

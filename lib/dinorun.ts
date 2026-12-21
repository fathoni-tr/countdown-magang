// Logika murni Dino Run (meniru game T-Rex offline Chrome): sprite piksel,
// fisika lompat, kotak tabrakan, dan pembuat rintangan. Satuan = piksel dunia
// pada tinggi dunia 150; waktu dalam "bingkai" 60 fps (dt = 1 = 1/60 detik).
//
// Papan peringkat: klien menjalankan stepLogged() satu kali per bingkai dengan input yang direkam
// (lib/inputlog.ts); server memutar ulang rekaman yang sama lewat replay() dengan seed tiket.
import { readLog, type LogSpec } from "./inputlog";

export type Sprite = readonly string[];
/** Kotak dalam satuan piksel sprite: [x, y, lebar, tinggi]. */
export type SpriteBox = readonly [number, number, number, number];
export type Box = { x: number; y: number; w: number; h: number };

/** Satu piksel sprite = 2 satuan dunia (seperti sprite 2x Chrome). */
export const PX = 2;
export const WORLD_H = 150;
/** Garis tanah: telapak kaki dino ada di y ini. */
export const GROUND_Y = 140;
export const DINO_X = 36;

export const START_SPEED = 6;
export const MAX_SPEED = 13;
export const ACCEL = 0.001;
export const GRAVITY = 0.6;
export const JUMP_VELOCITY = 10;
/** Saat tombol dilepas, kecepatan naik dipotong ke nilai ini (lompat pendek). */
export const DROP_VELOCITY = 5;
/** Tinggi minimum sebelum lompatan boleh dipotong. */
export const MIN_JUMP_HEIGHT = 30;
/** Di atas tinggi ini laju naik dipotong walau tombol ditahan (seperti Chrome). */
export const MAX_JUMP_HEIGHT = 63;
export const SPEED_DROP_GRAVITY = 3;
export const SCORE_PER_UNIT = 0.025;
/** Tombol lompat yang ditekan sedikit sebelum mendarat tetap dihitung. */
export const JUMP_BUFFER = 7;
/** Jeda sebelum rintangan pertama (bingkai). */
export const CLEAR_TIME = 150;
export const GAP_COEFFICIENT = 0.6;
export const MAX_GAP_COEFFICIENT = 1.5;
export const MAX_DUPLICATION = 2;

/* ------------------------------------------------------------- sprite */

const BODY: Sprite = [
  "............########..",
  "...........##.#######.",
  "...........##########.",
  "...........##########.",
  "...........##########.",
  "...........#####......",
  "...........########...",
  "#.........#####.......",
  "#.......#######.......",
  "##.....##########.....",
  "###...########.##.....",
  "##############..#.....",
  "##############........",
  ".#############........",
  "..############........",
  "...##########.........",
  "....########..........",
];

const legs = (rows: string[]): Sprite => [...BODY, ...rows];

export const DINO_STAND = legs([
  ".....###.##...........",
  ".....##...#...........",
  ".....#....#...........",
  ".....##...##..........",
]);
export const DINO_RUN_A = legs([
  ".....###.##...........",
  "......##..#...........",
  "..........#...........",
  "..........##..........",
]);
export const DINO_RUN_B = legs([
  ".....###.##...........",
  ".....##..##...........",
  ".....#................",
  ".....##...............",
]);
/** Mata melotot saat menabrak. */
export const DINO_DEAD: Sprite = DINO_STAND.map((r, i) =>
  i === 1 ? "...........##...#####." : i === 2 ? "...........##.#.#####." : i === 3 ? "...........##...#####." : r,
);

const DUCK_BODY: Sprite = [
  "....................########",
  "#.........#########.##.#####",
  "##.....#####################",
  "############################",
  ".##################.#####...",
  "..################..######..",
  "...#############.#..........",
  "....##########..............",
];
export const DINO_DUCK_A: Sprite = [
  ...DUCK_BODY,
  "....###..##.................",
  "....##....#.................",
  "..........##................",
];
export const DINO_DUCK_B: Sprite = [
  ...DUCK_BODY,
  "....###..##.................",
  "....##...##.................",
  "....##......................",
];

export const CACTUS_SMALL: Sprite = [
  "...##...",
  "..####..",
  "..####..",
  "..####.#",
  "#.####.#",
  "#.####.#",
  "#.####.#",
  "#.######",
  "#.#####.",
  "######..",
  ".#####..",
  "..####..",
  "..####..",
  "..####..",
  "..####..",
  "..####..",
  "..####..",
];

export const CACTUS_LARGE: Sprite = [
  ".....##.....",
  "....####....",
  "....####....",
  "....####....",
  "....####..#.",
  ".#..####.###",
  "###.####.###",
  "###.####.###",
  "###.####.###",
  "###.####.###",
  "###.####.###",
  "###.#######.",
  "###.######..",
  ".#######....",
  "..######....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
  "....####....",
];

const PTERO_BODY = [
  "..####..#######........",
  "#####################..",
  "......################.",
  "........############...",
  "..........######.......",
];
export const PTERO_UP: Sprite = [
  "........#..............",
  "........##.............",
  "........###............",
  "........####...........",
  "........#####..........",
  "..##....######.........",
  ".###....#######........",
  ...PTERO_BODY,
  ".......................",
  ".......................",
  ".......................",
  ".......................",
  ".......................",
];
export const PTERO_DOWN: Sprite = [
  ".......................",
  ".......................",
  ".......................",
  ".......................",
  ".......................",
  "..##...................",
  ".###...................",
  ...PTERO_BODY,
  "........######.........",
  "........#####..........",
  "........####...........",
  "........###............",
  "........##.............",
];

export const CLOUD: Sprite = [
  "..........######..........",
  "........##......##........",
  "......##..........#.......",
  "..####.............###....",
  ".#....................#...",
  "#......................##.",
  "#........................#",
  ".########################.",
];

/* ----------------------------------------------------- kotak tabrakan */

/**
 * Beberapa kotak per sprite, sedikit di dalam garis luar piksel: ujung ekor,
 * ujung sayap, dan duri kaktus tidak dihitung supaya tabrakan terasa adil.
 */
export const HITBOX = {
  stand: [
    [12, 0, 9, 5],
    [11, 5, 5, 2],
    [9, 7, 6, 3],
    [2, 10, 13, 3],
    [3, 13, 10, 3],
    [5, 16, 6, 5],
  ],
  duck: [
    [20, 0, 8, 5],
    [2, 2, 18, 5],
    [4, 7, 7, 4],
  ],
  small: [
    [2, 1, 4, 16],
    [0, 4, 8, 5],
  ],
  large: [
    [4, 0, 4, 25],
    [0, 6, 12, 7],
  ],
  pteroUp: [
    [1, 7, 20, 3],
    [8, 2, 5, 5],
    [8, 10, 12, 2],
  ],
  pteroDown: [
    [1, 7, 20, 3],
    [8, 10, 12, 2],
    [8, 12, 4, 3],
  ],
} satisfies Record<string, readonly SpriteBox[]>;

export const spriteW = (s: Sprite) => s[0]!.length * PX;
export const spriteH = (s: Sprite) => s.length * PX;

const toWorld = (boxes: readonly SpriteBox[], ox: number, oy: number): Box[] =>
  boxes.map(([x, y, w, h]) => ({ x: ox + x * PX, y: oy + y * PX, w: w * PX, h: h * PX }));

export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/* ----------------------------------------------------------- dunia */

export type ObstacleKind = "small" | "large" | "ptero";

export type Obstacle = {
  kind: ObstacleKind;
  /** Jumlah kaktus berjejer (ptero selalu 1). */
  size: number;
  x: number;
  /** Tepi atas. */
  y: number;
  w: number;
  h: number;
  /** Jarak kosong yang diminta sebelum rintangan berikutnya. */
  gap: number;
  /** Indeks ketinggian ptero (0 rendah, 1 tengah, 2 tinggi). */
  lane: number;
};

export type Dino = {
  /** Tinggi telapak kaki di atas tanah (>= 0). */
  lift: number;
  vy: number;
  jumping: boolean;
  reachedMin: boolean;
  speedDrop: boolean;
  ducking: boolean;
  jumpBuffer: number;
};

export type World = {
  width: number;
  speed: number;
  distance: number;
  /** Bingkai sejak mulai. */
  time: number;
  dino: Dino;
  obstacles: Obstacle[];
  history: ObstacleKind[];
  /** Tepi kanan rintangan terakhir dan jarak yang dimintanya (tetap dilacak walau sudah keluar layar). */
  tail: { end: number; gap: number } | null;
  rnd: () => number;
  crashed: boolean;
  /** Jumlah tekan lompat yang sudah diproses (rekaman menyimpan jumlah kumulatif). */
  presses: number;
};

export type Input = { jumpHeld: boolean; downHeld: boolean };

export const OBSTACLE_TYPES: Record<
  ObstacleKind,
  { sprite: Sprite; minGap: number; multipleSpeed: number; minSpeed: number }
> = {
  small: { sprite: CACTUS_SMALL, minGap: 120, multipleSpeed: 4, minSpeed: 0 },
  large: { sprite: CACTUS_LARGE, minGap: 120, multipleSpeed: 7, minSpeed: 0 },
  ptero: { sprite: PTERO_UP, minGap: 150, multipleSpeed: 999, minSpeed: 8.5 },
};

/** Tepi atas ptero untuk tiap jalur: rendah (lompat), tengah (merunduk), tinggi (lewat bawah). */
export const PTERO_Y = [106, 82, 50] as const;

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

const randInt = (rnd: () => number, lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));

export function createWorld(width = 600, seed = Date.now()): World {
  return {
    width,
    speed: START_SPEED,
    distance: 0,
    time: 0,
    dino: { lift: 0, vy: 0, jumping: false, reachedMin: false, speedDrop: false, ducking: false, jumpBuffer: 0 },
    obstacles: [],
    history: [],
    tail: null,
    rnd: mulberry32(seed),
    crashed: false,
    presses: 0,
  };
}

export const scoreOf = (w: World) => Math.floor(w.distance * SCORE_PER_UNIT);

/** Kecepatan setelah `frames` bingkai sejak awal. */
export const speedAfter = (frames: number) => Math.min(MAX_SPEED, START_SPEED + ACCEL * Math.max(0, frames));

/** Jarak kosong minimal/maksimal setelah rintangan selebar `width` pada `speed`. */
export function gapRange(kind: ObstacleKind, width: number, speed: number): [number, number] {
  const min = Math.round(width * speed + OBSTACLE_TYPES[kind].minGap * GAP_COEFFICIENT);
  return [min, Math.round(min * MAX_GAP_COEFFICIENT)];
}

export function makeObstacle(kind: ObstacleKind, size: number, x: number, speed: number, rnd: () => number): Obstacle {
  const sprite = OBSTACLE_TYPES[kind].sprite;
  const w = spriteW(sprite) * size;
  const h = spriteH(sprite);
  const lane = kind === "ptero" ? randInt(rnd, 0, PTERO_Y.length - 1) : 0;
  const y = kind === "ptero" ? PTERO_Y[lane]! : GROUND_Y - h;
  const [lo, hi] = gapRange(kind, w, speed);
  return { kind, size, x, y, w, h, gap: randInt(rnd, lo, hi), lane };
}

/** Jenis berikutnya: ptero hanya setelah cukup cepat, tidak lebih dari 2 jenis sama berturut-turut. */
export function pickKind(history: readonly ObstacleKind[], speed: number, rnd: () => number): ObstacleKind {
  const kinds = (Object.keys(OBSTACLE_TYPES) as ObstacleKind[]).filter((k) => speed >= OBSTACLE_TYPES[k].minSpeed);
  const recent = history.slice(-MAX_DUPLICATION);
  const allowed = kinds.filter((k) => !(recent.length === MAX_DUPLICATION && recent.every((h) => h === k)));
  const pool = allowed.length ? allowed : kinds;
  return pool[Math.floor(rnd() * pool.length)]!;
}

function spawn(w: World) {
  const kind = pickKind(w.history, w.speed, w.rnd);
  const t = OBSTACLE_TYPES[kind];
  const size = w.speed >= t.multipleSpeed ? randInt(w.rnd, 1, 3) : 1;
  const o = makeObstacle(kind, size, w.width, w.speed, w.rnd);
  w.obstacles.push(o);
  w.tail = { end: o.x + o.w, gap: o.gap };
  w.history.push(kind);
  if (w.history.length > 8) w.history.shift();
}

/* ------------------------------------------------------------ dino */

export function dinoSprite(d: Dino, time: number, crashed = false): Sprite {
  if (crashed) return DINO_DEAD;
  if (d.ducking) return Math.floor(time / 6) % 2 ? DINO_DUCK_B : DINO_DUCK_A;
  if (d.jumping) return DINO_STAND;
  return Math.floor(time / 6) % 2 ? DINO_RUN_B : DINO_RUN_A;
}

export function dinoBoxes(d: Dino): Box[] {
  if (d.ducking) {
    const top = GROUND_Y - spriteH(DINO_DUCK_A) - d.lift;
    return toWorld(HITBOX.duck, DINO_X, top);
  }
  const top = GROUND_Y - spriteH(DINO_STAND) - d.lift;
  return toWorld(HITBOX.stand, DINO_X, top);
}

export function obstacleBoxes(o: Obstacle, time = 0): Box[] {
  if (o.kind === "ptero") return toWorld(pteroFrame(time) ? HITBOX.pteroDown : HITBOX.pteroUp, o.x, o.y);
  const boxes = o.kind === "small" ? HITBOX.small : HITBOX.large;
  const sw = o.w / o.size;
  const out: Box[] = [];
  for (let i = 0; i < o.size; i++) out.push(...toWorld(boxes, o.x + i * sw, o.y));
  return out;
}

/** 0 = sayap naik, 1 = sayap turun. */
export const pteroFrame = (time: number) => Math.floor(time / 10) % 2;

export function collides(d: Dino, o: Obstacle, time = 0): boolean {
  // Uji kasar dulu, baru kotak-kotak detail.
  const dw = d.ducking ? spriteW(DINO_DUCK_A) : spriteW(DINO_STAND);
  if (o.x > DINO_X + dw || o.x + o.w < DINO_X) return false;
  const a = dinoBoxes(d);
  const b = obstacleBoxes(o, time);
  return a.some((x) => b.some((y) => overlaps(x, y)));
}

/** Tekan lompat. Kalau masih di udara, ditabung sebentar sampai mendarat. */
export function pressJump(w: World) {
  const d = w.dino;
  if (!d.jumping && !d.ducking) startJump(d, w.speed);
  else d.jumpBuffer = JUMP_BUFFER;
}

function startJump(d: Dino, speed: number) {
  d.jumping = true;
  d.reachedMin = false;
  d.speedDrop = false;
  d.vy = JUMP_VELOCITY + speed / 10;
  d.jumpBuffer = 0;
}

export function stepDino(d: Dino, dt: number, input: Input, speed: number) {
  if (d.jumping) {
    d.ducking = false;
    if (input.downHeld && !d.speedDrop) {
      d.speedDrop = true;
      d.vy = Math.min(d.vy, -1);
    }
    d.lift += d.vy * dt;
    d.vy -= GRAVITY * (d.speedDrop ? SPEED_DROP_GRAVITY : 1) * dt;
    if (d.lift >= MIN_JUMP_HEIGHT) d.reachedMin = true;
    // Lompat pendek: lepas tombol = potong laju naik.
    if ((d.lift >= MAX_JUMP_HEIGHT || (!input.jumpHeld && d.reachedMin)) && d.vy > DROP_VELOCITY) d.vy = DROP_VELOCITY;
    if (d.lift <= 0) {
      d.lift = 0;
      d.vy = 0;
      d.jumping = false;
      d.speedDrop = false;
    }
  }
  if (!d.jumping) {
    d.ducking = input.downHeld;
    if (d.jumpBuffer > 0 && !d.ducking) startJump(d, speed);
  }
  if (d.jumpBuffer > 0) d.jumpBuffer = Math.max(0, d.jumpBuffer - dt);
}

/** Satu langkah dunia. Mengembalikan true kalau dino menabrak. */
export function step(w: World, dt: number, input: Input): boolean {
  if (w.crashed) return true;
  w.time += dt;
  stepDino(w.dino, dt, input, w.speed);

  const move = w.speed * dt;
  w.distance += move;
  for (const o of w.obstacles) o.x -= move;
  w.obstacles = w.obstacles.filter((o) => o.x + o.w > -10);

  if (w.tail) w.tail.end -= move;
  if (w.time >= CLEAR_TIME && (!w.tail || w.tail.end + w.tail.gap < w.width)) spawn(w);

  for (const o of w.obstacles) {
    if (collides(w.dino, o, w.time)) {
      w.crashed = true;
      return true;
    }
  }
  w.speed = Math.min(MAX_SPEED, w.speed + ACCEL * dt);
  return false;
}

/* ------------------------------------------------- rekaman & putar ulang */

/** Satu langkah rekaman = satu bingkai 60 fps. */
export const STEP_MS = 1000 / 60;
/** Ronde terpanjang yang diterima papan peringkat: 45 menit main tanpa jeda. */
export const MAX_STEPS = 60 * 60 * 45;
export const LOG_MAX_CHARS = 250_000;
/**
 * Input per langkah: [lompat ditahan 0/1, bawah ditahan 0/1, jumlah tekan lompat kumulatif,
 * dunia lebar 0/1 (lebar 420 di layar kecil, 600 di layar lebar)].
 */
export const LOG_SPEC: LogSpec = { fields: 4, init: [0, 0, 0, 1], min: [0, 0, 0, 0], max: [1, 1, MAX_STEPS, 1] };

/** Satu bingkai dengan input rekaman. Mengembalikan true kalau dino menabrak. */
export function stepLogged(w: World, v: readonly number[]): boolean {
  w.width = v[3] ? 600 : 420;
  if (v[2]! > w.presses) {
    w.presses = v[2]!;
    pressJump(w);
  }
  return step(w, 1, { jumpHeld: v[0] === 1, downHeld: v[1] === 1 });
}

/**
 * Putar ulang satu ronde (data TIDAK tepercaya). Skor kalau dino menabrak tepat di langkah
 * terakhir rekaman; null kalau rekaman rusak, terlalu panjang, atau ronde belum/sudah berakhir.
 */
export function replay(d: { steps?: unknown; log?: unknown }, seed: number): number | null {
  const steps = d.steps;
  if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) return null;
  const changes = readLog(d.log, LOG_SPEC, steps, LOG_MAX_CHARS);
  if (!changes) return null;
  const w = createWorld(600, seed);
  let v: readonly number[] = LOG_SPEC.init!;
  let k = 0;
  for (let i = 0; i < steps; i++) {
    if (changes[k]?.step === i) v = changes[k++]!.vals;
    if (stepLogged(w, v)) return i === steps - 1 ? scoreOf(w) : null;
  }
  return null;
}

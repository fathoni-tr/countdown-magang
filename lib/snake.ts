// Logika murni Snake: grid, antrean belokan, gerak, makan, tabrakan.
// Tidak menyentuh DOM supaya bisa dites lewat tests/test-snake.ts.

export type Dir = "up" | "down" | "left" | "right";
export type Point = { x: number; y: number };

export type SpeedId = "lambat" | "normal" | "cepat";
export type SizeId = "kecil" | "sedang" | "besar";

/** Milidetik per langkah grid. */
export const SPEEDS: Record<SpeedId, { label: string; ms: number }> = {
  lambat: { label: "Lambat", ms: 165 },
  normal: { label: "Normal", ms: 125 },
  cepat: { label: "Cepat", ms: 88 },
};

/** Ukuran papan meniru Google Snake (kolom x baris). */
export const SIZES: Record<SizeId, { label: string; w: number; h: number }> = {
  kecil: { label: "Kecil", w: 10, h: 9 },
  sedang: { label: "Sedang", w: 17, h: 15 },
  besar: { label: "Besar", w: 24, h: 21 },
};

export const START_LENGTH = 4;
/** Belokan yang boleh ditabung di antara dua langkah. */
export const QUEUE_MAX = 2;

export const VEC: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

/** Urutan arah untuk rekaman ronde (indeks 0..3). */
export const DIRS: Dir[] = ["up", "down", "left", "right"];

/** Plafon langkah satu ronde yang diterima server (~3,6 jam di kecepatan cepat). */
export const MAX_TICKS = 150_000;

/** Apel terbanyak yang mungkin: papan terbesar penuh. */
export const MAX_APPLES = Math.max(...Object.values(SIZES).map((s) => s.w * s.h)) - START_LENGTH;

/** PRNG deterministik (mulberry32): hasil sama persis di browser dan server untuk seed yang sama. */
export function seededRandom(seed: number): () => number {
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
 * Rekaman belokan: satu angka per belokan = (selisih langkah sejak belokan sebelumnya) * 4 + indeks DIRS.
 * Belokan dicatat pada langkah yang memakainya (bukan saat tombol ditekan), jadi pemutaran ulang
 * tidak perlu tahu waktu tombol.
 */
export function encodeTurn(tickIndex: number, lastTurnTick: number, d: Dir): number {
  return (tickIndex - lastTurnTick) * 4 + DIRS.indexOf(d);
}

/**
 * Putar ulang satu ronde dan kembalikan jumlah apelnya; null kalau rekamannya mustahil
 * (belokan tidak sah, ronde berakhir lebih awal / belum berakhir, data rusak).
 */
export function replay(
  run: { size?: unknown; wrap?: unknown; ticks?: unknown; turns?: unknown },
  seed: number,
): number | null {
  const { size, wrap, ticks, turns } = run;
  if (typeof size !== "string" || !Object.hasOwn(SIZES, size) || typeof wrap !== "boolean") return null;
  if (typeof ticks !== "number" || !Number.isInteger(ticks) || ticks < 1 || ticks > MAX_TICKS) return null;
  if (!Array.isArray(turns) || turns.length > ticks) return null;
  const { w, h } = SIZES[size as SizeId];
  const g = createGame(w, h, wrap);
  const rnd = seededRandom(seed);
  let k = 0;
  let at = -1;
  const nextAt = () => {
    const v = turns[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 4) return NaN;
    return at + Math.floor(v / 4);
  };
  let due = k < turns.length ? nextAt() : Infinity;
  if (Number.isNaN(due)) return null;
  for (let i = 0; i < ticks; i++) {
    if (g.over) return null;
    if (i === due) {
      if (!enqueue(g, DIRS[(turns[k] as number) % 4]!)) return null;
      at = i;
      k++;
      due = k < turns.length ? nextAt() : Infinity;
      if (Number.isNaN(due)) return null;
    }
    tick(g, rnd);
  }
  if (k !== turns.length || !g.over) return null;
  return g.apples;
}

export type Game = {
  w: number;
  h: number;
  wrap: boolean;
  /** Kepala di indeks 0. */
  snake: Point[];
  /** Posisi ular sebelum langkah terakhir (untuk interpolasi gambar). */
  prev: Point[];
  dir: Dir;
  queue: Dir[];
  apple: Point | null;
  apples: number;
  /** Langkah terakhir memakan apel (ekor tidak ikut maju). */
  grew: boolean;
  over: boolean;
  won: boolean;
};

export type TickResult = "move" | "eat" | "die" | "win";

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

export function createGame(w: number, h: number, wrap = false): Game {
  const y = Math.floor(h / 2);
  const headX = Math.min(START_LENGTH, Math.floor(w / 2) - 1);
  const snake: Point[] = [];
  for (let i = 0; i < START_LENGTH; i++) snake.push({ x: headX - i, y });
  // Apel pertama selalu di baris yang sama, di depan kepala (seperti Google).
  const apple = { x: Math.min(w - 2, Math.round(w * 0.72)), y };
  return {
    w,
    h,
    wrap,
    snake,
    prev: snake.map((p) => ({ ...p })),
    dir: "right",
    queue: [],
    apple,
    apples: 0,
    grew: false,
    over: false,
    won: false,
  };
}

/**
 * Tabung belokan. Dibandingkan dengan arah terakhir di antrean (bukan arah
 * sekarang) supaya dua tombol cepat "atas lalu kiri" tetap jadi dua belokan,
 * dan arah balik/arah sama diabaikan. Mengembalikan true kalau diterima.
 */
export function enqueue(g: Game, d: Dir): boolean {
  if (g.over) return false;
  const last = g.queue.length ? g.queue[g.queue.length - 1]! : g.dir;
  if (d === last || d === OPPOSITE[last]) return false;
  if (g.queue.length >= QUEUE_MAX) return false;
  g.queue.push(d);
  return true;
}

/** Sel kosong acak untuk apel; null kalau papan penuh. */
export function placeApple(g: Game, rnd: () => number = Math.random): Point | null {
  const taken = new Set(g.snake.map((p) => p.y * g.w + p.x));
  const free = g.w * g.h - taken.size;
  if (free <= 0) return null;
  let k = Math.floor(rnd() * free);
  for (let i = 0; i < g.w * g.h; i++) {
    if (taken.has(i)) continue;
    if (k-- === 0) return { x: i % g.w, y: Math.floor(i / g.w) };
  }
  return null;
}

/** Sel berikutnya dari kepala; null kalau menabrak dinding (mode tanpa tembus). */
export function nextHead(g: Game, d: Dir): Point | null {
  const head = g.snake[0]!;
  let x = head.x + VEC[d].x;
  let y = head.y + VEC[d].y;
  if (g.wrap) {
    x = (x + g.w) % g.w;
    y = (y + g.h) % g.h;
  } else if (x < 0 || y < 0 || x >= g.w || y >= g.h) {
    return null;
  }
  return { x, y };
}

/** Satu langkah grid. Mutasi `g` dan laporkan apa yang terjadi. */
export function tick(g: Game, rnd: () => number = Math.random): TickResult {
  if (g.over) return g.won ? "win" : "die";
  const turn = g.queue.shift();
  if (turn) g.dir = turn;

  const head = nextHead(g, g.dir);
  const eats = !!head && !!g.apple && same(head, g.apple);
  // Ekor bergeser di langkah yang sama, jadi sel ekor boleh dimasuki kepala
  // (kecuali saat makan: ekor diam).
  const body = eats ? g.snake : g.snake.slice(0, -1);
  if (!head || body.some((p) => same(p, head))) {
    g.over = true;
    g.prev = g.snake.map((p) => ({ ...p }));
    g.grew = false;
    return "die";
  }

  g.prev = g.snake.map((p) => ({ ...p }));
  g.snake = [head, ...body];
  g.grew = eats;
  if (!eats) return "move";

  g.apples += 1;
  g.apple = placeApple(g, rnd);
  if (!g.apple) {
    g.over = true;
    g.won = true;
    return "win";
  }
  return "eat";
}

/** Arah dari geseran jari (dx, dy piksel); null kalau terlalu pendek. */
export function swipeDir(dx: number, dy: number, min = 24): Dir | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "down" : "up";
}

export const KEY_DIR: Record<string, Dir> = {
  arrowup: "up",
  arrowdown: "down",
  arrowleft: "left",
  arrowright: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};

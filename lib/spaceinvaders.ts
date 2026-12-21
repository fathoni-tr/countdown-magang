// Logika murni Space Invaders: sprite bit, formasi 5×11 yang berbaris,
// bunker piksel yang terkikis, dan tabel skor. Semua koordinat dalam piksel
// layar logis 224 × 256 (resolusi mesin aslinya); komponen menskalakan kanvas
// dengan image-rendering: pixelated supaya tiap piksel tetap tajam.
//
// Papan peringkat: createGame(seed) membuat ronde dari seed tiket, simulasi maju dalam
// langkah tetap STEP (step(g, STEP, dir, fire)), input pemain direkam per langkah
// (lib/inputlog.ts), dan server memutar ulang dengan replay() di bawah. Semua keacakan
// (jadwal UFO, tembakan alien) memakai rng(seed), jadi ronde bisa diulang persis.
import { readLog } from "./inputlog";
import { rng } from "./rng";

export const W = 224;
export const H = 256;

// ------------------------------------------------------------------ sprite
export type Sprite = { w: number; h: number; bits: Uint8Array };

/** Ubah gambar teks ('#' = piksel nyala) jadi sprite. */
export function sprite(rows: string[]): Sprite {
  const w = rows[0].length;
  const bits = new Uint8Array(w * rows.length);
  rows.forEach((r, y) => {
    if (r.length !== w) throw new Error(`baris sprite ${y} lebarnya ${r.length}, harus ${w}`);
    for (let x = 0; x < w; x++) bits[y * w + x] = r[x] === "#" ? 1 : 0;
  });
  return { w, h: rows.length, bits };
}

// Tiga jenis alien, masing-masing dua frame. Digambar ulang sendiri, bukan
// salinan sprite mesin aslinya.
export const SQUID = [
  sprite([
    "...##...",
    "..####..",
    ".######.",
    "##.##.##",
    "########",
    "..#..#..",
    ".#.##.#.",
    "#.#..#.#",
  ]),
  sprite([
    "...##...",
    "..####..",
    ".######.",
    "##.##.##",
    "########",
    ".#.##.#.",
    "#......#",
    ".#....#.",
  ]),
];
export const CRAB = [
  sprite([
    "..#.....#..",
    "...#...#...",
    "..#######..",
    ".##.###.##.",
    "###########",
    "#.#######.#",
    "#.#.....#.#",
    "...##.##...",
  ]),
  sprite([
    "..#.....#..",
    "#..#...#..#",
    "#.#######.#",
    "###.###.###",
    "###########",
    ".#########.",
    "..#.....#..",
    ".#.......#.",
  ]),
];
export const OCTO = [
  sprite([
    "....####....",
    ".##########.",
    "############",
    "###..##..###",
    "############",
    "...##..##...",
    "..##.##.##..",
    "##........##",
  ]),
  sprite([
    "....####....",
    ".##########.",
    "############",
    "###..##..###",
    "############",
    "..###..###..",
    ".##..##..##.",
    "..##....##..",
  ]),
];
export const PLAYER = sprite([
  "......#......",
  ".....###.....",
  ".....###.....",
  ".###########.",
  "#############",
  "#############",
  "#############",
  "#############",
]);
export const UFO = sprite([
  ".....######.....",
  "...##########...",
  "..############..",
  ".##.##.##.##.##.",
  "################",
  "..###..##..###..",
  "...#........#...",
]);
export const BOOM = sprite([
  "#...#....#...",
  ".#...#..#...#",
  "..#.......#..",
  "...#.....#...",
  "##.........##",
  "...#.....#...",
  "..#..#.#..#..",
  ".#..#...#..#.",
]);
export const PLAYER_BOOM = [
  sprite([
    "....#........",
    ".......#..#..",
    "..#.#.#......",
    "....##.#..#..",
    ".#..######...",
    "..#########.#",
    "#############",
    ".############",
  ]),
  sprite([
    "#.....#....#.",
    "...#.....#...",
    ".#...##..#..#",
    "..#.#..#.....",
    "#..##.###.#..",
    ".#######.##..",
    "###.########.",
    "#############",
  ]),
];
/** Peluru alien: dua bentuk, tiap bentuk punya 4 frame animasi. */
export const SHOTS = [
  ["#..", ".#.", "..#", ".#.", "#..", ".#.", "..#"],
  ["..#", ".#.", "#..", ".#.", "..#", ".#.", "#.."],
  [".#.", ".#.", ".#.", "###", ".#.", ".#.", ".#."],
  [".#.", "###", ".#.", ".#.", ".#.", "###", ".#."],
].map((rows) => sprite(rows));

// ------------------------------------------------------------------ formasi
export const ROWS = 5;
export const COLS = 11;
export const CELL_W = 16;
export const CELL_H = 16;
export const ALIEN_H = 8;
export const STEP_X = 2;
export const DROP = 8;
export const MARGIN = 8;
export const PLAYER_Y = 216;
export const INVADE_Y = PLAYER_Y; // alien menyentuh baris meriam = kalah

export type Kind = 0 | 1 | 2; // 0 cumi (atas), 1 kepiting, 2 gurita
export const ROW_KIND: Kind[] = [0, 1, 1, 2, 2];
export const KIND_SPRITES = [SQUID, CRAB, OCTO];
export const KIND_POINTS = [30, 20, 10];

export type Formation = {
  /** Kiri atas sel kolom 0 baris 0. */
  x: number;
  y: number;
  dir: 1 | -1;
  frame: 0 | 1;
  alive: boolean[]; // ROWS*COLS, indeks = row*COLS+col
};

/** Baris awal tiap gelombang: makin lama makin rendah, sampai batas. */
export function waveStartY(wave: number): number {
  return 40 + Math.min(Math.max(wave - 1, 0), 6) * 8;
}

export function newFormation(wave = 1): Formation {
  return { x: (W - COLS * CELL_W) / 2, y: waveStartY(wave), dir: 1, frame: 0, alive: Array(ROWS * COLS).fill(true) };
}

export const aliveCount = (f: Formation) => f.alive.reduce((n, a) => n + (a ? 1 : 0), 0);

/** Kotak tabrak alien di (row, col). Sprite di tengah sel. */
export function alienRect(f: Formation, row: number, col: number) {
  const s = KIND_SPRITES[ROW_KIND[row]][0];
  return { x: f.x + col * CELL_W + Math.floor((CELL_W - s.w) / 2), y: f.y + row * CELL_H, w: s.w, h: s.h };
}

/** Batas horizontal (piksel) dari alien yang masih hidup, atau null. */
export function aliveBounds(f: Formation): { left: number; right: number; bottom: number } | null {
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (!f.alive[r * COLS + c]) continue;
      const a = alienRect(f, r, c);
      left = Math.min(left, a.x);
      right = Math.max(right, a.x + a.w);
      bottom = Math.max(bottom, a.y + a.h);
    }
  return left === Infinity ? null : { left, right, bottom };
}

/**
 * Satu langkah barisan. Kalau langkah ke samping akan melewati tepi, formasi
 * turun DROP piksel dan berbalik arah (tanpa bergeser di langkah itu).
 * Frame animasi selalu berganti. Hasil: 'down' kalau turun.
 */
export function stepFormation(f: Formation): "side" | "down" {
  f.frame = f.frame === 0 ? 1 : 0;
  const b = aliveBounds(f);
  if (!b) return "side";
  const nl = b.left + f.dir * STEP_X;
  const nr = b.right + f.dir * STEP_X;
  if (nl < MARGIN || nr > W - MARGIN) {
    f.y += DROP;
    f.dir = f.dir === 1 ? -1 : 1;
    return "down";
  }
  f.x += f.dir * STEP_X;
  return "side";
}

/**
 * Jeda antar langkah (detik). Mesin asli menggerakkan satu alien per frame,
 * jadi satu langkah penuh butuh (jumlah alien hidup) frame: makin sedikit,
 * makin cepat. Alien terakhir bergerak tiap frame.
 */
export function stepInterval(alive: number): number {
  return Math.max(1, alive) / 60;
}

/** Alien terbawah yang masih hidup di satu kolom (penembak kolom itu). */
export function bottomAlien(f: Formation, col: number): number | null {
  for (let r = ROWS - 1; r >= 0; r--) if (f.alive[r * COLS + col]) return r;
  return null;
}

/** Cari alien yang ditabrak kotak peluru; kembalikan indeks atau -1. */
export function hitAlien(f: Formation, x: number, y: number, w: number, h: number): number {
  for (let r = ROWS - 1; r >= 0; r--)
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (!f.alive[i]) continue;
      const a = alienRect(f, r, c);
      if (x < a.x + a.w && x + w > a.x && y < a.y + a.h && y + h > a.y) {
        // Cek tingkat piksel supaya celah di sprite tidak ikut kena.
        const s = KIND_SPRITES[ROW_KIND[r]][f.frame];
        for (let py = Math.max(y, a.y); py < Math.min(y + h, a.y + a.h); py++)
          for (let px = Math.max(x, a.x); px < Math.min(x + w, a.x + a.w); px++)
            if (s.bits[(py - a.y) * s.w + (px - a.x)]) return i;
      }
    }
  return -1;
}

// ------------------------------------------------------------------ bunker
export const BUNKER_W = 22;
export const BUNKER_H = 16;
export const BUNKER_Y = 184;
export const BUNKER_COUNT = 4;

const BUNKER_SHAPE = sprite([
  "....##############....",
  "...################...",
  "..##################..",
  ".####################.",
  "######################",
  "######################",
  "######################",
  "######################",
  "######################",
  "######################",
  "######################",
  "######################",
  "#######........#######",
  "######..........######",
  "#####............#####",
  "#####............#####",
]);

export type Bunker = { x: number; y: number; px: Uint8Array };

export function newBunkers(): Bunker[] {
  const gap = (W - BUNKER_COUNT * BUNKER_W) / (BUNKER_COUNT + 1);
  return Array.from({ length: BUNKER_COUNT }, (_, i) => ({
    x: Math.round(gap + i * (BUNKER_W + gap)),
    y: BUNKER_Y,
    px: BUNKER_SHAPE.bits.slice(),
  }));
}

export const bunkerPixels = (b: Bunker) => b.px.reduce((n, v) => n + v, 0);

/** Piksel bunker pertama yang bersentuhan dengan kotak, atau null. */
export function bunkerHit(
  b: Bunker,
  x: number,
  y: number,
  w: number,
  h: number,
  fromBelow: boolean,
): { x: number; y: number } | null {
  const x0 = Math.max(0, Math.floor(x - b.x));
  const x1 = Math.min(BUNKER_W, Math.ceil(x + w - b.x));
  const y0 = Math.max(0, Math.floor(y - b.y));
  const y1 = Math.min(BUNKER_H, Math.ceil(y + h - b.y));
  if (x0 >= x1 || y0 >= y1) return null;
  // Peluru dari bawah menyentuh piksel terbawah dulu, dari atas sebaliknya.
  for (let k = 0; k < y1 - y0; k++) {
    const py = fromBelow ? y1 - 1 - k : y0 + k;
    for (let px = x0; px < x1; px++) if (b.px[py * BUNKER_W + px]) return { x: px, y: py };
  }
  return null;
}

// Bentuk ledakan peluru (titik kena di tengah): tepi bergerigi, bukan bulat.
const SPLASH = sprite([
  "#..#..#.",
  "..####..",
  ".######.",
  "########",
  "########",
  ".######.",
  "..####.#",
  "#..#..#.",
]);

/** Hapus piksel bunker di sekitar titik (x,y lokal bunker). Kembalikan jumlah piksel yang hilang. */
export function erode(b: Bunker, x: number, y: number): number {
  let n = 0;
  const ox = x - (SPLASH.w >> 1);
  const oy = y - (SPLASH.h >> 1);
  for (let sy = 0; sy < SPLASH.h; sy++)
    for (let sx = 0; sx < SPLASH.w; sx++) {
      if (!SPLASH.bits[sy * SPLASH.w + sx]) continue;
      const px = ox + sx;
      const py = oy + sy;
      if (px < 0 || py < 0 || px >= BUNKER_W || py >= BUNKER_H) continue;
      const i = py * BUNKER_W + px;
      if (b.px[i]) {
        b.px[i] = 0;
        n++;
      }
    }
  return n;
}

/** Hapus semua piksel bunker yang tertimpa kotak (alien yang turun menggerus bunker). */
export function scrape(b: Bunker, x: number, y: number, w: number, h: number): number {
  let n = 0;
  for (let py = Math.max(0, y - b.y); py < Math.min(BUNKER_H, y + h - b.y); py++)
    for (let px = Math.max(0, x - b.x); px < Math.min(BUNKER_W, x + w - b.x); px++) {
      const i = py * BUNKER_W + px;
      if (b.px[i]) {
        b.px[i] = 0;
        n++;
      }
    }
  return n;
}

// ------------------------------------------------------------------ UFO
/**
 * Nilai UFO ditentukan jumlah tembakan pemain, seperti mesin aslinya:
 * tembakan ke-8, ke-23, ke-38, dst. bernilai 300.
 */
const UFO_TABLE = [100, 50, 50, 100, 150, 100, 100, 50, 300, 100, 100, 100, 50, 150, 100];
export const ufoPoints = (shots: number) => UFO_TABLE[shots % UFO_TABLE.length];

export const EXTRA_LIFE_AT = 1500;

// --------------------------------------------------------------- ronde murni

export const LIVES = 3;
export const GROUND_Y = 240;
export const UFO_Y = 24;
export const PLAYER_SPEED = 76;
export const SHOT_SPEED = 250;
export const SHOT_H = 4;
/** Tombol tembak ditahan di buffer selama ini (detik). */
export const BUFFER = 0.25;

/** Arah meriam per langkah: 0 diam, 1 kiri, 2 kanan. */
export const DIR_NONE = 0;
export const DIR_LEFT = 1;
export const DIR_RIGHT = 2;
export type MoveDir = 0 | 1 | 2;

export type AlienShot = { x: number; y: number; kind: number; t: number };
export type Pop = { x: number; y: number; t: number; kind: "shot" | "ground" };

export type Game = {
  f: Formation;
  wave: number;
  bunkers: Bunker[];
  px: number; // kiri meriam
  shot: { x: number; y: number } | null;
  ashots: AlienShot[];
  stepT: number;
  fireT: number;
  shotsFired: number;
  score: number;
  lives: number;
  extra: boolean;
  ufo: { x: number; dir: 1 | -1 } | null;
  ufoT: number;
  ufoPop: { x: number; t: number; pts: number } | null;
  boom: { x: number; y: number; t: number } | null;
  pops: Pop[];
  dying: number;
  clearT: number;
  /** Ronde sudah tamat (tidak ada langkah lagi yang sah setelah ini). */
  over: boolean;
  /** Sisa waktu buffer tombol tembak. */
  fireBuf: number;
  invaded: boolean;
  /** Sumber keacakan ronde: hanya dari seed tiket. */
  rand: () => number;
};

export type Ev = "none" | "over" | "hud";

export function createGame(seed: number): Game {
  return {
    f: newFormation(1),
    wave: 1,
    bunkers: newBunkers(),
    px: 24,
    shot: null,
    ashots: [],
    stepT: 0,
    fireT: 1.2,
    shotsFired: 0,
    score: 0,
    lives: LIVES,
    extra: false,
    ufo: null,
    ufoT: 18,
    ufoPop: null,
    boom: null,
    pops: [],
    dying: 0,
    clearT: 0,
    over: false,
    fireBuf: 0,
    invaded: false,
    rand: rng(seed),
  };
}

export function nextWave(g: Game) {
  g.wave += 1;
  g.f = newFormation(g.wave);
  g.bunkers = newBunkers();
  g.shot = null;
  g.ashots = [];
  g.stepT = 0;
  g.fireT = 1.2;
  g.ufo = null;
  g.ufoT = 18;
  g.boom = null;
  g.px = 24;
}

const overlap = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

/**
 * Satu langkah simulasi tetap. `dir` = arah meriam yang ditahan langkah ini, `fire` = tombol
 * tembak ditekan langkah ini. Mengembalikan peristiwa untuk suara/HUD di komponen.
 */
export function step(g: Game, dt: number, dir: MoveDir = DIR_NONE, fire = false): Ev {
  let ev: Ev = "none";
  if (g.over) return "over";
  if (fire) g.fireBuf = BUFFER;
  const addScore = (n: number) => {
    g.score += n;
    if (!g.extra && g.score >= EXTRA_LIFE_AT) {
      g.extra = true;
      g.lives += 1;
    }
    ev = "hud";
  };

  for (let i = g.pops.length - 1; i >= 0; i--) {
    g.pops[i]!.t -= dt;
    if (g.pops[i]!.t <= 0) g.pops.splice(i, 1);
  }
  if (g.ufoPop) {
    g.ufoPop.t -= dt;
    if (g.ufoPop.t <= 0) g.ufoPop = null;
  }
  g.fireBuf = Math.max(0, g.fireBuf - dt);

  // Meriam meledak: semua berhenti sampai animasi selesai.
  if (g.dying > 0) {
    g.dying -= dt;
    if (g.dying <= 0) {
      if (g.lives <= 0 || g.invaded) {
        g.over = true;
        return "over";
      }
      g.px = 24;
      g.fireT = 1;
    }
    return ev;
  }

  // Gelombang habis: jeda sebentar lalu formasi baru, lebih rendah.
  if (g.clearT > 0) {
    g.clearT -= dt;
    if (g.clearT <= 0) {
      nextWave(g);
      return "hud";
    }
  }

  // Meriam.
  if (dir !== DIR_NONE) g.px += (dir === DIR_RIGHT ? 1 : -1) * PLAYER_SPEED * dt;
  g.px = Math.max(8, Math.min(W - 8 - PLAYER.w, g.px));
  if (g.fireBuf > 0 && !g.shot && g.clearT <= 0) {
    g.fireBuf = 0;
    g.shot = { x: Math.round(g.px) + (PLAYER.w >> 1), y: PLAYER_Y - SHOT_H };
    g.shotsFired += 1;
  }

  // Formasi berhenti sebentar saat alien meledak (seperti aslinya).
  if (g.boom) {
    g.boom.t -= dt;
    if (g.boom.t <= 0) g.boom = null;
  }
  const alive = aliveCount(g.f);
  if (!g.boom && alive > 0) {
    g.stepT += dt;
    const iv = stepInterval(alive);
    if (g.stepT >= iv) {
      g.stepT = Math.min(g.stepT - iv, iv);
      stepFormation(g.f);
      // Alien menggerus bunker yang dilewatinya.
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          if (!g.f.alive[r * COLS + c]) continue;
          const a = alienRect(g.f, r, c);
          if (a.y + a.h < g.bunkers[0]!.y) continue;
          for (const b of g.bunkers) scrape(b, a.x, a.y, a.w, a.h);
        }
      const bd = aliveBounds(g.f);
      if (bd && bd.bottom >= INVADE_Y) {
        g.invaded = true;
        g.lives = 0;
        g.dying = 1.4;
        g.shot = null;
        g.ashots = [];
        return "hud";
      }
    }
  }

  // Peluru meriam: kotak sapuan dari posisi lama ke baru, jadi tidak ada yang terlewat.
  if (g.shot) {
    const s = g.shot;
    const oldY = s.y;
    s.y -= SHOT_SPEED * dt;
    const sy = Math.floor(s.y);
    const sh = Math.ceil(oldY) + SHOT_H - sy;
    let done = false;

    // Tabrakan dengan peluru alien.
    for (let i = 0; i < g.ashots.length && !done; i++) {
      const a = g.ashots[i]!;
      if (overlap(s.x - 1, sy, 3, sh, a.x, a.y, 3, 7)) {
        g.ashots.splice(i, 1);
        g.pops.push({ x: s.x, y: a.y + 3, t: 0.2, kind: "shot" });
        done = true;
      }
    }
    // Bunker dari bawah.
    for (const b of g.bunkers) {
      if (done) break;
      const h = bunkerHit(b, s.x, sy, 1, sh, true);
      if (h) {
        erode(b, h.x, h.y);
        done = true;
      }
    }
    // Alien.
    if (!done) {
      const i = hitAlien(g.f, s.x, sy, 1, sh);
      if (i >= 0) {
        g.f.alive[i] = false;
        const r = Math.floor(i / COLS);
        const a = alienRect(g.f, r, i % COLS);
        g.boom = { x: a.x + (a.w >> 1) - (BOOM.w >> 1), y: a.y, t: 0.27 };
        addScore(KIND_POINTS[ROW_KIND[r]!]!);
        if (aliveCount(g.f) === 0) {
          g.clearT = 1.6;
          g.ashots = [];
        }
        done = true;
      }
    }
    // UFO.
    if (!done && g.ufo && overlap(s.x, sy, 1, sh, g.ufo.x, UFO_Y, UFO.w, UFO.h)) {
      const pts = ufoPoints(g.shotsFired)!;
      g.ufoPop = { x: g.ufo.x, t: 1.2, pts };
      g.ufo = null;
      addScore(pts);
      done = true;
    }
    if (!done && sy < 16) {
      g.pops.push({ x: s.x, y: 16, t: 0.25, kind: "shot" });
      done = true;
    }
    if (done) g.shot = null;
  }

  // UFO.
  if (g.ufo) {
    g.ufo.x += g.ufo.dir * 38 * dt;
    if (g.ufo.x < -UFO.w - 2 || g.ufo.x > W + 2) g.ufo = null;
  } else if (g.clearT <= 0) {
    g.ufoT -= dt;
    if (g.ufoT <= 0) {
      g.ufoT = 20 + g.rand() * 8;
      if (aliveCount(g.f) >= 8) {
        const ufoDir: 1 | -1 = g.shotsFired % 2 === 0 ? 1 : -1;
        g.ufo = { x: ufoDir === 1 ? -UFO.w : W, dir: ufoDir };
      }
    }
  }

  // Tembakan alien: dari alien terbawah di kolom, sering dari atas meriam.
  if (g.clearT <= 0 && alive > 0) {
    g.fireT -= dt;
    const maxShots = alive > 8 ? 3 : 2;
    if (g.fireT <= 0 && g.ashots.length < maxShots) {
      g.fireT = Math.max(0.35, 1.1 - g.wave * 0.08) * (0.6 + g.rand() * 0.8);
      const cols: number[] = [];
      for (let c = 0; c < COLS; c++) if (bottomAlien(g.f, c) !== null) cols.push(c);
      const pcx = g.px + PLAYER.w / 2;
      let col = cols[(g.rand() * cols.length) | 0]!;
      if (g.rand() < 0.4) {
        col = cols.reduce((best, c) =>
          Math.abs(alienRect(g.f, 0, c).x + 6 - pcx) < Math.abs(alienRect(g.f, 0, best).x + 6 - pcx) ? c : best,
        );
      }
      const r = bottomAlien(g.f, col)!;
      const a = alienRect(g.f, r, col);
      g.ashots.push({ x: a.x + (a.w >> 1) - 1, y: a.y + a.h, kind: (g.rand() * SHOTS.length) | 0, t: 0 });
    }
  }

  const aSpeed = (alive <= 8 ? 100 : 78) + Math.min(g.wave - 1, 5) * 4;
  for (let i = g.ashots.length - 1; i >= 0; i--) {
    const a = g.ashots[i]!;
    const oldY = a.y;
    a.y += aSpeed * dt;
    a.t += dt;
    const ay = Math.floor(oldY);
    const ah = Math.ceil(a.y) + 7 - ay;
    let gone = false;
    for (const b of g.bunkers) {
      const h = bunkerHit(b, a.x, ay, 3, ah, false);
      if (h) {
        erode(b, h.x, h.y);
        gone = true;
        break;
      }
    }
    if (!gone && overlap(a.x, ay, 3, ah, Math.round(g.px), PLAYER_Y, PLAYER.w, PLAYER.h)) {
      gone = true;
      g.lives -= 1;
      g.dying = 1.3;
      g.shot = null;
      g.ashots = [];
      ev = "hud";
      break;
    }
    if (!gone && a.y + 7 >= GROUND_Y) {
      g.pops.push({ x: a.x + 1, y: GROUND_Y - 4, t: 0.25, kind: "ground" });
      gone = true;
    }
    if (gone) g.ashots.splice(i, 1);
  }
  return ev;
}

/* ------------------------------------------------- rekaman & pemutaran ulang */

/** Satu langkah simulasi tetap (detik). Klien dan server sama-sama memanggil step(g, STEP). */
export const STEP = 1 / 120;
export const STEP_MS = 1000 / 120;
/** Plafon langkah satu ronde (30 menit permainan nyata). */
export const MAX_STEPS = 120 * 60 * 30;
/** Plafon panjang rekaman (karakter). */
export const MAX_LOG = 120_000;
/**
 * Rekaman input: medan 0 = arah meriam yang ditahan (0 diam, 1 kiri, 2 kanan), medan 1 = tombol
 * tembak ditekan pada langkah itu. Hanya perubahan yang ditulis; medan 1 kembali 0 langkah berikutnya.
 */
export const LOG_SPEC = { fields: 2, min: [0, 0], max: [2, 1] } as const;

/**
 * Putar ulang satu ronde dari seed tiket + rekaman. Setiap langkah: pakai input di langkah itu
 * (kalau ada) lalu step(g, STEP) -- persis urutan di komponen. Hasil: game yang TAMAT tepat di
 * langkah terakhir, atau null kalau rekaman rusak / ronde belum (atau sudah lebih awal) berakhir.
 */
export function replay(seed: number, steps: number, log: unknown): Game | null {
  if (!Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) return null;
  const changes = readLog(log, LOG_SPEC, steps, MAX_LOG);
  if (!changes) return null;
  const g = createGame(seed);
  let k = 0;
  let dir: MoveDir = DIR_NONE;
  let fire = false;
  for (let s = 0; s < steps; s++) {
    if (g.over) return null;
    const c = changes[k];
    if (c && c.step === s) {
      dir = c.vals[0] as MoveDir;
      fire = c.vals[1] === 1;
      k++;
    }
    step(g, STEP, dir, fire);
  }
  return g.over ? g : null;
}

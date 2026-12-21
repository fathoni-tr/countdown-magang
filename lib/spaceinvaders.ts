// Logika murni Space Invaders: sprite bit, formasi 5×11 yang berbaris,
// bunker piksel yang terkikis, dan tabel skor. Semua koordinat dalam piksel
// layar logis 224 × 256 (resolusi mesin aslinya); komponen menskalakan kanvas
// dengan image-rendering: pixelated supaya tiap piksel tetap tajam.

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

// Pelat Ishihara mini: angka tersembunyi di antara titik-titik dua warna.
//
// Angka dibentuk dari kumpulan garis (polyline) dalam kotak 10×14; sebuah titik
// dianggap bagian angka kalau pusatnya cukup dekat ke salah satu garis. Titik
// diletakkan di grid ber-jitter, jadi hasilnya berbutir seperti pelat asli,
// bukan garis halus. Semua acak memakai PRNG ber-seed supaya satu pelat selalu
// identik -- kartu tidak berubah tiap render dan tes bisa memeriksanya.
//
// Ini alat edukasi, bukan tes medis: skor tidak mengklasifikasi buta warna.
import { rng } from "./rng";

export { rng };

export type Dot = { x: number; y: number; r: number; figure: boolean };

export type PlatePalette = { figure: string; bg: string };

export type Plate = {
  seed: number;
  answer: string;
  choices: string[];
  palette: PlatePalette;
  dots: Dot[];
};

/** Ukuran kanvas SVG (viewBox) dan lingkaran pelat. */
export const PLATE_SIZE = 320;
export const PLATE_R = 150;

/** Garis pembentuk angka, koordinat 0..10 × 0..14. */
const DIGITS: Record<string, [number, number][][]> = {
  "0": [
    [
      [5, 0], [2.2, 1.1], [0.9, 4], [0.9, 10], [2.2, 12.9], [5, 14],
      [7.8, 12.9], [9.1, 10], [9.1, 4], [7.8, 1.1], [5, 0],
    ],
  ],
  "1": [
    [[3, 3], [5, 0], [5, 14]],
  ],
  "2": [
    [[0.8, 3.5], [2.4, 1], [5, 0], [7.8, 0.8], [9.2, 3], [8.8, 5.5], [7, 7], [2, 11], [0.8, 14], [9.2, 14]],
  ],
  "3": [
    [[0.8, 1.2], [3.4, 0], [6.5, 0.3], [8.8, 2], [9, 4.2], [7.5, 6.5], [5, 7], [8.6, 8], [9.2, 10.5], [8.6, 12.8], [6, 14], [3.2, 13.9], [0.8, 12.6]],
  ],
  "4": [
    [[7.2, 14], [7.2, 0], [0.5, 9.5], [9.5, 9.5]],
  ],
  "5": [
    [[8.8, 0], [1.4, 0], [0.9, 6.2], [3.5, 5.2], [6.5, 5.3], [8.8, 6.8], [9.3, 9.5], [8.6, 12.4], [5.8, 14], [3.1, 13.9], [0.8, 12.4]],
  ],
  "6": [
    [[8.6, 0.8], [5.6, 0], [3, 1], [1.2, 4], [0.7, 8], [1, 11.5], [3.2, 13.9], [6, 14], [8.5, 12.8], [9.2, 10.2], [8.6, 7.6], [6.5, 5.6], [3.6, 5.4], [1.2, 7.1]],
  ],
  "7": [
    [[0.5, 0], [9.5, 0], [4.2, 14]],
  ],
  "8": [
    [[5, 0], [2.4, 0.9], [1.2, 3.3], [2.2, 5.8], [5, 6.8], [7.8, 5.8], [8.8, 3.3], [7.6, 0.9]],
    [[5, 6.8], [2.2, 8.2], [0.9, 10.8], [1.6, 13.2], [5, 14], [8.4, 13.2], [9.1, 10.8], [7.8, 8.2], [5, 6.8]],
  ],
  "9": [
    [[1.4, 13.2], [4.4, 14], [7, 13], [8.8, 10], [9.3, 6], [9, 2.5], [6.8, 0.1], [4, 0], [1.5, 1.2], [0.8, 3.8], [1.4, 6.4], [3.5, 8.4], [6.4, 8.6], [8.8, 6.9]],
  ],
};

/** Palet dua warna dengan terang mirip: pasangan yang memang menyatu bagi mata buta warna. */
const PALETTES: readonly PlatePalette[] = [
  { figure: "#c07a2e", bg: "#7f8a45" },
  { figure: "#b85348", bg: "#5f7d52" },
  { figure: "#c98a3f", bg: "#748450" },
  { figure: "#a9576f", bg: "#5b7794" },
];

/** Jawaban pelat: campuran satu dan dua angka, seperti kartu Ishihara. */
export const PLATE_ANSWERS = ["12", "8", "6", "29", "57", "5", "3", "15", "74", "45"] as const;

/** Jarak titik ke ruas garis. */
function distToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len)) : 0;
  const ex = x1 + t * dx - px;
  const ey = y1 + t * dy - py;
  return Math.hypot(ex, ey);
}

/**
 * Jarak terdekat sebuah titik ke angka "text". Koordinat titik dan hasil dalam
 * piksel pelat, jadi pemanggil cukup memberi tahu ukuran kotak angka.
 */
function distToDigits(px: number, py: number, text: string, boxH: number, gap: number, top: number, left: number): number {
  const s = boxH / 14;
  const w = 10 * s;
  let best = Infinity;
  for (let i = 0; i < text.length; i++) {
    const x0 = left + i * (w + gap);
    const strokes = DIGITS[text[i]];
    if (!strokes) continue;
    for (const line of strokes) {
      for (let k = 1; k < line.length; k++) {
        const [ax, ay] = line[k - 1];
        const [bx, by] = line[k];
        const d = distToSeg(px, py, x0 + ax * s, top + ay * s, x0 + bx * s, top + by * s);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

/** Bagian angka dari teks, untuk tes & tata letak. */
export function plateLayout(text: string) {
  const n = text.length;
  const boxH = n <= 2 ? 118 : 84;
  const s = boxH / 14;
  const w = 10 * s;
  const gap = 1.1 * s;
  const totalW = n * w + (n - 1) * gap;
  return { boxH, boxW: w, gap, totalW, left: (PLATE_SIZE - totalW) / 2, top: (PLATE_SIZE - boxH) / 2 };
}

/** Pilihan jawaban: jawaban asli + tiga pengecoh yang panjangnya sama. */
function choicesOf(answer: string, rand: () => number): string[] {
  const digits = answer.length;
  const lo = digits === 1 ? 1 : 10;
  const hi = digits === 1 ? 9 : 99;
  const set = new Set<string>([answer]);
  const pool: string[] = [];
  if (answer.length === 2) {
    const rev = Number(answer[1] + answer[0]);
    if (rev >= 10 && rev <= 99) pool.push(String(rev));
  }
  for (let d = 1; d <= 12; d++) {
    for (const v of [Number(answer) + d, Number(answer) - d]) {
      if (v >= lo && v <= hi && String(v).length === digits) pool.push(String(v));
    }
  }
  // Pengecoh acak kalau pool kurang.
  while (pool.length < 12) {
    const v = lo + Math.floor(rand() * (hi - lo + 1));
    if (String(v).length === digits) pool.push(String(v));
  }
  const shuffled = [...new Set(pool)].filter((v) => !set.has(v)).sort(() => rand() - 0.5);
  for (const v of shuffled) {
    if (set.size >= 4) break;
    set.add(v);
  }
  // Tetap butuh empat pilihan walau pengecoh habis.
  while (set.size < 4) set.add(String(lo + Math.floor(rand() * (hi - lo + 1))));
  return [...set].sort(() => rand() - 0.5);
}

/**
 * Satu pelat. Titik di grid 10 px dengan jitter, dibuang kalau keluar lingkaran.
 * `STROKE` menentukan seberapa gemuk angka yang terbentuk.
 */
export function makePlate(seed: number, answer: string, paletteIndex = seed % PALETTES.length): Plate {
  const rand = rng(seed);
  const palette = PALETTES[paletteIndex % PALETTES.length];
  const lay = plateLayout(answer);
  const STROKE = 8.4;
  const dots: Dot[] = [];

  for (let y = 6; y < PLATE_SIZE; y += 9.6) {
    for (let x = 6; x < PLATE_SIZE; x += 9.6) {
      const jx = x + (rand() - 0.5) * 5.6;
      const jy = y + (rand() - 0.5) * 5.6;
      const r = 2.9 + rand() * 2.7;
      const dc = Math.hypot(jx - PLATE_SIZE / 2, jy - PLATE_SIZE / 2);
      if (dc > PLATE_R - r - 2) continue;
      const d = distToDigits(jx, jy, answer, lay.boxH, lay.gap, lay.top, lay.left);
      // Titik yang menyentuh garis dianggap bagian angka, bukan cuma pusatnya.
      dots.push({ x: jx, y: jy, r, figure: d <= STROKE + r * 0.45 });
    }
  }

  return { seed, answer, choices: choicesOf(answer, rand), palette, dots };
}

/** Satu ronde: sepuluh pelat dengan urutan jawaban diacak. */
export function makeRound(seed: number, count = PLATE_ANSWERS.length): Plate[] {
  const rand = rng(seed);
  const answers = [...PLATE_ANSWERS].sort(() => rand() - 0.5).slice(0, count);
  return answers.map((answer, i) => makePlate(seed * 31 + i * 97, answer));
}

/** Proporsi titik yang membentuk angka -- dipakai tes supaya angka tidak tenggelam. */
export function figureRatio(p: Plate): number {
  return p.dots.filter((d) => d.figure).length / Math.max(1, p.dots.length);
}

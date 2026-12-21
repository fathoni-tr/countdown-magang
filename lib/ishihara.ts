// Tes buta warna bergaya Ishihara.
//
// Pelat = lingkaran berisi titik-titik yang benar-benar dikemas (tidak saling
// tumpuk, jari-jari beragam). Sebagian titik membentuk angka. Warnanya dibuat
// di ruang kerucut LMS (Viénot dkk. 1999), jadi "susah dibaca" di sini bukan
// tebakan palet, melainkan konstruksi:
//
//   - pelat protan: angka dan latar hanya berbeda di respons kerucut L.
//     Bagi protanop (tanpa kerucut L) keduanya identik; mata normal melihat
//     merah-oranye di atas hijau-zaitun.
//   - pelat deutan: sama, tapi bedanya di kerucut M.
//   - pelat tritan: beda di kerucut S (biru-kuning). Penderita merah-hijau
//     tetap bisa membacanya, jadi ini pelat kontrol.
//   - pelat tersembunyi: angka sedikit lebih gelap, ditutupi derau kuat di
//     kerucut L (atau M). Mata normal "tenggelam" di derau merah-hijau dan
//     biasanya tidak melihat apa-apa; protanop/deuteranop tidak melihat
//     deraunya sehingga angkanya muncul. Jawaban normal: "Tidak ada".
//
// Kecerahan tiap titik diacak sama rata di angka maupun latar, jadi terang-
// gelap tidak bisa dipakai sebagai petunjuk.
//
// Semua acak memakai PRNG ber-seed: satu seed selalu menghasilkan pelat yang
// sama persis. Ini alat edukasi, bukan diagnosis medis.
import { rng } from "./rng";

export { rng };

export type PlateKind = "demo" | "tritan" | "protan" | "deutan" | "hidden-protan" | "hidden-deutan";

export type Dot = { x: number; y: number; r: number; figure: boolean; color: string };

export type PlatePalette = { figure: string; bg: string };

export type Plate = {
  seed: number;
  kind: PlateKind;
  /** Angka yang tergambar di pelat (juga untuk pelat tersembunyi). */
  digit: string;
  /** Jawaban yang diharapkan dari mata normal; NONE untuk pelat tersembunyi. */
  answer: string;
  /** Empat pilihan (format lama, untuk ronde makeRound). */
  choices: string[];
  /** Warna rata-rata angka & latar, untuk legenda / tes. */
  palette: PlatePalette;
  dots: Dot[];
};

/** Jawaban "Tidak ada". */
export const NONE = "none";

/** Ukuran kanvas (viewBox) dan jari-jari pelat. */
export const PLATE_SIZE = 320;
export const PLATE_R = 150;
const C = PLATE_SIZE / 2;

/* ---------- warna ---------- */

type Vec3 = [number, number, number];

const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function hexToLin(hex: string): Vec3 {
  const n = parseInt(hex.slice(1), 16);
  return [toLin(((n >> 16) & 255) / 255), toLin(((n >> 8) & 255) / 255), toLin((n & 255) / 255)];
}

export function linToHex([r, g, b]: Vec3): string {
  const c = (v: number) =>
    Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

// RGB linear -> LMS (Viénot, Brettel & Mollon 1999).
const M_LMS = [
  [17.8824, 43.5161, 4.11935],
  [3.45565, 27.1554, 3.86714],
  [0.0299566, 0.184309, 1.46709],
];

function inv3(m: number[][]): number[][] {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), Cc = d * h - e * g;
  const det = a * A + b * B + c * Cc;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [Cc / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}
const M_RGB = inv3(M_LMS);
const mul = (m: number[][], v: Vec3): Vec3 => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];

export const rgbToLms = (rgb: Vec3): Vec3 => mul(M_LMS, rgb);
export const lmsToRgb = (lms: Vec3): Vec3 => mul(M_RGB, lms);

/** Simulasi dikromat (Viénot 1999), di ruang RGB linear. */
export function simulate(rgb: Vec3, type: "protan" | "deutan"): Vec3 {
  const [L, M, S] = rgbToLms(rgb);
  return lmsToRgb(type === "protan" ? [2.02344 * M - 2.52581 * S, M, S] : [L, 0.494207 * L + 1.24827 * S, S]);
}

/** Apakah warna (RGB linear) masih di dalam gamut sRGB. */
export const inGamut = (rgb: Vec3) => rgb.every((v) => v >= -0.002 && v <= 1.002);

/**
 * Resep warna satu jenis pelat. Semua angka berupa faktor kali di LMS:
 *   axis  = kerucut yang membedakan angka & latar (0 L, 1 M, 2 S)
 *   split = beda angka vs latar di sumbu itu (angka ×(1+split), latar ×(1−split))
 *   lum   = rentang acak kecerahan per titik, sama untuk angka dan latar
 *   noise = derau ± di sumbu `axis` tiap titik (pelat tersembunyi)
 *   dim   = angka digelapkan sekian (pelat tersembunyi)
 */
type Recipe = { bases: string[]; axis: 0 | 1 | 2; split: number; lum: [number, number]; noise: number; dim: number; pair?: [string, string] };

const RECIPES: Record<PlateKind, Recipe> = {
  // Kontrol mudah: oranye di atas abu kebiruan, beda terang dan warna -- semua orang bisa membaca.
  demo: { bases: ["#8f9aa3"], axis: 2, split: 0, lum: [0.84, 1.06], noise: 0, dim: 0, pair: ["#e08a3c", "#8f9aa3"] },
  tritan: { bases: ["#a29b86", "#9c9a8c"], axis: 2, split: 0.32, lum: [0.84, 1.06], noise: 0, dim: 0 },
  protan: { bases: ["#aa9a62", "#a49c6c", "#b0985e"], axis: 0, split: 0.075, lum: [0.8, 1.05], noise: 0, dim: 0 },
  deutan: { bases: ["#a99c68", "#a29e72", "#ad9a64"], axis: 1, split: -0.09, lum: [0.8, 1.05], noise: 0, dim: 0 },
  "hidden-protan": { bases: ["#a89c70"], axis: 0, split: 0, lum: [0.98, 1.02], noise: 0.17, dim: 0.22 },
  "hidden-deutan": { bases: ["#a89c70"], axis: 1, split: 0, lum: [0.98, 1.02], noise: 0.19, dim: 0.22 },
};

function dotColor(rec: Recipe, base: Vec3, figure: boolean, rand: () => number): string {
  const lms: Vec3 = rec.pair ? rgbToLms(hexToLin(rec.pair[figure ? 0 : 1])) : [...base];
  const sign = figure ? 1 : -1;
  // Variasi kecil di dalam kelompok supaya angka tidak satu warna rata.
  lms[rec.axis] *= 1 + sign * rec.split * (0.8 + rand() * 0.4);
  if (rec.noise) lms[rec.axis] *= 1 + (rand() < 0.5 ? -1 : 1) * rec.noise * (0.6 + rand() * 0.4);
  const k = (rec.lum[0] + rand() * (rec.lum[1] - rec.lum[0])) * (figure ? 1 - rec.dim : 1);
  return linToHex(lmsToRgb([lms[0] * k, lms[1] * k, lms[2] * k]));
}

/* ---------- bentuk angka ---------- */

/** Garis pembentuk angka, koordinat 0..10 × 0..14. */
const DIGITS: Record<string, [number, number][][]> = {
  "0": [[[5, 0], [2.2, 1.1], [0.9, 4], [0.9, 10], [2.2, 12.9], [5, 14], [7.8, 12.9], [9.1, 10], [9.1, 4], [7.8, 1.1], [5, 0]]],
  "1": [[[2.6, 3.2], [5.6, 0], [5.6, 14]]],
  "2": [[[0.8, 3.5], [2.4, 1], [5, 0], [7.8, 0.8], [9.2, 3], [8.8, 5.5], [7, 7], [2, 11], [0.8, 14], [9.2, 14]]],
  "3": [[[0.8, 1.2], [3.4, 0], [6.5, 0.3], [8.8, 2], [9, 4.2], [7.5, 6.5], [5, 7], [8.6, 8], [9.2, 10.5], [8.6, 12.8], [6, 14], [3.2, 13.9], [0.8, 12.6]]],
  "4": [[[7.2, 14], [7.2, 0], [0.5, 9.5], [9.5, 9.5]]],
  "5": [[[8.8, 0], [1.4, 0], [0.9, 6.2], [3.5, 5.2], [6.5, 5.3], [8.8, 6.8], [9.3, 9.5], [8.6, 12.4], [5.8, 14], [3.1, 13.9], [0.8, 12.4]]],
  "6": [[[8.6, 0.8], [5.6, 0], [3, 1], [1.2, 4], [0.7, 8], [1, 11.5], [3.2, 13.9], [6, 14], [8.5, 12.8], [9.2, 10.2], [8.6, 7.6], [6.5, 5.6], [3.6, 5.4], [1.2, 7.1]]],
  "7": [[[0.5, 0], [9.5, 0], [4.2, 14]]],
  "8": [
    [[5, 0], [2.4, 0.9], [1.2, 3.3], [2.2, 5.8], [5, 6.8], [7.8, 5.8], [8.8, 3.3], [7.6, 0.9], [5, 0]],
    [[5, 6.8], [2.2, 8.2], [0.9, 10.8], [1.6, 13.2], [5, 14], [8.4, 13.2], [9.1, 10.8], [7.8, 8.2], [5, 6.8]],
  ],
  "9": [[[1.4, 13.2], [4.4, 14], [7, 13], [8.8, 10], [9.3, 6], [9, 2.5], [6.8, 0.1], [4, 0], [1.5, 1.2], [0.8, 3.8], [1.4, 6.4], [3.5, 8.4], [6.4, 8.6], [8.8, 6.9]]],
};

function distToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len)) : 0;
  return Math.hypot(x1 + t * dx - px, y1 + t * dy - py);
}

/** Tata letak angka di pelat: satu angka lebih besar dari dua angka. */
export function plateLayout(text: string) {
  const n = text.length;
  const boxH = n <= 1 ? 168 : 118;
  const s = boxH / 14;
  const w = 10 * s;
  const gap = 1.1 * s;
  const totalW = n * w + (n - 1) * gap;
  const stroke = n <= 1 ? 14 : 9;
  return { boxH, boxW: w, gap, totalW, stroke, left: (PLATE_SIZE - totalW) / 2, top: (PLATE_SIZE - boxH) / 2 };
}

/** Ruas garis angka dalam piksel pelat. */
function segmentsOf(text: string): number[][] {
  const lay = plateLayout(text);
  const s = lay.boxH / 14;
  const out: number[][] = [];
  for (let i = 0; i < text.length; i++) {
    const x0 = lay.left + i * (lay.boxW + lay.gap);
    for (const line of DIGITS[text[i]] ?? [])
      for (let k = 1; k < line.length; k++)
        out.push([x0 + line[k - 1][0] * s, lay.top + line[k - 1][1] * s, x0 + line[k][0] * s, lay.top + line[k][1] * s]);
  }
  return out;
}

/* ---------- pengemasan lingkaran ---------- */

const R_MIN = 2.0;
const R_MAX = 7.4;
const GAP = 0.9;
const CELL = 16; // >= 2*R_MAX + GAP, jadi cukup cek 3×3 sel tetangga

/**
 * Pengemasan lingkaran acak tapi deterministik: ambil titik acak di dalam
 * pelat, hitung jari-jari terbesar yang masih muat (tidak menyentuh lingkaran
 * lain, tepi pelat, ataupun tepi angka), lalu pasang dengan jari-jari target
 * acak yang dibatasi ruang itu. Titik awal cenderung besar, sisanya mengisi
 * celah -- persis tampilan pelat asli. Lingkaran tidak pernah tumpang tindih.
 */
export function packCircles(seed: number, text: string): { x: number; y: number; r: number; figure: boolean }[] {
  const rand = rng(seed);
  const segs = segmentsOf(text);
  const stroke = plateLayout(text).stroke;
  const dist = (x: number, y: number) => {
    let best = Infinity;
    for (const [a, b, c, d] of segs) {
      const v = distToSeg(x, y, a, b, c, d);
      if (v < best) best = v;
    }
    return best;
  };
  const n = Math.ceil(PLATE_SIZE / CELL);
  const grid: number[][] = Array.from({ length: n * n }, () => []);
  const out: { x: number; y: number; r: number; figure: boolean }[] = [];

  const ATTEMPTS = 36000;
  for (let i = 0; i < ATTEMPTS; i++) {
    // Titik seragam di dalam cakram.
    const t = rand() * Math.PI * 2;
    const u = Math.sqrt(rand()) * (PLATE_R - R_MIN);
    const x = C + Math.cos(t) * u;
    const y = C + Math.sin(t) * u;
    let fit = Math.min(R_MAX, PLATE_R - Math.hypot(x - C, y - C));
    const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
    for (let yy = gy - 1; yy <= gy + 1 && fit >= R_MIN; yy++)
      for (let xx = gx - 1; xx <= gx + 1; xx++) {
        if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
        for (const j of grid[yy * n + xx]) {
          const o = out[j];
          const room = Math.hypot(o.x - x, o.y - y) - o.r - GAP;
          if (room < fit) fit = room;
        }
      }
    if (fit < R_MIN) continue;
    const d = segs.length ? dist(x, y) : Infinity;
    // Lingkaran tidak melintasi tepi angka (sedikit toleransi supaya tepi
    // tetap berbutir, tidak setajam stensil).
    const edge = Math.abs(d - stroke) + 1.2;
    if (edge < fit) fit = Math.max(R_MIN, edge);
    // Ambil sebesar ruang yang ada, dibatasi plafon acak supaya ukuran
    // tetap beragam (tanpa plafon semua titik awal sama besar).
    const r = Math.min(fit, R_MIN + (R_MAX - R_MIN) * (0.45 + 0.55 * rand()));
    out.push({ x: round2(x), y: round2(y), r: round2(r), figure: d <= stroke });
    grid[gy * n + gx].push(out.length - 1);
  }
  return out;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/* ---------- pelat ---------- */

/** Jawaban format lama (ronde 4 pilihan): campuran satu dan dua angka. */
export const PLATE_ANSWERS = ["12", "8", "6", "29", "57", "5", "3", "15", "74", "45"] as const;

const KINDS: PlateKind[] = ["protan", "deutan", "tritan", "demo"];

/** Pilihan jawaban format lama: jawaban + tiga pengecoh yang panjangnya sama. */
function choicesOf(answer: string, rand: () => number): string[] {
  if (!/^\d+$/.test(answer)) return [];
  const digits = answer.length;
  const lo = digits === 1 ? 1 : 10;
  const hi = digits === 1 ? 9 : 99;
  const set = new Set<string>([answer]);
  const pool: string[] = [];
  if (digits === 2) {
    const rev = Number(answer[1] + answer[0]);
    if (rev >= 10) pool.push(String(rev));
  }
  for (let d = 1; d <= 12; d++)
    for (const v of [Number(answer) + d, Number(answer) - d]) if (v >= lo && v <= hi) pool.push(String(v));
  const shuffled = [...new Set(pool)].filter((v) => !set.has(v)).sort(() => rand() - 0.5);
  for (const v of shuffled) {
    if (set.size >= 4) break;
    set.add(v);
  }
  return [...set].sort(() => rand() - 0.5);
}

/** Satu pelat. `kind` default diturunkan dari seed (untuk ronde format lama). */
export function makePlate(seed: number, digit: string, kind: PlateKind = KINDS[seed % KINDS.length]): Plate {
  const rand = rng(seed ^ 0x9e3779b9);
  const rec = RECIPES[kind];
  const base = rgbToLms(hexToLin(rec.bases[Math.floor(rand() * rec.bases.length)]));
  const circles = packCircles(seed, digit);
  const dots: Dot[] = circles.map((c) => ({ ...c, color: dotColor(rec, base, c.figure, rand) }));
  const mean = (fig: boolean): string => {
    const lms: Vec3 = rec.pair ? rgbToLms(hexToLin(rec.pair[fig ? 0 : 1])) : [...base];
    lms[rec.axis] *= 1 + (fig ? 1 : -1) * rec.split;
    const k = (rec.lum[0] + rec.lum[1]) / 2 * (fig ? 1 - rec.dim : 1);
    return linToHex(lmsToRgb([lms[0] * k, lms[1] * k, lms[2] * k]));
  };
  const hidden = kind === "hidden-protan" || kind === "hidden-deutan";
  return {
    seed,
    kind,
    digit,
    answer: hidden ? NONE : digit,
    choices: choicesOf(digit, rand),
    palette: { figure: mean(true), bg: mean(false) },
    dots,
  };
}

/** Ronde format lama: sepuluh pelat dari PLATE_ANSWERS. */
export function makeRound(seed: number, count = PLATE_ANSWERS.length): Plate[] {
  const rand = rng(seed);
  const answers = [...PLATE_ANSWERS].sort(() => rand() - 0.5).slice(0, count);
  return answers.map((answer, i) => makePlate(seed * 31 + i * 97, answer));
}

/** Proporsi titik yang membentuk angka. */
export function figureRatio(p: Plate): number {
  return p.dots.filter((d) => d.figure).length / Math.max(1, p.dots.length);
}

/* ---------- tes lengkap ---------- */

/** Jenis pelat dalam satu tes. Pelat pertama selalu demo (semua orang bisa baca). */
export const TEST_KINDS: readonly PlateKind[] = [
  "demo",
  "protan", "protan", "protan", "protan",
  "deutan", "deutan", "deutan", "deutan",
  "tritan",
  "hidden-protan", "hidden-deutan",
];

/**
 * Satu tes: 12 pelat satu angka, urutan acak (demo tetap pertama). Hanya memakai rng(seed) +
 * aritmetika bulat, jadi server membuat ulang jawaban yang sama persis untuk verifikasi papan
 * peringkat. Pengacakan Fisher-Yates, BUKAN sort(() => rand() - 0.5): hasil sort dengan pembanding
 * acak bergantung pada algoritme sort tiap mesin JS (Chrome/Safari/Firefox/Node bisa berbeda).
 */
export function makeTest(seed: number): { kind: PlateKind; digit: string; seed: number }[] {
  const rand = rng(seed);
  const rest = TEST_KINDS.slice(1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const kinds = [TEST_KINDS[0], ...rest];
  let prev = "";
  return kinds.map((kind, i) => {
    let digit = "";
    do digit = String(1 + Math.floor(rand() * 9));
    while (digit === prev);
    prev = digit;
    return { kind, digit, seed: (seed * 131 + i * 977 + 7) >>> 0 };
  });
}

export type Verdict = {
  correct: number;
  total: number;
  /** "normal" | "ringan" | "kuat" -- seberapa banyak tanda kesulitan merah-hijau. */
  level: "normal" | "ringan" | "kuat";
  /** Kecenderungan jenis kalau ada tanda. */
  type: "protan" | "deutan" | "campur" | null;
  /** Pelat kontrol (demo/tritan) ada yang salah: hasil kurang bisa dipercaya. */
  shaky: boolean;
};

/** Tafsiran hati-hati dari jawaban. answers[i] = digit, NONE, atau "" (dilewati). */
export function assess(plates: { kind: PlateKind; digit: string }[], answers: string[]): Verdict {
  let correct = 0, pMiss = 0, dMiss = 0, hp = 0, hd = 0, ctrlMiss = 0;
  plates.forEach((p, i) => {
    const a = answers[i] ?? "";
    const hidden = p.kind === "hidden-protan" || p.kind === "hidden-deutan";
    const ok = hidden ? a === NONE : a === p.digit;
    if (ok) correct++;
    if (p.kind === "protan" && !ok) pMiss++;
    if (p.kind === "deutan" && !ok) dMiss++;
    if ((p.kind === "demo" || p.kind === "tritan") && !ok) ctrlMiss++;
    // Melihat angka di pelat tersembunyi = tanda (lemah) merah-hijau.
    if (p.kind === "hidden-protan" && a === p.digit) hp++;
    if (p.kind === "hidden-deutan" && a === p.digit) hd++;
  });
  const signs = pMiss + dMiss + hp + hd;
  const level = signs <= 1 ? "normal" : pMiss + dMiss >= 4 ? "kuat" : "ringan";
  const ps = pMiss + hp, ds = dMiss + hd;
  const type = level === "normal" ? null : ps >= ds + 2 ? "protan" : ds >= ps + 2 ? "deutan" : "campur";
  return { correct, total: plates.length, level, type, shaky: ctrlMiss > 0 };
}

/* ---------- ronde tersegel (papan peringkat, lib/runs/sealed.ts) ---------- */

// Seed tes tidak pernah sampai ke klien: server membuat pelat dan mengirim titik-titiknya satu pelat per
// langkah (pelat pertama di tiket, berikutnya sebagai umpan balik jawaban). Yang dikirim hanya posisi,
// jari-jari, dan warna titik -- tanpa angka, jenis pelat, atau tanda titik angka. Satu tes penuh
// (12 pelat x ~1000 titik) terlalu besar untuk sekali kirim, jadi pelat dikirim satu-satu.

/** Titik yang dikirim ke klien (tanpa tanda `figure`). */
export type PlateDot = { x: number; y: number; r: number; color: string };

/** Jawaban sah per pelat. */
export const ANSWERS: readonly string[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", NONE];

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Titik -> base64 ringkas: per titik x, y, r (uint16, x100) + warna RGB = 9 byte. */
export function encodeDots(dots: readonly PlateDot[]): string {
  const b: number[] = [];
  const u16 = (v: number) => {
    const n = Math.max(0, Math.min(65535, Math.round(v * 100)));
    b.push(n >> 8, n & 255);
  };
  for (const d of dots) {
    u16(d.x);
    u16(d.y);
    u16(d.r);
    const n = parseInt(d.color.slice(1), 16) || 0;
    b.push((n >> 16) & 255, (n >> 8) & 255, n & 255);
  }
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "=");
  }
  return out;
}

/** Kebalikan encodeDots. Data rusak -> []. */
export function decodeDots(s: unknown): PlateDot[] {
  if (typeof s !== "string" || s.length % 4) return [];
  const b: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    let n = 0, pad = 0;
    for (let k = 0; k < 4; k++) {
      const ch = s[i + k];
      const v = ch === "=" ? (pad++, 0) : B64.indexOf(ch);
      if (v < 0) return [];
      n = (n << 6) | v;
    }
    b.push((n >> 16) & 255);
    if (pad < 2) b.push((n >> 8) & 255);
    if (pad < 1) b.push(n & 255);
  }
  const out: PlateDot[] = [];
  const u16 = (i: number) => ((b[i] << 8) | b[i + 1]) / 100;
  for (let i = 0; i + 9 <= b.length; i += 9) {
    const hex = ((b[i + 6] << 16) | (b[i + 7] << 8) | b[i + 8]).toString(16).padStart(6, "0");
    out.push({ x: u16(i), y: u16(i + 2), r: u16(i + 4), color: `#${hex}` });
  }
  return out;
}

/** Pelat ke-i tes dari seed, sudah dikodekan untuk dikirim ke klien. */
export function plateCode(seed: number, i: number): string {
  const s = makeTest(seed)[i];
  return s ? encodeDots(makePlate(s.seed, s.digit, s.kind).dots) : "";
}

/** Umpan balik satu jawaban: p = pelat berikutnya, atau (selesai) r = [jenis, angka] semua pelat. */
export type SealedFeedback = { p?: string; r?: [PlateKind, string][] };

/** Server: nilai satu jawaban. `moves` = jawaban yang sudah diterima. */
export function sealedAnswer(seed: number, moves: readonly unknown[], move: unknown): { feedback: SealedFeedback; done: boolean } | null {
  const n = TEST_KINDS.length;
  if (moves.length >= n || typeof move !== "string" || !ANSWERS.includes(move)) return null;
  const i = moves.length + 1;
  if (i < n) return { feedback: { p: plateCode(seed, i) }, done: false };
  return { feedback: { r: makeTest(seed).map((s) => [s.kind, s.digit]) }, done: true };
}

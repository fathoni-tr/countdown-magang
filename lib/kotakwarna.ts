// Warna Beda: papan 3×3 berisi sembilan kotak; delapan kotak berwarna sama dan
// satu kotak sedikit berbeda. Pemain memilih yang berbeda. Tiap level selisih
// warnanya menyusut, jadi makin lama makin mendekati warna yang sama.
//
// Semua fungsi di sini murni (tanpa React) supaya sulitnya level bisa diuji
// tanpa membuka browser. Lihat tests/test-kotakwarna.ts.
import { rng } from "./rng";

export const CELLS = 9;
/** Level tertinggi yang masih punya selisih; setelah ini selisihnya tetap. */
export const MAX_LEVEL = 99;

/** Batas bawah selisih: 2° hue dan 0,7% lightness. */
export const MIN_HUE_DELTA = 2;
export const MIN_LIGHT_DELTA = 0.7;

/** Selisih hue (derajat) dan lightness (poin persen) untuk sebuah level. */
export function levelDelta(level: number): { hue: number; light: number } {
  const lv = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
  const t = lv - 1;
  // 0,94^t: level 1 selisih jelas, level 40 mulai sangat tipis, lalu mentok.
  const hue = Math.max(MIN_HUE_DELTA, 30 * Math.pow(0.94, t));
  const light = Math.max(MIN_LIGHT_DELTA, 10 * Math.pow(0.94, t));
  return { hue, light };
}

export type Kotak = {
  level: number;
  /** Indeks 0..8 kotak yang warnanya berbeda. */
  odd: number;
  /** Warna dasar delapan kotak. */
  base: string;
  /** Warna kotak yang berbeda. */
  oddColor: string;
  /** Sembilan warna siap pakai, urut kiri-ke-kanan lalu atas-ke-bawah. */
  colors: string[];
  delta: { hue: number; light: number };
};

/** Seed papan level tertentu dari seed tiket satu sesi (server membuat ulang papan yang sama). */
export const boardSeed = (seed: number, level: number) => (seed ^ Math.imul(level, 0x9e3779b1)) >>> 0;

const css = (h: number, s: number, l: number) => {
  const hue = ((h % 360) + 360) % 360;
  return `hsl(${Math.round(hue)} ${Math.round(s)}% ${Math.round(l * 10) / 10}%)`;
};

/**
 * Satu papan untuk level tertentu. `seed` membuat papan yang sama selalu
 * menghasilkan warna dan posisi yang sama; level menentukan besarnya selisih.
 */
export function makeKotak(seed: number, level: number): Kotak {
  const rand = rng(seed >>> 0);
  const lv = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
  const delta = levelDelta(lv);

  const h = rand() * 360;
  const s = 58 + rand() * 18;
  const l = 46 + rand() * 16;
  const odd = Math.floor(rand() * CELLS);
  // Warna yang berbeda digeser ke arah yang sama (lebih hangat/dingin dan
  // lebih terang/gelap) supaya perbedaannya konsisten di semua warna dasar.
  const dir = rand() < 0.5 ? -1 : 1;
  const oddH = h + dir * delta.hue;
  const oddL = Math.max(30, Math.min(72, l + dir * delta.light));

  const base = css(h, s, l);
  const oddColor = css(oddH, s, oddL);
  const colors = Array.from({ length: CELLS }, (_, i) => (i === odd ? oddColor : base));

  return { level: lv, odd, base, oddColor, colors, delta };
}

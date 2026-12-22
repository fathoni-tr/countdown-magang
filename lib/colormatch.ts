// Color Match: sebuah warna tampil beberapa detik lalu hilang, pemain menirunya dengan tiga slider
// hue / saturation / brightness. Skor tiap ronde dari jarak warna di ruang OKLab (mendekati persepsi mata).
// Semua fungsi murni (dipakai klien dan verifier server). Lihat tests/test-colormatch.ts.
import { rng, subSeed, type Seed } from "./rng";

export const ROUNDS = 5;
export const MEMORIZE_SECONDS = 4;
export const MAX_ROUND_SCORE = 100;
/** Jarak OKLab yang sudah bernilai 0 poin (0,02 = nyaris tak terlihat, 0,1 = jelas beda). */
export const ZERO_DISTANCE = 0.3;

/** Hue 0..359, saturation 0..100, brightness 0..100, semuanya bilangan bulat. */
export type Hsb = [h: number, s: number, b: number];
export const HSB_MAX: Hsb = [359, 100, 100];

export const isHsb = (x: unknown): x is Hsb =>
  Array.isArray(x) && x.length === 3 && x.every((v, i) => Number.isInteger(v) && v >= 0 && v <= HSB_MAX[i]!);

/** sRGB 0..1. */
export function hsbToRgb([h, s, b]: Hsb): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return (b / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [f(5), f(3), f(1)];
}

export const hsbCss = (c: Hsb): string =>
  `#${hsbToRgb(c).map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;

export function oklab(c: Hsb): [L: number, a: number, b: number] {
  const [r, g, b] = hsbToRgb(c).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function distance(x: Hsb, y: Hsb): number {
  const p = oklab(x), q = oklab(y);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

export const roundScore = (target: Hsb, guess: Hsb): number =>
  Math.round(MAX_ROUND_SCORE * Math.max(0, 1 - distance(target, guess) / ZERO_DISTANCE));

/** Warna target ronde ke-i (0..). Saturation/brightness dibatasi supaya hue-nya selalu terbaca. */
export function targetColor(seed: Seed, i: number): Hsb {
  const rand = rng(subSeed(seed, Math.imul(i + 1, 0x9e3779b1)));
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  return [int(0, 359), int(25, 100), int(30, 100)];
}

/* ---------- ronde tersegel (papan peringkat, lib/runs/sealed.ts) ---------- */

export type ColorView = { target: Hsb };
export type ColorFeedback = { score: number; target: Hsb; next?: Hsb };

/** Server: nilai tebakan ronde guesses.length, sertakan warna ronde berikutnya. */
export function sealedGuess(seed: Seed, guesses: readonly unknown[], move: unknown): { feedback: ColorFeedback; done: boolean } | null {
  const i = guesses.length;
  if (i >= ROUNDS || !isHsb(move)) return null;
  const target = targetColor(seed, i);
  const done = i === ROUNDS - 1;
  return { feedback: { score: roundScore(target, move), target, ...(done ? {} : { next: targetColor(seed, i + 1) }) }, done };
}

/** Server: total skor satu sesi penuh, atau null kalau rekaman tidak sah. */
export function replayGuesses(seed: Seed, guesses: readonly unknown[]): number | null {
  if (guesses.length !== ROUNDS || !guesses.every(isHsb)) return null;
  return guesses.reduce<number>((sum, g, i) => sum + roundScore(targetColor(seed, i), g as Hsb), 0);
}

// Logika murni Blue Puzzle (lights out): klik membalik kotak itu dan empat tetangganya.
// Papan diacak dari rand (seed tiket) supaya server bisa membuat ulang papan yang sama.
import { rng, subSeed, type Seed } from "./rng";

// Level N → (N+2)×(N+2) grid, tapi dibatasi 10×10: di atas itu sel < 25px dan
// susah ditekan di ponsel (bug "kotak tidak bisa dipencet" di level 9+).
// Level lebih tinggi tetap makin sulit lewat jumlah acakan yang bertambah.
export const MAX_GRID = 10;
export const MAX_LEVEL = 99;
export const gridSize = (level: number) => Math.min(level + 2, MAX_GRID);
export const clampLevel = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(MAX_LEVEL, Math.max(1, n)) : 1;
};

const ADJ: [number, number][] = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];

export function flip(grid: boolean[][], r: number, c: number): boolean[][] {
  const n = grid.length;
  const next = grid.map((row) => [...row]);
  for (const [dr, dc] of ADJ) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < n && nc >= 0 && nc < n) next[nr][nc] = !next[nr][nc];
  }
  return next;
}

export function scramble(n: number, level = 1, rand: () => number = Math.random): boolean[][] {
  // Mulai dari semua biru (sudah menang), lalu klik acak → selalu bisa diselesaikan.
  let g: boolean[][] = Array.from({ length: n }, () => Array(n).fill(true));
  const extra = Math.max(0, level + 2 - MAX_GRID) * 2;
  const moves = Math.floor(n * n * 0.45) + Math.floor(rand() * n * 2) + 1 + extra;
  for (let i = 0; i < moves; i++) {
    g = flip(g, Math.floor(rand() * n), Math.floor(rand() * n));
  }
  // Pastikan belum menang di awal.
  if (g.flat().every(Boolean)) g = flip(g, 0, 0);
  return g;
}

export const solved = (g: boolean[][]) => g.every((row) => row.every(Boolean));

/* ---------- sesi tersegel (papan peringkat, lib/runs/sealed.ts) ---------- */

// Satu tiket = satu sesi yang dimulai dari level 1. Papan tiap level dibuat server dari seed rahasia dan
// dikirim ke klien; level N hanya bisa diselesaikan setelah level 1..N-1 selesai di sesi yang sama
// (langkah ke-N = level N). Satu langkah = satu level selesai: klik bersih (sel yang diklik ganjil kali,
// karena klik dua kali saling meniadakan) sebagai hex. Ringkas -- 99 level tetap jauh di bawah batas token.

/** Papan level `level` di sesi `seed` (seed sendiri per level). */
export const levelBoard = (seed: Seed, level: number): boolean[][] =>
  scramble(gridSize(level), level, rng(subSeed(seed, Math.imul(level, 0x9e3779b9))));

/** Bit n x n (urut baris) -> hex; bit i = nibble i>>2, bit (i & 3). */
export function bitsHex(bits: readonly boolean[]): string {
  let out = "";
  for (let i = 0; i < bits.length; i += 4) {
    let v = 0;
    for (let k = 0; k < 4; k++) if (bits[i + k]) v |= 1 << k;
    out += v.toString(16);
  }
  return out;
}

/** Kebalikan bitsHex untuk `len` bit; null = bentuk salah (panjang, huruf, bit sisa tidak nol). */
export function hexBits(hex: unknown, len: number): boolean[] | null {
  if (typeof hex !== "string" || hex.length !== Math.ceil(len / 4) || !/^[0-9a-f]*$/.test(hex)) return null;
  const bits: boolean[] = [];
  for (let i = 0; i < hex.length; i++) {
    const v = parseInt(hex[i], 16);
    for (let k = 0; k < 4; k++) {
      const on = (v & (1 << k)) !== 0;
      if (i * 4 + k < len) bits.push(on);
      else if (on) return null;
    }
  }
  return bits;
}

export const boardHex = (g: boolean[][]) => bitsHex(g.flat());

export function hexBoard(hex: unknown, n: number): boolean[][] | null {
  const bits = hexBits(hex, n * n);
  return bits && Array.from({ length: n }, (_, r) => bits.slice(r * n, r * n + n));
}

/** Terapkan klik bersih (hex) ke papan. null = bentuk salah. */
export function applyClicks(g: boolean[][], hex: unknown): { grid: boolean[][]; clicks: number } | null {
  const n = g.length;
  const bits = hexBits(hex, n * n);
  if (!bits) return null;
  let grid = g, clicks = 0;
  bits.forEach((on, i) => {
    if (!on) return;
    grid = flip(grid, Math.floor(i / n), i % n);
    clicks++;
  });
  return { grid, clicks };
}

/** Umpan balik satu level selesai: lv = level berikutnya + b = papannya (hex); end = 1 kalau level 99 selesai. */
export type SealedFeedback = { lv: number; b?: string; end?: 1 };

/** Server: nilai satu langkah (= level moves.length + 1). null = papan tidak selesai / bentuk salah. */
export function sealedLevel(seed: Seed, moves: readonly unknown[], move: unknown): { feedback: SealedFeedback; done: boolean } | null {
  const level = moves.length + 1;
  if (level > MAX_LEVEL) return null;
  const res = applyClicks(levelBoard(seed, level), move);
  if (!res || !solved(res.grid)) return null;
  if (level === MAX_LEVEL) return { feedback: { lv: level, end: 1 }, done: true };
  return { feedback: { lv: level + 1, b: boardHex(levelBoard(seed, level + 1)) }, done: false };
}

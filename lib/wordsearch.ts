// Word Search: grid huruf 10x10 berisi kata-kata bertema (dari tema Strands)
// yang diletakkan lurus mendatar, menurun, atau diagonal, bisa terbalik.
// Sisa sel diisi huruf acak.

import { THEMES, type Rng } from "./strands";

export const SIZE = 10;

export type Difficulty = "mudah" | "normal" | "sulit";

/** Penalti waktu tiap petunjuk, detik. */
export const HINT_PENALTY = 15;

/** Arah [dRow, dCol]. */
type Dir = readonly [number, number];
const FORWARD: Dir[] = [[0, 1], [1, 0]];
const DIAG: Dir[] = [[1, 1], [-1, 1]];
const reverse = (d: Dir[]): Dir[] => d.map(([r, c]) => [-r, -c] as const);

// Diagonal selalu ada di semua tingkat: tugasnya mencari kata, bukan menghafal
// bahwa kata hanya boleh mendatar/menurun. Kesulitan dibedakan lewat jumlah
// kata dan arah terbalik.
export const LEVELS: Record<Difficulty, { label: string; count: number; diag: number; dirs: Dir[] }> = {
  // `diag` = jumlah kata yang WAJIB diagonal, supaya papan tidak pernah
  // kebetulan berisi garis mendatar/menurun saja.
  mudah: { label: "Mudah", count: 6, diag: 2, dirs: [...FORWARD, ...DIAG] },
  normal: { label: "Normal", count: 8, diag: 3, dirs: [...FORWARD, ...DIAG, ...reverse(DIAG)] },
  sulit: { label: "Sulit", count: 10, diag: 4, dirs: [...FORWARD, ...DIAG, ...reverse(FORWARD), ...reverse(DIAG)] },
};

export type Placed = { word: string; cells: number[] };
export type Board = { theme: string; grid: string[]; words: Placed[] };

// Huruf pengisi dibobot ke huruf umum bahasa Indonesia supaya tidak mencolok.
const FILL = "aaaaaaannnnneeeeiiiiirrrrkkkuuuummmtttsssllllggddbbppohjyc";

const shuffle = <T,>(a: readonly T[], rng: Rng): T[] => {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
};

/** Sel garis lurus dari a ke b (inklusif), atau null bila bukan mendatar/menurun/diagonal. */
export function lineCells(a: number, b: number): number[] | null {
  const ar = Math.floor(a / SIZE), ac = a % SIZE;
  const br = Math.floor(b / SIZE), bc = b % SIZE;
  const dr = Math.sign(br - ar), dc = Math.sign(bc - ac);
  const n = Math.max(Math.abs(br - ar), Math.abs(bc - ac));
  if (ar !== br && ac !== bc && Math.abs(br - ar) !== Math.abs(bc - ac)) return null;
  return Array.from({ length: n + 1 }, (_, k) => (ar + dr * k) * SIZE + ac + dc * k);
}

function tryPlace(grid: string[], word: string, dirs: Dir[], rng: Rng): number[] | null {
  for (let t = 0; t < 200; t++) {
    const [dr, dc] = dirs[Math.floor(rng() * dirs.length)];
    const r0 = Math.floor(rng() * SIZE), c0 = Math.floor(rng() * SIZE);
    const r1 = r0 + dr * (word.length - 1), c1 = c0 + dc * (word.length - 1);
    if (r1 < 0 || r1 >= SIZE || c1 < 0 || c1 >= SIZE) continue;
    const cells = Array.from({ length: word.length }, (_, k) => (r0 + dr * k) * SIZE + c0 + dc * k);
    if (cells.every((c, k) => grid[c] === "" || grid[c] === word[k])) return cells;
  }
  return null;
}

/** Buat papan dari tema acak. Kata yang gagal diletakkan dilewati, lalu diganti kata lain. */
export function makeBoard(diff: Difficulty, rng: Rng = Math.random): Board {
  const lv = LEVELS[diff];
  for (;;) {
    const theme = THEMES[Math.floor(rng() * THEMES.length)];
    const pool = shuffle(
      [...new Set([...theme.words, ...theme.spans])].filter((w) => w.length >= 3 && w.length <= SIZE && /^[a-z]+$/.test(w)),
      rng,
    );
    // Kata panjang dulu supaya lebih mudah muat.
    const pick = pool.slice(0, Math.min(pool.length, lv.count + 4)).sort((a, b) => b.length - a.length);
    const grid = new Array<string>(SIZE * SIZE).fill("");
    const words: Placed[] = [];
    const free = (w: string) =>
      // Hindari kata yang mengandung kata lain (mis. "suling" di "seruling") agar pilihan tidak ambigu.
      !words.some((p) => p.word.includes(w) || w.includes(p.word));
    const place = (w: string, dirs: Dir[]) => {
      const cells = tryPlace(grid, w, dirs, rng);
      if (!cells) return false;
      cells.forEach((c, k) => (grid[c] = w[k]));
      words.push({ word: w, cells });
      return true;
    };
    // Tahap 1: paksa `lv.diag` kata (terpanjang dulu) ke arah diagonal.
    // Tahap 2: sisanya bebas sesuai arah tingkat.
    for (const w of pick) {
      if (words.length >= lv.diag) break;
      if (free(w)) place(w, DIAG);
    }
    if (words.length < lv.diag) continue;
    for (const w of pick) {
      if (words.length >= lv.count) break;
      if (free(w)) place(w, lv.dirs);
    }
    if (words.length < lv.count) continue;
    for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = FILL[Math.floor(rng() * FILL.length)];
    words.sort((a, b) => a.word.localeCompare(b.word));
    return { theme: theme.title, grid, words };
  }
}

/** Kata (belum ketemu) yang dieja oleh sel pilihan, maju atau mundur. */
export function matchWord(b: Board, cells: number[], found: readonly string[] = []): string | null {
  const s = cells.map((c) => b.grid[c]).join("");
  const r = [...s].reverse().join("");
  return b.words.find((w) => (w.word === s || w.word === r) && !found.includes(w.word))?.word ?? null;
}

/** Semua letak sebuah kata di grid (dipakai tes untuk memastikan kata unik). */
export function occurrences(grid: string[], word: string): number {
  let n = 0;
  const all: Dir[] = [...FORWARD, ...DIAG, ...reverse(FORWARD), ...reverse(DIAG)];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++)
      for (const [dr, dc] of all) {
        let k = 0;
        while (k < word.length) {
          const rr = r + dr * k, cc = c + dc * k;
          if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE || grid[rr * SIZE + cc] !== word[k]) break;
          k++;
        }
        if (k === word.length) n++;
      }
  // Palindrom terhitung dua kali (maju & mundur di sel yang sama).
  return word === [...word].reverse().join("") ? n / 2 : n;
}

// Langkah ronde "temukan kata" (SpellBee, Squares, Combinations). Dipakai server untuk ronde TERSEGEL
// (lib/runs/games/<game>.ts, daftar kata dari seed rahasia) dan klien untuk main offline (seed lokal).
// Langkah = satu kata, HINT (petunjuk) atau END (menyerah / waktu habis, daftar kata dibuka).

export const HINT = "?";
export const END = "!";

/**
 * hints = jumlah petunjuk maksimum, prefix = huruf awal yang dibuka petunjuk,
 * end = boleh menutup ronde dengan END (daftar kata dibuka di akhir).
 */
export type FindRules = { hints: number; prefix: number; end: boolean };

export type FindFeedback =
  /** Kata sah & baru. all = seluruh daftar (hanya saat selesai dan rules.end). */
  | { k: "word"; word: string; done: boolean; all?: string[] }
  /** Petunjuk: awalan + panjang satu kata yang belum ditemukan. */
  | { k: "hint"; p: string; n: number }
  /** Ronde ditutup; daftar kata dibuka. */
  | { k: "end"; all: string[] };

export type FindState = { found: string[]; hints: number; over: boolean };

/** Putar ulang langkah yang sudah diterima. null = ada langkah tidak sah (token rusak / daftar lain). */
export function findReplay(list: readonly string[], moves: readonly unknown[], rules: FindRules): FindState | null {
  const set = new Set(list);
  const s: FindState = { found: [], hints: 0, over: false };
  for (const m of moves) {
    if (s.over) return null;
    if (m === HINT) {
      if (++s.hints > rules.hints) return null;
    } else if (m === END) {
      if (!rules.end) return null;
      s.over = true;
    } else {
      if (typeof m !== "string" || !set.has(m) || s.found.includes(m)) return null;
      s.found.push(m);
      if (s.found.length === list.length) s.over = true;
    }
  }
  return s;
}

/**
 * Nilai satu langkah. null = ditolak (bukan kata di daftar, sudah ditemukan, petunjuk habis, ronde
 * selesai). `pick` memilih kata petunjuk (server: dari seed, supaya kiriman ulang sama hasilnya).
 */
export function findStep(list: readonly string[], moves: readonly unknown[], move: unknown, rules: FindRules, pick = 0): FindFeedback | null {
  const s = findReplay(list, moves, rules);
  if (!s || s.over) return null;
  if (move === HINT) {
    if (s.hints >= rules.hints) return null;
    const left = list.filter((w) => !s.found.includes(w));
    if (!left.length) return null;
    const w = left[(pick >>> 0) % left.length];
    return { k: "hint", p: w.slice(0, rules.prefix), n: w.length };
  }
  if (move === END) return rules.end ? { k: "end", all: [...list] } : null;
  if (typeof move !== "string" || move.length > 12 || !list.includes(move) || s.found.includes(move)) return null;
  const done = s.found.length + 1 === list.length;
  return { k: "word", word: move, done, ...(done && rules.end ? { all: [...list] } : {}) };
}

/** Jumlah kata per panjang 4/5/6 (ditampilkan ke pemain; bukan katanya). */
export const lengthCounts = (list: readonly string[]): [number, number, number] => [4, 5, 6].map((n) => list.filter((w) => w.length === n).length) as [number, number, number];

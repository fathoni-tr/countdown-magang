// Logika murni Dordle / Quordle / Octordle / Sedecordle: satu tebakan dinilai di banyak papan.
// Dipakai komponen dan verifier papan peringkat (lib/runs/games/multidle.ts).
import { isWord as inDict } from "./furdle";
import { scoreGuess, type Mark } from "./games";
import { rng, type Seed } from "./rng";
import type { SealedSpec } from "./runs/types";
import { ANSWERS, type Len } from "./words";

export const MODES = [
  { name: "Dordle", boards: 2, rows: 7 },
  { name: "Quordle", boards: 4, rows: 9 },
  { name: "Octordle", boards: 8, rows: 13 },
  { name: "Sedecordle", boards: 16, rows: 21 },
] as const;
/** Panjang kata yang bisa dipilih; jatah tebakannya sama. */
export const LENS = [5, 7] as const satisfies readonly Len[];
export type MultiLen = (typeof LENS)[number];

export const isWord = (w: string, len: Len = 5): boolean => inDict(len, w);

export function pickAnswers(n: number, rand: () => number = Math.random, len: Len = 5): string[] {
  const pool = ANSWERS[len];
  const out = new Set<string>();
  // Batasi percobaan: kalau daftar jawaban < n (tidak mungkin), jangan loop selamanya.
  for (let k = 0; out.size < n && k < 1000; k++) out.add(pool[Math.floor(rand() * pool.length)]);
  return [...out];
}

/* ---------- Ronde tersegel (lib/runs/sealed.ts) ---------- */

/** Langkah menyerah: ronde selesai, jawaban dibuka. Langkah lain = kata tebakan. */
export const GIVE_UP = "!";

/** Umpan balik satu langkah: warna tebakan di tiap papan. Jawaban hanya ikut saat ronde selesai. */
export type Feedback = { f: Mark[][] | null; won: boolean; done: boolean; answers?: string[] };

/** Pilihan ronde (?o=) = indeks mode, ditambah "-7" untuk kata 7 huruf. */
export const optOf = (mode: number, len: MultiLen): string => (len === 5 ? String(mode) : `${mode}-${len}`);
export const parseOpt = (raw: string): { mode: number; len: MultiLen } | null => {
  for (let mode = 0; mode < MODES.length; mode++) for (const len of LENS) if (raw === optOf(mode, len)) return { mode, len };
  return null;
};

/** Putar ulang langkah: null bila ada langkah tidak sah atau langkah setelah ronde selesai. */
export function replay(seed: Seed, opt: string, moves: readonly unknown[]) {
  const o = parseOpt(opt);
  if (!o) return null;
  const m = MODES[o.mode];
  const answers = pickAnswers(m.boards, rng(seed), o.len);
  const guesses: string[] = [];
  let gaveUp = false;
  let won = false;
  for (const g of moves) {
    if (won || gaveUp || guesses.length >= m.rows) return null;
    if (g === GIVE_UP) gaveUp = true;
    else if (typeof g === "string" && isWord(g, o.len) && !guesses.includes(g)) {
      guesses.push(g);
      won = answers.every((a) => guesses.includes(a));
    } else return null;
  }
  return { mode: m, len: o.len, answers, guesses, won, done: won || gaveUp || guesses.length >= m.rows };
}

/** Langkah ronde: dipakai server (seed rahasia) dan klien offline (seed lokal). */
export const SEALED: SealedSpec = {
  opt: (raw) => (parseOpt(raw) ? raw : null),
  maxMoves: MODES[MODES.length - 1].rows + 1,
  minStepMs: 1000,
  step(seed, opt, moves, move) {
    const st = replay(seed, opt, [...moves, move]);
    if (!st) return null;
    const fb: Feedback = {
      f: move === GIVE_UP ? null : st.answers.map((a) => scoreGuess(move as string, a)),
      won: st.won,
      done: st.done,
      ...(st.done ? { answers: st.answers } : {}),
    };
    return { feedback: fb, done: st.done };
  },
};

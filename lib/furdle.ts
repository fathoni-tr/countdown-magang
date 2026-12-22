// Logika murni Furdle (penilaian tebakan ada di lib/games.ts). Dipakai komponen dan verifier
// papan peringkat (lib/runs/games/furdle.ts), jadi jawaban dari seed tiket sama di klien dan server.
import { MAX_HINTS, ROWS, scoreGuess, type Mark } from "./games";
import { rng, subSeed, type Seed } from "./rng";
import type { SealedSpec } from "./runs/types";
import { ANSWERS, LENGTHS, WORDS, type Len } from "./words";

export const isLen = (n: unknown): n is Len => LENGTHS.includes(n as Len);

// Set dibangun sekali per panjang kata, saat tebakan pertama divalidasi.
const dicts = new Map<Len, Set<string>>();
export function isWord(n: Len, w: string): boolean {
  let d = dicts.get(n);
  if (!d) dicts.set(n, (d = new Set(WORDS[n])));
  return d.has(w);
}

export const pickAnswer = (n: Len, rand: () => number = Math.random): string =>
  ANSWERS[n][Math.floor(rand() * ANSWERS[n].length)];

/* ---------- Ronde tersegel (lib/runs/sealed.ts) ---------- */

/** Langkah bantuan (buka satu huruf). Langkah lain = kata tebakan. */
export const HINT = "?";

/** Umpan balik satu langkah. Jawaban hanya ikut saat ronde selesai. */
export type Feedback = { f?: Mark[]; hint?: [number, string]; won: boolean; done: boolean; answer?: string };

/** Pilihan ronde (?o=) = panjang kata, bentuk kanonik ("4" | "5" | "6"). */
export const lenOpt = (raw: string): string | null => (isLen(Number(raw)) && String(Number(raw)) === raw ? raw : null);

/** Posisi bantuan ke-k: acak dari seed (sama di setiap putar ulang), hanya huruf yang belum diketahui. */
function hintAt(seed: Seed, k: number, answer: string, rows: readonly string[], revealed: readonly number[]): number | null {
  const sisa = [...answer].map((_, i) => i).filter((i) => !revealed.includes(i) && !rows.some((g) => g[i] === answer[i]));
  if (!sisa.length) return null;
  return sisa[Math.floor(rng(subSeed(seed, Math.imul(k + 1, 0x9e3779b9)))() * sisa.length)];
}

/** Putar ulang langkah: null bila ada langkah tidak sah atau langkah setelah ronde selesai. */
export function replay(seed: Seed, opt: string, moves: readonly unknown[]) {
  const len = Number(lenOpt(opt)) as Len;
  if (!isLen(len)) return null;
  const answer = pickAnswer(len, rng(seed));
  const rows: string[] = [];
  const revealed: number[] = [];
  let won = false;
  for (const m of moves) {
    if (won || rows.length >= ROWS) return null;
    if (m === HINT) {
      const i = revealed.length < MAX_HINTS ? hintAt(seed, revealed.length, answer, rows, revealed) : null;
      if (i === null) return null;
      revealed.push(i);
    } else if (typeof m === "string" && m.length === len && isWord(len, m)) {
      rows.push(m);
      won = m === answer;
    } else return null;
  }
  return { answer, rows, revealed, won, done: won || rows.length >= ROWS };
}

/** Langkah ronde: dipakai server (seed rahasia) dan klien offline (seed lokal). */
export const SEALED: SealedSpec = {
  opt: lenOpt,
  maxMoves: ROWS + MAX_HINTS,
  minStepMs: 1000,
  step(seed, opt, moves, move) {
    const st = replay(seed, opt, [...moves, move]);
    if (!st) return null;
    const done = st.done;
    const fb: Feedback =
      move === HINT
        ? { hint: [st.revealed[st.revealed.length - 1], st.answer[st.revealed[st.revealed.length - 1]]], won: false, done: false }
        : { f: scoreGuess(move as string, st.answer), won: st.won, done, ...(done ? { answer: st.answer } : {}) };
    return { feedback: fb, done };
  },
};

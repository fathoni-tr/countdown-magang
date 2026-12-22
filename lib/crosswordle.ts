// Logika murni Crosswordle: kotak kata ganda 4x4 (setiap baris DAN kolom adalah
// kata sah). Tidak menyentuh DOM/storage, jadi bisa diuji langsung dengan tsx.
import { scoreGuess, type Mark } from "./games";
import { rng, type Seed } from "./rng";
import type { SealedSpec } from "./runs/types";
import { ANSWERS, WORDS } from "./words";

export const N = 4;
export const MAX_GUESSES = 12;
export const START_HINTS = 3;
export const LINES = N * 2; // 0..3 = baris, 4..7 = kolom

export type Square = string[]; // N baris, tiap baris N huruf

export const isRow = (line: number) => line < N;

/** Koordenat [baris, kolom] tiap sel pada sebuah garis. */
export function lineCells(line: number): [number, number][] {
  const k = line % N;
  return Array.from({ length: N }, (_, i) => (isRow(line) ? [k, i] : [i, k]) as [number, number]);
}

export function lineWord(sq: Square, line: number): string {
  return lineCells(line).map(([r, c]) => sq[r][c]).join("");
}

type Pool = { list: string[]; prefix: Set<string> };
const pools = new Map<string, Pool>();
function pool(name: string, words: readonly string[]): Pool {
  let p = pools.get(name);
  if (!p) {
    const list = words.filter((w) => w.length === N);
    const prefix = new Set<string>();
    for (const w of list) for (let i = 1; i <= N; i++) prefix.add(w.slice(0, i));
    pools.set(name, (p = { list, prefix }));
  }
  return p;
}

function shuffle<T>(a: T[], rnd: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Backtracking baris demi baris; kolom dipangkas lewat set prefiks. */
function search(p: Pool, rnd: () => number, budget: number): Square | null {
  const rows: string[] = [];
  let nodes = 0;
  const go = (): boolean => {
    const d = rows.length;
    if (d === N) return true;
    // Prefiks tiap kolom sejauh ini harus tetap bisa jadi kata.
    for (const w of shuffle(p.list.slice(), rnd)) {
      if (++nodes > budget) return false;
      let ok = true;
      for (let c = 0; c < N && ok; c++) {
        let pre = "";
        for (let r = 0; r < d; r++) pre += rows[r][c];
        ok = p.prefix.has(pre + w[c]);
      }
      if (!ok) continue;
      rows.push(w);
      if (go()) return true;
      rows.pop();
      if (nodes > budget) return false;
    }
    return false;
  };
  return go() ? rows.slice() : null;
}

/** Kotak solusi acak. Coba ANSWERS dulu, lalu WORDS bila terlalu lama. */
export function generateSquare(rnd: () => number = Math.random): Square {
  const pa = pool("answers", ANSWERS[N]);
  const pw = pool("words", WORDS[N]);
  for (let t = 0; t < 40; t++) {
    const s = search(pa, rnd, 3000);
    if (s) return s;
  }
  for (;;) {
    const s = search(pw, rnd, 20000);
    if (s) return s;
  }
}

let dict: Set<string> | null = null;
export const isWord = (w: string) => (dict ??= new Set(WORDS[N])).has(w);

/** Semua baris dan kolom adalah kata di kamus tebakan. */
export function validSquare(sq: Square): boolean {
  for (let l = 0; l < LINES; l++) if (!isWord(lineWord(sq, l))) return false;
  return true;
}

export type Solved = boolean[][];
export const emptySolved = (): Solved => Array.from({ length: N }, () => Array<boolean>(N).fill(false));

/** Buka `n` sel awal secara acak. */
export function startHints(rnd: () => number = Math.random, n = START_HINTS): Solved {
  const s = emptySolved();
  const cells = shuffle(Array.from({ length: N * N }, (_, i) => i), rnd).slice(0, n);
  for (const i of cells) s[Math.floor(i / N)][i % N] = true;
  return s;
}

/** Ronde baru dari satu deretan acak: kotak dulu, lalu petunjuk awal (urutan sama di klien & verifier). */
export function makeRound(rnd: () => number = Math.random): { sq: Square; solved: Solved } {
  const sq = generateSquare(rnd);
  return { sq, solved: startHints(rnd) };
}

export type Guess = { line: number; word: string; marks: Mark[] };

/** Nilai tebakan pada satu garis, lalu tulis huruf hijau ke kotak bersama. */
export function applyGuess(sq: Square, solved: Solved, line: number, word: string): { guess: Guess; solved: Solved } {
  const marks = scoreGuess(word, lineWord(sq, line));
  const next = solved.map((r) => r.slice());
  lineCells(line).forEach(([r, c], i) => {
    if (marks[i] === "hit") next[r][c] = true;
  });
  return { guess: { line, word, marks }, solved: next };
}

export const lineDone = (solved: Solved, line: number) => lineCells(line).every(([r, c]) => solved[r][c]);
export const allSolved = (solved: Solved) => solved.every((r) => r.every(Boolean));
export const lineName = (line: number) => (isRow(line) ? `B${line + 1}` : `K${line - N + 1}`);

/* ---------- Ronde tersegel (lib/runs/sealed.ts) ----------
 * Klien hanya melihat sel petunjuk awal (view). Langkah = [garis, kata]; server menilai warna dan sel
 * hijau terbuka mengikuti warna itu. Kotak lengkap hanya ikut saat ronde selesai. */

/** Sel petunjuk awal: [baris, kolom, huruf]. */
export type View = { hints: [number, number, string][] };
export type Feedback = { f: Mark[]; won: boolean; done: boolean; answer?: Square };

/** Putar ulang langkah: null bila ada langkah tidak sah atau langkah setelah ronde selesai. */
export function replay(seed: Seed, moves: readonly unknown[]) {
  if (moves.length > MAX_GUESSES) return null;
  const { sq, solved: start } = makeRound(rng(seed));
  let solved = start;
  let marks: Mark[] = [];
  for (const m of moves) {
    if (allSolved(solved) || !Array.isArray(m) || m.length !== 2) return null;
    const [line, word] = m as unknown[];
    if (typeof line !== "number" || !Number.isInteger(line) || line < 0 || line >= LINES) return null;
    if (typeof word !== "string" || word.length !== N || !isWord(word) || lineDone(solved, line)) return null;
    const r = applyGuess(sq, solved, line, word);
    solved = r.solved;
    marks = r.guess.marks;
  }
  const won = allSolved(solved);
  return { sq, solved, marks, won, done: won || moves.length >= MAX_GUESSES };
}

/** Langkah ronde: dipakai server (seed rahasia) dan klien offline (seed lokal). */
export const SEALED: SealedSpec = {
  maxMoves: MAX_GUESSES,
  minStepMs: 1000,
  view(seed): View {
    const { sq, solved } = makeRound(rng(seed));
    const hints: View["hints"] = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (solved[r][c]) hints.push([r, c, sq[r][c]]);
    return { hints };
  },
  step(seed, _opt, moves, move) {
    const st = replay(seed, [...moves, move]);
    if (!st) return null;
    const fb: Feedback = { f: st.marks, won: st.won, done: st.done, ...(st.done ? { answer: st.sq } : {}) };
    return { feedback: fb, done: st.done };
  },
};

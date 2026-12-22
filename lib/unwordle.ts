// Unwordle: Wordle terbalik. Jawaban sudah terlihat di baris paling bawah;
// di atasnya hanya pola warna. Pemain mengisi tiap baris dengan kata yang,
// bila ditebak terhadap jawaban, menghasilkan persis pola itu. Logika murni.
import { scoreGuess, type Mark } from "./games";
import { rng, subSeed, type Seed } from "./rng";
import type { SealedSpec } from "./runs/types";
import { ANSWERS, WORDS } from "./words";

export const LEN = 5;
export const PATTERN_ROWS = 3;
export const MAX_HINTS = 3;
/** Detik tambahan ke catatan waktu tiap kali petunjuk dipakai. */
export const HINT_PENALTY = 10;
/** Tiap baris pola harus bisa diisi sekurang-kurangnya oleh sebanyak ini kata UMUM (ANSWERS). */
export const MIN_SOLUTIONS = 8;

export type Puzzle = { answer: string; patterns: Mark[][]; /** Satu solusi per baris (dipakai petunjuk). */ hidden: string[] };

let dict: Set<string> | null = null;
export const isWord = (w: string): boolean => (dict ??= new Set(WORDS[LEN])).has(w);

const patKey = (m: readonly Mark[]) => m.join(",");
export const samePattern = (a: readonly Mark[], b: readonly Mark[]): boolean => patKey(a) === patKey(b);

export type Check = "ok" | "short" | "unknown" | "answer" | "used" | "pattern";

/** Validasi satu isian baris. `used` = kata yang sudah dipakai di baris lain. */
export function checkGuess(word: string, answer: string, pattern: readonly Mark[], used: readonly string[]): Check {
  if (word.length < answer.length) return "short";
  if (word === answer) return "answer";
  if (!isWord(word)) return "unknown";
  if (used.includes(word)) return "used";
  return samePattern(scoreGuess(word, answer), pattern) ? "ok" : "pattern";
}

const weight = (m: readonly Mark[]) => m.reduce((s, x) => s + (x === "hit" ? 2 : x === "near" ? 1 : 0), 0);

const counts = new Map<string, Map<string, number>>();
/** Untuk satu jawaban: jumlah kata umum (selain jawaban) per pola warna. Disimpan per jawaban. */
export function commonPerPattern(answer: string): Map<string, number> {
  let m = counts.get(answer);
  if (!m) {
    m = new Map();
    for (const w of ANSWERS[LEN]) {
      if (w === answer) continue;
      const k = patKey(scoreGuess(w, answer));
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    counts.set(answer, m);
  }
  return m;
}

/**
 * Jawaban acak + `rows` kata umum sebagai tebakan tersembunyi. Tiap pola bisa diisi
 * minimal MIN_SOLUTIONS kata umum (bukan cuma satu kata langka di kamus). Pola dibuat
 * berbeda satu sama lain (jadi baris tidak berebut kata), tidak semuanya abu-abu dan
 * tidak semuanya hijau, lalu diurutkan dari yang paling sedikit warnanya (atas) ke
 * yang paling dekat jawaban (bawah).
 */
export function makePuzzle(rnd: () => number = Math.random, rows = PATTERN_ROWS): Puzzle {
  const pool = ANSWERS[LEN].filter(isWord);
  const pick = () => pool[Math.floor(rnd() * pool.length)];
  for (;;) {
    const answer = pick();
    const common = commonPerPattern(answer);
    const chosen: { word: string; pat: Mark[] }[] = [];
    for (let tries = 0; tries < 400 && chosen.length < rows; tries++) {
      const word = pick();
      if (word === answer || chosen.some((c) => c.word === word)) continue;
      const pat = scoreGuess(word, answer);
      const w = weight(pat);
      if (w === 0 || pat.every((m) => m === "hit")) continue;
      if ((common.get(patKey(pat)) ?? 0) < MIN_SOLUTIONS) continue;
      if (chosen.some((c) => samePattern(c.pat, pat))) continue;
      chosen.push({ word, pat });
    }
    if (chosen.length < rows) continue;
    chosen.sort((a, b) => weight(a.pat) - weight(b.pat));
    return { answer, patterns: chosen.map((c) => c.pat), hidden: chosen.map((c) => c.word) };
  }
}

/* ---------- Ronde tersegel (lib/runs/sealed.ts) ----------
 * Jawaban dan pola memang terlihat (view), jadi siapa pun bisa mencari isian dari kamus. Yang disegel:
 * kata contoh `hidden` (sumber petunjuk) dan jumlah petunjuk (penalti waktu), serta jeda tiap langkah
 * menurut jam server. Langkah: [baris, kata] = isi baris; [baris, "?", ketikan] = petunjuk untuk baris itu
 * (posisi yang sudah benar di ketikan dilewati). */

export const HINT = "?";
export type View = { answer: string; patterns: Mark[][] };
/** Umpan balik: petunjuk [posisi, huruf], atau isian diterima (done = semua baris terisi). */
export type Feedback = { hint?: [number, string]; done: boolean };

const isRowIdx = (r: unknown): r is number => typeof r === "number" && Number.isInteger(r) && r >= 0 && r < PATTERN_ROWS;

/** Putar ulang langkah: null bila ada langkah tidak sah atau langkah setelah semua baris terisi. */
export function replay(seed: Seed, moves: readonly unknown[]) {
  const pz = makePuzzle(rng(seed));
  const fills = pz.patterns.map(() => "");
  const revealed: number[][] = pz.patterns.map(() => []);
  let hints = 0;
  let last: [number, string] | undefined;
  for (const m of moves) {
    if (fills.every(Boolean) || !Array.isArray(m) || !isRowIdx(m[0]) || fills[m[0]]) return null;
    const r = m[0];
    last = undefined;
    if (m.length === 3 && m[1] === HINT && typeof m[2] === "string" && /^[a-z]{0,5}$/.test(m[2])) {
      const typed = m[2];
      const word = pz.hidden[r];
      const left = [...word].map((_, i) => i).filter((i) => !revealed[r].includes(i) && typed[i] !== word[i]);
      if (hints >= MAX_HINTS || !left.length) return null;
      const i = left[Math.floor(rng(subSeed(seed, Math.imul(hints + 1, 0x9e3779b9)))() * left.length)];
      revealed[r].push(i);
      hints++;
      last = [i, word[i]];
    } else if (m.length === 2 && typeof m[1] === "string") {
      if (checkGuess(m[1], pz.answer, pz.patterns[r], fills.filter(Boolean)) !== "ok") return null;
      fills[r] = m[1];
    } else return null;
  }
  return { pz, fills, hints, last, done: fills.every(Boolean) };
}

/** Langkah ronde: dipakai server (seed rahasia) dan klien offline (seed lokal). */
export const SEALED: SealedSpec = {
  maxMoves: PATTERN_ROWS + MAX_HINTS,
  minStepMs: 1000,
  view(seed): View {
    const pz = makePuzzle(rng(seed));
    return { answer: pz.answer, patterns: pz.patterns };
  },
  step(seed, _opt, moves, move) {
    const st = replay(seed, [...moves, move]);
    if (!st) return null;
    const fb: Feedback = { ...(st.last ? { hint: st.last } : {}), done: st.done };
    return { feedback: fb, done: st.done };
  },
};

export const fmtTime = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

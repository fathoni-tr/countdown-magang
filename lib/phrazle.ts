// Phrazle: Wordle untuk frasa. Tiap baris = satu tebakan seluruh frasa (spasi
// tetap), dinilai per huruf terhadap seluruh frasa. Logika murni + bank latihan.
//
// Ronde berperingkat TERSEGEL (lib/runs/games/phrazle.ts): frasa dipilih server dari seed rahasia
// dan bank di branch `soal` (lib/runs/bank.ts, hanya server); klien cuma dapat bentuk frasa + kategori, tiap
// baris & petunjuk dinilai server (phrazleStep). PRACTICE di sini hanya untuk main offline.
import { scoreGuess, type Mark } from "./games";
import { rng, subSeed, type Seed } from "./rng";

/** Jumlah baris tebakan; juga batas "salah" di leaderboard. */
export const MAX_WRONG = 6;
export const ROWS = MAX_WRONG;
export const MAX_HINTS = 2;

export type Phrase = { text: string; hint: string };

export const phrases = (hint: string, ...texts: string[]): Phrase[] => texts.map((text) => ({ text, hint }));

/** Bank latihan offline (publik, tidak berperingkat; tidak beririsan dengan bank server). */
export const PRACTICE: Phrase[] = [
  ...phrases("Peribahasa",
    "ADA GULA ADA SEMUT",
    "RAJIN PANGKAL PANDAI",
    "HEMAT PANGKAL KAYA",
  ),
  ...phrases("Sapaan & ucapan",
    "SELAMAT PAGI DUNIA",
    "TERIMA KASIH BANYAK",
  ),
  ...phrases("Makanan & minuman",
    "NASI GORENG SPESIAL",
    "ES TEH MANIS",
  ),
  ...phrases("Tempat di Indonesia",
    "PANTAI KUTA BALI",
    "KEBUN RAYA BOGOR",
  ),
  ...phrases("Kebangsaan",
    "BENDERA MERAH PUTIH",
  ),
  ...phrases("Kehidupan sehari-hari",
    "LAMPU LALU LINTAS MERAH",
    "SEGELAS KOPI HANGAT",
  ),
];

// Hanya huruf A-Z yang ditebak; spasi memisahkan kata.
export const lettersOf = (text: string): string[] => [...new Set(text.replace(/[^A-Z]/g, "").split(""))];

export const wrongOf = (text: string, guessed: readonly string[]): string[] =>
  guessed.filter((g) => !text.includes(g));

export const isSolved = (text: string, guessed: readonly string[]): boolean =>
  lettersOf(text).every((l) => guessed.includes(l));

// Huruf bantuan: acak dari huruf frasa yang belum terbuka.
export function pickHintLetter(text: string, guessed: readonly string[], rnd: () => number = Math.random): string | null {
  const left = lettersOf(text).filter((l) => !guessed.includes(l));
  return left.length ? left[Math.floor(rnd() * left.length)] : null;
}

export const pickPhrase = <T,>(bank: readonly T[], rnd: () => number = Math.random): T => bank[Math.floor(rnd() * bank.length)]!;

/** Huruf frasa tanpa spasi: inilah yang diisi pemain per baris. */
export const lettersOnly = (text: string): string => text.replace(/[^A-Z]/g, "");

/** Panjang tiap kata, untuk mengelompokkan kotak per kata. */
export const wordLengths = (text: string): number[] => text.split(" ").map((w) => w.length);

/** Nilai satu tebakan (huruf saja, tanpa spasi) terhadap seluruh frasa. */
export const scorePhrase = (guess: string, text: string): Mark[] => scoreGuess(guess, lettersOnly(text));

/**
 * Posisi huruf (indeks di lettersOnly) yang dibuka tombol bantuan: belum pernah
 * tepat di tebakan mana pun dan belum dibuka. null kalau tidak ada lagi.
 */
export function pickHintPos(
  text: string,
  rows: readonly string[],
  revealed: readonly number[],
  rnd: () => number = Math.random,
): number | null {
  const ans = lettersOnly(text);
  const left = [...ans].map((_, i) => i).filter((i) => !revealed.includes(i) && !rows.some((g) => g[i] === ans[i]));
  return left.length ? left[Math.floor(rnd() * left.length)] : null;
}

/** Langkah ronde: baris tebakan (huruf A-Z tanpa spasi) atau HINT (buka satu huruf). */
export const HINT = "?";

export type PhrazleFeedback =
  /** Baris dinilai. `answer` (frasa lengkap) hanya saat ronde selesai. */
  | { k: "row"; f: Mark[]; won: boolean; done: boolean; answer?: string }
  /** Petunjuk: huruf `ch` di posisi `i` (indeks lettersOnly). */
  | { k: "hint"; i: number; ch: string };

export type PhrazleState = { rows: string[]; revealed: number[]; won: boolean; done: boolean };

// Acak petunjuk ke-n dari seed ronde: deterministik supaya bisa diputar ulang.
const hintRnd = (seed: Seed, n: number) => rng(subSeed(seed, Math.imul(n + 1, 0x9e3779b1)));

/**
 * Nilai satu langkah terhadap frasa `text`. `moves` = langkah sebelumnya yang sudah diterima.
 * null = langkah tidak sah (bentuk salah, ronde selesai, petunjuk habis). Dipakai server (seed
 * rahasia) dan klien offline (seed lokal, bank latihan).
 */
export function phrazleStep(text: string, seed: Seed, moves: readonly unknown[], move: unknown): PhrazleFeedback | null {
  const st = phrazleReplay(text, seed, moves);
  if (!st || st.done) return null;
  return judgeMove(text, seed, st, moves.length, move);
}

/** Putar ulang langkah; null kalau ada langkah tidak sah. */
export function phrazleReplay(text: string, seed: Seed, moves: readonly unknown[]): PhrazleState | null {
  const st: PhrazleState = { rows: [], revealed: [], won: false, done: false };
  for (let n = 0; n < moves.length; n++) {
    if (st.done) return null;
    const fb = judgeMove(text, seed, st, n, moves[n]);
    if (!fb) return null;
    if (fb.k === "hint") st.revealed.push(fb.i);
    else {
      st.rows.push(moves[n] as string);
      st.won = fb.won;
      st.done = fb.done;
    }
  }
  return st;
}

function judgeMove(text: string, seed: Seed, st: PhrazleState, n: number, move: unknown): PhrazleFeedback | null {
  const answer = lettersOnly(text);
  if (move === HINT) {
    if (st.revealed.length >= MAX_HINTS) return null;
    const i = pickHintPos(text, st.rows, st.revealed, hintRnd(seed, n));
    return i === null ? null : { k: "hint", i, ch: answer[i]! };
  }
  if (typeof move !== "string" || move.length !== answer.length || !/^[A-Z]+$/.test(move)) return null;
  const won = move === answer;
  const done = won || st.rows.length + 1 >= ROWS;
  return { k: "row", f: scoreGuess(move, answer), won, done, ...(done ? { answer: text } : {}) };
}

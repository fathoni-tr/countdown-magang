// Logika murni CloseWord: tebak kata rahasia lewat kedekatan makna.
// Data dari vektor kata fastText (lihat scripts/closeword-build.mjs):
// VOCAB = semua kata yang bisa ditebak, RANKS = 1000 kata terdekat per rahasia.
import { rng, type Seed } from "./rng";
import type { SealedSpec } from "./runs/types";

export type Data = {
  /** Semua kata yang dikenal (tebakan sah). */
  vocab: Set<string>;
  /** rahasia -> kata terdekat, index 0 = peringkat 2. */
  lists: Record<string, string[]>;
};

const WIDTH = 3; // lebar index base36 di ranks.ts

export function decode(vocabText: string, ranks: Record<string, string>): Data {
  const words = vocabText.split(" ");
  const lists: Record<string, string[]> = {};
  for (const [s, enc] of Object.entries(ranks)) {
    const l: string[] = [];
    for (let i = 0; i < enc.length; i += WIDTH) l.push(words[parseInt(enc.slice(i, i + WIDTH), 36)]);
    lists[s] = l;
  }
  return { vocab: new Set(words), lists };
}

export async function loadData(): Promise<Data> {
  const [v, r] = await Promise.all([import("./closeword-data/vocab"), import("./closeword-data/ranks")]);
  return decode(v.VOCAB, r.RANKS);
}

export const secretsOf = (data: Data): string[] => Object.keys(data.lists);

export function pickSecret(data: Data, rng: () => number = Math.random): string {
  const s = secretsOf(data);
  return s[Math.floor(rng() * s.length)];
}

/** Petunjuk per ronde. */
export const MAX_HINTS = 3;
/** Batas undian ulang supaya kata yang baru keluar tidak muncul lagi. */
export const MAX_DRAWS = 51;
/** Penanda petunjuk di rekaman ronde (kata kosakata selalu huruf a-z). */
export const HINT = "?";

/** Rahasia hasil undian ke-`draws` dari deretan `rng` (klien mengundi ulang kata yang baru keluar). */
export function nthSecret(data: Data, rng: () => number, draws: number): string {
  let s = "";
  for (let i = 0; i < draws; i++) s = pickSecret(data, rng);
  return s;
}

/**
 * Putar ulang satu ronde: `moves` = kata tebakan atau HINT, urut kronologis. Menang = tebakan
 * terakhir adalah rahasia. Hasil = jumlah tebakan (petunjuk ikut dihitung), null bila tidak sah.
 */
export function replay(data: Data, secret: string, moves: readonly string[]): number | null {
  const list = data.lists[secret];
  if (!list) return null;
  const used = new Set<string>();
  let best = list.length + 2;
  let hints = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m === HINT) {
      const h = ++hints <= MAX_HINTS ? hintWord(list, best, used, secret) : null;
      if (!h) return null;
      used.add(h.word);
      best = Math.min(best, h.rank);
      continue;
    }
    if (used.has(m)) return null;
    const v = classify(data, secret, m);
    if (v.kind === "unknown") return null;
    if (v.rank === 1) return i === moves.length - 1 ? moves.length : null;
    used.add(m);
    best = Math.min(best, v.rank);
  }
  return null;
}

// 1 = tepat, index+2 = ada di daftar, selain itu null.
export function rankOf(list: string[], guess: string, secret: string): number | null {
  if (guess === secret) return 1;
  const i = list.indexOf(guess);
  return i < 0 ? null : i + 2;
}

export type Verdict =
  | { kind: "rank"; rank: number }
  | { kind: "far"; rank: number } // rank = panjang daftar + 2, tampil 'jauh'
  | { kind: "unknown" };

export function classify(data: Data, secret: string, guess: string): Verdict {
  const list = data.lists[secret] ?? [];
  const r = rankOf(list, guess, secret);
  if (r !== null) return { kind: "rank", rank: r };
  if (data.vocab.has(guess)) return { kind: "far", rank: list.length + 2 };
  return { kind: "unknown" };
}

// Kata petunjuk: pangkat sekitar setengah dari terbaik saat ini.
// Kata yang memuat rahasia (makan -> makanan) dilewati supaya tidak membocorkan jawaban.
export function hintWord(
  list: string[],
  best: number,
  used: Set<string>,
  secret = "",
): { word: string; rank: number } | null {
  const ok = (w: string | undefined): w is string => !!w && !used.has(w) && !(secret && w.includes(secret));
  const target = Math.max(2, Math.floor(best / 2));
  for (let r = target; r >= 2; r--) {
    const w = list[r - 2];
    if (ok(w)) return { word: w, rank: r };
  }
  for (let r = target + 1; r <= list.length + 1; r++) {
    const w = list[r - 2];
    if (ok(w)) return { word: w, rank: r };
  }
  return null;
}

/* ---------- Ronde tersegel (lib/runs/sealed.ts) ----------
 * Rahasia dari seed server; klien tidak pernah tahu sebelum ronde selesai. Langkah = kata tebakan, HINT
 * (petunjuk dinilai server) atau GIVE_UP. Langkah PERTAMA boleh dibungkus { skip, m }: `skip` = rahasia
 * yang baru keluar di perangkat ini (maks SKIP_MAX), server mengundi ulang selama rahasia ada di `skip`
 * (maks MAX_DRAWS undian). Tidak ada umpan balik dari undian ulang, jadi `skip` bukan oracle. */

export const GIVE_UP = "!";
/** Plafon daftar `skip` (= daftar "baru keluar" di klien). */
export const SKIP_MAX = 20;
/** Plafon langkah per ronde (= plafon `best` di GAMES). */
export const MAX_MOVES = 999;

/** Umpan balik satu langkah. `answer` hanya saat ronde selesai. */
export type Feedback = { w?: string; rank?: number; far?: boolean; hint?: boolean; won: boolean; done: boolean; answer?: string };

const WORD = /^[a-z]{1,16}$/;

// Data (~700 KB sumber) dimuat sekali per proses / tab, baru saat dibutuhkan.
let shared: Promise<Data> | null = null;
export const getData = (): Promise<Data> =>
  (shared ??= loadData().catch((e) => {
    shared = null; // gagal muat: coba lagi lain kali
    throw e;
  }));

/** Rahasia: undian pertama dari rng(seed) yang tidak ada di `skip` (maks MAX_DRAWS undian). */
export function secretFor(data: Data, seed: Seed, skip: readonly string[]): string {
  const r = rng(seed);
  let s = pickSecret(data, r);
  for (let draws = 1; draws < MAX_DRAWS && skip.includes(s); draws++) s = pickSecret(data, r);
  return s;
}

/** Bongkar langkah pertama { skip, m }. null = bentuk tidak sah. */
function unwrap(move: unknown, first: boolean): { skip: string[]; m: string } | null {
  if (typeof move === "string") return { skip: [], m: move };
  if (!first || typeof move !== "object" || move === null || Array.isArray(move)) return null;
  const { skip, m } = move as { skip?: unknown; m?: unknown };
  if (typeof m !== "string" || !Array.isArray(skip) || skip.length > SKIP_MAX) return null;
  if (!skip.every((x): x is string => typeof x === "string" && WORD.test(x))) return null;
  return { skip, m };
}

/** Putar ulang langkah: null bila ada langkah tidak sah atau langkah setelah ronde selesai. */
export function replaySealed(data: Data, seed: Seed, moves: readonly unknown[]) {
  if (moves.length > MAX_MOVES) return null;
  let secret = "";
  let list: string[] = [];
  const used = new Set<string>();
  let best = 0;
  let hints = 0;
  let won = false;
  let gaveUp = false;
  let last: Feedback = { won: false, done: false };
  for (let i = 0; i < moves.length; i++) {
    if (won || gaveUp) return null;
    const u = unwrap(moves[i], i === 0);
    if (!u) return null;
    if (i === 0) {
      secret = secretFor(data, seed, u.skip);
      list = data.lists[secret] ?? [];
      best = list.length + 2;
    }
    const m = u.m;
    if (m === GIVE_UP) {
      gaveUp = true;
      last = { won: false, done: true };
    } else if (m === HINT) {
      const h = ++hints <= MAX_HINTS ? hintWord(list, best, used, secret) : null;
      if (!h) return null;
      used.add(h.word);
      best = Math.min(best, h.rank);
      last = { w: h.word, rank: h.rank, far: false, hint: true, won: false, done: false };
    } else {
      if (!WORD.test(m) || used.has(m)) return null;
      const v = classify(data, secret, m);
      if (v.kind === "unknown") return null;
      won = v.rank === 1;
      if (!won) used.add(m);
      best = Math.min(best, v.rank);
      last = { w: m, rank: v.rank, far: v.kind === "far", won, done: won };
    }
  }
  const done = won || gaveUp;
  // Jumlah tebakan untuk papan = tebakan + petunjuk (sama dengan tampilan).
  return { secret, won, done, tries: moves.length, last: done ? { ...last, answer: secret } : last };
}

/** Langkah ronde: dipakai server (seed rahasia) dan klien offline (seed lokal). */
export const SEALED: SealedSpec = {
  maxMoves: MAX_MOVES,
  minStepMs: 1000,
  async step(seed, _opt, moves, move) {
    const st = replaySealed(await getData(), seed, [...moves, move]);
    return st ? { feedback: st.last, done: st.done } : null;
  },
};

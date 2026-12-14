// Logika murni CloseWord: tebak kata rahasia lewat kedekatan makna.
// Data kurasi manual: rahasia -> daftar kata terkait (index 0 = paling dekat).
import { WORDS } from "./words";

export type Data = Record<string, string[]>;

export async function loadData(): Promise<Data> {
  const [a, b, c] = await Promise.all([
    import("./closeword-data/part1"),
    import("./closeword-data/part2"),
    import("./closeword-data/part3"),
  ]);
  return { ...a.DATA, ...b.DATA, ...c.DATA };
}

export const secretsOf = (data: Data): string[] => Object.keys(data);

export function pickSecret(data: Data, rng: () => number = Math.random): string {
  const s = secretsOf(data);
  return s[Math.floor(rng() * s.length)];
}

// Kosakata gabungan: kamus 4-6 huruf + semua kata di semua daftar.
let vocab: Set<string> | null = null;
let vocabFor: Data | null = null;
function vocabulary(data: Data): Set<string> {
  if (vocab && vocabFor === data) return vocab;
  const v = new Set<string>();
  for (const l of [4, 5, 6] as const) for (const w of WORDS[l]) v.add(w);
  for (const [k, list] of Object.entries(data)) {
    v.add(k);
    for (const w of list) v.add(w);
  }
  vocab = v;
  vocabFor = data;
  return v;
}

// 1 = tepat, index+2 = ada di daftar, selain itu null.
export function rankOf(list: string[], guess: string, secret: string): number | null {
  if (guess === secret) return 1;
  const i = list.indexOf(guess);
  return i < 0 ? null : i + 2;
}

export type Verdict =
  | { kind: "rank"; rank: number }
  | { kind: "far"; rank: number } // rank = panjang daftar + 1, tampil 'jauh'
  | { kind: "unknown" };

export function classify(data: Data, secret: string, guess: string): Verdict {
  const list = data[secret] ?? [];
  const r = rankOf(list, guess, secret);
  if (r !== null) return { kind: "rank", rank: r };
  if (vocabulary(data).has(guess)) return { kind: "far", rank: list.length + 2 };
  return { kind: "unknown" };
}

// Kata petunjuk: pangkat sekitar setengah dari terbaik saat ini.
export function hintWord(list: string[], best: number, used: Set<string>): { word: string; rank: number } | null {
  const target = Math.max(2, Math.floor(best / 2));
  for (let r = target; r >= 2; r--) {
    const w = list[r - 2];
    if (w && !used.has(w)) return { word: w, rank: r };
  }
  for (let r = target + 1; r <= list.length + 1; r++) {
    const w = list[r - 2];
    if (w && !used.has(w)) return { word: w, rank: r };
  }
  return null;
}

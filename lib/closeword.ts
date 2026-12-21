// Logika murni CloseWord: tebak kata rahasia lewat kedekatan makna.
// Data dari vektor kata fastText (lihat scripts/closeword-build.mjs):
// VOCAB = semua kata yang bisa ditebak, RANKS = 1000 kata terdekat per rahasia.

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

// Memory: balik dua kartu sekali jalan, pasangan yang cocok tetap terbuka.

export type MemSize = { id: "4x3" | "4x4" | "6x4"; cols: number; rows: number };
export const SIZES: readonly MemSize[] = [
  { id: "4x3", cols: 4, rows: 3 },
  { id: "4x4", cols: 4, rows: 4 },
  { id: "6x4", cols: 6, rows: 4 },
];
export const sizeOf = (id: string | null): MemSize => SIZES.find((s) => s.id === id) ?? SIZES[1];

/** Jumlah gambar kartu yang tersedia (lihat MemoryGame.tsx). */
export const FACE_COUNT = 12;

export type MemCard = { face: number; matched: boolean };
export type MemState = {
  cards: MemCard[];
  /** Kartu terbuka yang belum cocok: 0, 1, atau 2 indeks. */
  open: number[];
  /** Satu langkah = satu pasang kartu dibuka. */
  moves: number;
};

/** Acak Fisher-Yates. */
export function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Bagi kartu: pilih gambar acak sebanyak jumlah pasangan, masing-masing dua. */
export function deal(size: MemSize, rand: () => number = Math.random): MemState {
  const pairs = (size.cols * size.rows) / 2;
  const faces = shuffle(Array.from({ length: FACE_COUNT }, (_, i) => i), rand).slice(0, pairs);
  const cards = shuffle([...faces, ...faces], rand).map((face) => ({ face, matched: false }));
  return { cards, open: [], moves: 0 };
}

/** Dua kartu terbuka yang tidak cocok, menunggu ditutup. */
export const isMismatch = (s: MemState) => s.open.length === 2;

/** Tutup pasangan yang salah. */
export const closeOpen = (s: MemState): MemState => (s.open.length ? { ...s, open: [] } : s);

/**
 * Buka kartu i. Kalau dua kartu salah masih terbuka, keduanya ditutup dulu
 * (ketukan cepat tidak perlu menunggu animasi). Kartu yang sudah cocok atau
 * sedang terbuka diabaikan.
 */
export function flip(s0: MemState, i: number): MemState {
  const s = isMismatch(s0) ? closeOpen(s0) : s0;
  const card = s.cards[i];
  if (!card || card.matched || s.open.includes(i)) return s;
  if (s.open.length === 0) return { ...s, open: [i] };
  const j = s.open[0];
  const moves = s.moves + 1;
  if (s.cards[j].face === card.face) {
    const cards = s.cards.map((c, k) => (k === i || k === j ? { ...c, matched: true } : c));
    return { cards, open: [], moves };
  }
  return { ...s, open: [j, i], moves };
}

export const isWon = (s: MemState) => s.cards.every((c) => c.matched);

/* ---------- rekaman ronde (papan peringkat) ---------- */

/** Pilihan ronde (?o=) = id ukuran. "" = klien lama yang hanya mengenal 4x4. */
export const optSize = (opt: unknown): MemSize | undefined => (opt === "" ? SIZES[1] : SIZES.find((s) => s.id === opt));
/** Plafon ketukan per ronde. */
export const MAX_TAPS = 600;

/**
 * Putar ulang ketukan kartu (index, urut) dari pembagian seed tiket. Aturannya persis flip() di
 * komponen -- termasuk menutup pasangan salah lebih dulu -- jadi yang direkam hanya ketukan yang
 * benar-benar mengubah papan.
 * Sah = tiap ketukan mengubah papan dan semua pasangan cocok tepat di ketukan terakhir.
 * Hasil: jumlah langkah (pasang dibuka), atau null.
 */
export function replayTaps(size: MemSize, taps: unknown, rand: () => number): number | null {
  if (!Array.isArray(taps) || taps.length < 2 || taps.length > MAX_TAPS) return null;
  const s = applyTaps(deal(size, rand), taps);
  return s && isWon(s) ? s.moves : null;
}

/** Terapkan ketukan berurutan; null = ada ketukan rusak / tanpa efek / setelah menang. */
function applyTaps(s0: MemState, taps: readonly unknown[]): MemState | null {
  let s = s0;
  for (const t of taps) {
    if (isWon(s) || typeof t !== "number" || !Number.isInteger(t) || t < 0 || t >= s.cards.length) return null;
    const n = flip(s, t);
    if (n === s) return null;
    s = n;
  }
  return s;
}

/* ---------- ronde tersegel (lib/runs/sealed.ts) ---------- */

// Gambar kartu hanya ada di server. Klien mengirim index kartu satu per satu (POST /api/run/step) dan
// baru tahu gambarnya dari umpan balik, jadi "ingatan sempurna" dari seed tidak mungkin.

/** Gambar kartu yang belum pernah dibuka (klien tersegel). */
export const HIDDEN = -1;

/** Umpan balik satu ketukan: f = gambar kartu itu, m = cocok (1/0, hanya kartu kedua), n = langkah. */
export type MemFeedback = { f: number; m?: 0 | 1; n: number };

/** Papan tertutup tanpa gambar, untuk klien ronde tersegel. */
export const hiddenDeal = (size: MemSize): MemState => ({
  cards: Array.from({ length: size.cols * size.rows }, () => ({ face: HIDDEN, matched: false })),
  open: [],
  moves: 0,
});

/** Nilai satu ketukan di server. `taps` = ketukan yang sudah diterima. null = tidak sah / tanpa efek. */
export function sealedTap(size: MemSize, rand: () => number, taps: readonly unknown[], tap: unknown): { feedback: MemFeedback; done: boolean } | null {
  if (taps.length >= MAX_TAPS) return null;
  const s0 = applyTaps(deal(size, rand), taps);
  if (!s0 || isWon(s0) || typeof tap !== "number" || !Number.isInteger(tap) || tap < 0 || tap >= s0.cards.length) return null;
  // Ketukan yang hanya menutup pasangan salah (kartu cocok / sedang terbuka) tidak dikirim klien: tolak.
  const s = isMismatch(s0) ? closeOpen(s0) : s0;
  const n = flip(s, tap);
  if (n === s) return null;
  const pair = n.moves > s.moves;
  return { feedback: { f: n.cards[tap].face, n: n.moves, ...(pair ? { m: n.cards[tap].matched ? 1 : 0 } : {}) }, done: isWon(n) };
}

/** Klien: pasang gambar dari umpan balik server ke kartu i, lalu balik seperti biasa. */
export function revealTap(s: MemState, i: number, face: number): MemState {
  const cards = s.cards.map((c, k) => (k === i ? { ...c, face } : c));
  return flip({ ...s, cards }, i);
}

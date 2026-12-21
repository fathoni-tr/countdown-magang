// Logika Puzzle 15 (geser ubin) untuk papan n x n. Papan = array panjang n*n
// berisi 1..n*n-1 dan 0 untuk lubang, dibaca baris demi baris.

export type Board = number[];
export type Dir = "up" | "down" | "left" | "right";

export const SIZES = [3, 4, 5] as const;

export function solved(n: number): Board {
  return Array.from({ length: n * n }, (_, i) => (i === n * n - 1 ? 0 : i + 1));
}

export function isSolved(b: Board): boolean {
  for (let i = 0; i < b.length - 1; i++) if (b[i] !== i + 1) return false;
  return b[b.length - 1] === 0;
}

export function inversions(b: Board): number {
  const t = b.filter((v) => v !== 0);
  let inv = 0;
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) if (t[i]! > t[j]!) inv++;
  return inv;
}

/**
 * Bisa diselesaikan? Lebar ganjil: jumlah inversi genap. Lebar genap:
 * inversi + baris lubang dihitung dari bawah (mulai 1) harus ganjil.
 */
export function isSolvable(b: Board, n: number): boolean {
  const inv = inversions(b);
  if (n % 2 === 1) return inv % 2 === 0;
  const rowFromBottom = n - Math.floor(b.indexOf(0) / n);
  return (inv + rowFromBottom) % 2 === 1;
}

/**
 * Acak seragam di antara semua susunan yang bisa diselesaikan: permutasi acak,
 * lalu kalau paritasnya salah tukar dua ubin bernomor (membalik paritas
 * inversi tanpa memindah lubang). Tidak pernah mengembalikan papan yang sudah urut.
 */
export function shuffle(n: number, rng: () => number = Math.random): Board {
  for (;;) {
    const b = solved(n);
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [b[i], b[j]] = [b[j]!, b[i]!];
    }
    if (!isSolvable(b, n)) {
      const [p, q] = b.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
      [b[p!], b[q!]] = [b[q!]!, b[p!]!];
    }
    if (!isSolved(b)) return b;
  }
}

/**
 * Klik ubin di index: kalau sebaris/sekolom dengan lubang, semua ubin di
 * antaranya ikut bergeser satu petak ke arah lubang. Hasil null = tidak sah.
 * moved = jumlah ubin yang berpindah (dihitung sebagai langkah).
 */
export function slideAt(b: Board, n: number, index: number): { board: Board; moved: number } | null {
  const hole = b.indexOf(0);
  if (index === hole || index < 0 || index >= b.length) return null;
  const hr = Math.floor(hole / n);
  const hc = hole % n;
  const r = Math.floor(index / n);
  const c = index % n;
  let step: number;
  if (r === hr) step = c < hc ? -1 : 1;
  else if (c === hc) step = r < hr ? -n : n;
  else return null;
  const next = [...b];
  let cur = hole;
  let moved = 0;
  while (cur !== index) {
    next[cur] = next[cur + step]!;
    cur += step;
    moved++;
  }
  next[index] = 0;
  return { board: next, moved };
}

/**
 * Tombol panah memindah ubin KE lubang searah panah: panah kiri = ubin di
 * kanan lubang bergeser ke kiri. Mengembalikan index ubin itu, atau -1.
 */
export function tileForDir(b: Board, n: number, dir: Dir): number {
  const hole = b.indexOf(0);
  const r = Math.floor(hole / n);
  const c = hole % n;
  switch (dir) {
    case "left":
      return c < n - 1 ? hole + 1 : -1;
    case "right":
      return c > 0 ? hole - 1 : -1;
    case "up":
      return r < n - 1 ? hole + n : -1;
    case "down":
      return r > 0 ? hole - n : -1;
  }
}

/** Ubin yang sudah di tempatnya (selain lubang). */
export function placed(b: Board): number {
  return b.reduce((k, v, i) => k + (v !== 0 && v === i + 1 ? 1 : 0), 0);
}

/* ---------- rekaman ronde (papan peringkat) ---------- */

/** Ukuran yang masuk papan peringkat. */
export const RANKED_SIZE = 4;
/** Plafon ketukan per ronde. */
export const MAX_TAPS = 5000;

/**
 * Putar ulang ketukan (index ubin yang digeser, urut) dari papan acak seed tiket. Sah = semua
 * ketukan legal dan papan baru urut tepat di ketukan terakhir. Hasil: total ubin berpindah, atau null.
 */
export function replayTaps(n: number, taps: unknown, rand: () => number): number | null {
  if (!Array.isArray(taps) || taps.length < 1 || taps.length > MAX_TAPS) return null;
  let b = shuffle(n, rand);
  let moves = 0;
  for (let k = 0; k < taps.length; k++) {
    const t = taps[k];
    if (typeof t !== "number" || !Number.isInteger(t)) return null;
    const r = slideAt(b, n, t);
    if (!r) return null;
    b = r.board;
    moves += r.moved;
    if (isSolved(b) !== (k === taps.length - 1)) return null;
  }
  return moves;
}

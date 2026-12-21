// Logika murni Color Tiles (versi "Same Color Tiles" ala Google).
// Papan = larik datar w*h; -1 = kosong, 0..9 = warna petak.

export const COLORS = 10;
export const EMPTY = -1;
export const DURATION_MS = 120_000;
export const PENALTY_MS = 10_000;

export type SizeId = "besar" | "ringkas";
export const SIZES: { id: SizeId; w: number; h: number; label: string }[] = [
  { id: "besar", w: 23, h: 15, label: "23×15" },
  { id: "ringkas", w: 15, h: 11, label: "15×11" },
];
export const sizeOf = (id: string | null) => SIZES.find((s) => s.id === id) ?? SIZES[0];

export type Board = { w: number; h: number; cells: number[] };
export type Dir = "up" | "down" | "left" | "right";
export type Hit = { dir: Dir; i: number; color: number };

const STEPS: [Dir, number, number][] = [
  ["up", 0, -1],
  ["down", 0, 1],
  ["left", -1, 0],
  ["right", 1, 0],
];

/** Jumlah petak: kira-kira 2/3 papan, dibulatkan ke bawah jadi genap. */
export const tileCount = (w: number, h: number) => Math.floor((w * h * 2) / 3 / 2) * 2;

/**
 * Papan acak: petak dibagi per pasangan dan warnanya digilir, jadi tiap warna
 * muncul genap dan jumlahnya hampir rata. Diulang sampai ada langkah pertama
 * (praktis selalu langsung berhasil).
 */
export function generate(w: number, h: number, rng: () => number = Math.random): Board {
  for (;;) {
    const n = tileCount(w, h);
    const cells = Array<number>(w * h).fill(EMPTY);
    for (let k = 0; k < n; k++) cells[k] = Math.floor(k / 2) % COLORS;
    for (let k = cells.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [cells[k], cells[j]] = [cells[j], cells[k]];
    }
    const b = { w, h, cells };
    if (hasMoves(b)) return b;
  }
}

/** Petak terdekat di empat arah dari sel i (maksimal empat). */
export function scan(b: Board, i: number): Hit[] {
  const x0 = i % b.w;
  const y0 = Math.floor(i / b.w);
  const hits: Hit[] = [];
  for (const [dir, dx, dy] of STEPS) {
    let x = x0 + dx;
    let y = y0 + dy;
    while (x >= 0 && x < b.w && y >= 0 && y < b.h) {
      const j = y * b.w + x;
      if (b.cells[j] !== EMPTY) {
        hits.push({ dir, i: j, color: b.cells[j] });
        break;
      }
      x += dx;
      y += dy;
    }
  }
  return hits;
}

/** Indeks petak yang terhapus kalau sel i diklik (kosong = klik salah). */
export function removable(b: Board, i: number): number[] {
  if (b.cells[i] !== EMPTY) return [];
  const hits = scan(b, i);
  const count = new Map<number, number>();
  for (const h of hits) count.set(h.color, (count.get(h.color) ?? 0) + 1);
  return hits.filter((h) => count.get(h.color)! >= 2).map((h) => h.i);
}

export type ClickResult =
  | { kind: "ignored" } // mengklik petak berwarna: tidak terjadi apa-apa
  | { kind: "miss"; hits: Hit[] } // sel kosong, tidak ada yang terhapus: penalti
  | { kind: "hit"; hits: Hit[]; removed: number[]; board: Board; points: number };

export function click(b: Board, i: number): ClickResult {
  if (i < 0 || i >= b.cells.length || b.cells[i] !== EMPTY) return { kind: "ignored" };
  const hits = scan(b, i);
  const removed = removable(b, i);
  if (removed.length === 0) return { kind: "miss", hits };
  const cells = b.cells.slice();
  for (const j of removed) cells[j] = EMPTY;
  return { kind: "hit", hits, removed, board: { ...b, cells }, points: removed.length };
}

export const isCleared = (b: Board) => b.cells.every((c) => c === EMPTY);

/** Masih ada sel kosong yang bisa menghapus sesuatu? */
export function hasMoves(b: Board): boolean {
  for (let i = 0; i < b.cells.length; i++) if (b.cells[i] === EMPTY && removable(b, i).length > 0) return true;
  return false;
}

/** Satu sel yang menghapus paling banyak petak (untuk petunjuk), atau -1. */
export function bestMove(b: Board): number {
  let best = -1;
  let n = 0;
  for (let i = 0; i < b.cells.length; i++) {
    if (b.cells[i] !== EMPTY) continue;
    const k = removable(b, i).length;
    if (k > n) [best, n] = [i, k];
  }
  return best;
}

/** Sisa waktu setelah penalti (tidak di bawah nol). */
export const applyPenalty = (msLeft: number) => Math.max(0, msLeft - PENALTY_MS);

/** Bonus papan bersih: satu poin per detik tersisa (dibulatkan ke atas). */
export const clearBonus = (msLeft: number) => Math.ceil(Math.max(0, msLeft) / 1000);

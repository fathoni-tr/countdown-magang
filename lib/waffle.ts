// Logika Waffle 5x5: baris 0,2,4 dan kolom 0,2,4 adalah kata 5 huruf.
// Sel (ganjil, ganjil) kosong. Murni, tanpa React.
import { ANSWERS } from "./words";

export const N = 5;
export const MAX_SWAPS = 15;
export const MAX_SCRAMBLE = 10;

export type Grid = string[]; // 25 sel, "" = kosong
export type Mark = "hit" | "near" | "miss";

export const idx = (r: number, c: number) => r * N + c;
export const isHole = (i: number) => Math.floor(i / N) % 2 === 1 && (i % N) % 2 === 1;

/** Enam garis kata: tiap garis berisi 5 indeks sel. */
export const LINES: number[][] = [
  ...[0, 2, 4].map((r) => Array.from({ length: N }, (_, c) => idx(r, c))),
  ...[0, 2, 4].map((c) => Array.from({ length: N }, (_, r) => idx(r, c))),
];

export const playable = (g: Grid) => g.map((_, i) => i).filter((i) => !isHole(i));

const pick = <T,>(a: readonly T[], rnd: () => number) => a[Math.floor(rnd() * a.length)];

let byPattern: Map<string, string[]> | null = null;
function patterns() {
  if (!byPattern) {
    byPattern = new Map();
    for (const w of ANSWERS[5]) {
      const k = w[0] + w[2] + w[4];
      const b = byPattern.get(k);
      if (b) b.push(w);
      else byPattern.set(k, [w]);
    }
  }
  return byPattern;
}

/** Bangun grid solusi valid dari ANSWERS[5]. */
export function makeSolution(rnd: () => number = Math.random): Grid {
  const words = ANSWERS[5];
  const pat = patterns();
  for (let t = 0; t < 100000; t++) {
    const r0 = pick(words, rnd);
    // Kolom 0,2,4 berawal dari huruf baris 0 posisi 0,2,4.
    const starts = [0, 2, 4].map((j) => words.filter((w) => w[0] === r0[j]));
    if (starts.some((s) => !s.length)) continue;
    const cols = starts.map((s) => pick(s, rnd));
    // Baris 2 & 4 cocok dengan huruf kolom posisi 2 dan 4.
    const r2 = pat.get(cols[0][2] + cols[1][2] + cols[2][2]);
    const r4 = pat.get(cols[0][4] + cols[1][4] + cols[2][4]);
    if (!r2 || !r4) continue;
    const rows = [r0, pick(r2, rnd), pick(r4, rnd)];
    const g: Grid = Array(N * N).fill("");
    rows.forEach((w, k) => [...w].forEach((ch, c) => (g[idx(k * 2, c)] = ch)));
    cols.forEach((w, k) => [...w].forEach((ch, r) => (g[idx(r, k * 2)] = ch)));
    if (isValid(g)) return g;
  }
  throw new Error("gagal membuat grid Waffle");
}

/** Semua garis harus kata di ANSWERS[5] dan sel lubang kosong. */
export function isValid(g: Grid): boolean {
  const set = new Set(ANSWERS[5]);
  if (g.length !== N * N) return false;
  if (g.some((ch, i) => isHole(i) !== (ch === ""))) return false;
  return LINES.every((l) => set.has(l.map((i) => g[i]).join("")));
}

export function swap(g: Grid, a: number, b: number): Grid {
  const n = g.slice();
  [n[a], n[b]] = [n[b], n[a]];
  return n;
}

/** Acak lewat `swaps` pertukaran bermakna (huruf beda); hasil != solusi. */
export function scramble(sol: Grid, swaps: number, rnd: () => number = Math.random): Grid {
  const cells = playable(sol);
  for (let t = 0; t < 50; t++) {
    let g = sol.slice();
    for (let s = 0; s < swaps; s++) {
      for (let k = 0; k < 100; k++) {
        const a = pick(cells, rnd);
        const b = pick(cells, rnd);
        if (g[a] !== g[b]) {
          g = swap(g, a, b);
          break;
        }
      }
    }
    if (g.some((ch, i) => ch !== sol[i])) return g;
  }
  throw new Error("gagal mengacak");
}

/** Buat puzzle: solusi + acakan dengan 7..MAX_SCRAMBLE pertukaran. */
export function makePuzzle(rnd: () => number = Math.random) {
  const solution = makeSolution(rnd);
  const swaps = 7 + Math.floor(rnd() * (MAX_SCRAMBLE - 6));
  // swaps = batas atas pertukaran minimum untuk menyelesaikan (<= MAX_SCRAMBLE).
  return { solution, swaps, grid: scramble(solution, swaps, rnd) };
}

/**
 * Warna tiap sel: hijau = tepat. Kuning = huruf masih dibutuhkan di
 * baris/kolom sel itu (hitungan sisa huruf belum hijau). Selain itu abu.
 */
export function marks(g: Grid, sol: Grid): (Mark | null)[] {
  const out: (Mark | null)[] = g.map((ch, i) => (ch === "" ? null : ch === sol[i] ? "hit" : "miss"));
  // Sel persimpangan dinilai per garis; kuning bila salah satu garis menerimanya.
  const near = new Set<number>();
  for (const l of LINES) {
    const need: Record<string, number> = {};
    for (const i of l) if (out[i] !== "hit") need[sol[i]] = (need[sol[i]] ?? 0) + 1;
    for (const i of l) {
      if (out[i] === "hit") continue;
      if (need[g[i]] > 0) {
        need[g[i]]--;
        near.add(i);
      }
    }
  }
  for (const i of near) out[i] = "near";
  return out;
}

export const isSolved = (g: Grid, sol: Grid) => g.every((ch, i) => ch === sol[i]);

/* ---------- ronde tersegel (papan peringkat, lib/runs/sealed.ts) ---------- */

// Solusi hanya ada di server. Klien menerima huruf acak + warnanya, mengirim tiap tukar [a, b], dan
// menerima warna sesudahnya. Solusi baru dikirim saat kalah (kehabisan tukar).

/** Tiket: huruf acak + warnanya (tanpa solusi). */
export type WaffleView = { g: Grid; m: (Mark | null)[] };
/** Umpan balik satu tukar: m = warna baru, s = solusi (hanya saat kalah). */
export type WaffleFeedback = { m: (Mark | null)[]; s?: Grid };

export function waffleView(rnd: () => number): WaffleView {
  const pz = makePuzzle(rnd);
  return { g: pz.grid, m: marks(pz.grid, pz.solution) };
}

const isCell = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < N * N && !isHole(x as number);
export const isSwap = (s: unknown): s is [number, number] => Array.isArray(s) && s.length === 2 && isCell(s[0]) && isCell(s[1]) && s[0] !== s[1];

/** Putar ulang tukar. null = ada tukar rusak / tukar setelah grid selesai / kelebihan tukar. */
function applySwaps(pz: { grid: Grid; solution: Grid }, swaps: readonly unknown[]): Grid | null {
  if (swaps.length > MAX_SWAPS) return null;
  let g = pz.grid;
  for (const s of swaps) {
    if (!isSwap(s) || isSolved(g, pz.solution)) return null;
    g = swap(g, s[0], s[1]);
  }
  return g;
}

/** Server: nilai satu tukar. Selesai = menang atau tukar habis. */
export function sealedSwap(rnd: () => number, swaps: readonly unknown[], move: unknown): { feedback: WaffleFeedback; done: boolean } | null {
  if (swaps.length >= MAX_SWAPS || !isSwap(move)) return null;
  const pz = makePuzzle(rnd);
  const g0 = applySwaps(pz, swaps);
  if (!g0 || isSolved(g0, pz.solution)) return null;
  const g = swap(g0, move[0], move[1]);
  const won = isSolved(g, pz.solution);
  const done = won || swaps.length + 1 >= MAX_SWAPS;
  return { feedback: { m: marks(g, pz.solution), ...(done && !won ? { s: pz.solution } : {}) }, done };
}

/** Server: jumlah tukar kalau ronde menang tepat di tukar terakhir, selain itu null. */
export function replaySwaps(rnd: () => number, swaps: readonly unknown[]): number | null {
  if (!swaps.length) return null;
  const pz = makePuzzle(rnd);
  const g = applySwaps(pz, swaps);
  return g && isSolved(g, pz.solution) ? swaps.length : null;
}




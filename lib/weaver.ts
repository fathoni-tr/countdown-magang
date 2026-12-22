// Logika Weaver (tangga kata) 4 huruf. Murni, tanpa React.
import { ANSWERS, WORDS } from "./words";

export const MIN_PAR = 3;
export const MAX_PAR = 6;
/** Kata awal punya minimal sebanyak ini tetangga kata umum (banyak pilihan langkah pertama). */
export const MIN_FIRST = 3;
/** Kata tujuan punya minimal sebanyak ini tetangga kata umum. */
export const MIN_LAST = 2;

/** Selisih huruf antar dua kata sama panjang. */
export function diffCount(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

/** Langkah sah: satu huruf berubah. */
export const isStep = (a: string, b: string) => diffCount(a, b) === 1;

export type Graph = { words: Set<string>; adj: Map<string, string[]> };

/** Bangun graf tetangga lewat bucket pola "a_bc". */
export function buildGraph(list: readonly string[]): Graph {
  const words = new Set(list);
  const buckets = new Map<string, string[]>();
  for (const w of words)
    for (let i = 0; i < w.length; i++) {
      const k = w.slice(0, i) + "_" + w.slice(i + 1);
      const b = buckets.get(k);
      if (b) b.push(w);
      else buckets.set(k, [w]);
    }
  const adj = new Map<string, string[]>();
  for (const w of words) {
    const out = new Set<string>();
    for (let i = 0; i < w.length; i++)
      for (const n of buckets.get(w.slice(0, i) + "_" + w.slice(i + 1))!) if (n !== w) out.add(n);
    adj.set(w, [...out]);
  }
  return { words, adj };
}

let cached: Graph | null = null;
export const weaverGraph = () => (cached ??= buildGraph(WORDS[4]));

let cachedCommon: Graph | null = null;
/** Graf kata umum saja: dipakai membuat soal dan petunjuk. Pemain tetap boleh memakai semua kata kamus. */
export const commonGraph = () => (cachedCommon ??= buildGraph(ANSWERS[4]));

/** BFS dari `from`: jarak ke semua kata yang terjangkau. */
export function bfs(g: Graph, from: string): Map<string, number> {
  const dist = new Map<string, number>([[from, 0]]);
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const w = q[h];
    for (const n of g.adj.get(w) ?? []) {
      if (!dist.has(n)) {
        dist.set(n, dist.get(w)! + 1);
        q.push(n);
      }
    }
  }
  return dist;
}

/** Jalur terpendek (termasuk ujung) atau null. */
export function shortestPath(g: Graph, from: string, to: string): string[] | null {
  const prev = new Map<string, string | null>([[from, null]]);
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const w = q[h];
    if (w === to) break;
    for (const n of g.adj.get(w) ?? []) {
      if (!prev.has(n)) {
        prev.set(n, w);
        q.push(n);
      }
    }
  }
  if (!prev.has(to)) return null;
  const path: string[] = [];
  for (let c: string | null = to; c !== null; c = prev.get(c)!) path.push(c);
  return path.reverse();
}

export type Pair = { start: string; target: string; par: number };

/**
 * Pilih pasangan acak dengan jarak terpendek 3..6 langkah yang bisa ditempuh seluruhnya
 * dengan kata umum: jarak di graf kata umum = jarak optimal di kamus penuh.
 */
export function makePair(g: Graph = weaverGraph(), rnd: () => number = Math.random): Pair {
  const common = commonGraph();
  const starts = [...common.words].filter((w) => common.adj.get(w)!.length >= MIN_FIRST);
  for (let t = 0; t < 500; t++) {
    const start = starts[Math.floor(rnd() * starts.length)];
    const best = bfs(g, start);
    const cands: string[] = [];
    for (const [w, d] of bfs(common, start))
      if (d >= MIN_PAR && d <= MAX_PAR && best.get(w) === d && common.adj.get(w)!.length >= MIN_LAST) cands.push(w);
    if (!cands.length) continue;
    const target = cands[Math.floor(rnd() * cands.length)];
    return { start, target, par: best.get(target)! };
  }
  throw new Error("tidak ada pasangan Weaver");
}

/** Jalur untuk petunjuk: utamakan kata umum, pakai kamus penuh kalau tidak ada / memutar terlalu jauh. */
export function guidePath(from: string, to: string): string[] | null {
  const full = shortestPath(weaverGraph(), from, to);
  const c = commonGraph();
  const easy = c.words.has(from) ? shortestPath(c, from, to) : null;
  return easy && full && easy.length <= full.length + 2 ? easy : full;
}

export type StepCheck = "ok" | "short" | "unknown" | "same" | "far";

/** Cek satu langkah dari `prev` ke `next`. */
export function checkStep(g: Graph, prev: string, next: string): StepCheck {
  if (next.length < prev.length) return "short";
  if (!g.words.has(next)) return "unknown";
  if (next === prev) return "same";
  if (!isStep(prev, next)) return "far";
  return "ok";
}

// Blocade (aturan Quoridor): papan 9x9, sel = r * 9 + c, baris 0 = paling atas.
// Pemain 1 (hijau) mulai di bawah dan menuju baris 0; pemain 2 (merah) kebalikannya.
//
// Langkah = satu angka: 0..80 = pindah pion ke sel itu; 81..144 = tembok mendatar;
// 145..208 = tembok tegak. Tembok ada di slot 8x8 (r, c) = titik temu sel (r..r+1, c..c+1):
// mendatar memisahkan baris r dan r+1 pada kolom c..c+1, tegak memisahkan kolom c dan c+1
// pada baris r..r+1.
import { rng } from "./rng";

export const N = 9;
export const SLOTS = N - 1;
export const WALLS = 10;
export type Player = 1 | 2;
export type Orient = "h" | "v";
export type BlocadeLevel = "mudah" | "sedang" | "sulit";

/** h/v: pemilik tembok di tiap slot (0 = kosong). pos/left: indeks 0 = pemain 1. */
export type State = {
  pos: [number, number];
  left: [number, number];
  h: number[];
  v: number[];
  turn: Player;
};

/** Jeda sebelum komputer melangkah (ms); juga batas "terlalu cepat" di verifier. */
export const AI_DELAY = 420;
/** Acak langkah komputer ke-`ply` dari seed tiket (lihat connectfour.ts). */
export const cpuRand = (seed: number, ply: number) => rng((seed ^ Math.imul(ply + 1, 0x9e3779b1)) >>> 0);

export const opp = (p: Player): Player => (p === 1 ? 2 : 1);
export const goalRow = (p: Player) => (p === 1 ? 0 : N - 1);

export const newState = (first: Player = 1): State => ({
  pos: [(N - 1) * N + 4, 4],
  left: [WALLS, WALLS],
  h: Array<number>(SLOTS * SLOTS).fill(0),
  v: Array<number>(SLOTS * SLOTS).fill(0),
  turn: first,
});

export const wallMove = (o: Orient, r: number, c: number) => (o === "h" ? 81 : 145) + r * SLOTS + c;
export const isWallMove = (m: number) => m >= 81;
export function wallOf(m: number): { o: Orient; r: number; c: number } {
  const i = (m - 81) % 64;
  return { o: m < 145 ? "h" : "v", r: Math.floor(i / SLOTS), c: i % SLOTS };
}

export function winner(s: State): Player | null {
  if (s.pos[0] < N) return 1;
  if (s.pos[1] >= N * (N - 1)) return 2;
  return null;
}

/** Arah: atas, kiri, kanan, bawah. */
const DR = [-1, 0, 0, 1];
const DC = [0, -1, 1, 0];

/** Apakah dari (r, c) bisa melangkah ke arah d (di dalam papan dan tidak terhalang tembok). */
function open(s: State, r: number, c: number, d: number): boolean {
  const nr = r + DR[d]!;
  const nc = c + DC[d]!;
  if (nr < 0 || nr >= N || nc < 0 || nc >= N) return false;
  if (d === 0 || d === 3) {
    const wr = d === 0 ? nr : r;
    return !(c < SLOTS && s.h[wr * SLOTS + c]) && !(c > 0 && s.h[wr * SLOTS + c - 1]);
  }
  const wc = d === 1 ? nc : c;
  return !(r < SLOTS && s.v[r * SLOTS + wc]) && !(r > 0 && s.v[(r - 1) * SLOTS + wc]);
}

/** Sel tujuan pion pemain p (termasuk lompatan lurus / menyamping melewati lawan). */
export function pawnMoves(s: State, p: Player = s.turn): number[] {
  const me = s.pos[p - 1]!;
  const other = s.pos[2 - p]!;
  const r = Math.floor(me / N);
  const c = me % N;
  const out: number[] = [];
  for (let d = 0; d < 4; d++) {
    if (!open(s, r, c, d)) continue;
    const nr = r + DR[d]!;
    const nc = c + DC[d]!;
    const n = nr * N + nc;
    if (n !== other) out.push(n);
    else if (open(s, nr, nc, d)) out.push(n + DR[d]! * N + DC[d]!);
    else
      for (let e = 0; e < 4; e++)
        if (e !== d && e !== 3 - d && open(s, nr, nc, e)) out.push((nr + DR[e]!) * N + nc + DC[e]!);
  }
  return out;
}

// Antrean BFS dipakai ulang (semua pencarian sinkron).
const queue = new Int8Array(N * N);
const dist = new Int8Array(N * N);

/** BFS dari baris tujuan p: dist[sel] = jarak ke tujuan (-1 = buntu). Berhenti begitu `until` ketemu. */
function bfs(s: State, p: Player, until = -1): Int8Array {
  dist.fill(-1);
  const row = goalRow(p) * N;
  let tail = 0;
  for (let c = 0; c < N; c++) {
    dist[row + c] = 0;
    queue[tail++] = row + c;
  }
  if (until >= 0 && dist[until] === 0) return dist;
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    const r = Math.floor(i / N);
    const c = i % N;
    for (let d = 0; d < 4; d++) {
      if (!open(s, r, c, d)) continue;
      const n = i + DR[d]! * N + DC[d]!;
      if (dist[n] !== -1) continue;
      dist[n] = dist[i]! + 1;
      if (n === until) return dist;
      queue[tail++] = n;
    }
  }
  return dist;
}

/** Jarak terpendek pion p ke baris tujuannya (lawan diabaikan); -1 = tertutup. */
export const distance = (s: State, p: Player) => bfs(s, p, s.pos[p - 1])[s.pos[p - 1]!]!;

/** Slot kosong dan tidak menimpa / memotong tembok lain (belum cek jalur). */
function fits(s: State, o: Orient, r: number, c: number): boolean {
  if (r < 0 || r >= SLOTS || c < 0 || c >= SLOTS) return false;
  const i = r * SLOTS + c;
  if (s.h[i] || s.v[i]) return false;
  if (o === "h") return !(c > 0 && s.h[i - 1]) && !(c < SLOTS - 1 && s.h[i + 1]);
  return !(r > 0 && s.v[i - SLOTS]) && !(r < SLOTS - 1 && s.v[i + SLOTS]);
}

/** Tembok sah untuk pemain yang sedang jalan: masih punya, muat, dan kedua pion tetap punya jalur. */
export function canWall(s: State, o: Orient, r: number, c: number): boolean {
  if (!s.left[s.turn - 1] || !fits(s, o, r, c)) return false;
  const a = o === "h" ? s.h : s.v;
  a[r * SLOTS + c] = s.turn;
  const ok = distance(s, 1) >= 0 && distance(s, 2) >= 0;
  a[r * SLOTS + c] = 0;
  return ok;
}

export function isLegal(s: State, m: number): boolean {
  if (!Number.isInteger(m) || m < 0 || m > 208 || winner(s)) return false;
  if (!isWallMove(m)) return pawnMoves(s).includes(m);
  const w = wallOf(m);
  return canWall(s, w.o, w.r, w.c);
}

/** Terapkan / batalkan langkah sah di tempat (untuk pencarian). Mengembalikan sel asal pion. */
function make(s: State, m: number): number {
  const i = s.turn - 1;
  const from = s.pos[i]!;
  if (m < 81) s.pos[i] = m;
  else {
    (m < 145 ? s.h : s.v)[(m - 81) % 64] = s.turn;
    s.left[i]!--;
  }
  s.turn = opp(s.turn);
  return from;
}

function unmake(s: State, m: number, from: number) {
  s.turn = opp(s.turn);
  const i = s.turn - 1;
  if (m < 81) s.pos[i] = from;
  else {
    (m < 145 ? s.h : s.v)[(m - 81) % 64] = 0;
    s.left[i]!++;
  }
}

const clone = (s: State): State => ({ pos: [s.pos[0], s.pos[1]], left: [s.left[0], s.left[1]], h: s.h.slice(), v: s.v.slice(), turn: s.turn });

/** State baru setelah langkah m (melempar kalau tidak sah). */
export function apply(s: State, m: number): State {
  if (!isLegal(s, m)) throw new Error("langkah tidak sah");
  const n = clone(s);
  make(n, m);
  return n;
}

/** Tembok sah yang memotong jalur terpendek pion p: hanya ini yang layak dipertimbangkan AI. */
function blockingWalls(s: State, p: Player): number[] {
  if (!s.left[s.turn - 1]) return [];
  const d = bfs(s, p);
  let i = s.pos[p - 1]!;
  const edges: [number, number][] = [];
  while (d[i]! > 0) {
    const r = Math.floor(i / N);
    const c = i % N;
    let next = i;
    for (let k = 0; k < 4 && next === i; k++) {
      const n = i + DR[k]! * N + DC[k]!;
      if (open(s, r, c, k) && d[n] === d[i]! - 1) next = n;
    }
    edges.push([i, next]);
    i = next;
  }
  const out = new Set<number>();
  for (const [a, b] of edges) {
    const lo = Math.min(a, b);
    const r = Math.floor(lo / N);
    const c = lo % N;
    const vertical = Math.abs(a - b) === N; // langkah atas-bawah dipotong tembok mendatar
    for (const k of [-1, 0]) {
      const o: Orient = vertical ? "h" : "v";
      const wr = vertical ? r : r + k;
      const wc = vertical ? c + k : c;
      if (canWall(s, o, wr, wc)) out.add(wallMove(o, wr, wc));
    }
  }
  return [...out];
}

const WIN = 100000;

/** Nilai statis dari sudut pandang pemain yang akan jalan. */
function evaluate(s: State): number {
  const p = s.turn;
  const o = opp(p);
  const mine = distance(s, p);
  if (mine <= 1) return WIN / 2; // giliran saya, tinggal selangkah
  return (distance(s, o) - mine) * 100 + (s.left[p - 1]! - s.left[o - 1]!) * 35 + 60;
}

/** Negamax + alpha-beta: langkah pion dulu, lalu tembok yang memotong jalur lawan. */
function negamax(s: State, depth: number, alpha: number, beta: number, ply: number): number {
  if (depth === 0) return evaluate(s);
  const p = s.turn;
  let best = -Infinity;
  const tryMove = (m: number) => {
    const from = make(s, m);
    const v = winner(s) === p ? WIN - ply : -negamax(s, depth - 1, -beta, -alpha, ply + 1);
    unmake(s, m, from);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    return alpha >= beta;
  };
  for (const m of pawnMoves(s)) if (tryMove(m)) return best;
  for (const m of blockingWalls(s, opp(p))) if (tryMove(m)) return best;
  return best === -Infinity ? evaluate(s) : best; // terkurung tanpa langkah (sangat jarang)
}

/** Semua langkah sah pemain yang sedang jalan. */
export function legalMoves(s: State): number[] {
  if (winner(s)) return [];
  const out = pawnMoves(s);
  for (const o of ["h", "v"] as const)
    for (let r = 0; r < SLOTS; r++) for (let c = 0; c < SLOTS; c++) if (canWall(s, o, r, c)) out.push(wallMove(o, r, c));
  return out;
}

const pick = <T>(a: T[], rand: () => number) => a[Math.floor(rand() * a.length)]!;

/**
 * Langkah komputer, bisa dicicil: tiap `next()` menilai satu kandidat supaya UI tidak beku.
 * null = tidak ada langkah sah (pion terkurung dan tembok habis).
 *
 * mudah: berjalan di jalur terpendek, kadang acak / memasang tembok seadanya.
 * sedang: menimbang satu langkah ke depan (termasuk semua tembok yang memotong jalurmu).
 * sulit: tiga langkah ke depan (langkahnya, balasanmu, lanjutannya).
 */
export function* searchMove(state: State, level: BlocadeLevel, rand: () => number = Math.random): Generator<void, number | null> {
  const s = clone(state);
  const p = s.turn;
  const pawns = pawnMoves(s);
  const win = pawns.find((m) => Math.floor(m / N) === goalRow(p));
  if (win !== undefined) return win;

  if (level === "mudah") {
    const roll = rand();
    if (pawns.length && roll < 0.2) return pick(pawns, rand);
    const walls = roll < 0.4 || !pawns.length ? blockingWalls(s, opp(p)) : [];
    if (walls.length) return pick(walls, rand);
    if (!pawns.length) return legalMoves(s)[0] ?? null;
    const d = bfs(s, p);
    const min = Math.min(...pawns.map((m) => d[m]!));
    return pick(pawns.filter((m) => d[m] === min), rand);
  }

  let moves = pawns.concat(blockingWalls(s, opp(p)));
  if (!moves.length) moves = legalMoves(s);
  const depth = level === "sulit" ? 3 : 1;
  const noise = level === "sedang" ? 50 : 0;
  let best = -Infinity;
  let picks: number[] = [];
  for (const m of moves) {
    const from = make(s, m);
    // Jendela akar: nilai < best - 1 cukup diketahui "lebih buruk", jadi seri tetap pasti.
    const beta = noise || best === -Infinity ? Infinity : -(best - 1);
    let score = -negamax(s, depth - 1, -Infinity, beta, 1);
    unmake(s, m, from);
    if (noise) score += Math.floor(rand() * noise);
    if (score > best) {
      best = score;
      picks = [m];
    } else if (score === best) picks.push(m);
    yield;
  }
  return picks.length ? pick(picks, rand) : null;
}

/** Versi sekali jalan dari searchMove (verifier dan tes). */
export function bestMove(s: State, level: BlocadeLevel, rand: () => number = Math.random): number | null {
  const it = searchMove(s, level, rand);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

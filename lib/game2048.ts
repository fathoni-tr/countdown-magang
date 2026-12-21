// 2048 untuk papan peringkat terverifikasi. Geser/gabung untuk tampilan tetap slide() di
// lib/games.ts; file ini menambah ubin baru ber-seed (seed tiket) dan pemutaran ulang ringkas
// untuk server. tests/test-runs-g6.ts memastikan replay() selalu sama dengan slide() + spawnTile().
import { SIZE, type Dir, type Grid, type Tile } from "./games";

/** Huruf satu langkah di rekaman ronde. */
export const DIR_CODE: Record<Dir, string> = { up: "u", down: "d", left: "l", right: "r" };

let seq = 1_000_000;

/** Ubin baru di sel kosong acak (urutan baris lalu kolom), 90% bernilai 2. null kalau penuh. */
export function spawnTile(g: Grid, rand: () => number): Tile | null {
  const free: [number, number][] = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (!g[r][c]) free.push([r, c]);
  if (!free.length) return null;
  const [r, c] = free[Math.floor(rand() * free.length)];
  return { id: ++seq, r, c, v: rand() < 0.9 ? 2 : 4, born: true };
}

/** Dua ubin awal. */
export function startTiles(rand: () => number): Tile[] {
  const g: Grid = Array.from({ length: SIZE }, () => Array<Tile | null>(SIZE).fill(null));
  const out: Tile[] = [];
  for (let i = 0; i < 2; i++) {
    const t = spawnTile(g, rand)!;
    g[t.r][t.c] = t;
    out.push(t);
  }
  return out;
}

/** Indeks sel per garis, dari sisi tujuan geser. */
const LINES: Record<string, number[][]> = {
  l: [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => r * 4 + c)),
  r: [0, 1, 2, 3].map((r) => [3, 2, 1, 0].map((c) => r * 4 + c)),
  u: [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((r) => r * 4 + c)),
  d: [0, 1, 2, 3].map((c) => [3, 2, 1, 0].map((r) => r * 4 + c)),
};

/** Geser papan pangkat-2 (0 = kosong, k = ubin 2^k). Hasil: poin, atau -1 kalau tidak ada yang bergerak. */
function shift(g: Uint8Array, dir: string): number {
  let gained = 0;
  let moved = false;
  const out = [0, 0, 0, 0];
  for (const line of LINES[dir]!) {
    let n = 0;
    let open = false; // ubin terakhir di `out` masih boleh digabung
    for (const i of line) {
      const v = g[i]!;
      if (!v) continue;
      if (open && out[n - 1] === v) {
        out[n - 1] = v + 1;
        gained += 2 ** (v + 1);
        open = false;
      } else {
        out[n++] = v;
        open = true;
      }
    }
    for (let k = 0; k < 4; k++) {
      const v = k < n ? out[k]! : 0;
      if (g[line[k]!] !== v) moved = true;
      g[line[k]!] = v;
    }
  }
  return moved ? gained : -1;
}

function spawnInto(g: Uint8Array, rand: () => number) {
  let free = 0;
  for (let i = 0; i < 16; i++) if (!g[i]) free++;
  if (!free) return;
  let k = Math.floor(rand() * free);
  const v = rand() < 0.9 ? 1 : 2;
  for (let i = 0; i < 16; i++) if (!g[i] && k-- === 0) g[i] = v;
}

/**
 * Putar ulang ronde: dua ubin awal + tiap langkah (huruf u/d/l/r) lalu satu ubin baru, semua dari
 * `rand`. Skor = jumlah nilai ubin hasil gabungan (sama dengan skor di layar). null kalau ada
 * langkah yang tidak menggeser apa pun (klien tidak pernah merekamnya).
 */
export function replay(moves: string, rand: () => number): number | null {
  const g = new Uint8Array(16);
  spawnInto(g, rand);
  spawnInto(g, rand);
  let score = 0;
  for (let i = 0; i < moves.length; i++) {
    const gained = shift(g, moves[i]!);
    if (gained < 0) return null;
    score += gained;
    spawnInto(g, rand);
  }
  return score;
}

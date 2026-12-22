// Self-check Blue Puzzle + sesi tersegel papan peringkat. Jalankan: npx tsx tests/test-bluepuzzle.ts
// Tanpa framework. Gagal = throw.
import assert from "node:assert/strict";
import {
  MAX_LEVEL,
  applyClicks,
  bitsHex,
  boardHex,
  flip,
  gridSize,
  hexBits,
  hexBoard,
  levelBoard,
  sealedLevel,
  solved,
} from "../lib/bluepuzzle";
import { MIN_LEVEL_MS, MS_PER_CLICK, verifier } from "../lib/runs/games/bluepuzzle";
import type { RunCtx } from "../lib/runs/types";

let n = 0;
function check(name: string, fn: () => void) {
  fn();
  n++;
  console.log("  ok  " + name);
}

/** Pemecah lights-out (eliminasi Gauss di GF(2)) dari papan yang terlihat saja: klik bersih per sel. */
function solveBoard(g: boolean[][]): boolean[] {
  const k = g.length, N = k * k;
  const rows = Array.from({ length: N }, (_, i) => {
    const row = new Uint8Array(N + 1);
    const r = Math.floor(i / k), c = i % k;
    for (const [dr, dc] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < k && cc >= 0 && cc < k) row[rr * k + cc] = 1;
    }
    row[N] = g[r][c] ? 0 : 1;
    return row;
  });
  const where = Array<number>(N).fill(-1);
  let row = 0;
  for (let col = 0; col < N && row < N; col++) {
    let p = row;
    while (p < N && !rows[p][col]) p++;
    if (p === N) continue;
    [rows[p], rows[row]] = [rows[row], rows[p]];
    for (let i = 0; i < N; i++) if (i !== row && rows[i][col]) for (let j = col; j <= N; j++) rows[i][j] ^= rows[row][j];
    where[col] = row++;
  }
  return Array.from({ length: N }, (_, col) => where[col] >= 0 && rows[where[col]][N] === 1);
}

const ctx = (seed: number, ageMs: number): RunCtx => ({ seed, issuedAt: 1_700_000_000_000, now: 0, ageMs });
const step = (seed: number, moves: readonly unknown[], move: unknown) =>
  verifier!.sealed!.step(seed, "", moves, move) as ReturnType<typeof sealedLevel>;

console.log("Blue Puzzle");

check("hex klik bersih bolak-balik; bentuk salah ditolak", () => {
  for (const len of [9, 16, 25, 100]) {
    const bits = Array.from({ length: len }, (_, i) => (i * 7) % 3 === 0);
    assert.deepEqual(hexBits(bitsHex(bits), len), bits);
  }
  assert.equal(hexBits("f", 3), null, "bit sisa harus nol");
  assert.equal(hexBits("0", 9), null, "panjang salah");
  assert.equal(hexBits("00G", 9), null, "bukan hex");
  assert.equal(hexBits("00A", 9), null, "huruf besar");
  assert.equal(hexBits(12, 9), null);
  const g = levelBoard(5, 4);
  assert.deepEqual(hexBoard(boardHex(g), g.length), g);
});

check("papan level dari seed: deterministik, ukuran benar, belum selesai", () => {
  for (const lv of [1, 2, 8, 9, 50, MAX_LEVEL]) {
    const g = levelBoard(123, lv);
    assert.equal(g.length, gridSize(lv));
    assert.deepEqual(levelBoard(123, lv), g);
    assert.equal(solved(g), false);
  }
  assert.notDeepEqual(levelBoard(1, 9), levelBoard(1, 8), "tiap level papannya sendiri");
});

check("klik bersih = urutan klik (klik dua kali saling meniadakan)", () => {
  let g = levelBoard(7, 3);
  const k = g.length;
  const mask = Array<boolean>(k * k).fill(false);
  for (const i of [0, 5, 5, 12, 3, 0, 7]) {
    g = flip(g, Math.floor(i / k), i % k);
    mask[i] = !mask[i];
  }
  assert.deepEqual(applyClicks(levelBoard(7, 3), bitsHex(mask))!.grid, g);
});

check("sesi: level harus urut dari 1, tiap langkah = satu level selesai", () => {
  const seed = 0xbeef;
  const moves: string[] = [];
  for (let lv = 1; lv <= 9; lv++) {
    const sol = bitsHex(solveBoard(levelBoard(seed, lv)));
    const r = step(seed, moves, sol);
    assert.ok(r && !r.done, `level ${lv} diterima`);
    assert.equal(r.feedback.lv, lv + 1);
    assert.deepEqual(hexBoard(r.feedback.b, gridSize(lv + 1)), levelBoard(seed, lv + 1), "papan berikutnya dari server");
    moves.push(sol);
  }
  // Lompat level: solusi papan level 11 (ukuran sama 10x10) dikirim sebagai level 10 -> ditolak.
  assert.equal(step(seed, moves, bitsHex(solveBoard(levelBoard(seed, 11)))), null, "lompat level ditolak");
  // Sesi baru: langsung kirim level 99 -> ditolak (langkah pertama = level 1).
  assert.equal(step(seed, [], bitsHex(solveBoard(levelBoard(seed, MAX_LEVEL)))), null, "lompat ke 99 ditolak");
  assert.equal(step(seed, [], "0".repeat(3)), null, "papan tidak selesai");
  assert.equal(step(seed, [], 5), null);
  // Level 99 terakhir = ronde selesai.
  const full = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => bitsHex(solveBoard(levelBoard(seed, i + 1))));
  const last = step(seed, full, bitsHex(solveBoard(levelBoard(seed, MAX_LEVEL))));
  assert.ok(last?.done && last.feedback.end === 1);
  assert.equal(step(seed, [...full, "x"], "0"), null, "lewat level 99");
});

check("verify: skor = level tertinggi sesi, laju jam server, round per level", () => {
  const seed = 31337;
  const moves = [1, 2, 3, 4].map((lv) => bitsHex(solveBoard(levelBoard(seed, lv))));
  const need = moves.reduce((s, m, i) => s + MIN_LEVEL_MS + MS_PER_CLICK * applyClicks(levelBoard(seed, i + 1), m)!.clicks, 0);
  const ok = verifier!.verify({ opt: "", moves }, ctx(seed, need)) as { score: number; round: string };
  assert.equal(ok.score, 4);
  assert.match(ok.round, /:4$/);
  assert.notEqual((verifier!.verify({ opt: "", moves: moves.slice(0, 3) }, ctx(seed, need)) as { round: string }).round, ok.round);
  assert.equal(verifier!.verify({ opt: "", moves }, ctx(seed, need - 1)), null, "terlalu cepat");
  assert.equal(verifier!.verify({ opt: "", moves }, ctx(seed + 1, need)), null, "seed lain");
  assert.equal(verifier!.verify({ opt: "", moves: [] }, ctx(seed, need)), null, "belum ada level");
  assert.equal(verifier!.verify({ opt: "", moves: [moves[1]] }, ctx(seed, need)), null, "mulai dari level 2");
  assert.equal(verifier!.verify({ level: 99, clicks: [1, 2, 3] }, ctx(seed, need)), null, "format lama ditolak");
  assert.equal(verifier!.verify(null, ctx(seed, need)), null);
});

console.log(`\n${n} pemeriksaan lolos.`);

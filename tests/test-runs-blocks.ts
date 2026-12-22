// Verifier terverifikasi untuk Block Blast dan Color Tiles.
// Jalankan: npx tsx tests/test-runs-blocks.ts
//
// Tiap game: bot jujur memainkan satu ronde lewat logika murni yang sama dengan komponen,
// lalu verify() harus mengembalikan skor hasil hitung server. Data curang/rusak/seed lain ditolak.
import assert from "node:assert/strict";
import {
  BB_SIZE,
  bbCanPlace,
  bbEmpty,
  bbPiece,
  bbPlace,
  bbRotate,
  type Piece,
} from "../lib/games";
import { bestMove, clearBonus, click, DURATION_MS, generate, isCleared, SIZES } from "../lib/colortiles";
import { rng } from "../lib/rng";
import { VERIFIERS } from "../lib/runs/registry";
import type { RunCtx, RunResult } from "../lib/runs/types";

const ctx = (seed: number, ageMs: number): RunCtx => ({ seed, issuedAt: 0, now: ageMs, ageMs });

async function verify(game: "blockblast" | "colortiles", data: unknown, seed: number, ageMs: number): Promise<RunResult | null> {
  const v = VERIFIERS[game];
  assert.ok(v, `${game} punya verifier`);
  return await v.verify(data, ctx(seed, ageMs));
}

/* ---------------------------------------------------------------- Block Blast */

type Move = { i: number; r: number; c: number; rot: number };

/** Bot serakah: keping pertama yang muat (dengan putaran 0..3), sampai papan buntu. */
function bbBot(seed: number) {
  const rand = rng(seed);
  let board = bbEmpty();
  let hand: (Piece | null)[] = [bbPiece(rand), bbPiece(rand), bbPiece(rand)];
  const moves: Move[] = [];
  let score = 0;
  for (let guard = 0; guard < 1200; guard++) {
    let placed = false;
    for (let i = 0; i < 3 && !placed; i++) {
      const p = hand[i];
      if (!p) continue;
      for (let rot = 0; rot < 4 && !placed; rot++) {
        let cells = p.cells;
        for (let k = 0; k < rot; k++) cells = bbRotate(cells);
        for (let r = 0; r < BB_SIZE && !placed; r++) {
          for (let c = 0; c < BB_SIZE && !placed; c++) {
            const res = bbPlace(board, cells, r, c, p.color);
            if (!res) continue;
            moves.push({ i, r, c, rot });
            score += res.gained;
            board = res.board;
            hand[i] = null;
            hand = hand.map((q) => q ?? bbPiece(rand));
            placed = true;
          }
        }
      }
    }
    if (!placed) break; // tidak ada keping yang muat = buntu
  }
  const over = !hand.some((q) => q && bbCanPlace(board, q.cells));
  return { moves, score, over };
}

async function testBlockBlast() {
  const v = VERIFIERS.blockblast;
  assert.ok(v, "blockblast terverifikasi");
  assert.equal(v.mode, "max");
  assert.equal(v.dailyCap, 50);

  const seed = 123456789;
  const run = bbBot(seed);
  assert.ok(run.over, "bot berhenti karena papan buntu");
  assert.ok(run.moves.length >= 3, `bot mengisi papan (${run.moves.length} langkah)`);
  assert.ok(run.score > 0);
  // 100 ms per peletakan adalah batas tercepat => waktu nyata tiket cukup.
  const ageMs = run.moves.length * 100 + 500;

  const honest = await verify("blockblast", { moves: run.moves }, seed, ageMs);
  assert.ok(honest && honest.score === run.score, `skor hasil putar ulang = ${run.score}`);
  // Field skor dari klien tidak dipercaya sama sekali.
  const inflated = await verify("blockblast", { moves: run.moves, score: 999_999 }, seed, ageMs);
  assert.ok(inflated && inflated.score === run.score, "skor kiriman klien diabaikan");

  // Seed lain = urutan keping lain: rekaman yang sama tidak sah / skornya berbeda.
  const wrong = await verify("blockblast", { moves: run.moves }, (seed + 1) >>> 0, ageMs);
  assert.ok(wrong === null || wrong.score !== run.score, "seed lain ditolak atau skor berbeda");

  // Terlalu cepat untuk waktu nyata sejak tiket dibuat.
  assert.equal(await verify("blockblast", { moves: run.moves }, seed, 10), null, "terlalu cepat");

  // Rekaman tidak lengkap (masih ada keping yang muat) bukan akhir ronde.
  assert.equal(await verify("blockblast", { moves: run.moves.slice(0, -1) }, seed, ageMs), null, "ronde belum berakhir");

  // Peletakan yang mustahil / bentuk data rusak.
  const forged = [{ i: 0, r: 7, c: 7, rot: 0 }, ...run.moves.slice(1)];
  assert.equal(await verify("blockblast", { moves: forged }, seed, ageMs), null, "keping tidak muat di 7,7");
  assert.equal(await verify("blockblast", { moves: [{ ...run.moves[0]!, rot: 4 }, ...run.moves.slice(1)] }, seed, ageMs), null, "putaran 4");
  assert.equal(await verify("blockblast", { moves: [{ ...run.moves[0]!, rot: 1.5 }, ...run.moves.slice(1)] }, seed, ageMs), null, "putaran pecahan");
  assert.equal(await verify("blockblast", { moves: [{ ...run.moves[0]!, i: 3 }, ...run.moves.slice(1)] }, seed, ageMs), null, "slot asing");
  assert.equal(await verify("blockblast", { moves: [{ ...run.moves[0]!, r: -1 }, ...run.moves.slice(1)] }, seed, ageMs), null, "baris negatif");
  assert.equal(await verify("blockblast", { moves: [{ ...run.moves[0]!, c: 8 }, ...run.moves.slice(1)] }, seed, ageMs), null, "kolom di luar papan");
  assert.equal(await verify("blockblast", { moves: [{ ...run.moves[0]!, x: 1 }, ...run.moves.slice(1)] }, seed, ageMs), null, "kunci tambahan");
  assert.equal(await verify("blockblast", { moves: ["x"] }, seed, ageMs), null, "bukan objek");
  assert.equal(await verify("blockblast", { moves: [] }, seed, 1e9), null, "tanpa langkah");
  assert.equal(await verify("blockblast", { moves: "x" }, seed, ageMs), null, "bukan larik");
  assert.equal(await verify("blockblast", "x", seed, ageMs), null, "data bukan objek");
  assert.equal(await verify("blockblast", null, seed, ageMs), null, "data null");
  assert.equal(await verify("blockblast", { moves: [{ i: 0, r: 0, c: 0, rot: 0 }] }, seed, 1e9), null, "satu langkah bukan buntu");
  const tooMany = Array.from({ length: 1201 }, () => ({ i: 0, r: 0, c: 0, rot: 0 }));
  assert.equal(await verify("blockblast", { moves: tooMany }, seed, 1e9), null, "langkah kebanyakan");
}

/* ---------------------------------------------------------------- Color Tiles */

/** Bot serakah: selalu klik sel yang menghapus paling banyak petak, sampai buntu/bersih. */
function ctBot(seed: number, sizeId: "besar" | "ringkas") {
  const s = SIZES.find((z) => z.id === sizeId)!;
  let board = generate(s.w, s.h, rng(seed));
  const taps: number[] = [];
  let score = 0;
  for (;;) {
    const m = bestMove(board);
    if (m < 0) break;
    const r = click(board, m);
    assert.equal(r.kind, "hit");
    if (r.kind !== "hit") break;
    taps.push(m);
    score += r.points;
    board = r.board;
    if (isCleared(board)) break;
  }
  return { board, taps, score, clear: isCleared(board) };
}

async function testColorTiles() {
  const v = VERIFIERS.colortiles;
  assert.ok(v, "colortiles terverifikasi");
  assert.equal(v.mode, "max");
  assert.equal(v.dailyCap, 60);

  // Papan buntu: skor = petak terhapus, tanpa bonus waktu.
  const stuckSeed = 1;
  const stuck = ctBot(stuckSeed, "besar");
  assert.ok(!stuck.clear);
  const stuckAge = stuck.taps.length * 100 + 500;
  const stuckRun = await verify("colortiles", { size: "besar", taps: stuck.taps, ms: stuckAge }, stuckSeed, stuckAge);
  assert.ok(stuckRun && stuckRun.score === stuck.score && stuckRun.level === "besar", `skor papan buntu = ${stuck.score}`);

  // Papan bersih: skor = petak terhapus + bonus waktu dari ms (sama dengan timer klien).
  const clearSeed = 17;
  const cleared = ctBot(clearSeed, "ringkas");
  assert.ok(cleared.clear, "bot uji menghabiskan papan ringkas");
  const ms = cleared.taps.length * 100 + 500; // >= batas kecepatan (80 ms/klik)
  const expected = cleared.score + clearBonus(DURATION_MS - ms);
  const clearRun = await verify("colortiles", { size: "ringkas", taps: cleared.taps, ms }, clearSeed, ms + 1000);
  assert.ok(clearRun && clearRun.score === expected && clearRun.level === "ringkas", `skor papan bersih = ${expected}`);
  // Bonus waktu ditekan kalau waktu mainnya lebih lama.
  const slow = await verify("colortiles", { size: "ringkas", taps: cleared.taps, ms: ms + 60_000 }, clearSeed, ms + 61_000);
  assert.ok(slow && slow.score === cleared.score + clearBonus(DURATION_MS - ms - 60_000), "bonus mengikuti waktu");

  // Seed lain = papan lain: rekaman yang sama tidak sah / skornya berbeda.
  const wrong = await verify("colortiles", { size: "ringkas", taps: cleared.taps, ms }, clearSeed + 1, ms + 1000);
  assert.ok(wrong === null || wrong.score !== expected, "seed lain ditolak atau skor berbeda");

  // Terlalu cepat: papan bersih tidak mungkin dalam 0 ms, jadi bonus waktu ditolak.
  assert.equal(await verify("colortiles", { size: "ringkas", taps: cleared.taps, ms: 0 }, clearSeed, 1000), null, "terlalu cepat");
  // Data rusak / mustahil.
  assert.equal(await verify("colortiles", { size: "besar", taps: stuck.taps, ms: DURATION_MS + 1 }, stuckSeed, 1e9), null, "waktu melebihi durasi");
  assert.equal(await verify("colortiles", { size: "besar", taps: stuck.taps, ms: "1000" }, stuckSeed, 1e9), null, "ms bukan angka");
  assert.equal(await verify("colortiles", { size: "besar", taps: stuck.taps }, stuckSeed, 1e9), null, "ms hilang");
  assert.equal(await verify("colortiles", { size: "besar", taps: [0.5], ms: 1000 }, stuckSeed, 1e9), null, "klik pecahan");
  assert.equal(await verify("colortiles", { size: "besar", taps: [-1], ms: 1000 }, stuckSeed, 1e9), null, "klik negatif");
  assert.equal(await verify("colortiles", { size: "besar", taps: [SIZES[0]!.w * SIZES[0]!.h], ms: 1000 }, stuckSeed, 1e9), null, "klik di luar papan");
  assert.equal(await verify("colortiles", { size: "besar", taps: ["0"], ms: 1000 }, stuckSeed, 1e9), null, "klik bukan angka");
  assert.equal(await verify("colortiles", { size: "constructor", taps: [0], ms: 1000 }, stuckSeed, 1e9), null, "ukuran asing");
  assert.equal(await verify("colortiles", { size: "besar", taps: [], ms: 1000 }, stuckSeed, 1e9), null, "tanpa klik");
  assert.equal(await verify("colortiles", { size: "besar", taps: Array.from({ length: 401 }, () => 0), ms: 1000 }, stuckSeed, 1e9), null, "klik kebanyakan");
  assert.equal(await verify("colortiles", { size: "besar", taps: "x", ms: 1000 }, stuckSeed, 1e9), null, "bukan larik");
  assert.equal(await verify("colortiles", null, stuckSeed, 1e9), null, "data null");
  // Klik pada petak berwarna diabaikan klien, jadi tidak pernah ada di rekaman.
  const initial = generate(SIZES[0]!.w, SIZES[0]!.h, rng(stuckSeed));
  const colored = initial.cells.findIndex((c) => c !== -1);
  assert.ok(colored >= 0);
  const withIgnored = ctBot(stuckSeed, "besar");
  const ignoredTaps = [colored, ...withIgnored.taps];
  assert.ok(ignoredTaps.length > 1);
  assert.equal(
    await verify("colortiles", { size: "besar", taps: ignoredTaps, ms: withIgnored.taps.length * 100 + 500 }, stuckSeed, 1e9),
    null,
    "klik petak berwarna bukan rekaman sah",
  );
  // Klik setelah papan bersih tidak mungkin terjadi.
  const afterClear = [...cleared.taps, cleared.taps[0]!];
  assert.equal(await verify("colortiles", { size: "ringkas", taps: afterClear, ms }, clearSeed, 1e9), null, "klik setelah papan bersih");
}

void (async () => {
  await testBlockBlast();
  await testColorTiles();
  console.log("test-runs-blocks: semua lolos");
})();

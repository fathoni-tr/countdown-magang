// Papan peringkat terverifikasi grup G5: sudoku, minesweeper, puzzle15, memory, solitaire, ishihara.
// Tiap game: bot memainkan ronde jujur lewat logika yang sama dengan komponen, verify() harus
// mengembalikan skor yang diharapkan, dan kiriman curang (data palsu, terlalu cepat, rusak, seed
// lain) harus ditolak.
// Jalankan: npx tsx tests/test-runs-g5.ts
import assert from "node:assert/strict";
import { GAMES, isLevel } from "../lib/leaderboard";
import { VERIFIERS } from "../lib/runs/registry";
import type { RunCtx, RunResult } from "../lib/runs/types";
import { rng } from "../lib/rng";
import { LEVELS as SUDOKU_LEVELS, MAX_HINTS, seededPuzzle } from "../lib/sudoku";
import {
  LEVELS as MS_LEVELS,
  applyFeedback,
  chordMask,
  generate,
  msEmpty,
  msFlag,
  sealedMove,
  type Level,
  type MineCell,
  type SealedFeedback as MsFeedback,
} from "../lib/minesweeper";
import { SIZES as P15_SIZES, isSolved as p15Solved, shuffle as p15Shuffle, slideAt, type Board } from "../lib/puzzle15";
import { SIZES as MEM_SIZES, deal as memDeal, hiddenDeal, isWon as memWon, revealTap, type MemFeedback, type MemState } from "../lib/memory";
import {
  allFaceUp,
  autoFinish,
  deal as solDeal,
  decodeMove,
  drawStock,
  encodeMove as solEncode,
  foundationPile,
  getRun,
  isWon as solWon,
  moveCard,
  type Dst,
  type Game,
  type Loc,
} from "../lib/solitaire";
import { NONE, assess, decodeDots, makeTest, type SealedFeedback as IshiFeedback } from "../lib/ishihara";

const HOUR = 3600_000;
const ctx = (seed: number, ageMs = HOUR): RunCtx => ({ seed, issuedAt: 0, now: ageMs, ageMs });
const seeds = [1, 42, 0x9e3779b9, 0xffffffff, 2026, 123456789];

type V = NonNullable<(typeof VERIFIERS)[string]>;
const V = (g: string): V => {
  const v = VERIFIERS[g];
  assert.ok(v, `${g}: verifier ada`);
  return v;
};
const run = (g: string, data: unknown, c: RunCtx) => V(g).verify(data, c) as RunResult | null;
type Step<F> = { feedback: F; done: boolean } | null;
/** Langkah ronde tersegel langsung ke verifier (tanpa route); semua game di sini sinkron. */
const step = <F>(g: string, seed: number, opt: string, moves: readonly unknown[], move: unknown) =>
  V(g).sealed!.step(seed, opt, moves, move) as Step<F>;

/** Hasil verifier harus lolos pemeriksaan route (/api/run). */
function routeOk(g: string, r: RunResult | null) {
  assert.ok(r, `${g}: ronde jujur diterima`);
  const spec = GAMES[g]!;
  assert.ok(Number.isInteger(r.score) && r.score >= 0 && r.score <= spec.max, `${g}: skor dalam batas`);
  if (r.best !== undefined) assert.ok(spec.best && Number.isInteger(r.best) && r.best >= 0 && r.best <= spec.best.max, `${g}: best dalam batas`);
  assert.equal(spec.levels ? isLevel(g, r.level) : r.level === undefined, true, `${g}: level sah`);
}

/** Data yang rusak secara umum: semua harus ditolak tanpa melempar. */
function junk(g: string, seed: number) {
  for (const d of [null, undefined, 0, "x", [], [1, 2], { __proto__: null }, { constructor: 1 }, { level: "constructor" }, { level: "__proto__" }])
    assert.equal(run(g, d, ctx(seed)), null, `${g}: data rusak ${JSON.stringify(d)}`);
}

/* ================================================================ sudoku */
{
  const g = "sudoku";
  for (const level of SUDOKU_LEVELS) {
    for (const seed of seeds.slice(0, 3)) {
      const { puzzle, solution } = seededPuzzle(level, seed);
      // Bot: isi semua sel kosong dengan kunci (seperti pemain yang selesai).
      const board = puzzle.map((v, i) => v || solution[i]!);
      const r = run(g, { level, board }, ctx(seed, 95_400));
      routeOk(g, r);
      assert.deepEqual(r, { score: 1, level, best: 95 });

      const holes = puzzle.filter((v) => !v).length;
      const minMs = (holes - MAX_HINTS) * 400;
      assert.equal(run(g, { level, board }, ctx(seed, minMs - 1)), null, "sudoku: terlalu cepat");
      assert.ok(run(g, { level, board }, ctx(seed, minMs)), "sudoku: tepat di batas");
      assert.equal(run(g, { level, board: puzzle }, ctx(seed)), null, "sudoku: belum terisi");
      const wrong = [...board];
      const empty = puzzle.indexOf(0);
      wrong[empty] = (wrong[empty]! % 9) + 1;
      assert.equal(run(g, { level, board: wrong }, ctx(seed)), null, "sudoku: satu sel salah");
      assert.equal(run(g, { level, board: board.map(String) }, ctx(seed)), null, "sudoku: bukan angka");
      assert.equal(run(g, { level, board: board.slice(1) }, ctx(seed)), null, "sudoku: panjang salah");
      assert.equal(run(g, { level, board: [...board, 1] }, ctx(seed)), null, "sudoku: panjang salah");
      assert.equal(run(g, { level, board }, ctx(seed + 1)), null, "sudoku: seed lain");
    }
  }
  // Soal tingkat lain dengan seed yang sama tidak bisa diklaim sebagai "sulit".
  const easy = seededPuzzle("mudah", 7).solution;
  assert.equal(run(g, { level: "sulit", board: easy }, ctx(7)), null, "sudoku: tingkat ditukar");
  assert.equal(run(g, { level: "ahli", board: easy }, ctx(7)), null, "sudoku: tingkat asing");
  junk(g, 7);
  // CPU: membuat ulang soal sulit harus jauh di bawah 200 ms.
  let worst = 0;
  for (let s = 0; s < 150; s++) {
    const t = performance.now();
    seededPuzzle("sulit", (s * 2654435761) >>> 0);
    worst = Math.max(worst, performance.now() - t);
  }
  assert.ok(worst < 120, `sudoku: membuat soal sulit ${worst.toFixed(1)} ms`);
  console.log(`  ok  sudoku (soal sulit terlama ${worst.toFixed(1)} ms)`);
}

/* ================================================================ minesweeper */

/**
 * Bot ronde tersegel: klik pertama di tengah, lalu gali sel aman satu per satu, sesekali chord dengan
 * bendera (mask) di angka. Papan klien HANYA diisi dari umpan balik server (applyFeedback); bot boleh
 * "tahu" ranjau dari generate() hanya untuk memilih aksi (seperti pemain yang pandai).
 */
function playMines(lv: Level, seed: number, opts: { lose?: boolean } = {}) {
  const r0 = Math.floor(lv.h / 2), c0 = Math.floor(lv.w / 2);
  const truth = generate(lv, r0, c0, rng(seed));
  const moves: number[] = [];
  let g: MineCell[][] = msEmpty({ ...lv });
  let dead = false, won = false, chords = 0, worst = 0;
  const send = (mv: number) => {
    const t = performance.now();
    const res = step<MsFeedback>("minesweeper", seed, lv.id, moves, mv);
    worst = Math.max(worst, performance.now() - t);
    assert.ok(res, "minesweeper: aksi jujur diterima");
    if (!res.done) assert.ok(res.feedback.m === undefined && res.feedback.x === undefined, "minesweeper: ranjau tidak bocor sebelum selesai");
    moves.push(mv);
    const a = applyFeedback(g, res.feedback);
    g = a.grid;
    dead = a.dead;
    won = a.won;
    assert.equal(res.done, dead || won);
  };
  send(sealedMove(lv, r0, c0));
  for (let k = 1; !dead && !won; k++) {
    if (k % 3 === 0) {
      let acted = false;
      outer: for (let r = 0; r < lv.h; r++)
        for (let c = 0; c < lv.w; c++) {
          const x = g[r]![c]!;
          if (!x.revealed || !x.adjacent) continue;
          let closedSafe = 0;
          const mines: [number, number][] = [];
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const y = g[r + dr]?.[c + dc];
              if (!y || y.revealed) continue;
              if (truth[r + dr]![c + dc]!.mine) mines.push([r + dr, c + dc]);
              else if (!y.flagged) closedSafe++;
            }
          if (!closedSafe) continue;
          for (const [a, b] of mines) if (!g[a]![b]!.flagged) g = msFlag(g, a, b);
          const mask = chordMask(g, r, c);
          assert.notEqual(mask, null);
          send(sealedMove(lv, r, c, mask!));
          chords++;
          acted = true;
          break outer;
        }
      if (acted) continue;
    }
    if (opts.lose && k === 4) {
      const i = truth.flat().findIndex((x, j) => x.mine && !g[Math.floor(j / lv.w)]![j % lv.w]!.flagged);
      send(sealedMove(lv, Math.floor(i / lv.w), i % lv.w));
      continue;
    }
    const i = truth.flat().findIndex((x, j) => !x.mine && !g[Math.floor(j / lv.w)]![j % lv.w]!.revealed);
    send(sealedMove(lv, Math.floor(i / lv.w), i % lv.w));
  }
  return { moves, won, chords, worst, grid: g };
}

{
  const g = "minesweeper";
  const sp = V(g).sealed!;
  assert.ok(sp.minStepMs >= 80 && sp.minStepMs <= 150, "minesweeper: jeda langkah server");
  assert.equal(sp.opt!("sulit"), "sulit");
  assert.equal(sp.opt!("ahli"), null, "minesweeper: tingkat asing ditolak");
  assert.equal(sp.opt!(""), null);
  let maxMoves = 0, worst = 0, chords = 0;
  for (const lv of MS_LEVELS) {
    for (const seed of seeds) {
      const p = playMines(lv, seed);
      assert.ok(p.won, "bot minesweeper menang");
      // Papan klien (dari umpan balik saja) = papan server: semua sel aman terbuka, ranjau ditandai di akhir.
      assert.ok(p.grid.flat().every((x) => x.mine !== x.revealed), "minesweeper: papan klien sama dengan server");
      maxMoves = Math.max(maxMoves, p.moves.length);
      worst = Math.max(worst, p.worst);
      chords += p.chords;
      const r = run(g, { opt: lv.id, moves: p.moves }, ctx(seed, 61_900));
      routeOk(g, r);
      assert.deepEqual(r, { score: 1, level: lv.id, best: 61 });

      const d = { opt: lv.id, moves: p.moves };
      assert.equal(step(g, seed, lv.id, p.moves, p.moves[0]), null, "minesweeper: langkah setelah menang");
      assert.equal(run(g, d, ctx(seed ^ 1)), null, "minesweeper: seed lain");
      assert.equal(run(g, { ...d, moves: p.moves.slice(0, -1) }, ctx(seed)), null, "minesweeper: belum selesai");
      assert.equal(run(g, { ...d, moves: [...p.moves, p.moves[0]] }, ctx(seed)), null, "minesweeper: aksi setelah menang");
      assert.equal(run(g, { ...d, moves: [p.moves[0]! + 1, ...p.moves.slice(1)] }, ctx(seed)), null, "minesweeper: chord duluan");
      assert.equal(step(g, seed, lv.id, [], p.moves[0]! + 1), null, "minesweeper: langkah pertama bukan gali");
      assert.equal(step(g, seed, lv.id, p.moves.slice(0, 1), p.moves[0]), null, "minesweeper: gali sel terbuka tanpa bendera = tanpa efek");
      assert.equal(run(g, { ...d, moves: [...p.moves.slice(0, 1), p.moves[0], ...p.moves.slice(1)] }, ctx(seed)), null, "minesweeper: aksi tanpa efek");
      assert.equal(run(g, { ...d, moves: p.moves.map((m, i) => (i === 3 ? m + 0.5 : m)) }, ctx(seed)), null, "minesweeper: bukan bulat");
      assert.equal(run(g, { ...d, moves: p.moves.map((m, i) => (i === 3 ? String(m) : m)) }, ctx(seed)), null, "minesweeper: bukan angka");
      assert.equal(run(g, { ...d, moves: [lv.w * lv.h * 256, ...p.moves] }, ctx(seed)), null, "minesweeper: sel di luar papan");
      assert.equal(step(g, seed, lv.id, [], -256), null, "minesweeper: negatif");
      assert.equal(run(g, { ...d, moves: Array(lv.w * lv.h + 1).fill(0) }, ctx(seed)), null, "minesweeper: kepanjangan");
      const other = MS_LEVELS.find((l) => l.id !== lv.id)!;
      assert.equal(run(g, { opt: other.id, moves: p.moves }, ctx(seed)), null, "minesweeper: tingkat ditukar");
      assert.equal(step(g, seed, "ahli", [], p.moves[0]), null, "minesweeper: opt asing di langkah");
      // Ronde kalah: server mengirim semua ranjau + sel yang terinjak, ronde selesai, tidak dihitung.
      const lost = playMines(lv, seed, { lose: true });
      assert.equal(lost.won, false);
      assert.equal(run(g, { opt: lv.id, moves: lost.moves }, ctx(seed)), null, "minesweeper: kalah");
      assert.equal(lost.grid.flat().filter((x) => x.mine).length, lv.mines, "minesweeper: semua ranjau dikirim saat kalah");
    }
  }
  assert.ok(chords > 0, "minesweeper: chord teruji");
  junk(g, 3);
  assert.equal(run(g, { opt: "constructor", moves: [0] }, ctx(3)), null);
  // CPU: satu langkah = putar ulang semua aksi sebelumnya; kasus terburuk = gali satu per satu papan sulit.
  {
    const lv = MS_LEVELS[2]!;
    const truth = generate(lv, 0, 0, rng(5));
    const order = truth.flat().map((x, i) => (x.mine ? -1 : i)).filter((i) => i >= 0);
    const moves: number[] = [];
    for (const i of order) {
      const t = performance.now();
      const res = step<MsFeedback>(g, 5, "sulit", moves, i * 256);
      worst = Math.max(worst, performance.now() - t);
      if (res) moves.push(i * 256); // sel yang sudah terbuka lewat flood fill ditolak (tanpa efek)
    }
    const t = performance.now();
    assert.ok(run(g, { opt: "sulit", moves }, ctx(5)), "minesweeper: gali satu per satu menang");
    worst = Math.max(worst, performance.now() - t);
  }
  assert.ok(worst < 100, `minesweeper: langkah/replay ${worst.toFixed(1)} ms`);
  assert.ok(maxMoves <= sp.maxMoves);
  console.log(`  ok  minesweeper (aksi terbanyak ${maxMoves}, langkah terlama ${worst.toFixed(1)} ms)`);
}

/* ================================================================ puzzle15 */

/** Weighted A* (Manhattan x3): bukan langkah optimal, tapi cepat dan pasti selesai. Hasil: index ubin yang digeser. */
function solve15(start: Board, n: number): number[] {
  const goalPos = (v: number) => v - 1;
  const h = (b: Board) => {
    let s = 0;
    for (let i = 0; i < b.length; i++) {
      const v = b[i]!;
      if (!v) continue;
      const gp = goalPos(v);
      s += Math.abs(Math.floor(i / n) - Math.floor(gp / n)) + Math.abs((i % n) - (gp % n));
    }
    return s;
  };
  type Node = { b: Board; g: number; f: number; prev: Node | null; tap: number };
  const heap: Node[] = [];
  const push = (x: Node) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p]!.f <= heap[i]!.f) break;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const pop = (): Node => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]!.f < heap[m]!.f) m = l;
        if (r < heap.length && heap[r]!.f < heap[m]!.f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  const seen = new Set<string>([start.join(",")]);
  push({ b: start, g: 0, f: 3 * h(start), prev: null, tap: -1 });
  while (heap.length) {
    const cur = pop();
    if (p15Solved(cur.b)) {
      const taps: number[] = [];
      for (let x: Node | null = cur; x && x.tap >= 0; x = x.prev) taps.push(x.tap);
      return taps.reverse();
    }
    const hole = cur.b.indexOf(0);
    for (const d of [-n, n, -1, 1]) {
      const t = hole + d;
      if (t < 0 || t >= n * n || (Math.abs(d) === 1 && Math.floor(t / n) !== Math.floor(hole / n))) continue;
      const nb = slideAt(cur.b, n, t)!.board;
      const k = nb.join(",");
      if (seen.has(k)) continue;
      seen.add(k);
      push({ b: nb, g: cur.g + 1, f: cur.g + 1 + 3 * h(nb), prev: cur, tap: t });
    }
  }
  throw new Error("tidak terpecahkan");
}

{
  const g = "puzzle15";
  const old = solve15(p15Shuffle(4, rng(1)), 4);
  assert.deepEqual(run(g, { taps: old }, ctx(1)), { score: 1, best: old.length, level: "4x4" }, "puzzle15: klien lama tanpa size = 4x4");
  assert.equal(run(g, { size: 3, taps: old }, ctx(1)), null, "puzzle15: ukuran ditukar");
  for (const size of [2, 6, "4", null]) assert.equal(run(g, { size, taps: old }, ctx(1)), null, "puzzle15: ukuran asing");
  for (const P15 of P15_SIZES) for (const seed of P15 === 5 ? seeds.slice(0, 1) : seeds) {
    const run = (id: string, data: { taps: unknown }, c: RunCtx) => V(id).verify({ size: P15, ...data }, c) as RunResult | null;
    const taps = solve15(p15Shuffle(P15, rng(seed)), P15);
    const r = run(g, { taps }, ctx(seed));
    routeOk(g, r);
    assert.deepEqual(r, { score: 1, best: taps.length, level: `${P15}x${P15}` }, "puzzle15: best = ubin berpindah");
    assert.equal(run(g, { taps }, ctx(seed, taps.length * 60 - 1001)), null, "puzzle15: terlalu cepat");
    assert.ok(run(g, { taps }, ctx(seed, taps.length * 60 - 1000)), "puzzle15: tepat di batas");
    assert.equal(run(g, { taps }, ctx(seed + 7)), null, "puzzle15: seed lain");
    assert.equal(run(g, { taps: taps.slice(0, -1) }, ctx(seed)), null, "puzzle15: belum urut");
    assert.equal(run(g, { taps: [...taps, taps[taps.length - 1]] }, ctx(seed)), null, "puzzle15: ketukan setelah menang");
    assert.equal(run(g, { taps: [...taps.slice(0, 2), 99, ...taps.slice(2)] }, ctx(seed)), null, "puzzle15: index di luar papan");
    assert.equal(run(g, { taps: taps.map((t, i) => (i === 1 ? t + 0.5 : t)) }, ctx(seed)), null, "puzzle15: bukan bulat");
    assert.equal(run(g, { taps: [] }, ctx(seed)), null, "puzzle15: kosong");
  }
  // Geser banyak ubin sekali ketuk: dihitung sesuai ubin yang berpindah.
  {
    const P15 = 4;
    const seed = 77;
    const b = p15Shuffle(P15, rng(seed));
    const hole = b.indexOf(0);
    const far = Math.floor(hole / P15) * P15 + (hole % P15 < 2 ? P15 - 1 : 0);
    const first = slideAt(b, P15, far)!;
    assert.ok(first.moved >= 2);
    const rest = solve15(first.board, P15);
    assert.deepEqual(run(g, { taps: [far, ...rest] }, ctx(seed)), { score: 1, best: first.moved + rest.length, level: "4x4" });
  }
  assert.equal(run(g, { taps: Array(5001).fill(0) }, ctx(1)), null, "puzzle15: kepanjangan");
  junk(g, 1);
  console.log("  ok  puzzle15");
}

/* ================================================================ memory */

{
  const g = "memory";
  const sp = V(g).sealed!;
  assert.ok(sp.minStepMs >= 200 && sp.minStepMs <= 300, "memory: jeda langkah server");
  for (const MEM of MEM_SIZES) for (const seed of seeds) {
    const N = MEM.cols * MEM.rows;
    const run = (id: string, data: object, c: RunCtx) => V(id).verify({ opt: MEM.id, ...data }, c) as RunResult | null;
    // Bot "manusia" ronde tersegel: hanya tahu gambar kartu yang sudah dibuka server. Pasangan yang sudah
    // diketahui dibuka duluan, selain itu buka dua kartu baru (sering salah).
    let st: MemState = hiddenDeal(MEM);
    const taps: number[] = [];
    const tap = (i: number) => {
      const res = step<MemFeedback>(g, seed, MEM.id, taps, i);
      assert.ok(res, "memory: ketukan sah diterima");
      taps.push(i);
      st = revealTap(st, i, res.feedback.f);
      assert.equal(st.moves, res.feedback.n, "memory: langkah klien = server");
      if (res.feedback.m !== undefined) assert.equal(res.feedback.m === 1, st.cards[i]!.matched, "memory: hasil cocok sama");
      assert.equal(res.done, memWon(st));
    };
    const known = new Map<number, number>();
    const fresh = () => st.cards.findIndex((c, x) => !c.matched && !known.has(x));
    const pairOf = (i: number) => [...known].find(([x, f]) => x !== i && f === known.get(i) && !st.cards[x]!.matched)?.[0];
    while (!memWon(st)) {
      const ready = [...known.keys()].find((x) => !st.cards[x]!.matched && pairOf(x) !== undefined);
      if (ready !== undefined) {
        const j = pairOf(ready)!;
        tap(ready);
        tap(j);
        continue;
      }
      const i = fresh();
      tap(i);
      known.set(i, st.cards[i]!.face);
      const j = pairOf(i);
      if (j !== undefined) {
        tap(j);
        continue;
      }
      const k = fresh();
      // Kartu yang sedang terbuka / sudah cocok: server menolak (tidak mengubah papan, tidak dicatat).
      assert.equal(step(g, seed, MEM.id, taps, i), null, "memory: kartu terbuka ditolak");
      tap(k);
      known.set(k, st.cards[k]!.face);
    }
    // Gambar dari server = pembagian seed (sumber kebenaran tetap server).
    assert.deepEqual(st.cards.map((c) => c.face), memDeal(MEM, rng(seed)).cards.map((c) => c.face));
    const c = ctx(seed);
    const r = run(g, { moves: taps }, { ...c, firstAt: c.issuedAt + 5000, lastAt: c.issuedAt + 47_900 });
    routeOk(g, r);
    assert.deepEqual(r, { score: 1, best: 42, level: `${MEM.id}-waktu` }, "memory: best = detik ketukan pertama sampai terakhir");
    assert.ok(st.moves >= N / 2 && st.moves <= N * 1.25);
    assert.equal(step(g, seed, MEM.id, taps, 0), null, "memory: ketukan setelah menang");
    assert.equal(run(g, { moves: taps }, ctx(seed, taps.length * 250 - 1001)), null, "memory: terlalu cepat");
    assert.equal(run(g, { moves: taps }, ctx(seed ^ 0xff)), null, "memory: seed lain");
    assert.equal(run(g, { moves: taps.slice(0, -1) }, ctx(seed)), null, "memory: belum selesai");
    assert.equal(run(g, { moves: [...taps, 0] }, ctx(seed)), null, "memory: ketukan setelah menang");
    assert.equal(run(g, { moves: [taps[0], taps[0], ...taps.slice(1)] }, ctx(seed)), null, "memory: ketukan tanpa efek");
    assert.equal(run(g, { moves: taps.map((t, i) => (i === 2 ? N : t)) }, ctx(seed)), null, "memory: index di luar papan");
    assert.equal(run(g, { moves: taps.map((t, i) => (i === 2 ? -1 : t)) }, ctx(seed)), null, "memory: index negatif");
    assert.equal(step(g, seed, MEM.id, [], N), null, "memory: langkah di luar papan");
    assert.equal(step(g, seed, MEM.id, [], "3"), null, "memory: langkah bukan angka");
    // Rekaman format lama ({ taps }) tidak lagi dibaca.
    assert.equal(run(g, { taps }, ctx(seed)), null, "memory: format lama ditolak");
    for (const opt of ["9x9", undefined, MEM_SIZES.find((s) => s !== MEM)!.id]) assert.equal(run(g, { opt, moves: taps }, ctx(seed)), null, "memory: ukuran ditukar");
  }
  assert.equal(run(g, { opt: "4x4", moves: Array(601).fill(0) }, ctx(1)), null, "memory: kepanjangan");
  junk(g, 1);
  console.log("  ok  memory");
}

/* ================================================================ solitaire */

type SolMove = { from: Loc; to: Dst } | { draw: true };
const stateKey = (s: Game): string =>
  [
    s.stock.map((c) => c.id).join("."),
    s.waste.map((c) => c.id).join("."),
    s.foundations.map((p) => p.length).join("|"),
    s.tableau.map((p) => p.map((c) => (c.up ? "u" : "d") + c.id).join(".")).join("|"),
  ].join("/");

/** Pencarian berprioritas yang sama dengan tests/test-solitaire.ts (memo + batas simpul). */
function solveSol(seed: number, draw: 1 | 3, cap: number): SolMove[] | null {
  const seen = new Set<string>();
  const path: SolMove[] = [];
  let nodes = 0;
  const legal = (s: Game): SolMove[] => {
    const out: SolMove[] = [];
    const consider = (from: Loc) => {
      const r = getRun(s, from);
      if (!r) return;
      if (r.length === 1) out.push({ from, to: { zone: "foundation", pile: foundationPile(r[0]!) } });
      for (let i = 0; i < 7; i++) out.push({ from, to: { zone: "tableau", pile: i } });
    };
    consider({ zone: "waste" });
    for (let i = 0; i < 7; i++) for (let j = 0; j < s.tableau[i]!.length; j++) if (s.tableau[i]![j]!.up) consider({ zone: "tableau", pile: i, index: j });
    if (s.stock.length || s.waste.length) out.push({ draw: true });
    const prio = (m: SolMove) =>
      "draw" in m ? 6 : m.to.zone === "foundation" ? 0 : m.from.zone === "waste" ? 1 : m.from.zone === "tableau" && m.from.index > 0 && !s.tableau[m.from.pile]![m.from.index - 1]!.up ? 2 : 3;
    return out.sort((a, b) => prio(a) - prio(b));
  };
  const dfs = (s: Game): boolean => {
    if (solWon(s)) return true;
    if (++nodes > cap) return false;
    const k = stateKey(s);
    if (seen.has(k)) return false;
    seen.add(k);
    for (const m of legal(s)) {
      const next = "draw" in m ? drawStock(s) : moveCard(s, m.from, m.to);
      if (!next || next === s) continue;
      path.push(m);
      if (dfs(next)) return true;
      path.pop();
    }
    return false;
  };
  return dfs(solDeal(seed, draw)) ? path : null;
}

{
  const g = "solitaire";
  // Encode/decode bolak-balik untuk semua lokasi yang mungkin.
  const froms: Loc[] = [{ zone: "waste" }, ...[0, 1, 2, 3].map((pile) => ({ zone: "foundation" as const, pile }))];
  for (let p = 0; p < 7; p++) for (let i = 0; i < 20; i++) froms.push({ zone: "tableau", pile: p, index: i });
  const tos: Dst[] = [...[0, 1, 2, 3].map((pile) => ({ zone: "foundation" as const, pile })), ...[0, 1, 2, 3, 4, 5, 6].map((pile) => ({ zone: "tableau" as const, pile }))];
  const codes = new Set<number>();
  for (const from of froms)
    for (const to of tos) {
      const c = solEncode(from, to);
      assert.ok(c > 0 && !codes.has(c));
      codes.add(c);
      assert.deepEqual(decodeMove(c), { from, to });
    }
  assert.equal(decodeMove(0), null);
  assert.equal(decodeMove(1.5), null);
  assert.equal(decodeMove(Math.max(...codes) + 1), null);

  // Ronde tersegel: data = { opt: "1"|"3", moves } dari token (bukan dari klien).
  const sub = (draw: number, moves: unknown[]) => ({ opt: String(draw), moves });

  let solved = 0;
  for (let k = 1; solved < 4 && k < 200; k++) {
    const seed = (k * 2654435761) >>> 0;
    const draw: 1 | 3 = solved % 2 ? 3 : 1;
    const path = solveSol(seed, draw, 20_000);
    if (!path) continue;
    solved++;
    const log = path.map((m) => ("draw" in m ? 0 : solEncode(m.from, m.to)));
    const cardMoves = log.filter((m) => m !== 0).length;
    const r = run(g, sub(draw, log), ctx(seed, 183_700));
    routeOk(g, r);
    assert.deepEqual(r, { score: 1, best: 183, level: String(draw) });

    // Selesai-otomatis (AUTO): hanya sah setelah semua kartu tableau terbuka dan sisanya pasti tuntas.
    // Jalur komponen: log berhenti begitu syaratnya terpenuhi, lalu kirim AUTO.
    let st = solDeal(seed, draw);
    let cut = -1;
    for (let i = 0; i < path.length; i++) {
      if (allFaceUp(st) && solWon(autoFinish(st))) {
        cut = i;
        break;
      }
      const m = path[i]!;
      st = "draw" in m ? drawStock(st) : moveCard(st, m.from, m.to)!;
    }
    assert.ok(cut > 0 && cut < log.length, "solitaire: selesai-otomatis terpicu sebelum akhir");
    assert.deepEqual(run(g, sub(draw, [...log.slice(0, cut), -2]), ctx(seed)), { score: 1, best: 3600, level: String(draw) }, "solitaire: selesai-otomatis");
    // Satu langkah sebelum syaratnya terpenuhi: AUTO ditolak.
    assert.equal(run(g, sub(draw, [...log.slice(0, cut - 1), -2]), ctx(seed)), null, "solitaire: selesai-otomatis belum berlaku");

    assert.equal(run(g, sub(draw, log), ctx(seed, cardMoves * 150 - 1001)), null, "solitaire: terlalu cepat");
    assert.equal(run(g, sub(draw === 1 ? 3 : 1, log), ctx(seed)), null, "solitaire: aturan ambil ditukar");
    assert.equal(run(g, sub(draw, log), ctx(seed + 1)), null, "solitaire: seed lain");
    assert.equal(run(g, sub(draw, log.slice(0, 20)), ctx(seed)), null, "solitaire: belum menang");
    assert.equal(run(g, sub(draw, [...log, 0]), ctx(seed)), null, "solitaire: langkah setelah menang");
    assert.equal(run(g, sub(draw, [solEncode({ zone: "foundation", pile: 0 }, { zone: "tableau", pile: 0 }), ...log]), ctx(seed)), null, "solitaire: langkah ilegal");
    assert.equal(run(g, sub(draw, log.map((m, i) => (i === 5 ? -1 : m))), ctx(seed)), null, "solitaire: undo di luar pemutar ulang");
    assert.equal(run(g, sub(draw, log.map((m, i) => (i === 5 ? 99999 : m))), ctx(seed)), null, "solitaire: kode di luar rentang");
    assert.equal(run(g, sub(draw, log.map((m, i) => (i === 5 ? `${m}` : m))), ctx(seed)), null, "solitaire: bukan angka");
    assert.equal(run(g, { opt: "2", moves: log }, ctx(seed)), null, "solitaire: draw asing");
    assert.equal(run(g, { moves: log }, ctx(seed)), null, "solitaire: tanpa opt");
    // Tiket tersegel tidak membocorkan kartu tertutup.
    const view = V(g).sealed!.view!(seed, String(draw)) as { t: number[][]; s: number[] };
    assert.ok(view.t.flat().filter((n) => n >= 52).length > 0, "solitaire: view berisi pegangan");
    assert.ok(!JSON.stringify(view).includes("solution"), "solitaire: view tanpa jawaban");
  }
  assert.equal(solved, 4, "cukup deal yang terpecahkan");
  assert.equal(run(g, sub(1, Array(2001).fill(0)), ctx(1)), null, "solitaire: kepanjangan");
  {
    // CPU: 2000 langkah (batas token) tetap murah.
    const t = performance.now();
    run(g, sub(1, Array(2000).fill(0)), ctx(1));
    const ms = performance.now() - t;
    assert.ok(ms < 300, `solitaire: replay ${ms.toFixed(1)} ms`);
  }
  junk(g, 1);
  console.log("  ok  solitaire");
}

/* ================================================================ ishihara */
{
  const g = "ishihara";
  const sp = V(g).sealed!;
  assert.ok(sp.minStepMs >= 800, "ishihara: jeda langkah server");
  for (const seed of seeds.slice(0, 3)) {
    const plates = makeTest(seed);
    const right = plates.map((p) => (p.kind.startsWith("hidden") ? NONE : p.digit));
    // Tiket: titik pelat pertama saja (tanpa angka / jenis).
    const view = sp.view!(seed, "") as { p: string; n: number };
    assert.equal(view.n, 12);
    assert.ok(decodeDots(view.p).length > 500, "ishihara: pelat pertama ada");
    assert.ok(!/digit|kind|figure/.test(JSON.stringify(view)), "ishihara: view tanpa jawaban");
    // Jawaban satu per satu: umpan balik = pelat berikutnya; jenis + angka baru dikirim di akhir.
    const moves: string[] = [];
    let last: IshiFeedback | null = null;
    for (const a of right) {
      const res = step<IshiFeedback>(g, seed, "", moves, a);
      assert.ok(res);
      moves.push(a);
      assert.equal(res.done, moves.length === 12);
      if (!res.done) assert.ok(res.feedback.p && !res.feedback.r, "ishihara: hanya pelat berikutnya");
      last = res.feedback;
    }
    assert.deepEqual(last!.r, plates.map((p) => [p.kind, p.digit]), "ishihara: hasil akhir dari server");
    assert.equal(step(g, seed, "", moves, "1"), null, "ishihara: jawaban ke-13");
    assert.equal(step(g, seed, "", [], "0"), null, "ishihara: jawaban asing");
    assert.equal(step(g, seed, "", [], 5), null, "ishihara: bukan string");

    const r = run(g, { opt: "", moves: right }, ctx(seed, 30_000));
    routeOk(g, r);
    assert.deepEqual(r, { score: 12 });
    // Penderita deutan: salah di pelat deutan, melihat angka di pelat tersembunyi deutan.
    const deutan = plates.map((p, i) => (p.kind === "deutan" ? NONE : p.kind === "hidden-deutan" ? p.digit : right[i]!));
    assert.deepEqual(run(g, { moves: deutan }, ctx(seed)), { score: assess(plates, deutan).correct });
    assert.equal(assess(plates, deutan).correct, 7);
    assert.equal(run(g, { moves: right }, ctx(seed, 12 * 800 - 1)), null, "ishihara: terlalu cepat");
    assert.equal(run(g, { moves: right.slice(1) }, ctx(seed)), null, "ishihara: kurang jawaban");
    assert.equal(run(g, { moves: [...right, "1"] }, ctx(seed)), null, "ishihara: kelebihan jawaban");
    assert.equal(run(g, { moves: right.map((a, i) => (i === 3 ? "0" : a)) }, ctx(seed)), null, "ishihara: jawaban asing");
    assert.equal(run(g, { moves: right.map((a, i) => (i === 3 ? 5 : a)) }, ctx(seed)), null, "ishihara: bukan string");
    assert.equal(run(g, { answers: right }, ctx(seed)), null, "ishihara: format lama ditolak");
    // Seed lain: jawaban "benar" milik tes ini tidak lagi semuanya benar.
    assert.ok(run(g, { moves: right }, ctx(seed ^ 0x5555))!.score < 12, "ishihara: seed lain");
  }
  // makeTest deterministik dan bebas sort() acak: urutan jenis pelat tetap untuk seed tetap.
  assert.deepEqual(makeTest(2026), makeTest(2026));
  junk(g, 1);
  console.log("  ok  ishihara");
}

/* ================================================================ mode / plafon */
for (const g of ["sudoku", "minesweeper", "puzzle15", "memory", "solitaire", "ishihara"]) {
  const v = V(g);
  assert.equal(v.mode, "add", `${g}: mode add`);
  assert.ok(v.dailyCap && v.dailyCap <= 100, `${g}: plafon harian`);
}

console.log("test-runs-g5: semua lolos");

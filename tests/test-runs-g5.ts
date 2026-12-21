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
  encodeMove as msEncode,
  generate,
  msChord,
  msFlag,
  msReveal,
  msWon,
  type Level,
  type MineCell,
} from "../lib/minesweeper";
import { RANKED_SIZE as P15, isSolved as p15Solved, shuffle as p15Shuffle, slideAt, type Board } from "../lib/puzzle15";
import { RANKED_SIZE as MEM, closeOpen, deal as memDeal, flip, isWon as memWon, type MemState } from "../lib/memory";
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
import { NONE, assess, makeTest } from "../lib/ishihara";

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
      assert.deepEqual(r, level === "sulit" ? { score: 1, level, best: 95 } : { score: 1, level });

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
 * Bot jalur komponen: klik pertama di tengah, lalu gali sel aman satu per satu (sesekali lewat
 * chord), beri bendera ke sebagian ranjau (dan lepas lagi sekali). Hanya aksi yang mengubah papan
 * yang direkam, persis seperti dig()/flag() di Minesweeper.tsx.
 */
function playMines(lv: Level, seed: number, opts: { lose?: boolean } = {}) {
  const moves: number[] = [];
  const r0 = Math.floor(lv.h / 2), c0 = Math.floor(lv.w / 2);
  let grid: MineCell[][] = msReveal(generate(lv, r0, c0, rng(seed)), r0, c0).grid;
  moves.push(msEncode(lv, r0, c0, false));
  let dead = false;
  const dig = (r: number, c: number) => {
    const cell = grid[r]![c]!;
    if (cell.flagged) return;
    const res = cell.revealed ? msChord(grid, r, c) : msReveal(grid, r, c);
    if (res.grid === grid) return;
    moves.push(msEncode(lv, r, c, false));
    grid = res.grid;
    dead = res.dead;
  };
  const flag = (r: number, c: number) => {
    if (grid[r]![c]!.revealed) return dig(r, c);
    moves.push(msEncode(lv, r, c, true));
    grid = msFlag(grid, r, c);
  };
  let k = 0;
  while (!dead && !msWon(grid)) {
    k++;
    // Cari angka yang semua ranjau tetangganya bisa diberi bendera -> chord.
    let acted = false;
    if (k % 3 === 0) {
      outer: for (let r = 0; r < lv.h; r++)
        for (let c = 0; c < lv.w; c++) {
          const x = grid[r]![c]!;
          if (!x.revealed || !x.adjacent) continue;
          const nb: [number, number][] = [];
          let closedSafe = 0;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const y = grid[r + dr]?.[c + dc];
              if (!y || y.revealed) continue;
              if (y.mine) nb.push([r + dr, c + dc]);
              else if (!y.flagged) closedSafe++;
            }
          if (!closedSafe) continue;
          for (const [a, b] of nb) if (!grid[a]![b]!.flagged) flag(a, b);
          dig(r, c);
          acted = true;
          break outer;
        }
    }
    if (acted) continue;
    if (opts.lose && k === 4) {
      const mine = grid.flat().findIndex((x) => x.mine && !x.flagged);
      dig(Math.floor(mine / lv.w), mine % lv.w);
      continue;
    }
    if (k === 2) {
      // Bendera lalu dilepas lagi: dua aksi sah yang saling meniadakan.
      const m = grid.flat().findIndex((x) => x.mine);
      flag(Math.floor(m / lv.w), m % lv.w);
      flag(Math.floor(m / lv.w), m % lv.w);
    }
    const i = grid.flat().findIndex((x) => !x.mine && !x.revealed && !x.flagged);
    dig(Math.floor(i / lv.w), i % lv.w);
  }
  return { moves, won: !dead && msWon(grid) };
}

{
  const g = "minesweeper";
  let maxMoves = 0;
  let worst = 0;
  for (const lv of MS_LEVELS) {
    for (const seed of seeds) {
      const p = playMines(lv, seed);
      assert.ok(p.won, "bot minesweeper menang");
      maxMoves = Math.max(maxMoves, p.moves.length);
      const t = performance.now();
      const r = run(g, { level: lv.id, moves: p.moves }, ctx(seed, 61_900));
      worst = Math.max(worst, performance.now() - t);
      routeOk(g, r);
      assert.deepEqual(r, lv.id === "sulit" ? { score: 1, level: lv.id, best: 61 } : { score: 1, level: lv.id });

      const d = { level: lv.id, moves: p.moves };
      assert.equal(run(g, d, ctx(seed, p.moves.length * 80 - 1001)), null, "minesweeper: terlalu cepat");
      assert.equal(run(g, d, ctx(seed ^ 1)), null, "minesweeper: seed lain");
      assert.equal(run(g, { ...d, moves: p.moves.slice(0, -1) }, ctx(seed)), null, "minesweeper: belum selesai");
      assert.equal(run(g, { ...d, moves: [...p.moves, p.moves[0]] }, ctx(seed)), null, "minesweeper: aksi setelah menang");
      assert.equal(run(g, { ...d, moves: [p.moves[0]! + 1, ...p.moves.slice(1)] }, ctx(seed)), null, "minesweeper: bendera duluan");
      assert.equal(run(g, { ...d, moves: [...p.moves.slice(0, 1), p.moves[0], ...p.moves.slice(1)] }, ctx(seed)), null, "minesweeper: aksi tanpa efek");
      assert.equal(run(g, { ...d, moves: p.moves.map((m, i) => (i === 3 ? m + 0.5 : m)) }, ctx(seed)), null, "minesweeper: bukan bulat");
      assert.equal(run(g, { ...d, moves: p.moves.map((m, i) => (i === 3 ? String(m) : m)) }, ctx(seed)), null, "minesweeper: bukan angka");
      assert.equal(run(g, { ...d, moves: [lv.w * lv.h * 2, ...p.moves] }, ctx(seed)), null, "minesweeper: sel di luar papan");
      assert.equal(run(g, { ...d, moves: Array(3001).fill(0) }, ctx(seed)), null, "minesweeper: kepanjangan");
      const other = MS_LEVELS.find((l) => l.id !== lv.id)!;
      assert.equal(run(g, { level: other.id, moves: p.moves }, ctx(seed)), null, "minesweeper: tingkat ditukar");
      // Ronde kalah tidak dihitung.
      const lost = playMines(lv, seed, { lose: true });
      assert.equal(lost.won, false);
      assert.equal(run(g, { level: lv.id, moves: lost.moves }, ctx(seed)), null, "minesweeper: kalah");
    }
  }
  junk(g, 3);
  // CPU kasus terburuk kasar: gali satu per satu semua sel aman papan sulit.
  {
    const lv = MS_LEVELS[2]!;
    const grid = generate(lv, 0, 0, rng(5));
    const order = grid.flat().map((x, i) => (x.mine ? -1 : i)).filter((i) => i >= 0);
    const moves = order.map((i) => i * 2);
    const t = performance.now();
    run(g, { level: "sulit", moves }, ctx(5));
    worst = Math.max(worst, performance.now() - t);
  }
  assert.ok(worst < 100, `minesweeper: replay ${worst.toFixed(1)} ms`);
  console.log(`  ok  minesweeper (aksi terbanyak ${maxMoves}, replay terlama ${worst.toFixed(1)} ms)`);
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
  for (const seed of seeds) {
    const taps = solve15(p15Shuffle(P15, rng(seed)), P15);
    const r = run(g, { taps }, ctx(seed));
    routeOk(g, r);
    assert.deepEqual(r, { score: 1, best: taps.length }, "puzzle15: best = ubin berpindah");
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
    const seed = 77;
    const b = p15Shuffle(P15, rng(seed));
    const hole = b.indexOf(0);
    const far = Math.floor(hole / P15) * P15 + (hole % P15 < 2 ? P15 - 1 : 0);
    const first = slideAt(b, P15, far)!;
    assert.ok(first.moved >= 2);
    const rest = solve15(first.board, P15);
    assert.deepEqual(run(g, { taps: [far, ...rest] }, ctx(seed)), { score: 1, best: first.moved + rest.length });
  }
  assert.equal(run(g, { taps: Array(5001).fill(0) }, ctx(1)), null, "puzzle15: kepanjangan");
  junk(g, 1);
  console.log("  ok  puzzle15");
}

/* ================================================================ memory */

/** Jalur tap() di MemoryGame.tsx: tutup pasangan salah, abaikan ketukan tanpa efek, rekam sisanya. */
function memTap(st: MemState, i: number, taps: number[]): MemState {
  const base = closeOpen(st);
  const n = flip(base, i);
  if (n === base) return base;
  taps.push(i);
  return n;
}

{
  const g = "memory";
  for (const seed of seeds) {
    let st = memDeal(MEM, rng(seed));
    const taps: number[] = [];
    // Bot "manusia": ingat kartu yang sudah pernah terbuka; pasangan yang sudah diketahui dibuka
    // duluan, selain itu buka dua kartu baru (sering salah). Setelah salah, ketuk kartu yang sudah
    // cocok -- di komponen itu hanya menutup pasangan salah dan tidak direkam.
    const known = new Map<number, number>();
    const fresh = () => st.cards.findIndex((c, x) => !c.matched && !known.has(x));
    const pairOf = (i: number) => [...known].find(([x, f]) => x !== i && f === known.get(i) && !st.cards[x]!.matched)?.[0];
    while (!memWon(st)) {
      const ready = [...known.keys()].find((x) => !st.cards[x]!.matched && pairOf(x) !== undefined);
      if (ready !== undefined) {
        st = memTap(memTap(st, ready, taps), pairOf(ready)!, taps);
        continue;
      }
      const i = fresh();
      st = memTap(st, i, taps);
      known.set(i, st.cards[i]!.face);
      const j = pairOf(i);
      if (j !== undefined) {
        st = memTap(st, j, taps);
        continue;
      }
      const k = fresh();
      st = memTap(st, k, taps);
      known.set(k, st.cards[k]!.face);
      const done = st.cards.findIndex((c) => c.matched);
      if (done >= 0) st = memTap(st, done, taps);
    }
    assert.ok(memWon(st), "bot memory menang");
    const r = run(g, { taps }, ctx(seed));
    routeOk(g, r);
    assert.deepEqual(r, { score: 1, best: st.moves }, "memory: best = langkah");
    assert.ok(st.moves >= 8 && st.moves <= 20);
    assert.equal(run(g, { taps }, ctx(seed, taps.length * 150 - 1001)), null, "memory: terlalu cepat");
    assert.equal(run(g, { taps }, ctx(seed ^ 0xff)), null, "memory: seed lain");
    assert.equal(run(g, { taps: taps.slice(0, -1) }, ctx(seed)), null, "memory: belum selesai");
    assert.equal(run(g, { taps: [...taps, 0] }, ctx(seed)), null, "memory: ketukan setelah menang");
    assert.equal(run(g, { taps: [taps[0], taps[0], ...taps.slice(1)] }, ctx(seed)), null, "memory: ketukan tanpa efek");
    assert.equal(run(g, { taps: taps.map((t, i) => (i === 2 ? 16 : t)) }, ctx(seed)), null, "memory: index di luar papan");
    assert.equal(run(g, { taps: taps.map((t, i) => (i === 2 ? -1 : t)) }, ctx(seed)), null, "memory: index negatif");
  }
  assert.equal(run(g, { taps: Array(601).fill(0) }, ctx(1)), null, "memory: kepanjangan");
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

  let solved = 0;
  for (let k = 1; solved < 4 && k < 200; k++) {
    const seed = (k * 2654435761) >>> 0;
    const draw: 1 | 3 = solved % 2 ? 3 : 1;
    const path = solveSol(seed, draw, 20_000);
    if (!path) continue;
    solved++;
    const log = path.map((m) => ("draw" in m ? 0 : solEncode(m.from, m.to)));
    const cardMoves = log.filter((m) => m !== 0).length;
    const r = run(g, { draw, log }, ctx(seed, 183_700));
    routeOk(g, r);
    assert.deepEqual(r, { score: 1, best: 183 });

    // Selesai-otomatis (jalur komponen): log berhenti begitu semua kartu terbuka dan sisanya pasti tuntas.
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
    assert.deepEqual(run(g, { draw, log: log.slice(0, cut) }, ctx(seed)), { score: 1, best: 3600 }, "solitaire: selesai-otomatis");
    // Satu langkah sebelum syaratnya terpenuhi: belum boleh.
    assert.equal(run(g, { draw, log: log.slice(0, cut - 1) }, ctx(seed)), null, "solitaire: selesai-otomatis belum berlaku");

    assert.equal(run(g, { draw, log }, ctx(seed, cardMoves * 150 - 1001)), null, "solitaire: terlalu cepat");
    assert.equal(run(g, { draw: draw === 1 ? 3 : 1, log }, ctx(seed)), null, "solitaire: aturan ambil ditukar");
    assert.equal(run(g, { draw, log }, ctx(seed + 1)), null, "solitaire: seed lain");
    assert.equal(run(g, { draw, log: log.slice(0, 20) }, ctx(seed)), null, "solitaire: belum menang");
    assert.equal(run(g, { draw, log: [...log, 0] }, ctx(seed)), null, "solitaire: langkah setelah menang");
    assert.equal(run(g, { draw, log: [solEncode({ zone: "foundation", pile: 0 }, { zone: "tableau", pile: 0 }), ...log] }, ctx(seed)), null, "solitaire: langkah ilegal");
    assert.equal(run(g, { draw, log: log.map((m, i) => (i === 5 ? -1 : m)) }, ctx(seed)), null, "solitaire: kode negatif");
    assert.equal(run(g, { draw, log: log.map((m, i) => (i === 5 ? 99999 : m)) }, ctx(seed)), null, "solitaire: kode di luar rentang");
    assert.equal(run(g, { draw, log: log.map((m, i) => (i === 5 ? `${m}` : m)) }, ctx(seed)), null, "solitaire: bukan angka");
    assert.equal(run(g, { draw: 2, log }, ctx(seed)), null, "solitaire: draw asing");
  }
  assert.equal(solved, 4, "cukup deal yang terpecahkan");
  assert.equal(run(g, { draw: 1, log: Array(4001).fill(0) }, ctx(1)), null, "solitaire: kepanjangan");
  {
    // CPU: 4000 tarikan stock (batas log) tetap murah.
    const t = performance.now();
    run(g, { draw: 1, log: Array(4000).fill(0) }, ctx(1));
    const ms = performance.now() - t;
    assert.ok(ms < 100, `solitaire: replay ${ms.toFixed(1)} ms`);
  }
  junk(g, 1);
  console.log("  ok  solitaire");
}

/* ================================================================ ishihara */
{
  const g = "ishihara";
  for (const seed of seeds) {
    const plates = makeTest(seed);
    const right = plates.map((p) => (p.kind.startsWith("hidden") ? NONE : p.digit));
    const r = run(g, { answers: right }, ctx(seed, 30_000));
    routeOk(g, r);
    assert.deepEqual(r, { score: 12 });
    // Penderita deutan: salah di pelat deutan, melihat angka di pelat tersembunyi deutan.
    const deutan = plates.map((p, i) => (p.kind === "deutan" ? NONE : p.kind === "hidden-deutan" ? p.digit : right[i]!));
    assert.deepEqual(run(g, { answers: deutan }, ctx(seed)), { score: assess(plates, deutan).correct });
    assert.equal(assess(plates, deutan).correct, 7);
    assert.equal(run(g, { answers: right }, ctx(seed, 12 * 300 - 1)), null, "ishihara: terlalu cepat");
    assert.equal(run(g, { answers: right.slice(1) }, ctx(seed)), null, "ishihara: kurang jawaban");
    assert.equal(run(g, { answers: [...right, "1"] }, ctx(seed)), null, "ishihara: kelebihan jawaban");
    assert.equal(run(g, { answers: right.map((a, i) => (i === 3 ? "0" : a)) }, ctx(seed)), null, "ishihara: jawaban asing");
    assert.equal(run(g, { answers: right.map((a, i) => (i === 3 ? 5 : a)) }, ctx(seed)), null, "ishihara: bukan string");
    assert.equal(run(g, { answers: right.map((a, i) => (i === 3 ? "" : a)) }, ctx(seed)), null, "ishihara: kosong");
    // Seed lain: jawaban "benar" milik tes ini tidak lagi semuanya benar.
    assert.ok(run(g, { answers: right }, ctx(seed ^ 0x5555))!.score < 12, "ishihara: seed lain");
  }
  // makeTest deterministik dan bebas sort() acak: urutan jenis pelat tetap untuk seed tetap.
  assert.deepEqual(makeTest(2026), makeTest(2026));
  assert.deepEqual(
    makeTest(1).map((p) => p.kind[0]).join(""),
    makeTest(1).map((p) => p.kind[0]).join(""),
  );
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

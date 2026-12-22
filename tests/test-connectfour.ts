import assert from "node:assert/strict";
import {
  bestMove,
  canDrop,
  COLS,
  drop,
  emptyBoard,
  immediateWins,
  isFull,
  landingRow,
  ROWS,
  cpuRand,
  winCells,
  type Board,
  type C4Level,
  type Player,
} from "../lib/connectfour";
import { verifier } from "../lib/runs/games/connectfour";
import { rng } from "../lib/rng";

const at = (r: number, c: number) => r * COLS + c;
const play = (cols: number[], first: Player = 1): Board => {
  let b = emptyBoard();
  let p = first;
  for (const c of cols) {
    b = drop(b, c, p).board;
    p = p === 1 ? 2 : 1;
  }
  return b;
};
const put = (cells: [number, number, Player][]): Board => {
  const b = emptyBoard();
  for (const [r, c, p] of cells) b[at(r, c)] = p;
  return b;
};

/* ---------- Gravitasi ---------- */

let b = emptyBoard();
assert.equal(landingRow(b, 3), ROWS - 1);
b = drop(b, 3, 1).board;
assert.equal(landingRow(b, 3), ROWS - 2);
b = play([0, 0, 0, 0, 0, 0]);
assert.equal(canDrop(b, 0), false, "kolom penuh");
assert.throws(() => drop(b, 0, 1));

/* ---------- Menang di semua arah ---------- */

assert.equal(winCells(play([0, 0, 1, 1, 2, 2, 3]))?.player, 1, "mendatar");
assert.deepEqual(winCells(play([0, 0, 1, 1, 2, 2, 3]))?.cells, [at(5, 0), at(5, 1), at(5, 2), at(5, 3)]);
assert.equal(winCells(play([6, 5, 6, 5, 6, 5, 6]))?.player, 1, "tegak");
const diag = put([[5, 0, 2], [4, 1, 2], [3, 2, 2], [2, 3, 2]]);
assert.equal(winCells(diag)?.player, 2, "diagonal naik ke kanan");
const anti = put([[2, 3, 1], [3, 4, 1], [4, 5, 1], [5, 6, 1]]);
assert.equal(winCells(anti)?.player, 1, "diagonal turun ke kanan");
assert.equal(winCells(put([[5, 0, 1], [5, 1, 1], [5, 2, 1], [5, 4, 1]])), null, "celah bukan empat");
assert.equal(winCells(put([[0, 4, 2], [0, 5, 2], [0, 6, 2], [1, 0, 2]])), null, "tidak membungkus antar-baris");
// Deret lima: semua sel ikut disorot.
assert.equal(winCells(put([[5, 0, 1], [5, 1, 1], [5, 2, 1], [5, 3, 1], [5, 4, 1]]))?.cells.length, 5);
assert.equal(winCells(emptyBoard()), null);

// Papan penuh tanpa pemenang.
const full = emptyBoard().map((_, i) => ((((i / COLS) | 0) >> 1) + (i % COLS)) % 2 === 0 ? 1 : 2) as Board;
assert.ok(isFull(full));
assert.equal(winCells(full), null, "pola seri");

/* ---------- AI: menang langsung & blok ---------- */

// Hanya "sulit" yang dijamin; tingkat di bawahnya sengaja sesekali luput (diukur di bawah).
for (const level of ["sulit"] as C4Level[]) {
  // Komputer (2) punya tiga mendatar, pemain (1) juga punya tiga: menang dulu.
  let pos = put([[5, 0, 2], [5, 1, 2], [5, 2, 2], [4, 0, 1], [4, 1, 1], [4, 2, 1]]);
  assert.equal(bestMove(pos, 2, level), 3, `${level}: ambil kemenangan`);
  // Pemain punya tiga tegak di kolom 6: harus blok.
  pos = put([[5, 6, 1], [4, 6, 1], [3, 6, 1], [5, 0, 2], [5, 1, 2]]);
  assert.equal(bestMove(pos, 2, level), 6, `${level}: blok tegak`);
  // Blok diagonal.
  pos = put([[5, 0, 1], [4, 1, 1], [3, 2, 1], [5, 1, 2], [5, 2, 2], [4, 2, 2], [5, 3, 2], [4, 3, 2], [3, 3, 1], [5, 4, 1]]);
  assert.deepEqual(immediateWins(pos, 1), [3]);
  assert.equal(bestMove(pos, 2, level), 3, `${level}: blok diagonal`);
}

/* ---------- Acak: tak pernah melewatkan ---------- */

let seed = 11;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
let checked = 0;
for (let g = 0; g < 150; g++) {
  let pos = emptyBoard();
  let p: Player = 1;
  for (let ply = 0; ply < 30 && !winCells(pos) && !isFull(pos); ply++) {
    const legal = [...Array(COLS).keys()].filter((c) => canDrop(pos, c));
    const mv = bestMove(pos, p, "sulit", rand);
    const w = immediateWins(pos, p);
    const t = immediateWins(pos, p === 1 ? 2 : 1);
    if (w.length) assert.ok(w.includes(mv), "sulit: ambil kemenangan");
    else if (t.length) assert.ok(t.includes(mv), "sulit: blok");
    if (w.length || t.length) checked++;
    pos = drop(pos, rand() < 0.5 ? mv : legal[Math.floor(rand() * legal.length)], p).board;
    p = p === 1 ? 2 : 1;
  }
}
assert.ok(checked > 30, `cukup kasus (${checked})`);

/* ---------- Kecepatan level sulit ---------- */

let worst = 0;
for (const start of [[], [3], [3, 3, 2], [3, 2, 4, 4, 2]]) {
  const t0 = performance.now();
  bestMove(play(start), start.length % 2 ? 2 : 1, "sulit");
  worst = Math.max(worst, performance.now() - t0);
}
assert.ok(worst < 2500, `sulit cukup cepat (${worst.toFixed(0)} ms)`);

/* ---------- Tingkat: peluang melihat menang/blok ---------- */

const winPos = put([[5, 0, 2], [5, 1, 2], [5, 2, 2], [4, 0, 1], [4, 1, 1], [4, 2, 1]]);
const blockPos = put([[5, 6, 1], [4, 6, 1], [3, 6, 1], [5, 0, 2], [5, 1, 2]]);
const rate = (pos: Board, col: number, level: C4Level) => {
  const r = rng(99);
  let n = 0;
  for (let i = 0; i < 400; i++) if (bestMove(pos, 2, level, r) === col) n++;
  return n / 400;
};
const takeEasy = rate(winPos, 3, "mudah");
const blockEasy = rate(blockPos, 6, "mudah");
assert.ok(takeEasy > 0.55 && takeEasy < 0.9, `mudah kadang ambil kemenangan (${takeEasy})`);
assert.ok(blockEasy > 0.2 && blockEasy < 0.6, `mudah kadang blok (${blockEasy})`);
assert.equal(rate(winPos, 3, "sedang"), 1, "sedang selalu ambil kemenangan");
assert.ok(rate(blockPos, 6, "sedang") > 0.8, "sedang hampir selalu blok");

/* ---------- Tingkat berurutan lawan pemain santai (menang/blok, selain itu asal) ---------- */

const casualWinRate = (level: C4Level, games: number) => {
  const r = rng(2024);
  let won = 0;
  for (let g = 0; g < games; g++) {
    let pos = emptyBoard();
    let p: Player = g % 2 ? 2 : 1;
    while (!winCells(pos) && !isFull(pos)) {
      const legal = [...Array(COLS).keys()].filter((c) => canDrop(pos, c));
      const w = immediateWins(pos, 1);
      const t = immediateWins(pos, 2);
      // Condong ke tengah: kolom c berbobot 4 - |3 - c|.
      const pool = legal.flatMap((c) => Array<number>(4 - Math.abs(3 - c)).fill(c));
      const mv = p === 2 ? bestMove(pos, 2, level, r) : (w[0] ?? t[0] ?? pool[Math.floor(r() * pool.length)]);
      pos = drop(pos, mv, p).board;
      p = p === 1 ? 2 : 1;
    }
    if (winCells(pos)?.player === 1) won++;
  }
  return won / games;
};
const [easy, mid, hard] = [casualWinRate("mudah", 200), casualWinRate("sedang", 200), casualWinRate("sulit", 40)];
assert.ok(easy > 0.55, `mudah bisa dikalahkan pemain santai (${easy})`);
assert.ok(mid > 0.15 && mid < easy - 0.2, `sedang lebih sulit (${mid})`);
assert.ok(hard < 0.1 && hard < mid, `sulit paling sulit (${hard})`);

/* ---------- Verifier: memutar ulang komputer yang sama persis ---------- */

for (const level of ["mudah", "sedang", "sulit"] as C4Level[]) {
  let accepted = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const r = rng(seed + 500);
    let pos = emptyBoard();
    let p: Player = seed % 2 ? 1 : 2;
    const first = p;
    const moves: number[] = [];
    while (!winCells(pos) && !isFull(pos)) {
      const legal = [...Array(COLS).keys()].filter((c) => canDrop(pos, c));
      const mv = p === 2 ? bestMove(pos, 2, level, cpuRand(seed, moves.length)) : legal[Math.floor(r() * legal.length)];
      moves.push(mv);
      pos = drop(pos, mv, p).board;
      p = p === 1 ? 2 : 1;
    }
    if (moves.length < 7) continue;
    const res = verifier!.verify({ level, first, moves: moves.join("") }, { seed, ageMs: 60_000 } as never);
    assert.deepEqual(res, { score: winCells(pos)?.player === 1 ? 1 : 0, level }, `${level} seed ${seed}`);
    accepted++;
  }
  assert.ok(accepted > 5, `verifier diuji (${level}: ${accepted})`);
}

/* ---------- Sedang mengalahkan acak ---------- */

let aiWins = 0;
for (let g = 0; g < 10; g++) {
  let pos = emptyBoard();
  let p: Player = g % 2 ? 1 : 2;
  while (!winCells(pos) && !isFull(pos)) {
    const legal = [...Array(COLS).keys()].filter((c) => canDrop(pos, c));
    const mv = p === 2 ? bestMove(pos, 2, "sedang", rand) : legal[Math.floor(rand() * legal.length)];
    pos = drop(pos, mv, p).board;
    p = p === 1 ? 2 : 1;
  }
  if (winCells(pos)?.player === 2) aiWins++;
}
assert.ok(aiWins >= 9, `sedang menang lawan acak (${aiWins}/10)`);

console.log(`connectfour ok (kasus taktis ${checked}, pemain santai menang ${easy}/${mid}/${hard}, sulit terlama ${worst.toFixed(0)} ms)`);

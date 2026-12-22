import assert from "node:assert/strict";
import {
  bestMove,
  cellAt,
  cpuRand,
  emptyCells,
  keyOf,
  losingMoves,
  newGame,
  nextToVanish,
  place,
  REPEAT_DRAW,
  winLine,
  winner,
  winningMoves,
  type TtgLevel,
  type TtgState,
} from "../lib/tictacgo";
import { verifier } from "../lib/runs/games/tictacgo";
import { rng } from "../lib/rng";

const play = (moves: number[], first: "X" | "O" = "X"): TtgState => moves.reduce(place, newGame(first));

/* ---------- Menang ---------- */

let s = play([0, 3, 1, 4, 2]);
assert.equal(winner(s), "X", "baris atas");
assert.deepEqual(winLine(s, "X"), [0, 1, 2]);
assert.equal(winner(play([0, 1, 4, 2, 8])), "X", "diagonal");
assert.equal(winner(play([1, 2, 0, 4, 3, 6])), "O", "anti-diagonal O");
assert.equal(winner(play([0, 4, 1])), null);
assert.throws(() => place(s, 5), /selesai/);
assert.throws(() => place(play([0]), 0), /terisi/);

/* ---------- Bidak tertua hilang ---------- */

s = play([0, 4, 8, 2, 6, 3]); // X: 0 8 6, O: 4 2 3
assert.equal(winner(s), null);
assert.equal(nextToVanish(s, "X"), 0, "X berikutnya kehilangan bidak di 0");
assert.equal(nextToVanish(play([0, 4]), "X"), null, "belum tiga bidak");
const after = place(s, 7); // X ke 7 -> 0 hilang
assert.deepEqual(after.X, [8, 6, 7]);
assert.equal(cellAt(after, 0), null, "kotak 0 kosong lagi");
assert.equal(after.X.length + after.O.length, 6, "maks enam bidak di papan");
// Garis yang 'terbentuk' bersama bidak yang hilang tidak dihitung:
// X: 0 1 5, O: 3 4 8 -> X taruh 2: 0 hilang, X jadi 1 5 2 (bukan 0 1 2).
s = play([0, 3, 1, 4, 5, 8]);
const n = place(s, 2);
assert.deepEqual(n.X, [1, 5, 2]);
assert.equal(winner(n), null, "0-1-2 tidak menang karena 0 hilang");
assert.deepEqual(winningMoves(s), [], "tidak ada kemenangan langsung untuk X");
// Kotak bidak tertua belum boleh ditempati sendiri.
assert.ok(!emptyCells(s).includes(0));
assert.notEqual(keyOf(play([0, 4, 1])), keyOf(play([1, 4, 0])), "urutan bidak masuk kunci");

/* ---------- AI: tidak pernah melewatkan menang / blok langsung ---------- */

let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

/** Kumpulkan banyak posisi acak (termasuk fase bidak-hilang). */
const positions: TtgState[] = [];
for (let g = 0; g < 400; g++) {
  let st = newGame(g % 2 ? "X" : "O");
  for (let ply = 0; ply < 30 && !winner(st); ply++) {
    positions.push(st);
    const mv = emptyCells(st);
    st = place(st, mv[Math.floor(rand() * mv.length)]);
  }
}
assert.ok(positions.length > 3000);

let wins = 0;
let blocks = 0;
// Hanya "sulit" yang dijamin; tingkat di bawahnya sengaja sesekali luput (diukur di bawah).
for (const level of ["sulit"] as TtgLevel[]) {
  for (const p of positions.slice(0, 2500)) {
    const mv = bestMove(p, level, rand);
    assert.ok(emptyCells(p).includes(mv), "langkah sah");
    const w = winningMoves(p);
    if (w.length) {
      assert.ok(w.includes(mv), `${level}: harus ambil kemenangan di ${keyOf(p)}`);
      wins++;
      continue;
    }
    const bad = losingMoves(p);
    if (bad.length && bad.length < emptyCells(p).length) {
      assert.ok(!bad.includes(mv), `${level}: harus menutup ancaman di ${keyOf(p)}`);
      blocks++;
    }
  }
}
assert.ok(wins > 50 && blocks > 50, `cukup kasus diuji (menang ${wins}, blok ${blocks})`);

/* ---------- Tingkat berurutan lawan pemain santai (menang/blok, selain itu asal) ---------- */

const casualWinRate = (level: TtgLevel, games: number) => {
  const r = rng(2024);
  let won = 0;
  for (let g = 0; g < games; g++) {
    let st = newGame(g % 2 ? "O" : "X");
    const seen = new Map([[keyOf(st), 1]]);
    while (!winner(st)) {
      let mv: number;
      if (st.turn === "O") mv = bestMove(st, level, r, seen);
      else {
        const w = winningMoves(st);
        const bad = losingMoves(st);
        const free = emptyCells(st);
        const pool = w.length ? w : bad.length < free.length ? free.filter((m) => !bad.includes(m)) : free;
        mv = pool[Math.floor(r() * pool.length)];
      }
      st = place(st, mv);
      const n = (seen.get(keyOf(st)) ?? 0) + 1;
      seen.set(keyOf(st), n);
      if (n >= REPEAT_DRAW) break;
    }
    if (winner(st) === "X") won++;
  }
  return won / games;
};
const [easy, mid, hard] = [casualWinRate("mudah", 300), casualWinRate("sedang", 300), casualWinRate("sulit", 200)];
assert.ok(easy > 0.6, `mudah bisa dikalahkan pemain santai (${easy})`);
assert.ok(mid > 0.2 && mid < easy - 0.2, `sedang lebih sulit (${mid})`);
assert.ok(hard < 0.1 && hard < mid, `sulit paling sulit (${hard})`);

/* ---------- Verifier: memutar ulang komputer yang sama persis ---------- */

for (const level of ["mudah", "sedang", "sulit"] as TtgLevel[]) {
  let accepted = 0;
  for (let s0 = 1; s0 <= 30; s0++) {
    const r = rng(s0 + 500);
    const first = s0 % 2 ? "X" : "O";
    let st = newGame(first);
    const seen = new Map([[keyOf(st), 1]]);
    const moves: number[] = [];
    while (!winner(st) && moves.length < 60) {
      const free = emptyCells(st);
      const mv = st.turn === "O" ? bestMove(st, level, cpuRand(s0, moves.length), seen) : free[Math.floor(r() * free.length)];
      moves.push(mv);
      st = place(st, mv);
      const n = (seen.get(keyOf(st)) ?? 0) + 1;
      seen.set(keyOf(st), n);
      if (n >= REPEAT_DRAW) break;
    }
    if (moves.length < 5 || moves.length >= 60) continue;
    const res = verifier!.verify({ level, first, moves: moves.join("") }, { seed: s0, ageMs: 120_000 } as never);
    assert.deepEqual(res, { score: winner(st) === "X" ? 1 : 0, level }, `${level} seed ${s0}`);
    accepted++;
  }
  assert.ok(accepted > 5, `verifier diuji (${level}: ${accepted})`);
}

/* ---------- Sulit vs Sulit tidak kalah dari acak ---------- */

let aiLoss = 0;
for (let g = 0; g < 60; g++) {
  let st = newGame(g % 2 ? "X" : "O");
  for (let ply = 0; ply < 60 && !winner(st); ply++) {
    const mv = st.turn === "O" ? bestMove(st, "sulit", rand) : emptyCells(st)[Math.floor(rand() * emptyCells(st).length)];
    st = place(st, mv);
  }
  if (winner(st) === "X") aiLoss++;
}
assert.equal(aiLoss, 0, "AI sulit tidak kalah dari pemain acak");

const t0 = performance.now();
bestMove(newGame("O"), "sulit", rand);
const ms = performance.now() - t0;
assert.ok(ms < 1500, `langkah pertama sulit cukup cepat (${ms.toFixed(0)} ms)`);

console.log(`tictacgo ok (menang ${wins}, blok ${blocks}, pemain santai menang ${easy}/${mid}/${hard}, langkah pertama sulit ${ms.toFixed(0)} ms)`);

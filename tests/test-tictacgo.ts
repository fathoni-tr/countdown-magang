import assert from "node:assert/strict";
import {
  bestMove,
  cellAt,
  emptyCells,
  keyOf,
  losingMoves,
  newGame,
  nextToVanish,
  place,
  winLine,
  winner,
  winningMoves,
  type TtgLevel,
  type TtgState,
} from "../lib/tictacgo";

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
for (const level of ["mudah", "sedang", "sulit"] as TtgLevel[]) {
  for (const p of positions.slice(0, level === "sulit" ? 1500 : 4000)) {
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

console.log(`tictacgo ok (menang ${wins}, blok ${blocks}, langkah pertama sulit ${ms.toFixed(0)} ms)`);

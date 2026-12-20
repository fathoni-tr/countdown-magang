import assert from "node:assert/strict";
import { ANSWERS } from "../lib/words";
import {
  LINES, N, START_HINTS, allSolved, applyGuess, generateSquare, lineCells, lineWord, startHints, validSquare,
} from "../lib/crosswordle";

const ans = new Set(ANSWERS[4]);
let fromAnswers = 0;
let worst = 0;
let total = 0;
const RUNS = 200;
for (let i = 0; i < RUNS; i++) {
  const t = performance.now();
  const sq = generateSquare();
  const ms = performance.now() - t;
  total += ms;
  if (i > 0) worst = Math.max(worst, ms); // generasi pertama membangun set prefiks
  assert.equal(sq.length, N);
  assert.ok(validSquare(sq), `kotak tak valid: ${sq}`);
  if (Array.from({ length: LINES }, (_, l) => lineWord(sq, l)).every((w) => ans.has(w))) fromAnswers++;
}
console.log(`rata-rata ${(total / RUNS).toFixed(1)}ms, terburuk ${worst.toFixed(1)}ms, dari ANSWERS ${fromAnswers}/${RUNS}`);
assert.ok(total / RUNS < 100, "terlalu lambat");

// Petunjuk awal
const h = startHints();
assert.equal(h.flat().filter(Boolean).length, START_HINTS);

// Tebakan: huruf hijau mengisi sel bersama (silang)
const sq = generateSquare();
let solved = startHints(Math.random, 0);
const word = lineWord(sq, 0);
const r = applyGuess(sq, solved, 0, word);
assert.ok(r.guess.marks.every((m) => m === "hit"));
for (const [rr, cc] of lineCells(0)) assert.ok(r.solved[rr][cc]);
for (let c = 0; c < N; c++) assert.ok(r.solved[0][c]); // kolom ikut terbuka di baris 0
assert.ok(!allSolved(r.solved));
// Tebakan salah semua huruf: tidak ada yang terbuka
const bad = applyGuess(sq, solved, 4, "qqqq");
assert.ok(bad.guess.marks.every((m) => m === "miss"));
assert.ok(!bad.solved.flat().some(Boolean));
// Semua baris ditebak -> menang
for (let l = 0; l < N; l++) solved = applyGuess(sq, solved, l, lineWord(sq, l)).solved;
assert.ok(allSolved(solved));
console.log("test-crosswordle: OK");

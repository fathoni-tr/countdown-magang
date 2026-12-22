// Self-check data & logika Phrazle. Jalankan: npx tsx tests/test-phrazle.ts
import assert from "node:assert/strict";
import {
  HINT, MAX_HINTS, PRACTICE, ROWS, isSolved, lettersOf, lettersOnly, phrazleReplay, phrazleStep, pickHintLetter, pickHintPos, pickPhrase,
  scorePhrase, wordLengths, wrongOf,
} from "../lib/phrazle";
import { BUNDLED } from "../lib/runs/bank";
import { rng } from "../lib/rng";

const PHRASES = BUNDLED.phrazle;

assert.ok(PHRASES.length >= 60, "bank server minimal 60 frasa");
assert.ok(PRACTICE.length >= 10, "bank latihan minimal 10 frasa");
const seen = new Set<string>();
for (const { text, hint } of [...PHRASES, ...PRACTICE]) {
  assert.match(text, /^[A-Z]+( [A-Z]+)*$/, `"${text}" harus huruf kapital & spasi tunggal`);
  const n = text.split(" ").length;
  assert.ok(n >= 3 && n <= 6, `"${text}" harus 3-6 kata (${n})`);
  assert.ok(hint.trim(), `"${text}" tanpa petunjuk`);
  assert.ok(!seen.has(text), `"${text}" ganda (bank latihan & server tidak boleh beririsan)`);
  seen.add(text);
}

assert.deepEqual(lettersOf("ADA GULA").sort(), ["A", "D", "G", "L", "U"]);
assert.deepEqual(wrongOf("ADA", ["A", "Z", "Q"]), ["Z", "Q"]);
assert.ok(!isSolved("ADA", ["A"]));
assert.ok(isSolved("ADA", ["D", "A"]));
assert.equal(pickHintLetter("ADA", ["A", "D"]), null);
assert.equal(pickHintLetter("ADA", ["A"]), "D");

// Mode baris (gaya Wordle): huruf tanpa spasi, dinilai terhadap seluruh frasa.
assert.equal(lettersOnly("ADA GULA"), "ADAGULA");
assert.deepEqual(wordLengths("ADA GULA ADA SEMUT"), [3, 4, 3, 5]);
assert.deepEqual(scorePhrase("ADAGULA", "ADA GULA"), Array(7).fill("hit"));
assert.deepEqual(scorePhrase("GULAADA", "ADA GULA"), ["near", "near", "near", "near", "near", "near", "hit"]);
assert.deepEqual(scorePhrase("ZZZZZZZ", "ADA GULA"), Array(7).fill("miss"));
assert.equal(pickHintPos("ADA", ["ADA"], []), null);
assert.equal(pickHintPos("ADA", ["ADZ"], [0]), 2);
assert.equal(pickPhrase(PRACTICE, rng(1)), pickPhrase(PRACTICE, rng(1)), "pilihan frasa deterministik dari seed");

// Langkah ronde (dipakai server & klien offline).
const T = "ADA GULA ADA SEMUT";
const A = lettersOnly(T);
const miss = "Z".repeat(A.length);
const r1 = phrazleStep(T, 7, [], miss);
assert.deepEqual(r1, { k: "row", f: scorePhrase(miss, T), won: false, done: false }, "baris salah: tanpa jawaban");
const h1 = phrazleStep(T, 7, [miss], HINT);
assert.ok(h1?.k === "hint" && A[h1.i] === h1.ch, "petunjuk membuka huruf yang benar");
assert.deepEqual(phrazleStep(T, 7, [miss], HINT), h1, "petunjuk deterministik dari seed");
const h2 = phrazleStep(T, 7, [miss, HINT], HINT);
assert.ok(h2?.k === "hint" && h1?.k === "hint" && h2.i !== h1.i, "petunjuk kedua di posisi lain");
assert.equal(phrazleStep(T, 7, [miss, HINT, HINT], HINT), null, `maks. ${MAX_HINTS} petunjuk`);
assert.deepEqual(phrazleStep(T, 7, [miss], A), { k: "row", f: Array(A.length).fill("hit"), won: true, done: true, answer: T });
assert.equal(phrazleStep(T, 7, [A], miss), null, "langkah setelah menang");
const lastRow = phrazleStep(T, 7, Array(ROWS - 1).fill(miss), miss);
assert.ok(lastRow?.k === "row" && lastRow.done && !lastRow.won && lastRow.answer === T, "kalah: jawaban ikut");
assert.equal(phrazleStep(T, 7, Array(ROWS).fill(miss), miss), null, "baris kebanyakan");
for (const bad of [A.toLowerCase(), A + "A", "", 5, null, ["A"], { r: A }]) assert.equal(phrazleStep(T, 7, [], bad), null, `bentuk salah: ${JSON.stringify(bad)}`);
assert.deepEqual(phrazleReplay(T, 7, [miss, HINT, A]), { rows: [miss, A], revealed: [(h1 as { i: number }).i], won: true, done: true });
assert.equal(phrazleReplay(T, 7, [miss, "x"]), null);

console.log(`test-phrazle OK (${PHRASES.length} frasa server, ${PRACTICE.length} latihan)`);

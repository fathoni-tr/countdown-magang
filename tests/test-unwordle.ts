// Self-check logika Unwordle. Jalankan: npx tsx tests/test-unwordle.ts
import assert from "node:assert/strict";
import { scoreGuess } from "../lib/games";
import { rng } from "../lib/rng";
import { LENS, MIN_SOLUTIONS, PATTERN_ROWS, checkGuess, fmtTime, isWord, makePuzzle, samePattern } from "../lib/unwordle";
import { ANSWERS } from "../lib/words";

// RNG deterministik supaya kegagalan bisa diulang.
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

for (const LEN of LENS) for (let t = 0; t < 200; t++) {
  const pz = makePuzzle(rnd, LEN);
  assert.equal(pz.answer.length, LEN);
  assert.ok(isWord(pz.answer), `jawaban ${pz.answer} harus ada di kamus`);
  assert.equal(pz.patterns.length, PATTERN_ROWS);
  assert.equal(new Set(pz.hidden).size, PATTERN_ROWS, "solusi tersembunyi harus beda-beda");
  pz.patterns.forEach((pat, i) => {
    assert.ok(!pat.every((m) => m === "miss"), "pola tidak boleh abu-abu semua");
    assert.ok(!pat.every((m) => m === "hit"), "pola tidak boleh hijau semua");
    // Tiap pola pasti bisa dipecahkan: solusi tersembunyinya lolos validasi.
    const others = pz.hidden.filter((_, j) => j !== i);
    assert.equal(checkGuess(pz.hidden[i], pz.answer, pat, others), "ok", `${pz.hidden[i]} vs ${pz.answer}`);
    for (let j = 0; j < i; j++) assert.ok(!samePattern(pz.patterns[j], pat), "pola harus unik");
  });
}

// Validasi isian.
// Regresi "kata pertama tidak bisa dimasukkan": banyak seed, tiap baris punya beberapa kata UMUM.
// Dua jenis seed: angka (offline) dan teks (ronde tersegel).
for (const LEN of LENS) for (let s = 0; s < 1500; s++) {
  const pz = makePuzzle(rng(s % 2 ? s : `ronde-${s}`), LEN);
  pz.patterns.forEach((pat, r) => {
    const n = ANSWERS[LEN].filter((w) => checkGuess(w, pz.answer, pat, []) === "ok").length;
    assert.ok(n >= MIN_SOLUTIONS, `seed ${s} baris ${r} (${pz.answer}): hanya ${n} kata umum`);
  });
}

const answer = "abadi";
const word = "abang";
assert.ok(isWord(word));
const pat = scoreGuess(word, answer);
assert.equal(checkGuess("aba", answer, pat, []), "short");
assert.equal(checkGuess(answer, answer, pat, []), "answer");
assert.equal(checkGuess("qqqqq", answer, pat, []), "unknown");
assert.equal(checkGuess(word, answer, pat, [word]), "used");
assert.equal(checkGuess(word, answer, pat, []), "ok");
assert.equal(checkGuess(word, answer, scoreGuess("zzzzz", answer), []), "pattern");

assert.equal(fmtTime(0), "00:00");
assert.equal(fmtTime(75), "01:15");
assert.equal(fmtTime(3600), "60:00");

console.log("test-unwordle OK");

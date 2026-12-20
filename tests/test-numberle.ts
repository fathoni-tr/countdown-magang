// Self-check Numberle. Jalankan: npx tsx tests/test-numberle.ts
import assert from "node:assert/strict";
import { LEN, checkEquation, evalLeft, makeTarget, scoreGuess } from "../lib/numberle";

assert.equal(checkEquation("12+34=46"), "ok");
assert.equal(checkEquation("2*3+4=10"), "ok");
assert.equal(checkEquation("10-2*3=4"), "ok"); // urutan operasi: kali dulu
assert.equal(checkEquation("3/2*4=6"), "short");
assert.equal(checkEquation("3/2*40=60"), "short"); // bukan 8 karakter
assert.equal(checkEquation("12+34=47"), "false");
assert.equal(checkEquation("12+34+46"), "eq");
assert.equal(checkEquation("1=1+2=3="), "eq");
assert.equal(checkEquation("12+34=4"), "short");
assert.equal(checkEquation("+12+3=15"), "syntax");
assert.equal(checkEquation("12++3=15"), "syntax");
assert.equal(checkEquation("12345=12"), "syntax"); // ruas kiri wajib ada operator
assert.equal(checkEquation("05+10=15"), "zero");
assert.equal(checkEquation("15+0=015"), "syntax");
assert.equal(checkEquation("10/0+1=1"), "false");
assert.equal(checkEquation("1-10=-9x"), "syntax");
assert.equal(checkEquation("9/4*8=18"), "ok");
assert.deepEqual(evalLeft("7/2"), [7, 2]);
assert.deepEqual(evalLeft("1-2*3"), [-5, 1]);

assert.deepEqual(scoreGuess("12+34=46", "12+34=46"), Array(8).fill("hit"));
// "1" dua kali di tebakan, sekali di jawaban & sudah hijau -> yang lain abu-abu; begitu juga "2".
assert.deepEqual(scoreGuess("11+22=33", "10+23=33"), ["hit", "miss", "hit", "hit", "miss", "hit", "hit", "hit"]);
assert.deepEqual(scoreGuess("21+30=51", "12+39=51").slice(0, 2), ["near", "near"]);

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const seen = new Set<string>();
for (let i = 0; i < 2000; i++) {
  const t = makeTarget(i % 2 ? rnd : Math.random);
  assert.equal(t.length, LEN);
  assert.equal(checkEquation(t), "ok", t);
  seen.add(t);
}
assert.ok(seen.size > 500, "target cukup beragam");
console.log("test-numberle OK", seen.size);

import assert from "node:assert/strict";
import { distance, hsbCss, isHsb, oklab, replayGuesses, roundScore, ROUNDS, sealedGuess, targetColor, type Hsb } from "../lib/colormatch";
import { MIN_MS_PER_ROUND, verifier } from "../lib/runs/games/colormatch";

// Konversi warna
assert.equal(hsbCss([0, 100, 100]), "#ff0000");
assert.equal(hsbCss([120, 100, 100]), "#00ff00");
assert.equal(hsbCss([240, 100, 100]), "#0000ff");
assert.equal(hsbCss([0, 0, 50]), "#808080");
assert.ok(Math.abs(oklab([0, 0, 100])[0] - 1) < 1e-3);
assert.ok(Math.abs(oklab([0, 0, 0])[0]) < 1e-9);

// Skor
assert.equal(distance([10, 50, 50], [10, 50, 50]), 0);
assert.equal(roundScore([200, 80, 70], [200, 80, 70]), 100);
assert.equal(roundScore([0, 0, 0], [0, 0, 100]), 0);
assert.ok(roundScore([200, 80, 70], [205, 80, 70]) > roundScore([200, 80, 70], [260, 80, 70]));
// Hue melingkar: 359 dan 0 nyaris sama.
assert.ok(roundScore([0, 90, 90], [359, 90, 90]) >= 97);

// Target: deterministik, sah, untuk seed angka maupun teks
for (const seed of [1, 4294967295, "abc123"]) {
  for (let i = 0; i < ROUNDS; i++) {
    const c = targetColor(seed, i);
    assert.ok(isHsb(c) && c[1] >= 25 && c[2] >= 30);
    assert.deepEqual(c, targetColor(seed, i));
  }
  assert.notDeepEqual(targetColor(seed, 0), targetColor(seed, 1));
}

// Ronde tersegel
const seed = "0123456789abcdef";
for (const bad of [null, [1, 2], [360, 0, 0], [0, 101, 0], [0, 0, -1], [1.5, 0, 0], ["1", 0, 0], { h: 1 }])
  assert.equal(sealedGuess(seed, [], bad), null);
const guesses: Hsb[] = [];
for (let i = 0; i < ROUNDS; i++) {
  const r = sealedGuess(seed, guesses, targetColor(seed, i))!;
  assert.equal(r.feedback.score, 100);
  assert.equal(r.done, i === ROUNDS - 1);
  assert.deepEqual(r.feedback.next, r.done ? undefined : targetColor(seed, i + 1));
  guesses.push(targetColor(seed, i));
}
assert.equal(sealedGuess(seed, guesses, [0, 0, 0]), null);
assert.equal(replayGuesses(seed, guesses), 500);
assert.equal(replayGuesses(seed, guesses.slice(1)), null);

// Verifier
const ctx = (ageMs: number) => ({ seed: seed as unknown as number, issuedAt: 0, now: ageMs, ageMs });
const run = async () => {
  const v = verifier!;
  assert.deepEqual(await v.verify({ opt: "", moves: guesses }, ctx(ROUNDS * MIN_MS_PER_ROUND)), { score: 500 });
  assert.equal(await v.verify({ opt: "", moves: guesses }, ctx(1000)), null);
  assert.equal(await v.verify({ opt: "", moves: guesses.slice(1) }, ctx(60_000)), null);
  assert.equal(await v.verify(null, ctx(60_000)), null);
  console.log("colormatch ok");
};
void run();

// Self-check Word500. Jalankan: npx tsx tests/test-word500.ts
import assert from "node:assert/strict";
import { rng } from "../lib/rng";
import { verifier } from "../lib/runs/games/word500";
import { isWord, pickAnswer } from "../lib/furdle";
import { ROWS, SEALED, countMarks, keyMarks, nextMark, replay } from "../lib/word500";
import { ANSWERS, LENGTHS } from "../lib/words";

// Jumlah warna, termasuk huruf kembar (sama dengan Wordle).
assert.deepEqual(countMarks("abadi", "abadi"), [5, 0, 0]);
assert.deepEqual(countMarks("aaaaa", "abadi"), [2, 0, 3]); // 'a' di jawaban cuma dua
assert.deepEqual(countMarks("babad", "abadi"), [0, 4, 1]); // 'b' kedua tidak dihitung
assert.deepEqual(countMarks("zzzzz", "abadi"), [0, 0, 5]);

// Ronde: menang, kalah, langkah tidak sah.
const seed = "uji-word500";
const answer = pickAnswer(5, rng(seed));
const other = ANSWERS[5].find((w) => w !== answer)!;
const lose = Array<string>(ROWS).fill(other);
assert.equal(replay(seed, "5", [other, answer])!.won, true);
assert.equal(replay(seed, "5", [answer, other]), null, "langkah setelah menang");
assert.equal(replay(seed, "5", [...lose, other]), null, "melebihi jumlah baris");
assert.equal(replay(seed, "5", ["qqqqq"]), null);
assert.equal(replay(seed, "5", ["aba"]), null);
assert.equal(replay(seed, "5", [5]), null);
for (const bad of ["", "3", "8", "05", "x"]) assert.equal(replay(seed, bad, []), null, `opt ${bad}`);

// Tiap panjang kata punya soal sendiri; kata dengan panjang lain ditolak.
for (const n of LENGTHS) {
  const a = pickAnswer(n, rng(seed));
  assert.equal(a.length, n);
  assert.ok(isWord(n, a));
  assert.equal(replay(seed, String(n), [a])!.won, true);
  assert.equal(countMarks(a, a)[0], n);
  for (const m of LENGTHS) if (m !== n) assert.equal(replay(seed, String(m), [a]), null);
}

const main = async () => {
  const first = await SEALED.step(seed, "5", [], other);
  assert.deepEqual(first, { feedback: { c: countMarks(other, answer), won: false, done: false }, done: false });
  const last = await SEALED.step(seed, "5", lose.slice(1), other);
  assert.equal((last!.feedback as { answer: string }).answer, answer, "jawaban dibuka saat kalah");

  const ctx = { seed: seed as unknown as number, issuedAt: 0, now: 60_000, ageMs: 60_000 };
  assert.deepEqual(await verifier.verify({ opt: "5", moves: [other, answer] }, ctx), { score: 1, best: 2, level: "5" });
  assert.equal(await verifier.verify({ opt: "5", moves: lose }, ctx), null);
  assert.equal(await verifier.verify({ opt: "x", moves: [answer] }, ctx), null);
  assert.equal(await verifier.verify(null, ctx), null);

  // Tanda pemain: siklus dan papan tik.
  assert.deepEqual([0, 1, 2, 3].map((m) => nextMark(m as 0 | 1 | 2 | 3)), [1, 2, 3, 0]);
  assert.deepEqual(keyMarks(["abadi"], [[3, 2, 1, 0, 3]]), { a: 1, b: 2, i: 3 });
  assert.deepEqual(keyMarks(["abadi"], []), {});

  console.log("test-word500 OK");
};
void main();

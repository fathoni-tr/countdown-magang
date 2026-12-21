// Papan peringkat terverifikasi grup G4: connect, phrazle, strands, wordsearch, cryptarithm, mothshot.
// Tiap game: bot memainkan ronde jujur lewat logika yang sama dengan komponen, verify() harus
// memberi skor yang benar; kecurangan (data dipalsukan/digelembungkan, terlalu cepat, rusak, seed
// lain) harus ditolak. Jalankan: npx tsx tests/test-runs-g4.ts
import assert from "node:assert/strict";
import { rng } from "../lib/rng";
import type { RunCtx, RunResult, Verifier } from "../lib/runs/types";
import { VERIFIERS } from "../lib/runs/registry";
import { GAMES } from "../lib/leaderboard";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { MAX_MISTAKES, PUZZLES as CONNECT, judge as connectJudge } from "../lib/connect";
import { PHRASES, ROWS as PHRAZLE_ROWS, lettersOnly, pickPhrase } from "../lib/phrazle";
import { dailyPuzzle, randomPuzzle } from "../lib/strands";
import { liveDays } from "../lib/runs/games/strands";
import { HINT_PENALTY, LEVELS, makeBoard, type Difficulty } from "../lib/wordsearch";
import { PUZZLES as CRYPTO, lettersOf, solve } from "../lib/cryptarithm";
import { FACTS, MAX_POINTS, ROUND, judge as mothJudge, ln, pickRound } from "../lib/mothshot";

const NOW = 1_800_000_000_000;
const ctx = (seed: number, ageMs = 600_000): RunCtx => ({ seed, issuedAt: NOW - ageMs, now: NOW, ageMs });
const run = (game: string, data: unknown, c: RunCtx) => {
  const v = VERIFIERS[game] as Verifier;
  return v.verify(JSON.parse(JSON.stringify(data)), c) as RunResult | null;
};
const seeds = Array.from({ length: 12 }, (_, i) => (Math.imul(i + 1, 2654435761) >>> 0));

for (const g of ["connect", "phrazle", "strands", "wordsearch", "cryptarithm", "mothshot"]) {
  assert.ok(VERIFIERS[g], `${g}: verifier terpasang`);
}

/* ---------------------------------------------------------------- connect */
{
  const pi = 3;
  const p = CONNECT[pi]!;
  // Satu salah (3 dari kuning + 1 dari hijau = "tinggal satu"), lalu keempat grup.
  const wrong = [...p[0]!.words.slice(0, 3), p[1]!.words[0]!];
  assert.equal(connectJudge(p, wrong, []).kind, "oneaway");
  const moves = [wrong, ...p.map((g) => [...g.words].reverse())];
  assert.deepEqual(run("connect", { puzzle: pi, moves }, ctx(1)), { score: 1, best: 1, round: "p3" });
  const lose = Array.from({ length: MAX_MISTAKES }, () => wrong);
  assert.deepEqual(run("connect", { puzzle: pi, moves: lose }, ctx(1)), { score: 0, round: "p3" }, "kalah tetap tercatat");
  assert.equal(run("connect", { puzzle: pi, moves: moves.slice(0, 3) }, ctx(1)), null, "belum selesai");
  assert.equal(run("connect", { puzzle: pi, moves: [...moves, wrong] }, ctx(1)), null, "langkah setelah menang");
  assert.equal(run("connect", { puzzle: pi, moves: [...lose, p[0]!.words] }, ctx(1)), null, "langkah setelah kalah");
  assert.equal(run("connect", { puzzle: pi, moves: [p[0]!.words, p[0]!.words, ...p.slice(1).map((g) => g.words)] }, ctx(1)), null, "grup terpecahkan dipakai lagi");
  assert.equal(run("connect", { puzzle: pi, moves: [["A", "B", "C", "D"], ...moves] }, ctx(1)), null, "kata asing");
  assert.equal(run("connect", { puzzle: pi, moves: [[p[0]!.words[0], p[0]!.words[0], p[0]!.words[1], p[0]!.words[2]], ...moves] }, ctx(1)), null, "kata kembar");
  assert.equal(run("connect", { puzzle: pi, moves }, ctx(1, 3000)), null, "terlalu cepat");
  assert.equal(run("connect", { puzzle: 999, moves }, ctx(1)), null, "soal asing");
  assert.equal(run("connect", { puzzle: "__proto__", moves }, ctx(1)), null, "kunci prototipe");
  assert.equal(run("connect", { puzzle: pi, moves: "x" }, ctx(1)), null, "rusak");
  assert.equal(run("connect", null, ctx(1)), null);
  assert.equal(run("connect", { puzzle: pi, moves, score: 99 }, ctx(1))?.score, 1, "field score diabaikan");
}

/* ---------------------------------------------------------------- phrazle */
for (const seed of seeds) {
  // Bot: frasa dari seed tiket (jalur kode komponen), satu tebakan salah lalu benar.
  const answer = lettersOnly(PHRASES[pickPhrase(rng(seed))]!.text);
  const miss = "Z".repeat(answer.length);
  assert.deepEqual(run("phrazle", { rows: [miss, answer] }, ctx(seed)), { score: 1, best: 1 });
  assert.deepEqual(run("phrazle", { rows: [answer] }, ctx(seed)), { score: 1, best: 0 });
  assert.deepEqual(run("phrazle", { rows: Array(PHRAZLE_ROWS).fill(miss) }, ctx(seed)), { score: 0 }, "kalah");
  assert.equal(run("phrazle", { rows: [miss] }, ctx(seed)), null, "belum selesai");
  assert.equal(run("phrazle", { rows: [answer, answer] }, ctx(seed)), null, "baris setelah menang");
  assert.equal(run("phrazle", { rows: Array(PHRAZLE_ROWS + 1).fill(miss) }, ctx(seed)), null, "baris kebanyakan");
  assert.equal(run("phrazle", { rows: [answer.toLowerCase()] }, ctx(seed)), null, "huruf kecil");
  assert.equal(run("phrazle", { rows: [answer + "A"] }, ctx(seed)), null, "panjang salah");
  assert.equal(run("phrazle", { rows: [miss, answer] }, ctx(seed, 1500)), null, "terlalu cepat");
  const other = seeds.find((s) => lettersOnly(PHRASES[pickPhrase(rng(s))]!.text) !== answer)!;
  assert.equal(run("phrazle", { rows: [answer] }, ctx(other)), null, "seed lain");
}
assert.equal(run("phrazle", { rows: [["A"]] }, ctx(1)), null, "rusak");

/* ---------------------------------------------------------------- strands */
for (const seed of seeds.slice(0, 6)) {
  const p = randomPuzzle(rng(seed));
  // Bot: seret tiap kata tema sesuai jalurnya di papan (sama seperti pemain di komponen).
  const paths = p.words.map((w) => w.cells);
  assert.deepEqual(run("strands", { paths, hints: 2 }, ctx(seed)), { score: 1, best: 2 });
  assert.equal(run("strands", { paths: paths.slice(1), hints: 0 }, ctx(seed)), null, "kata kurang");
  assert.equal(run("strands", { paths: [...paths.slice(1), paths[1]], hints: 0 }, ctx(seed)), null, "kata ganda");
  assert.equal(run("strands", { paths: [[...paths[0]!].reverse(), ...paths.slice(1)], hints: 0 }, ctx(seed)), null, "dieja terbalik");
  assert.equal(run("strands", { paths, hints: 0 }, ctx(seed, 3000)), null, "terlalu cepat");
  assert.equal(run("strands", { paths, hints: -1 }, ctx(seed)), null, "petunjuk negatif");
  assert.equal(run("strands", { paths, hints: 0 }, ctx(seed ^ 0x5bd1e995)), null, "seed lain");
}
{
  const day = liveDays(NOW)[0]!;
  const p = dailyPuzzle(day);
  const paths = p.words.map((w) => w.cells);
  assert.deepEqual(run("strands", { day, paths, hints: 0 }, ctx(7)), { score: 1, best: 0, round: `d${day}` }, "harian");
  assert.equal(run("strands", { day: "2020-01-01", paths: dailyPuzzle("2020-01-01").words.map((w) => w.cells), hints: 0 }, ctx(7)), null, "tanggal lama");
  assert.equal(run("strands", { day: "__proto__", paths, hints: 0 }, ctx(7)), null);
  assert.equal(run("strands", { paths: [[0, 2, 3, 4]], hints: 0 }, ctx(7)), null, "tidak bertetangga");
  assert.equal(run("strands", { paths: [[0, 1, 0, 1]], hints: 0 }, ctx(7)), null, "sel dipakai ulang");
  assert.equal(run("strands", { paths: [[0, 1, 2, 99]], hints: 0 }, ctx(7)), null, "sel di luar papan");
  assert.equal(run("strands", { paths: "x", hints: 0 }, ctx(7)), null, "rusak");
}

/* ---------------------------------------------------------------- wordsearch */
for (const level of Object.keys(LEVELS) as Difficulty[]) {
  for (const seed of seeds.slice(0, 4)) {
    const b = makeBoard(level, rng(seed));
    // Bot: seret tiap kata, separuh dari ujung ke pangkal (pilihan terbalik juga sah di komponen).
    const finds = b.words.map((w, i) => (i % 2 ? [w.cells[w.cells.length - 1], w.cells[0]] : [w.cells[0], w.cells[w.cells.length - 1]]));
    const c = ctx(seed, 40_400);
    const r = run("wordsearch", { level, finds, hints: 1, secs: 39 }, c);
    if (level === "sulit") {
      assert.deepEqual(r, { score: 1, best: 39 + HINT_PENALTY, level }, "jam klien dalam batas");
      assert.equal(run("wordsearch", { level, finds, hints: 0, secs: 5 }, c)?.best, 40, "klaim terlalu cepat -> jam server");
      assert.equal(run("wordsearch", { level, finds, hints: 0, secs: 99 }, c)?.best, 40, "klaim lebih lama dari tiket -> jam server");
      assert.equal(run("wordsearch", { level, finds, hints: 0 }, c)?.best, 40, "tanpa secs -> jam server");
    } else assert.deepEqual(r, { score: 1, level });
    assert.equal(run("wordsearch", { level, finds: finds.slice(1), hints: 0, secs: 39 }, c), null, "kata kurang");
    assert.equal(run("wordsearch", { level, finds: [finds[0], ...finds.slice(1, -1), finds[0]], hints: 0, secs: 39 }, c), null, "kata ganda");
    assert.equal(run("wordsearch", { level, finds, hints: 0, secs: 1 }, ctx(seed, LEVELS[level].count * 1000)), null, "terlalu cepat");
    assert.equal(run("wordsearch", { level, finds, hints: 0, secs: 39 }, ctx(seed ^ 0x1234567, 40_400)), null, "seed lain");
  }
}
{
  const b = makeBoard("mudah", rng(5));
  const finds = b.words.map((w) => [w.cells[0], w.cells[w.cells.length - 1]]);
  const c = ctx(5);
  assert.equal(run("wordsearch", { level: "sulit", finds, hints: 0, secs: 9 }, c), null, "tingkat dipalsukan");
  assert.equal(run("wordsearch", { level: "constructor", finds, hints: 0 }, c), null, "kunci prototipe");
  assert.equal(run("wordsearch", { level: "mudah", finds: [[0, 12], ...finds.slice(1)], hints: 0 }, c), null, "bukan garis lurus");
  assert.equal(run("wordsearch", { level: "mudah", finds: [[0, 100], ...finds.slice(1)], hints: 0 }, c), null, "sel di luar papan");
  assert.equal(run("wordsearch", { level: "mudah", finds, hints: 1.5 }, c), null, "petunjuk bukan bulat");
}

/* ---------------------------------------------------------------- cryptarithm */
CRYPTO.forEach((p, pi) => {
  const sol = solve(p, 1)[0]!;
  assert.deepEqual(run("cryptarithm", { puzzle: pi, assign: sol }, ctx(1)), { score: 1, round: `p${pi}` });
  const [a, b] = lettersOf(p);
  assert.equal(run("cryptarithm", { puzzle: pi, assign: { ...sol, [a!]: sol[b!], [b!]: sol[a!] } }, ctx(1)), null, "tukar dua angka");
  assert.equal(run("cryptarithm", { puzzle: pi, assign: { ...sol, X: 1 } }, ctx(1)), null, "huruf asing");
  const partial = { ...sol };
  delete partial[a!];
  assert.equal(run("cryptarithm", { puzzle: pi, assign: partial }, ctx(1)), null, "belum lengkap");
  assert.equal(run("cryptarithm", { puzzle: pi, assign: sol }, ctx(1, 500)), null, "terlalu cepat");
});
assert.equal(run("cryptarithm", { puzzle: 0, assign: JSON.parse('{"__proto__":1,"U":1,"A":2,"N":3,"G":4,"H":5,"R":6}') }, ctx(1)), null, "kunci prototipe");
assert.equal(run("cryptarithm", { puzzle: 0, assign: [1, 2] }, ctx(1)), null, "rusak");
assert.equal(run("cryptarithm", { puzzle: 99, assign: {} }, ctx(1)), null, "soal asing");

/* ---------------------------------------------------------------- mothshot */
{
  // ln deterministik cocok dengan Math.log sampai presisi double.
  for (const x of [1.03, 1.1, 1.5, 2, 3, 5, 10, 99.9, 1e-3, 12345.678]) assert.ok(Math.abs(ln(x) - Math.log(x)) < 1e-14 * Math.max(1, Math.abs(Math.log(x))), `ln ${x}`);
  // Nilai acuan poin: kalau berubah di mesin lain, hasil klien dan server bisa beda.
  assert.deepEqual([1, 2, 2.5, 4, 7, 9.99, 11, 50, 99].map((x) => mothJudge(x * 132, 132).points), [200, 100, 86, 61, 38, 25, 24, 8, 0]);
  for (const seed of seeds) {
    const facts = pickRound([], ROUND, rng(seed));
    const exact = facts.map((f) => FACTS[f]!.a);
    assert.deepEqual(run("mothshot", { facts, guesses: exact }, ctx(seed)), { score: ROUND * MAX_POINTS });
    const rough = facts.map((f, i) => FACTS[f]!.a * (1 + i * 0.37));
    const want = facts.reduce((s, f, i) => s + mothJudge(rough[i]!, FACTS[f]!.a).points, 0);
    assert.deepEqual(run("mothshot", { facts, guesses: rough }, ctx(seed)), { score: want });
    assert.equal(run("mothshot", { facts, guesses: exact }, ctx(seed, 3000)), null, "terlalu cepat");
    assert.equal(run("mothshot", { facts: [facts[0], ...facts.slice(0, -1)], guesses: exact }, ctx(seed)), null, "soal kembar");
    assert.equal(run("mothshot", { facts, guesses: exact.slice(1) }, ctx(seed)), null, "tebakan kurang");
    assert.equal(run("mothshot", { facts, guesses: [0, ...exact.slice(1)] }, ctx(seed)), null, "tebakan 0");
    assert.equal(run("mothshot", { facts, guesses: [-5, ...exact.slice(1)] }, ctx(seed)), null, "tebakan negatif");
    assert.equal(run("mothshot", { facts, guesses: ["132", ...exact.slice(1)] }, ctx(seed)), null, "tebakan teks");
    assert.equal(run("mothshot", { facts: [...facts.slice(1), 9999], guesses: exact }, ctx(seed)), null, "soal asing");
  }
  assert.equal(run("mothshot", { facts: [0, 1, 2, 3, 4], guesses: [1e-300, 1e300, 5e-324, 1.7e308, 1] }, ctx(1))?.score !== undefined, true, "tebakan ekstrem tetap berhingga");
}

/* ---------------------------------------------------------------- route: skor & tingkat diterima /api/run */
async function testRoute() {
  const realNow = Date.now;
  let ip = 0;
  const post = async (game: string, token: string, data: unknown) => {
    const res = await runPOST(new Request(`http://countdown.test/api/run?game=${game}`, {
      method: "POST",
      body: JSON.stringify({ token, name: "g4bot", data }),
      headers: { host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.0.0.${++ip}` },
    }));
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const ticket = async (game: string) => (await runGET(new Request(`http://countdown.test/api/run?game=${game}`)).json()) as { token: string; seed: number };
  // Ronde "berlangsung" 60 detik: geser jam server sesudah tiket dibuat.
  const later = () => {
    const t0 = realNow();
    Date.now = () => t0 + 60_000;
  };
  try {
    {
      const t = await ticket("wordsearch");
      later();
      const b = makeBoard("sulit", rng(t.seed));
      const finds = b.words.map((w) => [w.cells[0], w.cells[w.cells.length - 1]]);
      const r = await post("wordsearch", t.token, { level: "sulit", finds, hints: 0, secs: 59 });
      assert.deepEqual(r, { status: 200, body: { ok: true, score: 1, best: 59 } }, "wordsearch sulit");
      Date.now = realNow;
    }
    {
      const t = await ticket("mothshot");
      later();
      const facts = pickRound([], ROUND, rng(t.seed));
      const r = await post("mothshot", t.token, { facts, guesses: facts.map((f) => FACTS[f]!.a) });
      assert.deepEqual(r, { status: 200, body: { ok: true, score: 1000 } }, "mothshot");
      Date.now = realNow;
    }
    {
      const t = await ticket("strands");
      later();
      const r = await post("strands", t.token, { paths: randomPuzzle(rng(t.seed)).words.map((w) => w.cells), hints: 1 });
      assert.deepEqual(r, { status: 200, body: { ok: true, score: 1, best: 1 } }, "strands");
      Date.now = realNow;
    }
    {
      const t = await ticket("phrazle");
      later();
      const r = await post("phrazle", t.token, { rows: [lettersOnly(PHRASES[pickPhrase(rng(t.seed))]!.text)] });
      assert.deepEqual(r, { status: 200, body: { ok: true, score: 1, best: 0 } }, "phrazle");
      Date.now = realNow;
    }
    for (const [k, pi] of [0, 0].entries()) {
      const t = await ticket("cryptarithm");
      later();
      const r = await post("cryptarithm", t.token, { puzzle: pi, assign: solve(CRYPTO[pi]!, 1)[0] });
      Date.now = realNow;
      if (k === 0) assert.deepEqual(r, { status: 200, body: { ok: true, score: 1 } }, "cryptarithm");
      else assert.equal(r.status, 409, "soal yang sama tidak dihitung dua kali");
    }
    {
      const t = await ticket("connect");
      later();
      const r = await post("connect", t.token, { puzzle: 0, moves: CONNECT[0]!.map((g) => g.words) });
      assert.deepEqual(r, { status: 200, body: { ok: true, score: 1, best: 0 } }, "connect");
      Date.now = realNow;
    }
    {
      const t = await ticket("connect");
      const r = await post("connect", t.token, { puzzle: 1, moves: CONNECT[1]!.map((g) => g.words) });
      assert.equal(r.status, 400, "connect terlalu cepat");
    }
  } finally {
    Date.now = realNow;
  }
  for (const g of ["connect", "phrazle", "strands", "wordsearch", "cryptarithm", "mothshot"]) {
    assert.ok(VERIFIERS[g]!.mode === "max" ? ROUND * MAX_POINTS <= GAMES[g]!.max : true, `${g}: plafon`);
  }
}

void testRoute().then(() => console.log("test-runs-g4: semua lolos"));

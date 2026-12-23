// Papan peringkat terverifikasi grup G4: connect, phrazle, strands, wordsearch, cryptarithm, mothshot.
// Tiap game: bot memainkan ronde jujur lewat logika yang sama dengan komponen, verify() harus
// memberi skor yang benar; kecurangan (data dipalsukan/digelembungkan, terlalu cepat, rusak, seed
// lain) harus ditolak. connect/phrazle/strands TERSEGEL: verify() menerima { opt, moves } dari token
// (alur HTTP lengkapnya di tests/test-runs-sealed-g4.ts). Jalankan: npx tsx tests/test-runs-g4.ts
import assert from "node:assert/strict";
import { rng } from "../lib/rng";
import type { RunCtx, RunResult, Verifier } from "../lib/runs/types";
import { VERIFIERS } from "../lib/runs/registry";
import { GAMES } from "../lib/leaderboard";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { HINT as C_HINT, HINT_PENALTY as C_PENALTY, encodeUsed, judge as connectJudge } from "../lib/connect";
import { BUNDLED } from "../lib/runs/bank";
import { drawFrom } from "../lib/runs/games/connect";
import { HINT as P_HINT, ROWS as PHRAZLE_ROWS, lettersOnly, pickPhrase } from "../lib/phrazle";
import { HINT as S_HINT, dailyPuzzle } from "../lib/strands";
import { liveDays, puzzleFor } from "../lib/runs/games/strands";
import { HINT_PENALTY, LEVELS, makeBoard, type Difficulty } from "../lib/wordsearch";
import { PUZZLES as CRYPTO, lettersOf, solve } from "../lib/cryptarithm";
import { MAX_POINTS, ROUND, judge as mothJudge, ln, pickRound } from "../lib/mothshot";

const NOW = 1_800_000_000_000;
const CONNECT = BUNDLED.connect;
const ctx = (seed: number, ageMs = 600_000, q?: unknown): RunCtx => ({ seed, issuedAt: NOW - ageMs, now: NOW, ageMs, q });
// Soal di dalam token (SealedSpec.draw), dari bank yang sama dengan server.
const puzzleIndex = (seed: number, opt: string) => drawFrom(CONNECT, seed, opt).i;
const phraseOf = (seed: number) => pickPhrase(BUNDLED.phrazle, rng(seed));
const cctx = (seed: number) => ctx(seed, undefined, drawFrom(CONNECT, seed, ""));
const pctx = (seed: number) => ctx(seed, undefined, phraseOf(seed));
const run = (game: string, data: unknown, c: RunCtx) => {
  const v = VERIFIERS[game] as Verifier;
  return v.verify(JSON.parse(JSON.stringify(data)), c) as RunResult | null;
};
const seeds = Array.from({ length: 12 }, (_, i) => (Math.imul(i + 1, 2654435761) >>> 0));

for (const g of ["connect", "phrazle", "strands", "wordsearch", "cryptarithm", "mothshot"]) {
  assert.ok(VERIFIERS[g], `${g}: verifier terpasang`);
}

/* ---------------------------------------------------------------- connect (tersegel) */
for (const seed of seeds.slice(0, 4)) {
  const pi = puzzleIndex(seed, "");
  const p = CONNECT[pi]!;
  const d = (moves: unknown[], opt = "") => ({ opt, moves });
  // Satu salah (3 dari kuning + 1 dari hijau = "tinggal satu"), satu petunjuk, lalu keempat grup.
  const wrong = [...p[0]!.words.slice(0, 3), p[1]!.words[0]!];
  assert.equal(connectJudge(p, wrong, []).kind, "oneaway");
  const moves = [wrong, C_HINT, ...p.map((g) => [...g.words].reverse())];
  assert.deepEqual(run("connect", d(moves), cctx(seed)), { score: 1, best: 600 + C_PENALTY, round: `s${pi}`, level: "waktu" });
  // Waktu berhenti di langkah terakhir, bukan saat kiriman tiba.
  assert.equal(run("connect", d(moves), { ...cctx(seed), lastAt: cctx(seed).issuedAt + 30_900 })?.best, 30 + C_PENALTY);
  const lose = p[1]!.words.map((w) => [...p[0]!.words.slice(0, 3), w]);
  assert.deepEqual(run("connect", d(lose), cctx(seed)), { score: 0, round: `s${pi}`, level: "waktu" }, "kalah tetap tercatat");
  assert.equal(run("connect", d(moves.slice(0, 3)), cctx(seed)), null, "belum selesai");
  assert.equal(run("connect", d([...moves, wrong]), cctx(seed)), null, "langkah setelah menang");
  assert.equal(run("connect", d([wrong, wrong, ...p.map((g) => g.words)]), cctx(seed)), null, "tebakan sama dua kali");
  assert.equal(run("connect", d([...lose, p[0]!.words]), cctx(seed)), null, "langkah setelah kalah");
  assert.equal(run("connect", d([p[0]!.words, p[0]!.words, ...p.slice(1).map((g) => g.words)]), cctx(seed)), null, "grup terpecahkan dipakai lagi");
  assert.equal(run("connect", d([["A", "B", "C", "D"], ...moves]), cctx(seed)), null, "kata asing");
  assert.equal(run("connect", d(Array(5).fill(C_HINT)), cctx(seed)), null, "petunjuk kebanyakan");
  const other = seeds.find((s) => puzzleIndex(s, "") !== pi)!;
  assert.equal(run("connect", d(moves), cctx(other)), null, "seed lain = soal lain");
  assert.equal(run("connect", { opt: "", moves: 5 }, cctx(seed)), null, "rusak");
  assert.equal(run("connect", null, cctx(seed)), null);
}
{
  // Pilihan ronde = soal yang sudah dimainkan: server memilih yang belum.
  const all = CONNECT.map((_, i) => i);
  for (const seed of seeds) assert.equal(puzzleIndex(seed, encodeUsed(all.filter((i) => i !== 5))), 5, "satu-satunya soal tersisa");
  const opt = VERIFIERS.connect!.sealed!.opt!;
  assert.equal(opt("zz"), null, "pilihan asing");
  assert.equal(opt("f".repeat(40)), null, "pilihan kepanjangan");
  assert.equal(opt("F"), null, "huruf besar ditolak (kanonik)");
  assert.equal(opt("f0"), "f", "kanonik");
  assert.equal(opt(""), "");
}

/* ---------------------------------------------------------------- phrazle (tersegel) */
for (const seed of seeds) {
  const answer = lettersOnly(phraseOf(seed).text);
  const miss = "Z".repeat(answer.length);
  const d = (moves: unknown[]) => ({ opt: "", moves });
  assert.deepEqual(run("phrazle", d([miss, answer]), pctx(seed)), { score: 1, best: 1 });
  assert.deepEqual(run("phrazle", d([answer]), pctx(seed)), { score: 1, best: 0 });
  assert.deepEqual(run("phrazle", d([P_HINT, miss, P_HINT, answer]), pctx(seed)), { score: 1, best: 1 }, "petunjuk tidak mengubah skor");
  assert.deepEqual(run("phrazle", d(Array(PHRAZLE_ROWS).fill(miss)), pctx(seed)), { score: 0 }, "kalah");
  assert.equal(run("phrazle", d([miss]), pctx(seed)), null, "belum selesai");
  assert.equal(run("phrazle", d([answer, answer]), pctx(seed)), null, "baris setelah menang");
  assert.equal(run("phrazle", d([P_HINT, P_HINT, P_HINT, answer]), pctx(seed)), null, "petunjuk kebanyakan");
  assert.equal(run("phrazle", d(Array(PHRAZLE_ROWS + 1).fill(miss)), pctx(seed)), null, "baris kebanyakan");
  assert.equal(run("phrazle", d([answer.toLowerCase()]), pctx(seed)), null, "huruf kecil");
  assert.equal(run("phrazle", d([answer + "A"]), pctx(seed)), null, "panjang salah");
  const other = seeds.find((s) => lettersOnly(phraseOf(s).text) !== answer)!;
  assert.equal(run("phrazle", d([answer]), pctx(other)), null, "seed lain");
}
assert.equal(run("phrazle", { opt: "", moves: [["A"]] }, pctx(1)), null, "rusak");

/* ---------------------------------------------------------------- strands (tersegel) */
for (const seed of seeds.slice(0, 6)) {
  const p = puzzleFor(seed, "");
  // Bot: seret tiap kata tema sesuai jalurnya di papan (sama seperti pemain di komponen).
  const paths = p.words.map((w) => w.cells);
  const d = (moves: unknown[]) => ({ opt: "", moves });
  assert.deepEqual(run("strands", d(paths), ctx(seed)), { score: 1, best: 0, level: "bebas" });
  assert.equal(run("strands", d(paths.slice(1)), ctx(seed)), null, "kata kurang");
  assert.equal(run("strands", d([...paths.slice(1), paths[1]]), ctx(seed)), null, "kata ganda");
  assert.equal(run("strands", d([[...paths[0]!].reverse(), ...paths.slice(1)]), ctx(seed)), null, "dieja terbalik");
  assert.equal(run("strands", d([S_HINT, ...paths]), ctx(seed)), null, "petunjuk tanpa 3 kata lain");
  assert.equal(run("strands", d(paths), ctx((seed ^ 0x5bd1e995) >>> 0)), null, "seed lain");
}
{
  const day = liveDays(NOW)[0]!;
  const p = puzzleFor(0, day);
  assert.deepEqual(puzzleFor(12345, day).grid, p.grid, "Harian: papan sama untuk semua tiket");
  assert.notDeepEqual(p.grid, dailyPuzzle(day).grid, "Harian berperingkat tidak sama dengan papan publik");
  const paths = p.words.map((w) => w.cells);
  assert.deepEqual(run("strands", { opt: day, moves: paths }, ctx(7)), { score: 1, best: 0, level: "harian", round: `d${day}` }, "harian");
  assert.equal(run("strands", { opt: "2020-01-01", moves: puzzleFor(0, "2020-01-01").words.map((w) => w.cells) }, ctx(7)), null, "tanggal lama");
  assert.equal(run("strands", { opt: "__proto__", moves: paths }, ctx(7)), null);
  assert.equal(run("strands", { opt: "", moves: [[0, 2, 3, 4]] }, ctx(7)), null, "tidak bertetangga");
  assert.equal(run("strands", { opt: "", moves: "x" }, ctx(7)), null, "rusak");
}

/* ---------------------------------------------------------------- wordsearch */
for (const level of Object.keys(LEVELS) as Difficulty[]) {
  for (const seed of seeds.slice(0, 4)) {
    const b = makeBoard(level, rng(seed));
    // Bot: seret tiap kata, separuh dari ujung ke pangkal (pilihan terbalik juga sah di komponen).
    const finds = b.words.map((w, i) => (i % 2 ? [w.cells[w.cells.length - 1], w.cells[0]] : [w.cells[0], w.cells[w.cells.length - 1]]));
    const c = ctx(seed, 40_400);
    const r = run("wordsearch", { level, finds, hints: 1, secs: 39 }, c);
    {
      assert.deepEqual(r, { score: 1, best: 39 + HINT_PENALTY, level }, "jam klien dalam batas");
      assert.equal(run("wordsearch", { level, finds, hints: 0, secs: 5 }, c)?.best, 40, "klaim terlalu cepat -> jam server");
      assert.equal(run("wordsearch", { level, finds, hints: 0, secs: 99 }, c)?.best, 40, "klaim lebih lama dari tiket -> jam server");
      assert.equal(run("wordsearch", { level, finds, hints: 0 }, c)?.best, 40, "tanpa secs -> jam server");
    }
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
    const q = pickRound(BUNDLED.mothshot, rng(seed));
    const c = ctx(seed, undefined, q);
    const exact = q.map((f) => f.a);
    assert.deepEqual(run("mothshot", { opt: "", moves: exact }, c), { score: ROUND * MAX_POINTS });
    const rough = q.map((f, i) => f.a * (1 + i * 0.37));
    const want = q.reduce((n, f, i) => n + mothJudge(rough[i]!, f.a).points, 0);
    assert.deepEqual(run("mothshot", { opt: "", moves: rough }, c), { score: want });
    for (const moves of [exact.slice(1), [...exact, 1], [0, ...exact.slice(1)], [-5, ...exact.slice(1)], ["132", ...exact.slice(1)], "x"])
      assert.equal(run("mothshot", { opt: "", moves }, c), null, "tebakan tidak sah");
    // Bentuk lama (soal dipilih klien) tidak diterima lagi.
    assert.equal(run("mothshot", { facts: [0, 1, 2, 3, 4], guesses: exact }, c), null, "soal dari klien");
  }
}

/* ---------------------------------------------------------------- route: skor & tingkat diterima /api/run */
async function testRoute() {
  const realNow = Date.now;
  let ip = 0;
  const post = async (game: string, token: string, data: unknown) => {
    const res = await runPOST(new Request(`http://countdown.test/api/run?game=${game}`, {
      method: "POST",
      body: JSON.stringify({ token, name: "g4bot", key: "0".repeat(32), data }),
      headers: { host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.0.0.${++ip}` },
    }));
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const ticket = async (game: string) => (await (await runGET(new Request(`http://countdown.test/api/run?game=${game}`))).json()) as { token: string; seed: number };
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
      assert.deepEqual(r, { status: 200, body: { ok: true, score: 1, best: 59, level: "sulit" } }, "wordsearch sulit");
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
    // Game tersegel: tiket tanpa seed (soal & penilaian di server, lihat test-runs-sealed-g4.ts).
    for (const g of ["connect", "phrazle", "strands", "mothshot"]) {
      const t = (await ticket(g)) as Record<string, unknown>;
      assert.equal(t.sealed, true, `${g}: tersegel`);
      assert.ok(!("seed" in t), `${g}: seed tidak dikirim`);
    }
  } finally {
    Date.now = realNow;
  }
  for (const g of ["connect", "phrazle", "strands", "wordsearch", "cryptarithm", "mothshot"]) {
    assert.ok(VERIFIERS[g]!.mode === "max" ? ROUND * MAX_POINTS <= GAMES[g]!.max : true, `${g}: plafon`);
  }
}

void testRoute().then(() => console.log("test-runs-g4: semua lolos"));

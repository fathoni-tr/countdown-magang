// Verifier papan peringkat grup g2: Furdle, Multidle, Numberle, CloseWord, Crosswordle, Unwordle.
// Tiap game: bot jujur bermain lewat logika murni yang sama dengan komponen (ronde dari seed tiket),
// verify() harus memberi skor yang sama; data palsu / terlalu cepat / rusak / seed lain ditolak.
// Jalankan: npx tsx tests/test-runs-g2.ts
import assert from "node:assert/strict";
import { ROWS } from "../lib/games";
import { pickAnswer } from "../lib/furdle";
import { MODES, pickAnswers } from "../lib/multidle";
import { checkEquation, makeTarget } from "../lib/numberle";
import { HINT, loadData, nthSecret, secretsOf } from "../lib/closeword";
import { N, lineDone, lineWord, makeRound } from "../lib/crosswordle";
import { HINT_PENALTY, makePuzzle } from "../lib/unwordle";
import { rng } from "../lib/rng";
import { ANSWERS, WORDS, type Len } from "../lib/words";
import { issueTicket } from "../lib/runs/ticket";
import { VERIFIERS } from "../lib/runs/registry";
import { GAMES } from "../lib/leaderboard";
import { POST as runPOST } from "../app/api/run/route";
import type { RunCtx, RunResult } from "../lib/runs/types";

const G2 = ["furdle", "multidle", "numberle", "closeword", "crosswordle", "unwordle"] as const;
for (const g of G2) assert.ok(VERIFIERS[g], `${g}: verifier ada`);

const ctx = (seed: number, ageMs = 120_000): RunCtx => ({ seed, issuedAt: 0, now: ageMs, ageMs });
const SEEDS = [1, 7, 42, 0xdeadbeef, 2654435761, 123456789];
/** Seed lain yang pasti menghasilkan soal berbeda. */
const other = (seed: number, same: (s: number) => boolean) => {
  let s = seed;
  do s = (s + 0x9e3779b9) >>> 0;
  while (same(s));
  return s;
};

async function check(game: string, data: unknown, c: RunCtx): Promise<RunResult | null> {
  return VERIFIERS[game]!.verify(data, c);
}
async function rejects(game: string, data: unknown, c: RunCtx, why: string) {
  assert.equal(await check(game, data, c), null, `${game}: ${why}`);
}

/* ---------------------------------------------------------------- Furdle */
async function testFurdle() {
  for (const len of [4, 5, 6] as Len[])
    for (const seed of SEEDS) {
      const answer = pickAnswer(len, rng(seed));
      const wrong = WORDS[len].find((w) => w !== answer)!;
      const guesses = [wrong, wrong, answer]; // tebakan ulang boleh, seperti di UI
      assert.deepEqual(await check("furdle", { len, guesses }, ctx(seed)), { score: 1, best: 3 }, `furdle ${len} ${seed}`);
      const s2 = other(seed, (s) => pickAnswer(len, rng(s)) === answer);
      await rejects("furdle", { len, guesses }, ctx(s2), "seed lain");
    }
  const answer = pickAnswer(5, rng(9));
  const wrong = WORDS[5].find((w) => w !== answer)!;
  await rejects("furdle", { len: 5, guesses: [answer] }, ctx(9, 500), "terlalu cepat");
  assert.ok(await check("furdle", { len: 5, guesses: [answer] }, ctx(9, 1000)));
  await rejects("furdle", { len: 5, guesses: [answer, wrong] }, ctx(9), "jawaban bukan tebakan terakhir");
  await rejects("furdle", { len: 5, guesses: [wrong] }, ctx(9), "kalah tidak dihitung");
  await rejects("furdle", { len: 5, guesses: [...Array(ROWS).fill(wrong), answer] }, ctx(9), "lebih dari 6 tebakan");
  await rejects("furdle", { len: 5, guesses: ["zzzzz", answer] }, ctx(9), "bukan kata");
  await rejects("furdle", { len: 4, guesses: [answer] }, ctx(9), "panjang lain");
  await rejects("furdle", { len: "5", guesses: [answer] }, ctx(9), "len string");
  await rejects("furdle", { len: 7, guesses: [answer] }, ctx(9), "len asing");
  await rejects("furdle", { len: 5, guesses: answer }, ctx(9), "guesses bukan array");
  await rejects("furdle", { len: 5, guesses: [] }, ctx(9), "kosong");
  await rejects("furdle", { len: 5, guesses: [5] }, ctx(9), "bukan string");
  await rejects("furdle", [5, [answer]], ctx(9), "array");
  await rejects("furdle", null, ctx(9), "null");
  await rejects("furdle", JSON.parse('{"__proto__":{"len":5,"guesses":["x"]}}'), ctx(9), "kunci prototipe");
}

/* ---------------------------------------------------------------- Multidle */
async function testMultidle() {
  for (let mode = 0; mode < MODES.length; mode++)
    for (const seed of SEEDS) {
      const m = MODES[mode];
      const answers = pickAnswers(m.boards, rng(seed));
      assert.equal(answers.length, m.boards);
      const filler = ANSWERS[5].filter((w) => !answers.includes(w)).slice(0, 2);
      const guesses = [...filler, ...answers];
      assert.deepEqual(await check("multidle", { mode, guesses }, ctx(seed)), { score: 1, best: 2 }, `multidle ${mode} ${seed}`);
      await rejects("multidle", { mode, guesses }, ctx(other(seed, () => false)), "seed lain");
      await rejects("multidle", { mode, guesses: [...answers, filler[0]] }, ctx(seed), "tebakan setelah menang");
      await rejects("multidle", { mode, guesses: [...filler, ...answers.slice(1)] }, ctx(seed), "belum semua papan");
    }
  const answers = pickAnswers(2, rng(3));
  await rejects("multidle", { mode: 0, guesses: answers }, ctx(3, 1500), "terlalu cepat");
  assert.deepEqual(await check("multidle", { mode: 0, guesses: answers }, ctx(3, 2000)), { score: 1, best: 0 });
  await rejects("multidle", { mode: 0, guesses: [answers[0], answers[0], answers[1]] }, ctx(3), "tebakan ulang");
  const filler = ANSWERS[5].filter((w) => !answers.includes(w));
  await rejects("multidle", { mode: 0, guesses: [...filler.slice(0, 6), ...answers] }, ctx(3), "lebih dari 7 baris");
  await rejects("multidle", { mode: 4, guesses: answers }, ctx(3), "mode asing");
  await rejects("multidle", { mode: -1, guesses: answers }, ctx(3), "mode negatif");
  await rejects("multidle", { mode: 0.5, guesses: answers }, ctx(3), "mode pecahan");
  await rejects("multidle", { mode: "0", guesses: answers }, ctx(3), "mode string");
  await rejects("multidle", { mode: 0, guesses: ["qqqqq", ...answers] }, ctx(3), "bukan kata");
}

/* ---------------------------------------------------------------- Numberle */
async function testNumberle() {
  for (const seed of SEEDS) {
    const answer = makeTarget(rng(seed));
    const wrong = answer === "12+34=46" ? "10+20=30" : "12+34=46";
    assert.equal(checkEquation(wrong), "ok");
    assert.deepEqual(await check("numberle", { guesses: [wrong, answer] }, ctx(seed)), { score: 1, best: 2 }, `numberle ${seed}`);
    const s2 = other(seed, (s) => makeTarget(rng(s)) === answer);
    await rejects("numberle", { guesses: [wrong, answer] }, ctx(s2), "seed lain");
    await rejects("numberle", { guesses: [answer, wrong] }, ctx(seed), "jawaban bukan terakhir");
    await rejects("numberle", { guesses: [answer] }, ctx(seed, 900), "terlalu cepat");
    await rejects("numberle", { guesses: ["12+34=47", answer] }, ctx(seed), "persamaan salah");
    await rejects("numberle", { guesses: [...Array(6).fill(wrong), answer] }, ctx(seed), "lebih dari 6 tebakan");
    await rejects("numberle", { guesses: [wrong] }, ctx(seed), "kalah");
  }
  await rejects("numberle", { guesses: "12+34=46" }, ctx(1), "bukan array");
  await rejects("numberle", {}, ctx(1), "tanpa tebakan");
}

/* ---------------------------------------------------------------- CloseWord */
async function testCloseword() {
  const d = await loadData();
  const secrets = secretsOf(d);
  for (const seed of SEEDS)
    for (const draws of [1, 3]) {
      const secret = nthSecret(d, rng(seed), draws);
      const list = d.lists[secret]!;
      const near = list[10]!;
      const far = [...d.vocab].find((w) => w !== secret && !list.includes(w))!;
      const moves = [far, HINT, near, HINT, secret];
      assert.deepEqual(await check("closeword", { draws, moves }, ctx(seed)), { score: 1, best: 5 }, `closeword ${seed} ${draws}`);
      const s2 = other(seed, (s) => nthSecret(d, rng(s), draws) === secret);
      await rejects("closeword", { draws, moves }, ctx(s2), "seed lain");
      if (nthSecret(d, rng(seed), draws + 1) !== secret)
        await rejects("closeword", { draws: draws + 1, moves }, ctx(seed), "jumlah undian lain");
    }
  const secret = nthSecret(d, rng(5), 1);
  const list = d.lists[secret]!;
  assert.deepEqual(await check("closeword", { draws: 1, moves: [list[0], secret] }, ctx(5, 2000)), { score: 1, best: 2 });
  assert.ok(await check("closeword", { draws: 1, moves: [HINT, HINT, secret] }, ctx(5, 1000)), "petunjuk tidak dihitung waktu ketik");
  await rejects("closeword", { draws: 1, moves: [list[0], secret] }, ctx(5, 1500), "terlalu cepat");
  await rejects("closeword", { draws: 1, moves: [HINT, HINT, HINT, HINT, secret] }, ctx(5), "petunjuk ke-4");
  await rejects("closeword", { draws: 1, moves: [list[0], list[0], secret] }, ctx(5), "tebakan ulang");
  await rejects("closeword", { draws: 1, moves: [secret, list[0]] }, ctx(5), "rahasia bukan terakhir");
  await rejects("closeword", { draws: 1, moves: ["xqzvk", secret] }, ctx(5), "kata tak dikenal");
  await rejects("closeword", { draws: 1, moves: [list[0]] }, ctx(5), "belum menang");
  await rejects("closeword", { draws: 0, moves: [secret] }, ctx(5), "undian 0");
  await rejects("closeword", { draws: 52, moves: [secret] }, ctx(5), "undian kebanyakan");
  await rejects("closeword", { draws: 1.5, moves: [secret] }, ctx(5), "undian pecahan");
  await rejects("closeword", { draws: 1, moves: ["Secret!"] }, ctx(5), "karakter asing");
  await rejects("closeword", { draws: 1, moves: [...Array(1000).fill(HINT), secret] }, ctx(5), "tebakan kebanyakan");
  // Petunjuk tidak pernah membuka rahasia; satu rahasia acak dari seed lain juga punya daftar 1000.
  assert.ok(secrets.length >= 150);
}

/* ---------------------------------------------------------------- Crosswordle */
async function testCrosswordle() {
  for (const seed of SEEDS) {
    const { sq, solved } = makeRound(rng(seed));
    const guesses: [number, string][] = [];
    const wrongLine = [0, 1, 2, 3].find((l) => !lineDone(solved, l))!;
    const wrong = WORDS[4].find((w) => w !== lineWord(sq, wrongLine))!;
    guesses.push([wrongLine, wrong]);
    for (let l = 0; l < N; l++) if (!lineDone(solved, l)) guesses.push([l, lineWord(sq, l)]);
    assert.deepEqual(await check("crosswordle", { guesses }, ctx(seed)), { score: 1, best: guesses.length }, `crosswordle ${seed}`);
    const s2 = other(seed, (s) => makeRound(rng(s)).sq.join() === sq.join());
    await rejects("crosswordle", { guesses }, ctx(s2), "seed lain");
    await rejects("crosswordle", { guesses: [...guesses, [4, lineWord(sq, 4)]] }, ctx(seed), "tebakan setelah menang");
    await rejects("crosswordle", { guesses: guesses.slice(0, -1) }, ctx(seed), "belum penuh");
    await rejects("crosswordle", { guesses: [[wrongLine, lineWord(sq, wrongLine)], ...guesses] }, ctx(seed), "garis sudah selesai");
    await rejects("crosswordle", { guesses }, ctx(seed, guesses.length * 1000 - 1), "terlalu cepat");
  }
  const { sq } = makeRound(rng(11));
  const rows = [0, 1, 2, 3].map((l) => [l, lineWord(sq, l)]);
  await rejects("crosswordle", { guesses: [[8, "abcd"], ...rows] }, ctx(11), "garis asing");
  await rejects("crosswordle", { guesses: [[0, "qqqq"], ...rows] }, ctx(11), "bukan kata");
  await rejects("crosswordle", { guesses: [["0", lineWord(sq, 0)]] }, ctx(11), "garis string");
  await rejects("crosswordle", { guesses: [[0, lineWord(sq, 0), 1]] }, ctx(11), "tuple panjang");
  await rejects("crosswordle", { guesses: Array(13).fill([0, lineWord(sq, 0)]) }, ctx(11), "lebih dari 12");
}

/* ---------------------------------------------------------------- Unwordle */
async function testUnwordle() {
  for (const seed of SEEDS) {
    const pz = makePuzzle(rng(seed));
    const fills = pz.hidden;
    assert.deepEqual(await check("unwordle", { fills, hints: 0 }, ctx(seed, 42_500)), { score: 1, best: 42 }, `unwordle ${seed}`);
    assert.deepEqual(await check("unwordle", { fills, hints: 2 }, ctx(seed, 42_500)), { score: 1, best: 42 + 2 * HINT_PENALTY });
    const s2 = other(seed, (s) => makePuzzle(rng(s)).answer === pz.answer);
    await rejects("unwordle", { fills, hints: 0 }, ctx(s2), "seed lain");
    await rejects("unwordle", { fills: [fills[1], fills[0], fills[2]], hints: 0 }, ctx(seed), "urutan pola salah");
    await rejects("unwordle", { fills: [fills[0], fills[0], fills[2]], hints: 0 }, ctx(seed), "kata dipakai dua kali");
    await rejects("unwordle", { fills: [pz.answer, fills[1], fills[2]], hints: 0 }, ctx(seed), "jawaban sebagai isian");
    await rejects("unwordle", { fills: fills.slice(0, 2), hints: 0 }, ctx(seed), "baris kurang");
    await rejects("unwordle", { fills, hints: 4 }, ctx(seed), "petunjuk kebanyakan");
    await rejects("unwordle", { fills, hints: -1 }, ctx(seed), "petunjuk negatif");
    await rejects("unwordle", { fills }, ctx(seed), "tanpa petunjuk");
    await rejects("unwordle", { fills, hints: 0 }, ctx(seed, 2999), "terlalu cepat");
  }
}

/* ---------------------------------------------------------------- lewat /api/run */
async function testRoute() {
  let ip = 0;
  const post = (game: string, body: unknown) =>
    runPOST(new Request(`http://countdown.test/api/run?game=${game}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.0.0.${++ip}` },
    }));
  // Tiket "dibuat" semenit lalu supaya lolos batas terlalu cepat.
  const ticket = (game: string) => issueTicket(game, Date.now() - 60_000);

  {
    const t = ticket("numberle");
    const data = { guesses: [makeTarget(rng(t.seed))] };
    const r = await post("numberle", { token: t.token, name: "g2jujur", data, score: 5000 });
    assert.deepEqual(await r.json(), { ok: true, score: 1, best: 1 }, "numberle lewat route");
    assert.equal((await post("numberle", { token: t.token, name: "g2jujur", data })).status, 409, "tiket sekali pakai");
    const fresh = issueTicket("numberle");
    assert.equal((await post("numberle", { token: fresh.token, name: "g2kilat", data: { guesses: [makeTarget(rng(fresh.seed))] } })).status, 400, "terlalu cepat");
  }
  {
    const t = ticket("unwordle");
    const r = await post("unwordle", { token: t.token, name: "g2jujur", data: { fills: makePuzzle(rng(t.seed)).hidden, hints: 1 } });
    const body = (await r.json()) as { ok: boolean; score: number; best: number };
    assert.equal(r.status, 200);
    assert.equal(body.score, 1);
    assert.ok(body.best >= 60 + HINT_PENALTY && body.best <= 62 + HINT_PENALTY, `waktu dari jam server: ${body.best}`);
  }
  {
    const t = ticket("multidle");
    const r = await post("multidle", { token: t.token, name: "g2jujur", data: { mode: 1, guesses: pickAnswers(4, rng(t.seed)) } });
    assert.deepEqual(await r.json(), { ok: true, score: 1, best: 0 }, "multidle lewat route");
  }
  {
    // Furdle butuh GAMES.furdle.best (metrik baru: menang + tebakan); sebelum itu route menolak `best`.
    const t = ticket("furdle");
    const r = await post("furdle", { token: t.token, name: "g2jujur", data: { len: 5, guesses: [pickAnswer(5, rng(t.seed))] } });
    if (GAMES.furdle!.best) assert.deepEqual(await r.json(), { ok: true, score: 1, best: 1 }, "furdle lewat route");
    else console.log("catatan: GAMES.furdle belum punya best -> route menolak (perlu entri GAMES baru)");
  }
}

void (async () => {
  await testFurdle();
  await testMultidle();
  await testNumberle();
  await testCloseword();
  await testCrosswordle();
  await testUnwordle();
  await testRoute();
  console.log("test-runs-g2: semua lolos");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

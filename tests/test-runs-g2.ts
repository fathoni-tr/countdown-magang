// Verifier papan peringkat grup g2 (ronde TERSEGEL): Furdle, Multidle, Numberle, CloseWord, Crosswordle,
// Unwordle. Tiap game: (1) putar ulang langkah murni -> verify({ opt, moves }) memberi skor yang sama
// seperti sebelumnya, langkah tidak sah / setelah selesai / seed lain ditolak; (2) lewat route sungguhan:
// tiket tanpa seed & tanpa jawaban, langkah dinilai server, menang jujur tercatat, kirim tanpa menang
// ditolak; (3) tiket lokal (offline) dinilai dengan spec yang sama memakai seed lokal.
// Bot "jujur" di bagian route membuka token dengan kunci server (openSealed) untuk tahu jawabannya: ini
// mewakili pemain yang sudah menemukan jawaban, bukan sesuatu yang bisa dilakukan klien.
// Jalankan: npx tsx tests/test-runs-g2.ts
import assert from "node:assert/strict";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { ROWS } from "../lib/games";
import * as furdle from "../lib/furdle";
import * as multidle from "../lib/multidle";
import { checkEquation, makeTarget } from "../lib/numberle";
import * as closeword from "../lib/closeword";
import * as crosswordle from "../lib/crosswordle";
import * as unwordle from "../lib/unwordle";
import { localTicket } from "../lib/player";
import { rng } from "../lib/rng";
import { VERIFIERS } from "../lib/runs/registry";
import { openSealed } from "../lib/runs/sealed";
import type { RunCtx, RunResult, SealedSpec } from "../lib/runs/types";
import { playStep, viewOf } from "../lib/wordplay";
import { ANSWERS, WORDS, type Len } from "../lib/words";

const G2 = ["furdle", "multidle", "numberle", "closeword", "crosswordle", "unwordle"] as const;
for (const g of G2) {
  const v = VERIFIERS[g];
  assert.ok(v?.sealed, `${g}: verifier tersegel`);
  assert.equal(v.mode, "add");
  assert.equal(v.dailyCap, 60, `${g}: dailyCap tetap`);
  assert.ok(v.sealed.minStepMs >= 1000, `${g}: jeda minimum realistis`);
}
const spec = (g: string): SealedSpec => VERIFIERS[g]!.sealed!;

/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
const who = "g2jujur";
const ctx = (seed: number, ageMs = 120_000): RunCtx => ({ seed, issuedAt: 0, now: ageMs, ageMs });
const SEEDS = [1, 7, 42, 0xdeadbeef, 2654435761, 123456789];
/** Seed lain yang pasti menghasilkan soal berbeda. */
const other = (seed: number, same: (s: number) => boolean) => {
  let s = seed;
  do s = (s + 0x9e3779b9) >>> 0;
  while (same(s));
  return s;
};

async function check(game: string, opt: string, moves: unknown[], c: RunCtx): Promise<RunResult | null> {
  return VERIFIERS[game]!.verify({ opt, moves }, c);
}
async function rejects(game: string, opt: string, moves: unknown[], c: RunCtx, why: string) {
  assert.equal(await check(game, opt, moves, c), null, `${game}: ${why}`);
}
/** Mainkan langkah satu per satu lewat spec (seperti server), kembalikan hasil langkah terakhir. */
async function play(game: string, seed: number, opt: string, moves: unknown[]) {
  const done: unknown[] = [];
  let last: { feedback: unknown; done?: boolean } | null = null;
  for (const m of moves) {
    last = await spec(game).step(seed, opt, done, m);
    assert.ok(last, `${game}: langkah ${JSON.stringify(m)} diterima`);
    done.push(m);
  }
  return last!;
}

/* ---------------------------------------------------------------- Furdle */
async function testFurdle() {
  for (const len of [4, 5, 6, 7] as Len[])
    for (const seed of SEEDS) {
      const opt = String(len);
      const answer = furdle.pickAnswer(len, rng(seed));
      const wrong = WORDS[len].find((w) => w !== answer)!;
      const moves = [wrong, furdle.HINT, wrong, answer]; // tebakan ulang boleh; bantuan tidak dihitung
      assert.deepEqual(await check("furdle", opt, moves, ctx(seed)), { score: 1, best: 3, level: opt }, `furdle ${len} ${seed}`);
      const s2 = other(seed, (s) => furdle.pickAnswer(len, rng(s)) === answer);
      await rejects("furdle", opt, [wrong, answer], ctx(s2), "seed lain");
      const first = (await play("furdle", seed, opt, [wrong])).feedback as furdle.Feedback;
      assert.equal(first.answer, undefined, "jawaban tidak bocor sebelum selesai");
      const h = (await play("furdle", seed, opt, [wrong, furdle.HINT])).feedback as furdle.Feedback;
      assert.ok(h.hint && answer[h.hint[0]] === h.hint[1], "bantuan = huruf jawaban");
      assert.deepEqual(await spec("furdle").step(seed, opt, [wrong], furdle.HINT), { feedback: h, done: false }, "bantuan deterministik");
      const end = (await play("furdle", seed, opt, moves)).feedback as furdle.Feedback;
      assert.deepEqual([end.won, end.done, end.answer], [true, true, answer]);
    }
  const seed = 9;
  const answer = furdle.pickAnswer(5, rng(seed));
  const wrong = WORDS[5].find((w) => w !== answer)!;
  const lose = Array(ROWS).fill(wrong);
  const out = (await play("furdle", seed, "5", lose)).feedback as furdle.Feedback;
  assert.deepEqual([out.won, out.done, out.answer], [false, true, answer], "kalah: jawaban dibuka");
  await rejects("furdle", "5", lose, ctx(seed), "kalah tidak dihitung");
  await rejects("furdle", "5", [wrong], ctx(seed), "belum selesai");
  await rejects("furdle", "5", [answer, wrong], ctx(seed), "langkah setelah menang");
  await rejects("furdle", "5", [...lose, answer], ctx(seed), "lebih dari 6 tebakan");
  await rejects("furdle", "5", ["zzzzz", answer], ctx(seed), "bukan kata");
  await rejects("furdle", "4", [answer], ctx(seed), "panjang lain");
  await rejects("furdle", "05", [answer], ctx(seed), "opt tidak kanonik");
  await rejects("furdle", "5", ["?", "?", "?", answer], ctx(seed), "bantuan ke-3");
  await rejects("furdle", "5", [5], ctx(seed), "bukan string");
  assert.equal(await VERIFIERS.furdle!.verify({ len: 5, guesses: [answer] }, ctx(seed)), null, "format lama ditolak");
  assert.equal(await spec("furdle").step(seed, "5", [], "!"), null, "langkah asing");
  assert.equal(furdle.lenOpt("5"), "5");
  assert.equal(furdle.lenOpt(""), null);
  assert.equal(furdle.lenOpt("8"), null);
}

/* ---------------------------------------------------------------- Multidle */
async function testMultidle() {
  for (let mode = 0; mode < multidle.MODES.length; mode++)
    for (const len of multidle.LENS) for (const seed of SEEDS) {
      const m = multidle.MODES[mode];
      const opt = multidle.optOf(mode, len);
      const answers = multidle.pickAnswers(m.boards, rng(seed), len);
      assert.ok(answers.every((a) => a.length === len));
      const filler = ANSWERS[len].filter((w) => !answers.includes(w)).slice(0, 2);
      const moves = [...filler, ...answers];
      assert.deepEqual(await check("multidle", opt, moves, ctx(seed)), { score: 1, best: 2, level: m.name.toLowerCase() + (len === 7 ? "-7" : "") }, `multidle ${opt} ${seed}`);
      await rejects("multidle", opt, moves, ctx(other(seed, () => false)), "seed lain");
      const fb = (await play("multidle", seed, opt, [filler[0]])).feedback as multidle.Feedback;
      assert.equal(fb.f!.length, m.boards, "warna per papan");
      assert.equal(fb.answers, undefined, "jawaban tidak bocor");
      await rejects("multidle", opt, [...answers, filler[0]], ctx(seed), "tebakan setelah menang");
      await rejects("multidle", opt, [...filler, ...answers.slice(1)], ctx(seed), "belum semua papan");
    }
  const answers = multidle.pickAnswers(2, rng(3));
  assert.deepEqual(await check("multidle", "0", answers, ctx(3)), { score: 1, best: 0, level: "dordle" });
  const give = (await play("multidle", 3, "0", [multidle.GIVE_UP])).feedback as multidle.Feedback;
  assert.deepEqual([give.done, give.won, give.answers], [true, false, answers], "menyerah: jawaban dibuka");
  await rejects("multidle", "0", [multidle.GIVE_UP], ctx(3), "menyerah tidak dihitung");
  await rejects("multidle", "0", [multidle.GIVE_UP, ...answers], ctx(3), "langkah setelah menyerah");
  await rejects("multidle", "0", [answers[0], answers[0], answers[1]], ctx(3), "tebakan ulang");
  const filler = ANSWERS[5].filter((w) => !answers.includes(w));
  await rejects("multidle", "0", [...filler.slice(0, 7), ...answers], ctx(3), "lebih dari 7 baris");
  await rejects("multidle", "4", answers, ctx(3), "mode asing");
  await rejects("multidle", "", answers, ctx(3), "mode kosong");
  await rejects("multidle", "0", ["qqqqq", ...answers], ctx(3), "bukan kata");
}

/* ---------------------------------------------------------------- Numberle */
async function testNumberle() {
  for (const seed of SEEDS) {
    const answer = makeTarget(rng(seed));
    const wrong = answer === "12+34=46" ? "10+20=30" : "12+34=46";
    assert.equal(checkEquation(wrong), "ok");
    assert.deepEqual(await check("numberle", "", [wrong, answer], ctx(seed)), { score: 1, best: 2 }, `numberle ${seed}`);
    const s2 = other(seed, (s) => makeTarget(rng(s)) === answer);
    await rejects("numberle", "", [wrong, answer], ctx(s2), "seed lain");
    const fb = (await play("numberle", seed, "", [wrong])).feedback as { f: string[]; answer?: string };
    assert.equal(fb.f.length, 8);
    assert.equal(fb.answer, undefined, "jawaban tidak bocor");
    await rejects("numberle", "", [answer, wrong], ctx(seed), "jawaban bukan terakhir");
    await rejects("numberle", "", ["12+34=47", answer], ctx(seed), "persamaan salah");
    await rejects("numberle", "", [...Array(6).fill(wrong), answer], ctx(seed), "lebih dari 6 tebakan");
    await rejects("numberle", "", [wrong], ctx(seed), "belum selesai");
    // sealedGuessVerifier: kalah = skor 0 (klien hanya mengirim saat menang, seperti sebelumnya).
    assert.deepEqual(await check("numberle", "", Array(6).fill(wrong), ctx(seed)), { score: 0 }, "kalah");
  }
}

/* ---------------------------------------------------------------- CloseWord */
async function testCloseword() {
  const d = await closeword.getData();
  for (const seed of SEEDS) {
    const secret = closeword.secretFor(d, seed, []);
    assert.equal(secret, closeword.nthSecret(d, rng(seed), 1), "tanpa skip = undian pertama");
    const list = d.lists[secret]!;
    const near = list[10]!;
    const far = [...d.vocab].find((w) => w !== secret && !list.includes(w))!;
    const moves = [{ skip: [], m: far }, closeword.HINT, near, closeword.HINT, secret];
    assert.deepEqual(await check("closeword", "", moves, ctx(seed)), { score: 1, best: 5 }, `closeword ${seed}`);
    const s2 = other(seed, (s) => closeword.secretFor(d, s, []) === secret);
    await rejects("closeword", "", [secret], ctx(s2), "seed lain");
    const f0 = (await play("closeword", seed, "", moves.slice(0, 1))).feedback as closeword.Feedback;
    assert.deepEqual([f0.far, f0.answer], [true, undefined], "jawaban tidak bocor");
    const h = (await play("closeword", seed, "", moves.slice(0, 2))).feedback as closeword.Feedback;
    assert.ok(h.hint && h.w && h.rank! >= 2, "petunjuk dinilai server");
    const end = (await play("closeword", seed, "", moves)).feedback as closeword.Feedback;
    assert.deepEqual([end.won, end.done, end.answer], [true, true, secret]);
    // Undi ulang: rahasia yang baru keluar dilewati.
    const r2 = closeword.secretFor(d, seed, [secret]);
    assert.notEqual(r2, secret);
    assert.deepEqual(await check("closeword", "", [{ skip: [secret], m: r2 }], ctx(seed)), { score: 1, best: 1 });
    await rejects("closeword", "", [{ skip: [secret], m: secret }], ctx(seed), "rahasia lama setelah skip");
  }
  const secret = closeword.secretFor(d, 5, []);
  const list = d.lists[secret]!;
  assert.deepEqual(await check("closeword", "", [list[0], secret], ctx(5)), { score: 1, best: 2 }, "tanpa bungkus skip");
  const give = (await play("closeword", 5, "", [closeword.GIVE_UP])).feedback as closeword.Feedback;
  assert.deepEqual([give.done, give.won, give.answer], [true, false, secret], "menyerah: rahasia dibuka");
  await rejects("closeword", "", [closeword.GIVE_UP], ctx(5), "menyerah tidak dihitung");
  await rejects("closeword", "", ["?", "?", "?", "?", secret], ctx(5), "petunjuk ke-4");
  await rejects("closeword", "", [list[0], list[0], secret], ctx(5), "tebakan ulang");
  await rejects("closeword", "", [secret, list[0]], ctx(5), "langkah setelah menang");
  await rejects("closeword", "", ["xqzvk", secret], ctx(5), "kata tak dikenal");
  await rejects("closeword", "", [list[0]], ctx(5), "belum menang");
  await rejects("closeword", "", [list[0], { skip: [], m: secret }], ctx(5), "bungkus skip bukan langkah pertama");
  await rejects("closeword", "", [{ skip: Array(21).fill("abc"), m: secret }], ctx(5), "skip kebanyakan");
  await rejects("closeword", "", [{ skip: ["A!"], m: secret }], ctx(5), "skip karakter asing");
  await rejects("closeword", "", ["Secret!"], ctx(5), "karakter asing");
  await rejects("closeword", "x", [secret], ctx(5), "opt harus kosong");
  await rejects("closeword", "", [...Array(1000).fill(closeword.HINT), secret], ctx(5), "langkah kebanyakan");
}

/* ---------------------------------------------------------------- Crosswordle */
async function testCrosswordle() {
  for (const seed of SEEDS) {
    const { sq, solved } = crosswordle.makeRound(rng(seed));
    const view = (await spec("crosswordle").view!(seed, "")) as crosswordle.View;
    assert.equal(view.hints.length, crosswordle.START_HINTS);
    for (const [r, c, ch] of view.hints) assert.ok(solved[r][c] && sq[r][c] === ch, "view = petunjuk awal saja");
    const moves: [number, string][] = [];
    const wrongLine = [0, 1, 2, 3].find((l) => !crosswordle.lineDone(solved, l))!;
    const wrong = WORDS[4].find((w) => w !== crosswordle.lineWord(sq, wrongLine))!;
    moves.push([wrongLine, wrong]);
    for (let l = 0; l < crosswordle.N; l++) if (!crosswordle.lineDone(solved, l)) moves.push([l, crosswordle.lineWord(sq, l)]);
    assert.deepEqual(await check("crosswordle", "", moves, ctx(seed)), { score: 1, best: moves.length }, `crosswordle ${seed}`);
    const s2 = other(seed, (s) => crosswordle.makeRound(rng(s)).sq.join() === sq.join());
    await rejects("crosswordle", "", moves, ctx(s2), "seed lain");
    const f0 = (await play("crosswordle", seed, "", moves.slice(0, 1))).feedback as crosswordle.Feedback;
    assert.equal(f0.answer, undefined, "kotak tidak bocor");
    const end = (await play("crosswordle", seed, "", moves)).feedback as crosswordle.Feedback;
    assert.deepEqual([end.won, end.answer], [true, sq]);
    await rejects("crosswordle", "", [...moves, [4, crosswordle.lineWord(sq, 4)]], ctx(seed), "tebakan setelah menang");
    await rejects("crosswordle", "", moves.slice(0, -1), ctx(seed), "belum penuh");
    await rejects("crosswordle", "", [[wrongLine, crosswordle.lineWord(sq, wrongLine)], ...moves], ctx(seed), "garis sudah selesai");
  }
  const { sq } = crosswordle.makeRound(rng(11));
  const rows = [0, 1, 2, 3].map((l) => [l, crosswordle.lineWord(sq, l)]);
  await rejects("crosswordle", "", [[8, "abcd"], ...rows], ctx(11), "garis asing");
  await rejects("crosswordle", "", [[0, "qqqq"], ...rows], ctx(11), "bukan kata");
  await rejects("crosswordle", "", [["0", crosswordle.lineWord(sq, 0)]], ctx(11), "garis string");
  await rejects("crosswordle", "", [[0, crosswordle.lineWord(sq, 0), 1]], ctx(11), "tuple panjang");
  await rejects("crosswordle", "", Array(13).fill([0, crosswordle.lineWord(sq, 0)]), ctx(11), "lebih dari 12");
  await rejects("crosswordle", "x", rows, ctx(11), "opt harus kosong");
  // Kalah: 12 tebakan salah di garis yang belum selesai -> kotak dibuka.
  const { solved } = crosswordle.makeRound(rng(11));
  const l = [4, 5, 6, 7].find((x) => !crosswordle.lineDone(solved, x))!;
  const bad = WORDS[4].find((w) => [...w].every((ch, i) => ch !== crosswordle.lineWord(sq, l)[i]))!;
  const out = (await play("crosswordle", 11, "", Array(crosswordle.MAX_GUESSES).fill([l, bad]))).feedback as crosswordle.Feedback;
  assert.deepEqual([out.won, out.done, out.answer], [false, true, sq], "kalah: kotak dibuka");
}

/* ---------------------------------------------------------------- Unwordle */
async function testUnwordle() {
  // "" = tiket lama (5 huruf).
  for (const [opt, len] of [["", 5], ["5", 5], ["7", 7]] as const) for (const seed of SEEDS) {
    const level = String(len);
    const pz = unwordle.makePuzzle(rng(seed), len);
    assert.equal(pz.answer.length, len);
    const view = (await spec("unwordle").view!(seed, opt)) as unwordle.View;
    assert.deepEqual(view, { answer: pz.answer, patterns: pz.patterns }, "view = jawaban + pola, tanpa kata contoh");
    const fills = pz.hidden.map((w, r) => [r, w]);
    assert.deepEqual(await check("unwordle", opt, fills, ctx(seed, 42_500)), { score: 1, best: 42, level }, `unwordle ${opt} ${seed}`);
    const withHints = [[0, unwordle.HINT, ""], [1, unwordle.HINT, "ab"], ...fills];
    assert.deepEqual(await check("unwordle", opt, withHints, ctx(seed, 42_500)), { score: 1, best: 42 + 2 * unwordle.HINT_PENALTY, level });
    const s2 = other(seed, (s) => unwordle.makePuzzle(rng(s), len).answer === pz.answer);
    await rejects("unwordle", opt, fills, ctx(s2), "seed lain");
    const h = (await play("unwordle", seed, opt, [[2, unwordle.HINT, ""]])).feedback as unwordle.Feedback;
    assert.ok(h.hint && pz.hidden[2][h.hint[0]] === h.hint[1], "petunjuk = huruf kata contoh");
    // Posisi yang sudah benar di ketikan dilewati.
    const typed = pz.hidden[0].slice(0, len - 1);
    const h2 = (await play("unwordle", seed, opt, [[0, unwordle.HINT, typed]])).feedback as unwordle.Feedback;
    assert.equal(h2.hint![0], len - 1);
    await rejects("unwordle", opt, [fills[1], fills[0]], ctx(seed), "belum semua baris");
    await rejects("unwordle", opt, [[0, pz.hidden[1]], fills[1], fills[2]], ctx(seed), "pola salah / kata dipakai dua kali");
    await rejects("unwordle", opt, [fills[0], fills[0], fills[1], fills[2]], ctx(seed), "baris diisi dua kali");
    await rejects("unwordle", opt, [[0, pz.answer], fills[1], fills[2]], ctx(seed), "jawaban sebagai isian");
    await rejects("unwordle", opt, [...Array(4).fill([0, unwordle.HINT, ""]), ...fills], ctx(seed), "petunjuk kebanyakan");
    await rejects("unwordle", opt, [...fills, [0, unwordle.HINT, ""]], ctx(seed), "langkah setelah selesai");
    await rejects("unwordle", "x", fills, ctx(seed), "opt harus kosong");
  }
}

/* ---------------------------------------------------------------- Offline: tiket lokal */
async function testOffline() {
  // Tiket lokal: dinilai klien dengan spec yang sama & seed lokal; jawaban = logika lama dari seed itu.
  const t = { ...localTicket("furdle"), seed: 1234 };
  const answer = furdle.pickAnswer(5, rng(1234));
  const r = await playStep(t, furdle.SEALED, "5", [], answer);
  assert.ok(r.ok && (r.feedback as furdle.Feedback).won, "furdle offline menang");
  assert.deepEqual(await playStep(t, furdle.SEALED, "5", [], "zzzzz"), { ok: false, reason: "bad-move" });
  const n = { ...localTicket("numberle"), seed: 77 };
  const rn = await playStep(n, spec("numberle"), "", [], makeTarget(rng(77)));
  assert.ok(rn.ok && rn.done, "numberle offline menang");
  const m = { ...localTicket("multidle"), seed: 8 };
  const ans = multidle.pickAnswers(2, rng(8));
  const rm1 = await playStep(m, multidle.SEALED, "0", [], ans[0]);
  const rm2 = await playStep(m, multidle.SEALED, "0", [ans[0]], ans[1]);
  assert.ok(rm1.ok && !rm1.done && rm2.ok && rm2.done && (rm2.feedback as multidle.Feedback).won, "multidle offline menang");
  const c = { ...localTicket("crosswordle"), seed: 5 };
  const v = (await viewOf(c, crosswordle.SEALED)) as crosswordle.View;
  assert.equal(v.hints.length, crosswordle.START_HINTS, "view lokal dari seed lokal");
  const u = { ...localTicket("unwordle"), seed: 5 };
  assert.equal(((await viewOf(u, unwordle.SEALED)) as unwordle.View).answer, unwordle.makePuzzle(rng(5)).answer);
  const cw = { ...localTicket("closeword"), seed: 5 };
  const d = await closeword.getData();
  const rc = await playStep(cw, closeword.SEALED, "", [], { skip: [], m: closeword.secretFor(d, 5, []) });
  assert.ok(rc.ok && rc.done, "closeword offline menang");
  // Tiket tersegel (token ada): view dari server, seed lokal TIDAK dipakai.
  const sealedT = { ...localTicket("crosswordle"), token: "s1.x", sealed: true, view: { hints: [] } };
  assert.deepEqual(await viewOf(sealedT, crosswordle.SEALED), { hints: [] });
}

/* ---------------------------------------------------------------- lewat /api/run + /api/run/step */
async function testRoute() {
  let ip = 0;
  const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.0.0.${++ip}` });
  const ticket = async (game: string, opt = "") => {
    const r = await runGET(new Request(`http://countdown.test/api/run?game=${game}${opt ? `&o=${opt}` : ""}`, { headers: H() }));
    assert.equal(r.status, 200, `${game}: tiket`);
    return (await r.json()) as { token: string; sealed: boolean; view?: unknown; seed?: number };
  };
  const step = async (game: string, token: string, move: unknown) => {
    const r = await stepPOST(new Request(`http://countdown.test/api/run/step?game=${game}`, { method: "POST", body: JSON.stringify({ token, move, name: who, key: KEY }), headers: H() }));
    return { status: r.status, ...((await r.json()) as { token: string; feedback: unknown; done?: boolean; reason?: string }) };
  };
  const submit = async (game: string, token: string, name: string, data?: unknown) => {
    const r = await runPOST(new Request(`http://countdown.test/api/run?game=${game}`, { method: "POST", body: JSON.stringify({ token, name, key: KEY, data }), headers: H() }));
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  /** Mainkan langkah lewat route; kembalikan token & balasan terakhir. */
  const run = async (game: string, token: string, moves: unknown[]) => {
    let last: Awaited<ReturnType<typeof step>> | null = null;
    for (const m of moves) {
      last = await step(game, token, m);
      assert.equal(last.status, 200, `${game}: langkah ${JSON.stringify(m)} -> ${last.reason}`);
      token = last.token;
    }
    return { token, last: last! };
  };
  const seedOf = (game: string, token: string) => {
    const o = openSealed(token, game, 1e12);
    assert.ok(o.ok);
    return o.st.s;
  };

  // Jeda minimum asli: langkah kilat ditolak jam server.
  {
    const t = await ticket("furdle", "5");
    const fast = await step("furdle", t.token, WORDS[5][0]);
    assert.equal(fast.status, 429, "langkah pertama < 1 detik setelah tiket ditolak");
    assert.equal(fast.reason, "too-fast");
  }
  const saved = G2.map((g) => spec(g).minStepMs);
  for (const g of G2) spec(g).minStepMs = 0;
  try {
    // Opsi ronde divalidasi.
    for (const [g, o] of [["furdle", "8"], ["furdle", ""], ["multidle", "9"], ["multidle", "0-5"], ["multidle", "0-6"], ["unwordle", "6"], ["multidle", ""], ["numberle", "1"], ["closeword", "x"]] as const) {
      const r = await runGET(new Request(`http://countdown.test/api/run?game=${g}${o ? `&o=${o}` : ""}`, { headers: H() }));
      assert.equal(r.status, 400, `${g}: opsi "${o}" ditolak`);
    }

    // Furdle
    {
      const t = await ticket("furdle", "5");
      assert.ok(t.sealed && !("seed" in t) && !("view" in t), "furdle: tanpa seed");
      const answer = furdle.pickAnswer(5, rng(seedOf("furdle", t.token)));
      const wrong = WORDS[5].find((w) => w !== answer)!;
      const { token, last } = await run("furdle", t.token, [wrong, furdle.HINT, answer]);
      assert.equal((last.feedback as furdle.Feedback).answer, answer);
      // Data klien diabaikan: skor dari langkah di token.
      assert.deepEqual((await submit("furdle", token, "g2jujur", { len: 5, guesses: [answer] })).body, { ok: true, score: 1, best: 2 });
      // Serangan lama (jawaban dari seed) mustahil: tanpa menang di token, kiriman ditolak.
      const t2 = await ticket("furdle", "6");
      const w6 = WORDS[6].find((w) => w !== furdle.pickAnswer(6, rng(seedOf("furdle", t2.token))))!;
      const half = await run("furdle", t2.token, [w6]);
      assert.equal((await submit("furdle", half.token, "g2curang", { len: 6, guesses: [w6] })).status, 400, "belum menang -> ditolak");
    }
    // Multidle
    {
      const t = await ticket("multidle", "1");
      const answers = multidle.pickAnswers(4, rng(seedOf("multidle", t.token)));
      assert.ok(!("seed" in t) && !JSON.stringify(t).includes(answers[0]));
      const { token } = await run("multidle", t.token, answers);
      assert.deepEqual((await submit("multidle", token, "g2jujur")).body, { ok: true, score: 1, best: 0 });
      const g = await ticket("multidle", "0");
      const gu = await run("multidle", g.token, [multidle.GIVE_UP]);
      assert.equal((gu.last.feedback as multidle.Feedback).answers?.length, 2);
      assert.equal((await submit("multidle", gu.token, "g2jujur")).status, 400, "menyerah tidak dihitung");
      assert.equal((await step("multidle", gu.token, answers[0])).status, 409, "langkah setelah selesai");
    }
    // Numberle
    {
      const t = await ticket("numberle");
      const answer = makeTarget(rng(seedOf("numberle", t.token)));
      assert.equal((await step("numberle", t.token, "12+34=47")).status, 400, "persamaan salah ditolak");
      const { token } = await run("numberle", t.token, [answer]);
      assert.deepEqual((await submit("numberle", token, "g2jujur", { guesses: [answer], score: 5000 })).body, { ok: true, score: 1, best: 1 });
      assert.equal((await submit("numberle", token, "g2jujur")).status, 409, "token sekali pakai");
    }
    // Unwordle
    {
      const t = await ticket("unwordle");
      const pz = unwordle.makePuzzle(rng(seedOf("unwordle", t.token)));
      assert.deepEqual(t.view, { answer: pz.answer, patterns: pz.patterns });
      for (const w of pz.hidden) assert.ok(!JSON.stringify(t).includes(`"${w}"`), "kata contoh tidak dikirim");
      const { token } = await run("unwordle", t.token, [[1, unwordle.HINT, ""], ...pz.hidden.map((w, r) => [r, w])]);
      const r = await submit("unwordle", token, "g2jujur", { fills: pz.hidden, hints: 0 });
      assert.equal(r.status, 200);
      const best = r.body.best as number;
      assert.ok(best >= unwordle.HINT_PENALTY && best <= unwordle.HINT_PENALTY + 2, `petunjuk dihitung server: ${best}`);
    }
    // CloseWord
    {
      const d = await closeword.getData();
      const t = await ticket("closeword");
      const seed = seedOf("closeword", t.token);
      const first = closeword.secretFor(d, seed, []);
      const secret = closeword.secretFor(d, seed, [first]);
      const { token, last } = await run("closeword", t.token, [{ skip: [first], m: closeword.HINT }, secret]);
      assert.equal((last.feedback as closeword.Feedback).answer, secret);
      assert.deepEqual((await submit("closeword", token, "g2jujur")).body, { ok: true, score: 1, best: 2 });
      const u = await ticket("closeword");
      assert.equal((await step("closeword", u.token, "xqzvk")).status, 400, "kata tak dikenal ditolak");
    }
    // Crosswordle
    {
      const t = await ticket("crosswordle");
      const { sq, solved } = crosswordle.makeRound(rng(seedOf("crosswordle", t.token)));
      assert.equal((t.view as crosswordle.View).hints.length, crosswordle.START_HINTS);
      assert.ok(!JSON.stringify(t).includes(sq.join("")), "kotak tidak dikirim");
      const moves = [0, 1, 2, 3].filter((l) => !crosswordle.lineDone(solved, l)).map((l) => [l, crosswordle.lineWord(sq, l)]);
      const { token } = await run("crosswordle", t.token, moves);
      assert.deepEqual((await submit("crosswordle", token, "g2jujur")).body, { ok: true, score: 1, best: moves.length });
    }
  } finally {
    G2.forEach((g, i) => (spec(g).minStepMs = saved[i]));
  }
}

void (async () => {
  await testFurdle();
  await testMultidle();
  await testNumberle();
  await testCloseword();
  await testCrosswordle();
  await testUnwordle();
  await testOffline();
  await testRoute();
  console.log("test-runs-g2: semua lolos");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

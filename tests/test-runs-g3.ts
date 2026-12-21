// Papan peringkat terverifikasi grup g3: SpellBee, Squares, Weaver, Waffle, Combinations, Krillion.
// Tiap game: bot memainkan ronde jujur lewat logika yang sama dengan komponen, verify() harus memberi skor
// yang sama; data palsu / terlalu cepat / rusak / seed lain harus ditolak.
// Jalankan: npx tsx tests/test-runs-g3.ts
import assert from "node:assert/strict";
import { rng } from "../lib/rng";
import type { RunCtx, RunResult, Verifier } from "../lib/runs/types";
import { VERIFIERS } from "../lib/runs/registry";
import { issueTicket } from "../lib/runs/ticket";
import { GAMES } from "../lib/leaderboard";
import { POST as runPOST } from "../app/api/run/route";
import { makeHive } from "../lib/spellbee";
import { makeBoard } from "../lib/squares";
import { checkStep, makePair, shortestPath, weaverGraph } from "../lib/weaver";
import { isSolved, makePuzzle, MAX_SWAPS, playable, swap, type Grid } from "../lib/waffle";
import { makeRound, maxScore, scoreWord } from "../lib/combinations";
import { dailyRound, dayIndex, normalize, pickRound, points, PROMPTS, ROUND_PROMPTS } from "../lib/krillion";
import { _resetMemory, standing, submit } from "../lib/krillion-store";

const HOUR = 3600_000;
const ctx = (seed: number, ageMs = HOUR, issuedAt = Date.now() - ageMs): RunCtx => ({ seed, issuedAt, now: issuedAt + ageMs, ageMs });
const v = (id: string): Verifier => {
  const x = VERIFIERS[id];
  assert.ok(x, `${id} punya verifier`);
  return x;
};
const run = async (id: string, data: unknown, c: RunCtx): Promise<RunResult | null> => v(id).verify(data, c);
const seeds = Array.from({ length: 12 }, (_, i) => ((i + 1) * 2654435761) >>> 0);
/** Plafon skor GAMES harus memuat skor tertinggi yang mungkin dari verifier. */
const fits = (id: string, score: number) => assert.ok(score <= GAMES[id]!.max, `${id}: ${score} > max`);

/* ---------------------------------------------------------------- game temukan-kata */

async function foundWords(id: "spellbee" | "squares" | "combinations", list: (seed: number) => string[], score: (w: string[]) => number) {
  for (const seed of seeds) {
    const all = list(seed);
    const some = all.filter((_, i) => i % 2 === 0);
    const r = await run(id, { words: some }, ctx(seed));
    assert.ok(r, `${id} ronde jujur diterima`);
    assert.equal(r.score, score(some), `${id} skor = hitungan server`);
    const full = await run(id, { words: all }, ctx(seed));
    assert.equal(full?.score, score(all));
    fits(id, full!.score);
  }
  const seed = seeds[0]!;
  const all = list(seed);
  const words = all.slice(0, 3);
  assert.ok(await run(id, { words }, ctx(seed)));
  assert.equal(await run(id, { words: [...words, "zzzzz"] }, ctx(seed)), null, `${id}: kata palsu`);
  assert.equal(await run(id, { words: [...words, words[0]] }, ctx(seed)), null, `${id}: kata dobel`);
  assert.equal(await run(id, { words: [...all, ...all] }, ctx(seed)), null, `${id}: kelebihan kata`);
  assert.equal(await run(id, { words: [] }, ctx(seed)), null, `${id}: kosong`);
  assert.equal(await run(id, { words: [1, 2] }, ctx(seed)), null, `${id}: bukan string`);
  assert.equal(await run(id, { words: "kata" }, ctx(seed)), null, `${id}: bukan array`);
  assert.equal(await run(id, null, ctx(seed)), null);
  assert.equal(await run(id, [words], ctx(seed)), null);
  assert.equal(await run(id, { words: all }, ctx(seed, 500)), null, `${id}: terlalu cepat`);
  // Seed lain = papan lain: hampir pasti ada kata yang tidak sah.
  const other = list(seeds[1]!);
  const foreign = other.filter((w) => !all.includes(w));
  assert.ok(foreign.length > 0);
  assert.equal(await run(id, { words: foreign }, ctx(seed)), null, `${id}: seed lain`);
}

/* ---------------------------------------------------------------- weaver */

async function testWeaver() {
  const g = weaverGraph();
  for (const seed of seeds) {
    const pair = makePair(g, rng(seed));
    // Bot: satu langkah memutar dulu (kalau ada), lalu jalur terpendek ke tujuan.
    const detour = g.adj.get(pair.start)!.find((w) => w !== pair.target && shortestPath(g, w, pair.target));
    const steps = [...(detour ? [detour] : []), ...shortestPath(g, detour ?? pair.start, pair.target)!.slice(1)];
    let prev = pair.start;
    for (const w of steps) {
      assert.equal(checkStep(g, prev, w), "ok");
      prev = w;
    }
    const r = await run("weaver", { steps }, ctx(seed));
    assert.deepEqual(r, { score: 1, best: steps.length }, "weaver menang");
  }
  const seed = seeds[2]!;
  const pair = makePair(g, rng(seed));
  const steps = shortestPath(g, pair.start, pair.target)!.slice(1);
  assert.ok(await run("weaver", { steps }, ctx(seed)));
  assert.equal(await run("weaver", { steps: steps.slice(0, -1) }, ctx(seed)), null, "belum sampai tujuan");
  assert.equal(await run("weaver", { steps: steps.slice(1) }, ctx(seed)), null, "lompat langkah");
  assert.equal(await run("weaver", { steps: [pair.target] }, ctx(seed)), null, "langsung ke tujuan");
  const back = g.adj.get(pair.target)![0]!;
  assert.equal(await run("weaver", { steps: [...steps, back, pair.target] }, ctx(seed)), null, "lanjut setelah menang");
  assert.equal(await run("weaver", { steps: Array(61).fill(pair.target) }, ctx(seed)), null, "terlalu panjang");
  assert.equal(await run("weaver", { steps: [1, 2, 3] }, ctx(seed)), null, "bukan string");
  assert.equal(await run("weaver", { steps: "abcd" }, ctx(seed)), null);
  assert.equal(await run("weaver", { steps }, ctx(seed, 200)), null, "terlalu cepat");
  const other = makePair(g, rng(seeds[3]!));
  assert.equal(await run("weaver", { steps: shortestPath(g, other.start, other.target)!.slice(1) }, ctx(seed)), null, "seed lain");
}

/* ---------------------------------------------------------------- waffle */

/** Bot: tukar sel salah dengan sel yang memegang hurufnya, utamakan tukar yang membenarkan dua sel sekaligus. */
function solveWaffle(grid: Grid, sol: Grid): [number, number][] {
  const out: [number, number][] = [];
  let g = grid;
  const cells = playable(sol);
  while (!isSolved(g, sol)) {
    const i = cells.find((k) => g[k] !== sol[k])!;
    const cand = cells.filter((k) => k !== i && g[k] === sol[i] && g[k] !== sol[k]);
    const j = cand.find((k) => g[i] === sol[k]) ?? cand[0]!;
    out.push([i, j]);
    g = swap(g, i, j);
  }
  return out;
}

async function testWaffle() {
  let tested = 0;
  for (const seed of seeds) {
    const pz = makePuzzle(rng(seed));
    const swaps = solveWaffle(pz.grid, pz.solution);
    if (swaps.length > MAX_SWAPS) continue;
    tested++;
    assert.deepEqual(await run("waffle", { swaps }, ctx(seed)), { score: 1, best: swaps.length }, "waffle menang");
  }
  assert.ok(tested >= 8, `bot waffle menang cukup sering (${tested})`);
  const seed = seeds.find((s) => { const p = makePuzzle(rng(s)); return solveWaffle(p.grid, p.solution).length <= MAX_SWAPS - 2; })!;
  const pz = makePuzzle(rng(seed));
  const swaps = solveWaffle(pz.grid, pz.solution);
  assert.ok(await run("waffle", { swaps }, ctx(seed)));
  assert.equal(await run("waffle", { swaps: swaps.slice(0, -1) }, ctx(seed)), null, "belum selesai");
  assert.equal(await run("waffle", { swaps: [...swaps, [0, 2], [0, 2]] }, ctx(seed)), null, "tukar setelah selesai");
  assert.equal(await run("waffle", { swaps: [[6, 0], ...swaps] }, ctx(seed)), null, "sel lubang");
  assert.equal(await run("waffle", { swaps: [[0, 0], ...swaps] }, ctx(seed)), null, "tukar sel sendiri");
  assert.equal(await run("waffle", { swaps: [[0, 25]] }, ctx(seed)), null, "di luar grid");
  assert.equal(await run("waffle", { swaps: [[0.5, 2]] }, ctx(seed)), null, "bukan bilangan bulat");
  assert.equal(await run("waffle", { swaps: [[0, 2, 4]] }, ctx(seed)), null, "bentuk salah");
  assert.equal(await run("waffle", { swaps: Array(16).fill([0, 2]) }, ctx(seed)), null, "lebih dari 15 tukar");
  assert.equal(await run("waffle", { swaps }, ctx(seed, 300)), null, "terlalu cepat");
  assert.equal(await run("waffle", { swaps }, ctx(seed === seeds[0] ? seeds[1]! : seeds[0]!)), null, "seed lain");
}

/* ---------------------------------------------------------------- krillion */

async function testKrillion() {
  _resetMemory();
  // Ronde latihan: bot menjawab lewat jalur yang sama dengan /api/krillion (submit ke store), satu dilewati,
  // satu jawaban baru (belum resmi = 0 poin).
  const seed = seeds[4]!;
  const prompts = pickRound(rng(seed));
  const answers: string[] = [];
  let expected = 0;
  for (let i = 0; i < ROUND_PROMPTS; i++) {
    const p = prompts[i]!;
    const keys = Object.keys(p.seeds).sort((a, b) => p.seeds[a]! - p.seeds[b]!);
    const key = i === 0 ? "" : i === 1 ? "jawabanbarusekali" : keys[i * 3]!;
    answers.push(key);
    if (!key) continue;
    const r = await submit(p.id, key);
    expected += r.approved ? points(r.count, r.total) : 0;
  }
  assert.ok(expected > 0);
  const age = 60_000;
  assert.deepEqual(await run("krillion", { daily: false, answers }, ctx(seed, age)), { score: expected }, "skor = penilaian ulang server");
  // Klien mengirim ejaan lain: server membakukan sendiri.
  const loud = answers.map((a) => a.toUpperCase());
  assert.deepEqual(await run("krillion", { daily: false, answers: loud }, ctx(seed, age)), { score: expected });
  // Jawaban yang tidak resmi tidak berpoin walau klien mengaku.
  assert.equal((await standing(prompts[1]!.id, "jawabanbarusekali")).approved, false);

  // Ronde harian: round = hari, sehingga satu hari dihitung sekali per pemain.
  const issuedAt = Date.now() - age;
  const day = dayIndex(issuedAt);
  const daily = dailyRound(day);
  const dAnswers = daily.map((p) => Object.keys(p.seeds)[0]!);
  const dExp = (await Promise.all(daily.map(async (p, i) => { const s = await standing(p.id, dAnswers[i]!); return points(s.count, s.total); }))).reduce((a, b) => a + b, 0);
  assert.deepEqual(await run("krillion", { daily: true, day, answers: dAnswers }, ctx(seed, age, issuedAt)), { score: dExp, round: `d${day}` });
  assert.ok(await run("krillion", { daily: true, day: day - 1, answers: dailyRound(day - 1).map((p) => Object.keys(p.seeds)[0]!) }, ctx(seed, age, issuedAt)), "jam klien meleset sehari");
  assert.equal(await run("krillion", { daily: true, day: day - 5, answers: dAnswers }, ctx(seed, age, issuedAt)), null, "hari lama");
  assert.equal(await run("krillion", { daily: true, answers: dAnswers }, ctx(seed, age, issuedAt)), null, "harian tanpa hari");
  assert.equal(await run("krillion", { daily: false, day, answers }, ctx(seed, age)), null, "latihan dengan hari");

  fits("krillion", 100 * ROUND_PROMPTS);
  assert.equal(await run("krillion", { daily: false, answers: answers.slice(1) }, ctx(seed, age)), null, "kurang jawaban");
  assert.equal(await run("krillion", { daily: false, answers: [...answers, "x"] }, ctx(seed, age)), null, "lebih jawaban");
  assert.equal(await run("krillion", { daily: false, answers: answers.map(() => 5) }, ctx(seed, age)), null, "bukan string");
  assert.equal(await run("krillion", { daily: false, answers: answers.map((a, i) => (i === 2 ? "!!" : a)) }, ctx(seed, age)), null, "jawaban tidak sah");
  assert.equal(await run("krillion", { daily: false, answers: answers.map((a, i) => (i === 2 ? "a".repeat(61) : a)) }, ctx(seed, age)), null, "terlalu panjang");
  assert.equal(await run("krillion", { daily: "ya", answers }, ctx(seed, age)), null);
  assert.equal(await run("krillion", { daily: false, answers }, ctx(seed, 5000)), null, "terlalu cepat");
  // Seed lain = soal lain: jawaban yang sama dinilai untuk prompt lain (umumnya 0 poin), tidak pernah menyalin skor.
  const other = await run("krillion", { daily: false, answers }, ctx(seeds[5]!, age));
  assert.ok(other && other.score < expected, "seed lain tidak memberi skor yang sama");
  assert.equal(normalize("Kucing"), "kucing");
  assert.ok(PROMPTS.length > ROUND_PROMPTS);
}

/* ---------------------------------------------------------------- route: kirim ulang SpellBee */

async function testRoute() {
  let ip = 0;
  const post = (game: string, body: unknown) =>
    runPOST(new Request(`http://countdown.test/api/run?game=${game}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.0.0.${++ip}` },
    }));
  const t = issueTicket("spellbee", Date.now() - 10 * 60_000);
  const words = makeHive(rng(t.seed)).words;
  const r1 = await post("spellbee", { token: t.token, name: "lebah", data: { words: words.slice(0, 3) }, score: 200 });
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), { ok: true, score: 3 }, "skor = jumlah kata sah, field score diabaikan");
  assert.equal((await post("spellbee", { token: t.token, name: "lebah", data: { words: words.slice(0, 3) } })).status, 409, "jumlah sama dikirim ulang");
  const r2 = await post("spellbee", { token: t.token, name: "lebah", data: { words: words.slice(0, 5) } });
  assert.deepEqual(await r2.json(), { ok: true, score: 5 }, "sarang yang sama boleh dikirim lagi saat kata bertambah");
  const fresh = issueTicket("spellbee");
  assert.equal((await post("spellbee", { token: fresh.token, name: "kilat", data: { words: makeHive(rng(fresh.seed)).words } })).status, 400, "terlalu cepat");
  const w = issueTicket("weaver", Date.now() - 60_000);
  const pair = makePair(weaverGraph(), rng(w.seed));
  const steps = shortestPath(weaverGraph(), pair.start, pair.target)!.slice(1);
  const r3 = await post("weaver", { token: w.token, name: "penenun", data: { steps } });
  assert.deepEqual(await r3.json(), { ok: true, score: 1, best: steps.length });
}

async function main() {
  await foundWords("spellbee", (s) => makeHive(rng(s)).words, (w) => w.length);
  await foundWords("squares", (s) => makeBoard(rng(s)).words, (w) => w.length);
  await foundWords("combinations", (s) => makeRound(rng(s)).words, (w) => w.reduce((a, x) => a + scoreWord(x), 0));
  // Plafon GAMES: kata terbanyak sarang/grid dan poin ronde Combinations tertinggi.
  for (let s = 0; s < 200; s++) {
    fits("spellbee", makeHive(rng(s)).words.length);
    fits("squares", makeBoard(rng(s)).words.length);
    fits("combinations", maxScore(makeRound(rng(s)).words));
  }
  await testWeaver();
  await testWaffle();
  await testKrillion();
  await testRoute();
  // Biaya CPU terburuk yang masuk akal: satu verify < 200 ms.
  for (const id of ["spellbee", "squares", "combinations"] as const) {
    const t0 = performance.now();
    await run(id, { words: ["zzzz"] }, ctx(seeds[7]!));
    assert.ok(performance.now() - t0 < 200, `${id} cepat`);
  }
  console.log("test-runs-g3: semua lolos");
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});

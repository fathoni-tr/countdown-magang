// Papan peringkat terverifikasi grup g3: SpellBee, Squares, Weaver, Waffle, Combinations, Krillion.
// Tiap game: bot memainkan ronde jujur lewat logika yang sama dengan komponen, verify() harus memberi skor
// yang sama; data palsu / terlalu cepat / rusak / seed lain harus ditolak.
// SpellBee, Squares, Combinations TERSEGEL: verify() menerima { opt, moves } dari token, langkah lewat
// /api/run/step (lihat testSealed).
// Jalankan: npx tsx tests/test-runs-g3.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rng, type Seed } from "../lib/rng";
import type { RunCtx, RunResult, Verifier } from "../lib/runs/types";
import { VERIFIERS } from "../lib/runs/registry";
import { newSealed, openSealed, seal } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";
import { GAMES } from "../lib/leaderboard";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { makeHive } from "../lib/spellbee";
import { makeBoard } from "../lib/squares";
import { checkStep, makePair, shortestPath, weaverGraph } from "../lib/weaver";
import { isSolved, makePuzzle, MAX_SWAPS, playable, swap, type Grid } from "../lib/waffle";
import { makeRound, maxFromLens, maxScore, scoreWord } from "../lib/combinations";
import { dailyRound, dayIndex, normalize, pickRound, points, PROMPTS, ROUND_PROMPTS } from "../lib/krillion";
import { _resetMemory, standing, submit } from "../lib/krillion-store";
import { END, HINT } from "../lib/wordfind";

const HOUR = 3600_000;
/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
let who = "Jujur";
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

/* ---------------------------------------------------------------- game temukan-kata (verify dari token) */

type WordGame = "spellbee" | "squares" | "combinations";
const LIST: Record<WordGame, (seed: Seed) => string[]> = {
  spellbee: (s) => makeHive(rng(s)).words,
  squares: (s) => makeBoard(rng(s)).words,
  combinations: (s) => makeRound(rng(s)).words,
};
const SCORE: Record<WordGame, (w: string[]) => number> = {
  spellbee: (w) => w.length,
  squares: (w) => w.length,
  combinations: (w) => w.reduce((a, x) => a + scoreWord(x), 0),
};
/** Umur ronde yang wajar: Combinations wajib dikirim <= 90 s + kelonggaran sejak tiket. */
const AGE: Record<WordGame, number> = { spellbee: HOUR, squares: HOUR, combinations: 100_000 };
const sealedData = (moves: unknown[]) => ({ opt: "", moves });

async function foundWords(id: WordGame) {
  const list = LIST[id];
  const age = AGE[id];
  for (const seed of seeds) {
    const all = list(seed);
    const some = all.filter((_, i) => i % 2 === 0);
    const r = await run(id, sealedData(some), ctx(seed, age));
    assert.ok(r, `${id} ronde jujur diterima`);
    assert.equal(r.score, SCORE[id](some), `${id} skor = hitungan server`);
    // Petunjuk & akhir tidak menambah skor; seed tidak terbaca dari round (round disimpan di database).
    const full = await run(id, sealedData([HINT, ...all.slice(0, Math.min(all.length, 70))]), ctx(seed, age));
    assert.equal(full?.score, SCORE[id](all.slice(0, 70)));
    assert.ok(!full!.round?.includes(String(seed)), `${id}: round tanpa seed`);
    fits(id, SCORE[id](all));
  }
  const seed = seeds[0]!;
  const all = list(seed);
  const words = all.slice(0, 3);
  assert.ok(await run(id, sealedData(words), ctx(seed, age)));
  assert.equal(await run(id, sealedData([...words, "zzzzz"]), ctx(seed, age)), null, `${id}: kata palsu`);
  assert.equal(await run(id, sealedData([...words, words[0]]), ctx(seed, age)), null, `${id}: kata dobel`);
  assert.equal(await run(id, sealedData(Array(401).fill(HINT)), ctx(seed, age)), null, `${id}: kelebihan langkah`);
  assert.equal(await run(id, sealedData([]), ctx(seed, age)), null, `${id}: kosong`);
  assert.equal(await run(id, sealedData([HINT]), ctx(seed, age)), null, `${id}: hanya petunjuk`);
  assert.equal(await run(id, sealedData([1, 2]), ctx(seed, age)), null, `${id}: bukan string`);
  assert.equal(await run(id, { opt: "", moves: "kata" }, ctx(seed, age)), null, `${id}: bukan array`);
  assert.equal(await run(id, { words }, ctx(seed, age)), null, `${id}: format lama (kata dari klien) ditolak`);
  assert.equal(await run(id, null, ctx(seed, age)), null);
  assert.equal(await run(id, sealedData(all.slice(0, 10)), ctx(seed, 500)), null, `${id}: terlalu cepat`);
  // Seed lain = papan lain: hampir pasti ada kata yang tidak sah.
  const foreign = list(seeds[1]!).filter((w) => !all.includes(w));
  assert.ok(foreign.length > 0);
  assert.equal(await run(id, sealedData(foreign), ctx(seed, age)), null, `${id}: seed lain`);
  if (id === "combinations") {
    assert.ok(await run(id, sealedData([...words, END]), ctx(seed, age)), "akhir (waktu habis) boleh");
    assert.equal(await run(id, sealedData([...words, END, all[3]]), ctx(seed, age)), null, "kata setelah waktu habis");
    assert.equal(await run(id, sealedData(words), ctx(seed, 3 * 60_000)), null, "dikirim jauh setelah 90 detik");
    assert.equal(await run(id, sealedData([HINT, HINT, HINT, HINT, ...words]), ctx(seed, age)), null, "maks. 3 petunjuk");
  } else {
    assert.equal(await run(id, sealedData([...words, END]), ctx(seed, age)), null, `${id}: tidak ada menyerah`);
    if (id === "squares") assert.equal(await run(id, sealedData([HINT, HINT, HINT, HINT, ...words]), ctx(seed, age)), null, "maks. 3 petunjuk");
  }
}

/* ---------------------------------------------------------------- ronde tersegel lewat route */

let ipN = 0;
const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.1.${ipN >> 8}.${++ipN & 255}` });
type StepJson = { token: string; feedback: Record<string, unknown> & { k: string }; done?: boolean; reason?: string; waitMs?: number };
const ticket = async (game: WordGame) => {
  const r = await runGET(new Request(`http://countdown.test/api/run?game=${game}`));
  return { status: r.status, body: (await r.json()) as Record<string, unknown> & { token: string; view: Record<string, unknown> } };
};
const step = async (game: WordGame, token: string, move: unknown) => {
  const r = await stepPOST(new Request(`http://countdown.test/api/run/step?game=${game}`, { method: "POST", body: JSON.stringify({ token, move, name: who, key: KEY }), headers: H() }));
  return { status: r.status, body: (await r.json()) as StepJson };
};
const post = async (game: string, body: unknown) => {
  const r = await runPOST(new Request(`http://countdown.test/api/run?game=${game}`, { method: "POST", body: JSON.stringify({ key: KEY, ...(body as object) }), headers: H() }));
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
/** Token tersegel yang dibuat `ageMs` lalu (= pemain yang sudah main selama itu). */
const oldToken = (game: WordGame, ageMs: number) => seal(newSealed(game, "", Date.now() - ageMs));
/** Seed rahasia dari token -- HANYA uji (proses server). Mewakili bot yang tahu daftar katanya. */
const seedOf = (game: WordGame, token: string) => {
  const o = openSealed(token, game, 1e9);
  assert.ok(o.ok);
  return o.st.s;
};
async function playAll(game: WordGame, token: string, moves: unknown[]) {
  const fbs: StepJson[] = [];
  for (const m of moves) {
    const r = await step(game, token, m);
    assert.equal(r.status, 200, `${game}: langkah ${JSON.stringify(m)} -> ${r.body.reason}`);
    token = r.body.token;
    fbs.push(r.body);
  }
  return { token, fbs };
}

const VIEW_KEYS: Record<WordGame, string[]> = { spellbee: ["center", "letters", "total"], squares: ["grid", "lens"], combinations: ["lens", "tiles"] };

async function testSealed(game: WordGame) {
  const sp = v(game).sealed!;
  assert.ok(sp, `${game}: tersegel`);
  assert.equal(sp.minStepMs, 1000, `${game}: jeda minimum 1 detik per kata`);

  // Tiket: tanpa seed, view hanya yang terlihat pemain.
  const t = await ticket(game);
  assert.equal(t.status, 200);
  assert.equal(t.body.sealed, true);
  assert.ok(!("seed" in t.body), `${game}: seed tidak dikirim`);
  assert.deepEqual(Object.keys(t.body.view).sort(), VIEW_KEYS[game], `${game}: view tanpa daftar kata`);
  const list = LIST[game](seedOf(game, t.body.token));
  const text = JSON.stringify(t.body.view);
  assert.ok(list.every((w) => !text.includes(`"${w}"`)), `${game}: tidak ada kata di view`);
  if (game === "spellbee") {
    const h = makeHive(rng(seedOf(game, t.body.token)));
    assert.deepEqual(t.body.view, { letters: h.letters.filter((l) => l !== h.center).sort().join(""), center: h.center, total: h.words.length });
  } else if (game === "squares") {
    const b = makeBoard(rng(seedOf(game, t.body.token)));
    assert.equal(t.body.view.grid, b.grid.join(""));
    assert.equal((t.body.view.lens as number[]).reduce((a, x) => a + x, 0), b.words.length);
  } else {
    const rd = makeRound(rng(seedOf(game, t.body.token)));
    assert.equal(t.body.view.tiles, rd.tiles.join(""));
    assert.equal(maxFromLens(t.body.view.lens as number[]), maxScore(rd.words), "skor maksimal dari view");
  }

  // Jam server: kata langsung setelah tiket / kata beruntun tanpa jeda = terlalu cepat (bot borongan).
  const fast = await step(game, t.body.token, list[0]);
  assert.equal(fast.status, 429, `${game}: langkah pertama terlalu cepat`);
  assert.equal(fast.body.reason, "too-fast");
  const age = game === "combinations" ? 60_000 : 10 * 60_000;
  const bulk = oldToken(game, age);
  const bl = LIST[game](seedOf(game, bulk));
  const b1 = await step(game, bulk, bl[0]);
  assert.equal(b1.status, 200);
  const b2 = await step(game, b1.body.token, bl[1]);
  assert.equal(b2.status, 429, `${game}: kata kedua tanpa jeda ditolak`);
  assert.ok(b2.body.waitMs! > 0 && b2.body.waitMs! <= 1000);

  // Tiket biasa (seed terbuka) tidak diterima; data klien diabaikan.
  const plain = issueTicket(game, Date.now() - 10 * 60_000);
  const pw = LIST[game](plain.seed);
  assert.equal((await post(game, { token: plain.token, name: "Curang", data: { words: pw } })).status, 400, `${game}: tiket biasa ditolak`);
  assert.equal((await step(game, plain.token, pw[0])).status, 400, `${game}: tiket biasa tidak bisa melangkah`);

  sp.minStepMs = 0;
  try {
    // Main jujur: kata salah / dobel ditolak tanpa dicatat, kata sah dihitung server.
    const tok = oldToken(game, age);
    const words = LIST[game](seedOf(game, tok));
    const bad = await step(game, tok, "zzzzz");
    assert.equal(bad.status, 400);
    assert.equal(bad.body.reason, "bad-move", `${game}: kata tidak di daftar`);
    assert.equal((await step(game, tok, { w: words[0] })).status, 400, `${game}: bentuk langkah salah`);
    const a = await playAll(game, tok, [words[0], words[1]]);
    assert.deepEqual(a.fbs[0]!.feedback, { k: "word", word: words[0], done: false });
    assert.equal((await step(game, a.token, words[0])).status, 400, `${game}: kata dobel`);
    // Token lama tidak bisa bercabang; kiriman ulang langkah sama idempoten.
    assert.equal((await step(game, tok, words[2])).status, 409, `${game}: token lama ditolak`);
    const name = `Jujur-${game.slice(0, 5)}`;
    who = name;
    const r1 = await post(game, { token: a.token, name, data: { words, score: 999 } });
    assert.deepEqual(r1.body, { ok: true, score: SCORE[game](words.slice(0, 2)), keepsBest: true }, `${game}: skor dari token, data klien diabaikan`);
    assert.equal((await post(game, { token: a.token, name })).status, 409, `${game}: jumlah sama dikirim ulang`);
    if (game === "combinations") assert.equal((await post(game, { token: a.token, name: "Lain" })).status, 409, "tiket sudah dipakai");

    // Petunjuk dari server: awalan + panjang kata yang belum ditemukan, sama saat dikirim ulang.
    const h = await playAll(game, a.token, [HINT]);
    const fb = h.fbs[0]!.feedback as { k: string; p: string; n: number };
    assert.equal(fb.k, "hint");
    assert.ok(words.slice(2).some((w) => w.length === fb.n && w.startsWith(fb.p)), `${game}: petunjuk sah`);
    assert.deepEqual((await step(game, a.token, HINT)).body.feedback, fb, `${game}: petunjuk idempoten`);

    if (game === "combinations") {
      // Satu tiket = satu kiriman (round = nonce): ronde baru untuk alur waktu habis.
      const et = oldToken(game, age);
      const ew = LIST[game](seedOf(game, et));
      const e = await playAll(game, et, [ew[0], ew[1], ew[2], END]);
      assert.equal(e.fbs[3]!.done, true);
      assert.deepEqual(e.fbs[3]!.feedback, { k: "end", all: ew }, "waktu habis: daftar kata dibuka");
      assert.ok(e.fbs.slice(0, 3).every((x) => !("all" in x.feedback)), "daftar kata tidak dibuka sebelum selesai");
      assert.equal((await step(game, e.token, ew[3])).status, 409, "kata setelah waktu habis");
      assert.deepEqual((await post(game, { token: e.token, name: "Kombo" })).body, { ok: true, score: SCORE[game](ew.slice(0, 3)), keepsBest: true });
      assert.equal((await post(game, { token: e.token, name: "Kombo" })).status, 409, "satu tiket = satu kiriman");
      const late = oldToken(game, 3 * 60_000);
      const lw = LIST[game](seedOf(game, late));
      const l = await playAll(game, late, [lw[0]]);
      assert.equal((await post(game, { token: l.token, name: "Telat" })).status, 400, "dikirim lewat batas waktu");
      // Semua kata ketemu: ronde selesai dengan daftar kata.
      const fullTok = oldToken(game, 60_000);
      const fw = LIST[game](seedOf(game, fullTok));
      const f = await playAll(game, fullTok, fw);
      assert.deepEqual(f.fbs.at(-1)!.feedback, { k: "word", word: fw.at(-1), done: true, all: fw });
      assert.equal(f.fbs.at(-1)!.done, true);
    } else {
      assert.equal((await step(game, h.token, END)).status, 400, `${game}: tidak ada menyerah`);
      // Sarang/grid yang sama boleh dikirim lagi saat jumlah kata bertambah.
      const b = await playAll(game, h.token, words.slice(2, 5));
      assert.deepEqual((await post(game, { token: b.token, name })).body, { ok: true, score: 5, keepsBest: true });
      // Semua kata ketemu: ronde selesai, langkah berikutnya ditolak.
      const c = await playAll(game, b.token, words.slice(5));
      assert.equal(c.fbs.at(-1)!.done, true);
      assert.equal((c.fbs.at(-1)!.feedback as { all?: unknown }).all, undefined, `${game}: daftar tidak dibuka`);
      assert.equal((await step(game, c.token, HINT)).status, 409, `${game}: selesai`);
      assert.deepEqual((await post(game, { token: c.token, name })).body, { ok: true, score: words.length, keepsBest: true });
    }
    if (game !== "spellbee") {
      const t3 = await playAll(game, oldToken(game, age), [HINT, HINT, HINT]);
      assert.equal((await step(game, t3.token, HINT)).status, 400, `${game}: maks. 3 petunjuk`);
    }
  } finally {
    sp.minStepMs = 1000;
  }
}

// Daftar kata tidak bisa dihitung klien dari tiket: komponen & modul klien tidak mengimpor modul server.
for (const f of ["components/games/SpellBee.tsx", "components/games/Squares.tsx", "components/games/Combinations.tsx", "lib/spellbee.ts", "lib/squares.ts", "lib/combinations.ts", "lib/wordfind.ts"]) {
  const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.ok(!/from\s+["'][^"']*runs\/(data|games|registry|sealed|ticket)/.test(src), `${f}: tidak boleh mengimpor modul server`);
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
    assert.deepEqual(await run("waffle", { opt: "", moves: swaps }, ctx(seed)), { score: 1, best: swaps.length }, "waffle menang");
  }
  assert.ok(tested >= 8, `bot waffle menang cukup sering (${tested})`);
  const seed = seeds.find((s) => { const p = makePuzzle(rng(s)); return solveWaffle(p.grid, p.solution).length <= MAX_SWAPS - 2; })!;
  const pz = makePuzzle(rng(seed));
  const swaps = solveWaffle(pz.grid, pz.solution);
  assert.ok(await run("waffle", { opt: "", moves: swaps }, ctx(seed)));
  assert.equal(await run("waffle", { opt: "", moves: swaps.slice(0, -1) }, ctx(seed)), null, "belum selesai");
  assert.equal(await run("waffle", { opt: "", moves: [...swaps, [0, 2], [0, 2]] }, ctx(seed)), null, "tukar setelah selesai");
  assert.equal(await run("waffle", { opt: "", moves: [[6, 0], ...swaps] }, ctx(seed)), null, "sel lubang");
  assert.equal(await run("waffle", { opt: "", moves: [[0, 0], ...swaps] }, ctx(seed)), null, "tukar sel sendiri");
  assert.equal(await run("waffle", { opt: "", moves: [[0, 25]] }, ctx(seed)), null, "di luar grid");
  assert.equal(await run("waffle", { opt: "", moves: [[0.5, 2]] }, ctx(seed)), null, "bukan bilangan bulat");
  assert.equal(await run("waffle", { opt: "", moves: [[0, 2, 4]] }, ctx(seed)), null, "bentuk salah");
  assert.equal(await run("waffle", { opt: "", moves: Array(16).fill([0, 2]) }, ctx(seed)), null, "lebih dari 15 tukar");
  assert.equal(await run("waffle", { opt: "", moves: swaps }, ctx(seed, 300)), null, "terlalu cepat");
  assert.equal(await run("waffle", { opt: "", moves: swaps }, ctx(seed === seeds[0] ? seeds[1]! : seeds[0]!)), null, "seed lain");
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
  assert.deepEqual(await run("krillion", { daily: false, answers }, ctx(seed, age)), { score: expected, level: "latihan" }, "skor = penilaian ulang server");
  // Klien mengirim ejaan lain: server membakukan sendiri.
  const loud = answers.map((a) => a.toUpperCase());
  assert.deepEqual(await run("krillion", { daily: false, answers: loud }, ctx(seed, age)), { score: expected, level: "latihan" });
  // Jawaban yang tidak resmi tidak berpoin walau klien mengaku.
  assert.equal((await standing(prompts[1]!.id, "jawabanbarusekali")).approved, false);

  // Ronde harian: round = hari, sehingga satu hari dihitung sekali per pemain.
  const issuedAt = Date.now() - age;
  const day = dayIndex(issuedAt);
  const daily = dailyRound(day);
  const dAnswers = daily.map((p) => Object.keys(p.seeds)[0]!);
  const dExp = (await Promise.all(daily.map(async (p, i) => { const s = await standing(p.id, dAnswers[i]!); return points(s.count, s.total); }))).reduce((a, b) => a + b, 0);
  assert.deepEqual(await run("krillion", { daily: true, day, answers: dAnswers }, ctx(seed, age, issuedAt)), { score: dExp, level: "harian", round: `d${day}` });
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


/* ---------------------------------------------------------------- route: weaver (tiket biasa) */

async function testRoute() {
  const w = issueTicket("weaver", Date.now() - 60_000);
  const pair = makePair(weaverGraph(), rng(w.seed));
  const steps = shortestPath(weaverGraph(), pair.start, pair.target)!.slice(1);
  const r3 = await post("weaver", { token: w.token, name: "penenun", data: { steps } });
  assert.deepEqual(r3.body, { ok: true, score: 1, best: steps.length });
}

async function main() {
  for (const id of ["spellbee", "squares", "combinations"] as const) await foundWords(id);
  // Plafon GAMES: kata terbanyak sarang/grid dan poin ronde Combinations tertinggi.
  for (let s = 0; s < 200; s++) {
    fits("spellbee", makeHive(rng(s)).words.length);
    fits("squares", makeBoard(rng(s)).words.length);
    fits("combinations", maxScore(makeRound(rng(s)).words));
  }
  for (const id of ["spellbee", "squares", "combinations"] as const) await testSealed(id);
  await testWeaver();
  await testWaffle();
  await testKrillion();
  await testRoute();
  // Biaya CPU terburuk yang masuk akal: satu verify < 200 ms.
  for (const id of ["spellbee", "squares", "combinations"] as const) {
    const t0 = performance.now();
    await run(id, sealedData(["zzzz"]), ctx(seeds[7]!, 60_000));
    assert.ok(performance.now() - t0 < 200, `${id} cepat`);
  }
  console.log("test-runs-g3: semua lolos");
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});

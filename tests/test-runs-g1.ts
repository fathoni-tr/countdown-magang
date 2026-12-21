// Papan peringkat terverifikasi, grup G1 (game geografi): Worldle, Globle, Flagle, Townle, Geo Riddle,
// GeoGuesser. Bot memainkan ronde jujur lewat logika yang sama dengan komponen, lalu verifier harus
// mengembalikan skor yang sama; data palsu / terlalu cepat / rusak / seed lain harus ditolak.
// Jalankan: npx tsx tests/test-runs-g1.ts
import assert from "node:assert/strict";
import { COUNTRIES, byCode } from "../lib/geo/countries";
import { CITIES } from "../lib/geo/cities";
import { MIN_MS_PER_GUESS, savedTicket } from "../lib/geo/run";
import { worldleAnswer, MAX_GUESSES as WORLDLE_MAX } from "../lib/worldle";
import { globleAnswer } from "../lib/globle";
import { flagleFromSeed, isOver, isWon, newFlagle, type FlagleState } from "../lib/flagle";
import { townleAnswer } from "../lib/townle";
import { CELLS, MAX_MOVES, SPARE, newGeoRiddle, playMoves, solveRiddle, validAnswer, type Move } from "../lib/georiddle";
import { MAX_TOTAL, PLACES, ROUNDS, placesFromSeed, scoreGuess } from "../lib/geoguesser";
import { rng } from "../lib/rng";
import { VERIFIERS } from "../lib/runs/registry";
import { GAMES } from "../lib/leaderboard";
import { issueTicket } from "../lib/runs/ticket";
import { POST as runPOST } from "../app/api/run/route";
import type { RunCtx, RunResult } from "../lib/runs/types";

const G1 = ["worldle", "globle", "flagle", "townle", "georiddle", "geoguesser"] as const;
for (const g of G1) assert.ok(VERIFIERS[g], `${g}: verifier belum ada`);

const ctx = (seed: number, ageMs = 120_000): RunCtx => ({ seed, issuedAt: 1_000_000, now: 1_000_000 + ageMs, ageMs });
const verify = (game: string, data: unknown, c: RunCtx) => VERIFIERS[game]!.verify(data, c) as RunResult | null;
const seeds = Array.from({ length: 40 }, (_, i) => (i * 2654435761 + 12345) >>> 0);

/* ---------------------------------------------------------------- tebak satu jawaban */

type GuessGame = { id: string; max: number; answer: (seed: number) => string; all: string[] };
const guessGames: GuessGame[] = [
  { id: "worldle", max: WORLDLE_MAX, answer: worldleAnswer, all: COUNTRIES.map((c) => c.code) },
  { id: "globle", max: COUNTRIES.length, answer: globleAnswer, all: COUNTRIES.map((c) => c.code) },
  { id: "flagle", max: 6, answer: (s) => flagleFromSeed(s).code, all: COUNTRIES.map((c) => c.code) },
  { id: "townle", max: 6, answer: townleAnswer, all: CITIES.map((c) => c.name) },
];

for (const g of guessGames) {
  const answers = new Set<string>();
  for (const seed of seeds) {
    const ans = g.answer(seed);
    answers.add(ans);
    assert.equal(g.answer(seed), ans, `${g.id}: seed sama -> jawaban sama`);
    const wrong = g.all.filter((x) => x !== ans);
    // Bot: dua tebakan salah lalu benar.
    const guesses = [wrong[seed % 50]!, wrong[50 + (seed % 50)]!, ans];
    assert.deepEqual(verify(g.id, { guesses }, ctx(seed)), { score: 1, best: 3 }, `${g.id}: menang dalam 3`);
    assert.deepEqual(verify(g.id, { guesses: [ans] }, ctx(seed)), { score: 1, best: 1 }, `${g.id}: menang dalam 1`);
    // Kalah: kesempatan habis (Globle tidak punya batas praktis -> tidak dikirim klien, dicek di bawah).
    if (g.max <= 6) assert.deepEqual(verify(g.id, { guesses: wrong.slice(0, g.max) }, ctx(seed)), { score: 0 }, `${g.id}: kalah`);

    // Curang / rusak.
    const other = seeds.find((s) => g.answer(s) !== ans)!;
    assert.equal(verify(g.id, { guesses }, ctx(other)), null, `${g.id}: seed lain`);
    assert.equal(verify(g.id, { guesses }, ctx(seed, 3 * MIN_MS_PER_GUESS - 1)), null, `${g.id}: terlalu cepat`);
    assert.equal(verify(g.id, { guesses: guesses.slice(0, 2) }, ctx(seed)), null, `${g.id}: belum selesai`);
    assert.equal(verify(g.id, { guesses: [ans, wrong[0]] }, ctx(seed)), null, `${g.id}: tebakan setelah menang`);
    assert.equal(verify(g.id, { guesses: [wrong[0], wrong[0], ans] }, ctx(seed)), null, `${g.id}: tebakan ganda`);
    if (g.max <= 6) assert.equal(verify(g.id, { guesses: [...wrong.slice(0, g.max), ans] }, ctx(seed, 1e9)), null, `${g.id}: lebih dari batas`);
  }
  assert.ok(answers.size > 20, `${g.id}: jawaban beragam (${answers.size})`);
  const ans = g.answer(1);
  for (const bad of [
    null,
    [],
    "x",
    { guesses: "x" },
    { guesses: [] },
    { guesses: [1] },
    { guesses: ["__proto__", ans] },
    { guesses: ["constructor", ans] },
    { guesses: ["ZZ", ans] },
    { guesses: ["x".repeat(65)] },
    { score: 5000 },
  ])
    assert.equal(verify(g.id, bad, ctx(1)), null, `${g.id}: data rusak ${JSON.stringify(bad)?.slice(0, 40)}`);
}

// Townle: semua nama kota muat dalam batas 64 karakter readGuesses.
assert.ok(CITIES.every((c) => c.name.length <= 64));
// Globle: tebakan sebanyak semua negara tetap cepat & sah.
{
  const seed = seeds[3]!;
  const ans = globleAnswer(seed);
  const all = [...COUNTRIES.map((c) => c.code).filter((c) => c !== ans), ans];
  const t0 = performance.now();
  assert.deepEqual(verify("globle", { guesses: all }, ctx(seed, 1e7)), { score: 1, best: COUNTRIES.length });
  assert.ok(performance.now() - t0 < 50, "globle verify cepat");
}

// Flagle: jalur komponen (FlagleState + isWon/isOver) sama dengan penilaian server.
{
  const seed = seeds[5]!;
  let s: FlagleState = flagleFromSeed(seed);
  assert.deepEqual(s, newFlagle(null, rng(seed)));
  // Sama dengan guess() di komponen: tebakan ganda diabaikan, berhenti saat selesai.
  for (const c of ["ID", "FR", "ID", "BR", s.code]) {
    if (isOver(s) || s.guesses.includes(c)) continue;
    s = { ...s, guesses: [...s.guesses, c] };
  }
  assert.ok(isWon(s));
  assert.deepEqual(verify("flagle", { guesses: s.guesses }, ctx(seed)), { score: 1, best: s.guesses.length });
}

// Tiket tersimpan di localStorage.
assert.deepEqual(savedTicket(JSON.stringify({ code: "ID", ticket: { token: "a.b", seed: 7 } }), "worldle"), { game: "worldle", token: "a.b", seed: 7 });
assert.deepEqual(savedTicket(JSON.stringify({ ticket: { token: null, seed: 7 } }), "worldle"), { game: "worldle", token: null, seed: 7 });
assert.equal(savedTicket(JSON.stringify({ ticket: { token: "a", seed: -1 } }), "worldle"), null);
assert.equal(savedTicket(JSON.stringify({ ticket: { token: 5, seed: 1 } }), "worldle"), null);
assert.equal(savedTicket(JSON.stringify({ code: "ID" }), "worldle"), null);
assert.equal(savedTicket("rusak", "worldle"), null);

/* ---------------------------------------------------------------- Geo Riddle */

/** Bot: satu tebakan salah di sel 0, lalu isi semua sel dengan solusi. */
function riddleRun(seed: number): Move[] {
  const r = newGeoRiddle(rng(seed));
  const sol = solveRiddle(r)!;
  const wrong = COUNTRIES.find((c) => !validAnswer(r, 0, 0, c.code) && !sol.includes(c.code))!.code;
  return [[0, wrong], ...sol.map((code, cell): Move => [cell, code])];
}

{
  let worst = 0;
  for (const seed of seeds) {
    const moves = riddleRun(seed);
    const t0 = performance.now();
    assert.deepEqual(verify("georiddle", { moves }, ctx(seed)), { score: 1, best: 1 }, "georiddle: menang, 1 salah");
    worst = Math.max(worst, performance.now() - t0);
    const r = newGeoRiddle(rng(seed));
    const p = playMoves(r, moves)!;
    assert.ok(p.won && p.filled.every((c) => c !== null));
  }
  // Pembuatan soal adalah kerja terberat verifier: cari seed terburuk.
  for (let s = 0; s < 3000; s++) {
    const t0 = performance.now();
    newGeoRiddle(rng(s * 7919));
    worst = Math.max(worst, performance.now() - t0);
  }
  console.log(`georiddle: verify/newGeoRiddle terburuk ${worst.toFixed(1)} ms`);
  assert.ok(worst < 200, `georiddle terlalu berat: ${worst} ms`);

  const seed = seeds[0]!;
  const moves = riddleRun(seed);
  const r = newGeoRiddle(rng(seed));
  const sol = solveRiddle(r)!;
  const wrongCodes = COUNTRIES.filter((c) => !validAnswer(r, 0, 0, c.code) && !sol.includes(c.code)).map((c) => c.code);
  // Kalah: SPARE + 1 salah.
  const lose: Move[] = wrongCodes.slice(0, SPARE + 1).map((c): Move => [0, c]);
  assert.deepEqual(verify("georiddle", { moves: lose }, ctx(seed)), { score: 0 }, "georiddle: kalah");
  // Sempurna.
  assert.deepEqual(verify("georiddle", { moves: moves.slice(1) }, ctx(seed)), { score: 1, best: 0 });

  const other = seeds.find((s) => verify("georiddle", { moves }, ctx(s)) === null)!;
  assert.ok(other !== undefined);
  assert.equal(verify("georiddle", { moves }, ctx(other)), null, "georiddle: seed lain");
  assert.equal(verify("georiddle", { moves }, ctx(seed, moves.length * MIN_MS_PER_GUESS - 1)), null, "georiddle: terlalu cepat");
  const bads: unknown[] = [
    null,
    { moves: "x" },
    { moves: moves.slice(0, -1) }, // belum selesai
    { moves: [...moves, [0, "ID"]] }, // setelah menang
    { moves: [...lose, [1, sol[1]]] }, // setelah kalah
    { moves: [[0, sol[0]], [0, sol[0]], ...moves.slice(2)] }, // sel terisi
    { moves: [[0, sol[0]], [1, sol[0]], ...moves.slice(2)] }, // negara dipakai dua kali
    { moves: moves.map(([c, k], i) => (i === 1 ? [9, k] : [c, k])) },
    { moves: moves.map(([c, k], i) => (i === 1 ? [0.5, k] : [c, k])) },
    { moves: moves.map(([c, k], i) => (i === 1 ? ["0", k] : [c, k])) },
    { moves: moves.map(([c, k], i) => (i === 1 ? [c, "__proto__"] : [c, k])) },
    { moves: moves.map(([c, k], i) => (i === 1 ? [c, k, 1] : [c, k])) },
    { moves: [...wrongCodes.slice(0, MAX_MOVES).map((c): Move => [0, c]), ...moves] }, // kebanyakan
  ];
  for (const bad of bads) assert.equal(verify("georiddle", bad, ctx(seed)), null, `georiddle: data rusak ${JSON.stringify(bad).slice(0, 60)}`);
  assert.equal(CELLS + SPARE + 1, MAX_MOVES);
}

/* ---------------------------------------------------------------- GeoGuesser */
{
  for (const seed of seeds) {
    const places = placesFromSeed(seed);
    assert.equal(places.length, ROUNDS);
    assert.equal(new Set(places.map((p) => p.id)).size, ROUNDS);
    // Bot: pin agak meleset dari tiap tempat, poin dihitung seperti komponen (scoreGuess).
    const pins = places.map((p, k) => [Math.max(-85, Math.min(85, p.lat + k * 0.7)), p.lng - k * 1.3] as [number, number]);
    const expected = places.reduce((s, p, k) => s + scoreGuess(p, { lat: pins[k]![0], lng: pins[k]![1] }).points, 0);
    assert.deepEqual(verify("geoguesser", { pins }, ctx(seed)), { score: expected }, "geoguesser: skor = poin hasil hitung server");
    const other = seeds.find((s) => s !== seed)!;
    assert.ok(verify("geoguesser", { pins }, ctx(other))!.score < expected, "geoguesser: seed lain -> poin turun");
  }
  const seed = seeds[2]!;
  const exact = placesFromSeed(seed).map((p) => [p.lat, p.lng]);
  assert.deepEqual(verify("geoguesser", { pins: exact }, ctx(seed)), { score: MAX_TOTAL });
  assert.ok(MAX_TOTAL <= GAMES.geoguesser!.max);
  assert.equal(verify("geoguesser", { pins: exact }, ctx(seed, ROUNDS * 2000 - 1)), null, "geoguesser: terlalu cepat");
  const bads: unknown[] = [
    null,
    [],
    { pins: exact.slice(0, 4) },
    { pins: [...exact, [0, 0]] },
    { pins: exact.map((p, k) => (k === 0 ? [90, 0] : p)) },
    { pins: exact.map((p, k) => (k === 0 ? [0, 181] : p)) },
    { pins: exact.map((p, k) => (k === 0 ? ["1", 0] : p)) },
    { pins: exact.map((p, k) => (k === 0 ? [1] : p)) },
    { pins: exact.map((p, k) => (k === 0 ? { lat: 1, lng: 2 } : p)) },
    { pins: exact.map((p, k) => (k === 0 ? [1, 2, 3] : p)) },
    { pins: "x" },
    { score: 25000 },
  ];
  for (const bad of bads) assert.equal(verify("geoguesser", bad, ctx(seed)), null, `geoguesser: data rusak ${JSON.stringify(bad).slice(0, 60)}`);
  assert.ok(PLACES.length > ROUNDS);
}

/* ---------------------------------------------------------------- route /api/run */
async function testRoute() {
  let ip = 0;
  const post = (game: string, body: unknown) =>
    runPOST(
      new Request(`http://countdown.test/api/run?game=${game}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `61.0.0.${++ip}` },
      }),
    );
  // Tiket dibuat semenit lalu supaya batas "terlalu cepat" lolos.
  const ticket = (game: string) => issueTicket(game, Date.now() - 60_000);

  for (const g of guessGames) {
    const t = ticket(g.id);
    const res = await post(g.id, { token: t.token, name: "Bot G1", data: { guesses: [g.answer(t.seed)] }, score: 999 });
    assert.equal(res.status, 200, `${g.id}: route`);
    assert.deepEqual(await res.json(), { ok: true, score: 1, best: 1 });
    const again = await post(g.id, { token: t.token, name: "Bot G1", data: { guesses: [g.answer(t.seed)] } });
    assert.equal(again.status, 409, `${g.id}: tiket sekali pakai`);
    const fresh = issueTicket(g.id);
    assert.equal((await post(g.id, { token: fresh.token, name: "Bot G1", data: { guesses: [g.answer(fresh.seed)] } })).status, 400, `${g.id}: langsung kirim = terlalu cepat`);
  }
  {
    const t = ticket("georiddle");
    const res = await post("georiddle", { token: t.token, name: "Bot G1", data: { moves: riddleRun(t.seed) } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, score: 1, best: 1 });
  }
  {
    const t = ticket("geoguesser");
    const pins = placesFromSeed(t.seed).map((p) => [p.lat, p.lng]);
    const res = await post("geoguesser", { token: t.token, name: "Bot G1", data: { pins } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, score: MAX_TOTAL });
    const w = ticket("worldle");
    assert.equal((await post("geoguesser", { token: w.token, name: "Bot G1", data: { pins } })).status, 400, "tiket game lain");
  }
}

// byCode dipakai sebagai validasi: Map, jadi kunci prototipe tidak lolos.
assert.equal(byCode.has("__proto__"), false);

void testRoute().then(() => console.log("test-runs-g1: semua lolos"));

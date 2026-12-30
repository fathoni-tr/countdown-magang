// Papan peringkat terverifikasi, grup G1 (game geografi): Worldle, Globle, Flagle, Townle, Geo Riddle,
// GeoGuesser. Semuanya ronde TERSEGEL: tiket tanpa seed, tiap langkah dinilai server (/api/run/step), skor
// dihitung dari langkah di token. Bot jujur (yang menemukan jawaban lewat tebakan) menang; bot curang yang
// mengirim "menang dalam 1 tebakan" tanpa jawaban tidak bisa. Jalankan: npx tsx tests/test-runs-g1.ts
import assert from "node:assert/strict";
import type { Seed } from "../lib/rng";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { GET as photoGET } from "../app/api/run/photo/route";
import { COUNTRIES } from "../lib/geo/countries";
import { CITIES } from "../lib/geo/cities";
import { encodePng, flagSource } from "../lib/geo/flagtile";
import { playStep, readTurns, savedTicket, stepError } from "../lib/geo/run";
import { MAX_GUESSES as WORLDLE_MAX, WORLDLE, isRow, isSilhouette, worldleAnswer } from "../lib/worldle";
import { GIVE_UP, globleAnswer } from "../lib/globle";
import { globleIndoAnswer, globleKabAnswer } from "../lib/globleindo";
import { REGENCIES } from "../lib/geo/regencies";
import { PROVINCES } from "../lib/geo/provinces";
import { flagleFromSeed } from "../lib/flagle";
import { townleAnswer } from "../lib/townle";
import { CELLS, SPARE, isRiddle, solveRiddle, validAnswer, type Move, type Riddle } from "../lib/georiddle";
import { MAX_TOTAL, ROUNDS, scoreGuess, type Place } from "../lib/geoguesser";
import { localTicket } from "../lib/player";
import { VERIFIERS } from "../lib/runs/registry";
import { openSealed } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";

const G1 = ["worldle", "globle", "globleindo", "globlekab", "flagle", "townle", "georiddle", "geoguesser"] as const;
const MIN_MS: Record<string, number> = {};
for (const g of G1) {
  const v = VERIFIERS[g];
  assert.ok(v?.sealed, `${g}: harus tersegel`);
  assert.ok(v.sealed.minStepMs >= (g === "geoguesser" ? 2000 : 1000), `${g}: minStepMs realistis`);
  assert.equal(v.dailyCap, g === "geoguesser" ? 50 : 60, `${g}: dailyCap tetap`);
  MIN_MS[g] = v.sealed.minStepMs;
}
// Uji alur cepat: jeda antar-langkah dimatikan dulu (diuji terpisah di bawah).
const fast = (on: boolean) => {
  for (const g of G1) VERIFIERS[g]!.sealed!.minStepMs = on ? 0 : MIN_MS[g];
};

/** Globle kabupaten dimainkan di satu provinsi (pilihan ronde). */
const KAB_PROV = "32";
const KABS = REGENCIES.map((r) => r.code).filter((c) => c.startsWith(KAB_PROV));

let ip = 0;
/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
const who = "Jujur";
const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `62.0.${ip >> 8}.${++ip & 255}` });
type Ticket = { token: string; sealed?: boolean; seed?: unknown; view?: unknown };
type StepJson = { token: string; feedback: { f: unknown; won?: boolean; done?: boolean; answer?: unknown } & Record<string, unknown>; done?: boolean; reason?: string };
const ticket = async (game: string) => (await (await runGET(new Request(`http://countdown.test/api/run?game=${game}${game === "globlekab" ? `&o=${KAB_PROV}` : ""}`, { headers: H() }))).json()) as Ticket;
const stepRes = (game: string, token: string, move: unknown) =>
  stepPOST(new Request(`http://countdown.test/api/run/step?game=${game}`, { method: "POST", body: JSON.stringify({ token, move, name: who, key: KEY }), headers: H() }));
async function step(game: string, token: string, move: unknown): Promise<StepJson> {
  const r = await stepRes(game, token, move);
  const j = (await r.json()) as StepJson;
  assert.equal(r.status, 200, `${game}: langkah ${JSON.stringify(move)} -> ${r.status} ${j.reason}`);
  return j;
}
const submit = (game: string, token: string, name: string, data?: unknown) =>
  runPOST(new Request(`http://countdown.test/api/run?game=${game}`, { method: "POST", body: JSON.stringify({ token, name, key: KEY, data }), headers: H() }));
/** HANYA tes (server): isi rahasia token, untuk bot "jujur" yang pada akhirnya menemukan jawaban. */
const opened = (game: string, token: string) => {
  const o = openSealed(token, game, 1e9);
  assert.ok(o.ok);
  return o.st;
};
const secret = (game: string, token: string) => opened(game, token).s;

type GuessGame = { id: string; max: number; answer: (seed: Seed) => string; all: string[] };
const guessGames: GuessGame[] = [
  { id: "worldle", max: WORLDLE_MAX, answer: worldleAnswer, all: COUNTRIES.map((c) => c.code) },
  { id: "globle", max: COUNTRIES.length, answer: globleAnswer, all: COUNTRIES.map((c) => c.code) },
  { id: "globleindo", max: PROVINCES.length, answer: globleIndoAnswer, all: PROVINCES.map((p) => p.code) },
  { id: "globlekab", max: KABS.length, answer: (s) => globleKabAnswer(s, KAB_PROV), all: KABS },
  { id: "flagle", max: 6, answer: (s) => flagleFromSeed(s).code, all: COUNTRIES.map((c) => c.code) },
  { id: "townle", max: 6, answer: townleAnswer, all: CITIES.map((c) => c.name) },
];

async function guessGamesFlow() {
  // Gambar bendera palsu: tes tidak butuh jaringan.
  flagSource.load = async () => encodePng({ w: 4, h: 3, px: new Uint8Array(48).fill(200) });
  for (const g of guessGames) {
    // Tiket tersegel: tanpa seed; view hanya untuk Worldle (siluet).
    const t = await ticket(g.id);
    assert.equal(t.sealed, true, g.id);
    assert.ok(!("seed" in t), `${g.id}: seed tidak dikirim`);
    if (g.id === "worldle") assert.ok(isSilhouette(t.view), "worldle: view = siluet");
    else assert.equal(t.view, undefined, `${g.id}: tanpa view`);
    const ans = g.answer(secret(g.id, t.token));
    const wrong = g.all.filter((x) => x !== ans);

    // Umpan balik dari server, jawaban hanya saat selesai.
    let tok = t.token;
    const a = await step(g.id, tok, wrong[0]);
    assert.ok(!a.done && a.feedback.answer === undefined && !JSON.stringify(a).includes(`"${ans}"`), `${g.id}: jawaban tidak bocor`);
    if (g.id === "worldle" || g.id === "flagle") assert.ok(isRow(a.feedback.f));
    if (g.id === "globle") assert.equal(typeof a.feedback.f, "number");
    if (g.id === "flagle") assert.ok(String((a.feedback.f as { src?: string }).src).startsWith("data:image/png;base64,"), "flagle: ubin dari server");
    // Token lama tidak bisa bercabang (oracle jawaban).
    const fork = await stepRes(g.id, t.token, wrong[1]);
    assert.equal(fork.status, 409, `${g.id}: token lama tidak bisa dipakai lagi`);
    tok = a.token;
    // Data klien diabaikan: ronde belum selesai = tidak sah walau data bilang menang.
    assert.equal((await submit(g.id, tok, `Curang ${g.id}`, { guesses: [ans] })).status, 400, `${g.id}: belum selesai`);
    const b = await step(g.id, tok, wrong[1]);
    const c = await step(g.id, b.token, ans);
    assert.ok(c.done && c.feedback.won && c.feedback.answer === ans, `${g.id}: menang, jawaban dibuka`);
    const res = await submit(g.id, c.token, `Jujur ${g.id}`, { guesses: [ans], score: 999 });
    assert.equal(res.status, 200, `${g.id}: kirim`);
    assert.deepEqual(await res.json(), { ok: true, score: 1, best: 3 }, `${g.id}: skor dari langkah di token`);
    assert.equal((await submit(g.id, c.token, `Jujur ${g.id}`)).status, 409, `${g.id}: token sekali pakai`);
    assert.equal((await stepRes(g.id, c.token, wrong[2])).status, 409, `${g.id}: selesai -> langkah ditolak`);

    // Kalah (kesempatan habis): skor 0.
    if (g.max <= 6) {
      let lt = (await ticket(g.id)).token;
      const la = g.answer(secret(g.id, lt));
      const lw = g.all.filter((x) => x !== la);
      let last: StepJson | null = null;
      for (let k = 0; k < g.max; k++) lt = (last = await step(g.id, lt, lw[k])).token;
      assert.ok(last!.done && last!.feedback.answer === la, `${g.id}: kalah, jawaban dibuka`);
      const lr = await submit(g.id, lt, `Kalah ${g.id}`);
      assert.deepEqual(await lr.json(), { ok: true, score: 0 }, `${g.id}: kalah = 0`);
    }

    // Curang: tiket biasa (seed terbuka) & "menang dalam 1" tanpa langkah tidak diterima.
    const plain = issueTicket(g.id, Date.now() - 60_000);
    assert.equal((await submit(g.id, plain.token, "Curang", { guesses: [g.answer(plain.seed)] })).status, 400, `${g.id}: tiket biasa ditolak`);
    assert.equal((await stepRes(g.id, plain.token, g.answer(plain.seed))).status, 400, `${g.id}: tiket biasa tidak bisa melangkah`);
    const fresh = await ticket(g.id);
    assert.equal((await submit(g.id, fresh.token, "Curang", { guesses: [ans] })).status, 400, `${g.id}: tanpa langkah`);
    // Tanpa seed, "jawaban" yang dihitung dari seed tebakan sendiri hampir selalu salah dan tetap dihitung server.
    const blind = await step(g.id, fresh.token, g.answer(12345));
    assert.equal(!!blind.done, !!blind.feedback.won, `${g.id}: tebakan buta dinilai server seperti tebakan lain`);
    const other = wrong.find((x) => x !== g.answer(12345))!;
    assert.equal((await stepRes(g.id, fresh.token, other)).status, 409, `${g.id}: token lama mati setelah langkah`);
    if (!blind.done) assert.equal((await stepRes(g.id, blind.token, "__proto__")).status, 400, `${g.id}: langkah asing ditolak`);
  }

  // Globle: menyerah membuka jawaban tapi tidak bisa dikirim.
  const gt = await ticket("globle");
  const gans = globleAnswer(secret("globle", gt.token));
  const g1 = await step("globle", gt.token, COUNTRIES.find((c) => c.code !== gans)!.code);
  const gu = await step("globle", g1.token, GIVE_UP);
  assert.ok(gu.done && gu.feedback.answer === gans && gu.feedback.f === null);
  assert.equal((await submit("globle", gu.token, "Menyerah")).status, 400, "globle: menyerah tidak dihitung");
}

async function riddleFlow() {
  const t = await ticket("georiddle");
  assert.ok(!("seed" in t) && isRiddle(t.view), "georiddle: view = soal");
  const r = t.view as Riddle;
  // Soal ini bisa dipecahkan dari data publik (kriteria): bot tetap harus melangkah satu per satu.
  const sol = solveRiddle(r)!;
  const wrong = COUNTRIES.find((c) => !validAnswer(r, 0, 0, c.code) && !sol.includes(c.code))!.code;
  let tok = (await step("georiddle", t.token, [0, wrong])).token;
  const moves: Move[] = sol.map((code, cell): Move => [cell, code]);
  let last: StepJson | null = null;
  for (const m of moves) tok = (last = await step("georiddle", tok, m)).token;
  assert.ok(last!.done && last!.feedback.won);
  const res = await submit("georiddle", tok, "Jujur riddle", { moves: [] });
  assert.deepEqual(await res.json(), { ok: true, score: 1, best: 1 });
  // Isian tidak sah ditolak server tanpa memajukan ronde.
  const t2 = await ticket("georiddle");
  const r2 = t2.view as Riddle;
  const s2 = solveRiddle(r2)!;
  const a = await step("georiddle", t2.token, [0, s2[0]]);
  assert.equal((await stepRes("georiddle", a.token, [0, s2[1]])).status, 400, "sel terisi");
  assert.equal((await stepRes("georiddle", a.token, [1, s2[0]])).status, 400, "negara terpakai");
  // Kalah: contoh jawaban dibuka.
  let lt = a.token;
  const w2 = COUNTRIES.filter((c) => !validAnswer(r2, 0, 1, c.code) && c.code !== s2[0]).map((c) => c.code);
  for (let k = 0; k <= SPARE; k++) {
    last = await step("georiddle", lt, [1, w2[k]]);
    lt = last.token;
  }
  assert.ok(last!.done && !last!.feedback.won && Array.isArray(last!.feedback.solution));
  assert.deepEqual(await (await submit("georiddle", lt, "Kalah riddle")).json(), { ok: true, score: 0 });
  assert.equal(CELLS, 9);
}

async function guesserFlow() {
  const t = await ticket("geoguesser");
  assert.ok(!("seed" in t) && t.view === undefined);
  const places = opened("geoguesser", t.token).q as Place[];
  // Foto lewat proxy: hanya ronde yang sedang/sudah dimainkan; isi diteruskan tanpa URL Wikimedia.
  const realFetch = globalThis.fetch;
  const fetched: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => {
    fetched.push(String(u));
    return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "content-type": "image/jpeg" } });
  }) as typeof fetch;
  const photo = (k: number | string, tok: string) =>
    photoGET(new Request(`http://countdown.test/api/run/photo?k=${k}&t=${encodeURIComponent(tok)}`, { headers: H() }));
  const p0 = await photo(0, t.token);
  assert.equal(p0.status, 200);
  assert.equal(p0.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(fetched, [places[0].photo]);
  assert.equal((await photo(1, t.token)).status, 400, "foto ronde berikutnya belum boleh");
  assert.equal((await photo(9, t.token)).status, 400);
  assert.equal((await photo("x", t.token)).status, 400);
  assert.equal((await photo(0, "s1.AAAA")).status, 400, "token palsu");
  assert.equal((await photo(0, (await ticket("worldle")).token)).status, 400, "token game lain");

  let tok = t.token;
  let total = 0;
  for (let k = 0; k < ROUNDS; k++) {
    const pin: [number, number] = [Math.max(-85, Math.min(85, places[k].lat + k)), places[k].lng];
    const s = await step("geoguesser", tok, pin);
    const f = s.feedback as unknown as { points: number; lat: number; name: string };
    assert.equal(f.points, scoreGuess(places[k], { lat: pin[0], lng: pin[1] }).points);
    assert.deepEqual([f.lat, f.name], [places[k].lat, places[k].name], "lokasi asli dibuka setelah menebak");
    assert.equal(!!s.done, k === ROUNDS - 1);
    total += f.points;
    tok = s.token;
    if (k + 1 < ROUNDS) assert.equal((await photo(k + 1, tok)).status, 200, "foto ronde berikutnya setelah menebak");
  }
  globalThis.fetch = realFetch;
  const res = await submit("geoguesser", tok, "Jujur guesser", { pins: [], score: MAX_TOTAL });
  assert.deepEqual(await res.json(), { ok: true, score: total, keepsBest: true }, "skor = poin hitungan server");
  assert.equal((await stepRes("geoguesser", tok, [0, 0])).status, 409, "lebih dari 5 ronde");
  const t2 = await ticket("geoguesser");
  assert.equal((await stepRes("geoguesser", t2.token, [90, 0])).status, 400, "pin di luar batas");
  assert.equal((await submit("geoguesser", t2.token, "Curang", { pins: [] })).status, 400, "belum selesai");
}

async function minStep() {
  // Jeda minimum menurut jam server: langkah pertama langsung setelah tiket ditolak.
  for (const g of G1) {
    const t = await ticket(g);
    const move = g === "georiddle" ? [0, "ID"] : g === "geoguesser" ? [0, 0] : g === "townle" ? "Jakarta" : g === "globleindo" ? "31" : g === "globlekab" ? "32.71" : "ID";
    const r = await stepRes(g, t.token, move);
    assert.equal(r.status, 429, `${g}: terlalu cepat`);
    assert.equal(((await r.json()) as { reason: string }).reason, "too-fast");
  }
}

async function localFlow() {
  // Offline (tiket lokal, token null): langkah dinilai di klien dengan spec yang sama, tanpa jaringan.
  const t = localTicket("worldle");
  const ans = worldleAnswer(t.seed);
  const wrong = COUNTRIES.find((c) => c.code !== ans)!.code;
  const a = await playStep(t, WORLDLE.sealed!, [], wrong);
  assert.ok(a.ok && !a.done);
  const b = await playStep(t, WORLDLE.sealed!, [wrong], ans);
  assert.ok(b.ok && b.done && (b.feedback as { won: boolean; answer: string }).answer === ans);
  const c = await playStep(t, WORLDLE.sealed!, [wrong], wrong);
  assert.deepEqual(c, { ok: false, reason: "bad-move" });

  // Galat langkah -> pesan Indonesia; ronde mati hanya untuk token yang tidak bisa dilanjutkan.
  assert.deepEqual(stepError("network"), { msg: "Koneksi gagal, coba lagi.", dead: false });
  assert.equal(stepError("503").dead, false);
  assert.equal(stepError("stale").dead, true);
  assert.equal(stepError("expired").dead, true);

  // Tiket tersimpan (localStorage): tersegel wajib punya token; view ikut dipulihkan.
  assert.deepEqual(savedTicket(JSON.stringify({ ticket: { token: "s1.x", seed: 7, sealed: true, view: "M1,2Z" } }), "worldle"), {
    game: "worldle",
    token: "s1.x",
    seed: 7,
    sealed: true,
    view: "M1,2Z",
  });
  assert.deepEqual(savedTicket(JSON.stringify({ ticket: { token: null, seed: 7 } }), "worldle"), { game: "worldle", token: null, seed: 7 });
  assert.equal(savedTicket(JSON.stringify({ ticket: { token: null, seed: 7, sealed: true } }), "worldle"), null);
  assert.equal(savedTicket(JSON.stringify({ ticket: { token: "a", seed: 1, sealed: 1 } }), "worldle"), null);
  assert.equal(savedTicket(JSON.stringify({ ticket: { token: "a", seed: -1 } }), "worldle"), null);
  assert.equal(savedTicket(JSON.stringify({ ticket: { token: 5, seed: 1 } }), "worldle"), null);
  assert.equal(savedTicket("rusak", "worldle"), null);

  // Riwayat umpan balik: hanya ronde belum selesai yang konsisten.
  const fb = { f: { km: 1, deg: 2, pct: 3 }, won: false, done: false };
  assert.deepEqual(readTurns({ moves: ["ID"], fbs: [fb] }, isRow), [{ g: "ID", fb }]);
  assert.equal(readTurns({ moves: ["ID", "FR"], fbs: [fb] }, isRow), null, "panjang beda");
  assert.equal(readTurns({ moves: ["ID", "ID"], fbs: [fb, fb] }, isRow), null, "tebakan ganda");
  assert.equal(readTurns({ moves: ["ID"], fbs: [{ ...fb, done: true, answer: "FR" }] }, isRow), null, "selesai tidak dipulihkan");
  assert.equal(readTurns({ moves: ["ID"], fbs: [{ ...fb, answer: "FR" }] }, isRow), null, "jawaban sebelum selesai");
  assert.equal(readTurns({ moves: ["ID"], fbs: [{ ...fb, f: { km: "x" } }] }, isRow), null);
  assert.equal(readTurns(null, isRow), null);
}

async function main() {
  fast(true);
  await guessGamesFlow();
  await riddleFlow();
  await guesserFlow();
  fast(false);
  await minStep();
  await localFlow();
  console.log("test-runs-g1: semua lolos");
}

void main();

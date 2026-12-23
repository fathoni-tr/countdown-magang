// Papan peringkat terverifikasi: tiket, /api/run, penyimpanan, dan verifier Snake (contoh acuan).
// Jalankan: npx tsx tests/test-runs.ts
import assert from "node:assert/strict";
import {
  DIRS,
  MAX_APPLES,
  OPPOSITE,
  SIZES,
  createGame,
  encodeTurn,
  enqueue,
  replay,
  seededRandom,
  tick,
  type Dir,
  type SizeId,
} from "../lib/snake";
import { checkTicket, issueTicket } from "../lib/runs/ticket";
import { VERIFIERS } from "../lib/runs/registry";
import { GAMES, boardId, isLevel, recordRun, top, topCache } from "../lib/leaderboard";
import { limiter } from "../lib/http";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { GET as lbGET } from "../app/api/leaderboard/route";
import * as lbRoute from "../app/api/leaderboard/route";

/* ---------------------------------------------------------------- registry */

assert.deepEqual(Object.keys(VERIFIERS).sort(), Object.keys(GAMES).sort(), "tiap game punya slot verifier");
assert.ok(!("POST" in lbRoute), "POST /api/leaderboard (skor mentah) sudah tidak ada");

/* ---------------------------------------------------------------- tiket */
{
  const t0 = 1_000_000;
  const { token, seed } = issueTicket("snake", t0);
  const ok = checkTicket(token, "snake", undefined, t0 + 2000);
  assert.ok(ok.ok && ok.seed === seed && ok.issuedAt === t0);
  assert.deepEqual(checkTicket(token, "tetris", undefined, t0 + 2000), { ok: false, reason: "wrong-game" }, "tiket terikat game");
  assert.deepEqual(checkTicket(token, "snake", undefined, t0 + 5 * 3600_000), { ok: false, reason: "expired" });
  assert.deepEqual(checkTicket(token, "snake", 1000, t0 + 2000), { ok: false, reason: "expired" }, "ttl per verifier");
  const [body, mac] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ g: "snake", n: "x", s: seed, t: t0 })).toString("base64url");
  assert.deepEqual(checkTicket(`${forged}.${mac}`, "snake", undefined, t0 + 2000), { ok: false, reason: "bad-token" }, "isi diubah");
  assert.deepEqual(checkTicket(`${body}.${mac!.slice(0, -2)}AA`, "snake", undefined, t0 + 2000), { ok: false, reason: "bad-token" });
  assert.deepEqual(checkTicket(`${body}.${mac}.x`, "snake", undefined, t0 + 2000), { ok: false, reason: "bad-token" });
  assert.deepEqual(checkTicket(undefined, "snake", undefined, t0), { ok: false, reason: "bad-token" });
}

/* ---------------------------------------------------------------- penyimpanan */
async function testStore() {
  const base = { game: "tetris", round: "", nonce: "", mode: "max" as const, score: 0, cap: 3, key: "k" };
  assert.equal(await recordRun({ ...base, name: "Ana", round: "r1", nonce: "n1", score: 10 }), "ok");
  assert.equal(await recordRun({ ...base, name: "ana", round: "r1", nonce: "n1", score: 99 }), "used", "ronde sama, nama beda huruf");
  assert.equal(await recordRun({ ...base, name: "Budi", round: "r1", nonce: "n1", score: 99 }), "used", "satu ronde tidak bisa diklaim nama lain");
  assert.equal(await recordRun({ ...base, name: "Ana", round: "r2", nonce: "n2", score: 5 }), "ok");
  assert.equal(await recordRun({ ...base, name: "Ana", round: "r3", nonce: "n3", score: 7 }), "ok");
  assert.equal(await recordRun({ ...base, name: "Ana", round: "r4", nonce: "n4", score: 50 }), "capped", "plafon harian");
  assert.deepEqual(await top("tetris"), [{ name: "Ana", score: 10, best: null }], "mode max simpan tertinggi");

  const add = { game: "sudoku", mode: "add" as const, cap: 100, key: "k" };
  assert.equal(await recordRun({ ...add, name: "Cici", round: "a", nonce: "a", score: 1, best: 300 }), "ok");
  assert.equal(await recordRun({ ...add, name: "Cici", round: "b", nonce: "b", score: 1, best: 200 }), "ok");
  assert.equal(await recordRun({ ...add, name: "Cici", round: "c", nonce: "c", score: 0 }), "ok", "kalah: tercatat, tidak menambah");
  assert.equal(await recordRun({ ...add, name: "Cici", round: "b", nonce: "b", score: 1 }), "used");
  assert.deepEqual(await top("sudoku"), [{ name: "Cici", score: 2, best: null }], "Total game waktu: jumlah menang saja");
  // Papan waktu: tercepat dulu walaupun menangnya lebih sedikit; tanpa waktu paling bawah.
  const tm = { ...add, level: "mudah" };
  await recordRun({ ...tm, name: "Tua", round: "t0", nonce: "t0", score: 5 });
  await recordRun({ ...tm, name: "Rajin", round: "t1", nonce: "t1", score: 1, best: 300 });
  await recordRun({ ...tm, name: "Rajin", round: "t2", nonce: "t2", score: 1, best: 200 });
  await recordRun({ ...tm, name: "Kilat", round: "t3", nonce: "t3", score: 1, best: 90 });
  assert.deepEqual((await top("sudoku", "mudah")).map((e) => [e.name, e.score, e.best]), [["Kilat", 1, 90], ["Rajin", 2, 200], ["Tua", 5, null]]);

  // Papan tingkat: skor masuk total DAN papan tingkatnya; ronde tetap sekali pakai.
  const lv = { game: "connectfour", mode: "add" as const, cap: 100, key: "k" };
  assert.equal(await recordRun({ ...lv, name: "Dodi", round: "m1", nonce: "m1", score: 1, level: "mudah" }), "ok");
  assert.equal(await recordRun({ ...lv, name: "Dodi", round: "s1", nonce: "s1", score: 1, level: "sulit" }), "ok");
  assert.equal(await recordRun({ ...lv, name: "Dodi", round: "s1", nonce: "s1", score: 1, level: "sulit" }), "used");
  assert.deepEqual(await top("connectfour"), [{ name: "Dodi", score: 2, best: null }]);
  assert.deepEqual(await top("connectfour", "mudah"), [{ name: "Dodi", score: 1, best: null }]);
  assert.deepEqual(await top("connectfour", "sulit"), [{ name: "Dodi", score: 1, best: null }]);
  assert.deepEqual(await top("connectfour", "sedang"), []);
  // mode sum (Krillion): total bertambah tiap ronde, papan tingkat hanya berubah kalau rekornya pecah.
  const sum = { game: "krillion", mode: "sum" as const, cap: 100, key: "k", name: "Gita" };
  await recordRun({ ...sum, round: "g1", nonce: "g1", score: 200, level: "harian" });
  await recordRun({ ...sum, round: "g2", nonce: "g2", score: 150, level: "harian" });
  await recordRun({ ...sum, round: "g3", nonce: "g3", score: 90, level: "latihan" });
  assert.equal(await recordRun({ ...sum, round: "g3", nonce: "g3", score: 90, level: "latihan" }), "used");
  assert.deepEqual((await top("krillion")).map((e) => e.score), [440], "total = jumlah semua ronde");
  assert.deepEqual((await top("krillion", "harian")).map((e) => e.score), [200], "harian = terbaik");
  assert.deepEqual((await top("krillion", "latihan")).map((e) => e.score), [90]);
  assert.equal(VERIFIERS.krillion!.mode, "sum");
  // Memory: waktu tidak sebanding antar ukuran, jadi hanya ada di papan ukurannya, bukan di total.
  const mm = { game: "memory", mode: "add" as const, cap: 100, key: "k" };
  await recordRun({ ...mm, name: "Eka", round: "e1", nonce: "e1", score: 1, best: 30, level: "6x4-waktu" });
  await recordRun({ ...mm, name: "Feri", round: "f1", nonce: "f1", score: 1, best: 6, level: "4x3-waktu" });
  assert.deepEqual((await top("memory")).map((e) => [e.name, e.score, e.best]), [["Eka", 1, null], ["Feri", 1, null]], "seri total: yang duluan");
  assert.deepEqual(await top("memory", "4x3-waktu"), [{ name: "Feri", score: 1, best: 6 }]);
  assert.ok(isLevel("wordsearch", "normal") && !isLevel("wordsearch", "sedang") && !isLevel("snake", "mudah"));
  assert.ok(!isLevel("connectfour", "constructor"), "kunci prototipe bukan tingkat");
}

/* ---------------------------------------------------------------- limiter */
{
  const allow = limiter(1000, 2, 3);
  assert.ok(allow("a", 0) && allow("a", 10) && !allow("a", 20), "maks 2 per jendela");
  assert.ok(allow("a", 1000), "jendela baru");
  // Kunci penuh: yang tertua dibuang, BUKAN semua orang ditolak.
  assert.ok(allow("b", 1001) && allow("c", 1002) && allow("d", 1003), "kunci baru tetap lolos saat Map penuh");
  assert.ok(allow("d", 1004) && !allow("d", 1005), "kunci yang ada tetap dibatasi");
}

/* ---------------------------------------------------------------- snake replay */

assert.equal(MAX_APPLES, 24 * 21 - 4, "plafon apel = papan terbesar penuh");
assert.ok(MAX_APPLES <= GAMES.snake!.max);

/** Bot rakus yang memakai jalur kode yang sama dengan komponen (enqueue lalu catat queue[0] sebelum tick). */
function play(size: SizeId, wrap: boolean, seed: number, double: boolean) {
  const { w, h } = SIZES[size];
  const g = createGame(w, h, wrap);
  const rnd = seededRandom(seed);
  const turns: number[] = [];
  let ticks = 0;
  let last = -1;
  while (!g.over && ticks < 20_000) {
    const head = g.snake[0]!;
    const a = g.apple!;
    const want: Dir = a.x > head.x ? "right" : a.x < head.x ? "left" : a.y > head.y ? "down" : "up";
    const free = DIRS.filter((d) => d !== OPPOSITE[g.dir]).find((d) => {
      const nx = head.x + (d === "right" ? 1 : d === "left" ? -1 : 0);
      const ny = head.y + (d === "down" ? 1 : d === "up" ? -1 : 0);
      return nx >= 0 && ny >= 0 && nx < w && ny < h && !g.snake.some((p) => p.x === nx && p.y === ny);
    });
    enqueue(g, want);
    if (free && g.queue.length === 0) enqueue(g, free);
    if (double && ticks % 7 === 3) enqueue(g, OPPOSITE[want]);
    const turn = g.queue[0];
    if (turn) {
      turns.push(encodeTurn(ticks, last, turn));
      last = ticks;
    }
    ticks++;
    tick(g, rnd);
  }
  return { size, wrap, ticks, turns, apples: g.apples };
}

let maxApples = 0;
for (const size of Object.keys(SIZES) as SizeId[]) {
  for (const wrap of [false, true]) {
    for (let seed = 1; seed <= 6; seed++) {
      const s = (seed * 2654435761) >>> 0;
      const run = play(size, wrap, s, seed % 2 === 0);
      maxApples = Math.max(maxApples, run.apples);
      assert.equal(replay(run, s), run.apples, `pemutaran ulang cocok ${size} ${wrap} ${seed}`);
    }
  }
}
assert.ok(maxApples >= 5, "bot uji memang makan apel");
{
  const run = play("sedang", false, 42, false);
  assert.ok(run.apples > 0);
  assert.equal(replay({ ...run, ticks: run.ticks - 1 }, 42), null, "ronde belum berakhir");
  assert.equal(replay({ ...run, ticks: run.ticks + 1 }, 42), null, "langkah setelah mati");
  assert.equal(replay({ ...run, turns: [...run.turns, 4] }, 42), null, "belokan sisa");
  assert.equal(replay({ ...run, turns: [3.5] }, 42), null, "bukan bilangan bulat");
  assert.equal(replay({ ...run, turns: [2] }, 42), null, "selisih langkah 0");
  assert.equal(replay({ ...run, turns: ["x"] }, 42), null, "bukan angka");
  assert.equal(replay({ ...run, size: "raksasa" }, 42), null, "ukuran asing");
  assert.equal(replay({ ...run, size: "constructor" }, 42), null, "kunci prototipe");
  assert.equal(replay({ ...run, ticks: 1e9 }, 42), null, "langkah kebanyakan");
  assert.equal(replay({ size: "sedang", wrap: false, ticks: 1, turns: [encodeTurn(0, -1, "left")] }, 1), null, "belok balik arah");
}

/* ---------------------------------------------------------------- route */
async function testRoute() {
  let ip = 0;
  const post = (game: string, body: unknown, origin = "http://countdown.test") =>
    runPOST(new Request(`http://countdown.test/api/run?game=${game}`, {
      method: "POST",
      body: JSON.stringify({ key: "0".repeat(32), ...(body as object) }),
      headers: { host: "countdown.test", origin, "x-real-ip": `60.0.0.${++ip}` },
    }));
  const ticket = async (game: string) =>
    (await (await runGET(new Request(`http://countdown.test/api/run?game=${game}`))).json()) as { token: string; seed: number };

  assert.equal((await runGET(new Request("http://countdown.test/api/run?game=nope"))).status, 400);
  assert.equal((await runGET(new Request("http://countdown.test/api/run?game=__proto__"))).status, 400);


  // Papan kecil: kepala x=4, apel x=7 -> makan di langkah 3, tabrak dinding di langkah 6. Tanpa belokan.
  const honest = { size: "kecil", wrap: false, ticks: 6, turns: [] as number[] };
  // Seed tiket acak: ambil yang apel keduanya tidak kebetulan jatuh di jalur lurus itu.
  let { token, seed } = await ticket("snake");
  while (replay(honest, seed) !== 1) ({ token, seed } = await ticket("snake"));
  assert.equal((await post("snake", { token, name: "jujur", data: honest }, "https://evil.example")).status, 403, "lintas situs");
  const r = await post("snake", { token, name: "jujur", data: honest, score: 999 });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, score: 1, keepsBest: true, level: "kecil" }, "skor = hasil putar ulang, field score diabaikan");
  assert.equal((await post("snake", { token, name: "jujur", data: honest })).status, 409, "tiket sekali pakai");
  assert.equal((await post("snake", { token, name: "lain", data: honest })).status, 409, "tiket tidak bisa dipakai nama lain");

  const fresh = await ticket("snake");
  assert.equal((await post("snake", { token: fresh.token, name: "x1", data: { ...honest, ticks: 5 } })).status, 400, "ronde tidak berakhir");
  assert.equal((await post("snake", { token: fresh.token, name: "x1", data: { ...honest, ticks: 50_000 } })).status, 400, "terlalu cepat");
  assert.equal((await post("snake", { token: "palsu.palsu", name: "x1", data: honest })).status, 400, "token palsu");
  assert.equal((await post("snake", { name: "curang", score: 500 })).status, 400, "tanpa tiket");
  assert.equal((await post("tetris", { token: fresh.token, name: "x1", data: honest })).status, VERIFIERS.tetris ? 400 : 404, "tiket game lain");
  assert.equal((await post("snake", { token: fresh.token, name: "<script>", data: honest })).status, 400, "nama tidak sah");

  const list = (await (await lbGET(new Request("http://countdown.test/api/leaderboard?game=snake"))).json()) as {
    entries: { name: string; score: number }[];
  };
  assert.deepEqual(list.entries.map((e) => [e.name, e.score]), [["jujur", 1]]);

  // GET papan: tingkat divalidasi, balasan sukses boleh disimpan CDN sebentar.
  const lb = (q: string) => lbGET(new Request(`http://countdown.test/api/leaderboard?${q}`));
  const ok = await lb("game=snake");
  assert.match(ok.headers.get("cache-control") ?? "", /s-maxage=/);
  assert.doesNotMatch(ok.headers.get("cache-control") ?? "", /stale-while-revalidate/, "papan tidak boleh basi sampai semenit");
  assert.equal((await lb("game=snake&fresh=1")).headers.get("cache-control"), "no-store", "fresh tidak lewat CDN");
  {
    // Instance lain masih memegang salinan 2 detik lalu: permintaan biasa memakainya, fresh membaca ulang.
    topCache.set("snake", { at: Date.now() - 2000, entries: [] });
    const names = async (q: string) => ((await (await lb(q)).json()) as { entries: { name: string }[] }).entries.map((e) => e.name);
    assert.deepEqual(await names("game=snake"), []);
    assert.deepEqual(await names("game=snake&fresh=2"), ["jujur"]);
  }
  assert.equal((await lb("game=connectfour&level=mudah")).status, 200);
  assert.equal((await lb("game=connectfour&level=ekstrem")).status, 400, "tingkat asing");
  assert.equal((await lb("game=snake&level=mudah")).status, 400, "game tanpa tingkat");
  assert.equal((await lb("game=nope")).headers.get("cache-control"), "no-store", "galat tidak disimpan CDN");
}

void testStore()
  .then(testRoute)
  .then(() => console.log("test-runs: semua lolos"));

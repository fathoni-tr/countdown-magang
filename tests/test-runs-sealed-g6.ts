// Ronde tersegel lewat route sungguhan (GET /api/run, POST /api/run/step, POST /api/run): waffle dan
// warnabeda. Jam server diganti jam virtual supaya jeda minimum langkah dan umur ronde bisa diuji tanpa
// menunggu. Bot jujur hanya memakai tiket + umpan balik; pengetahuan seed (openSealed) dipakai HANYA
// untuk memilih langkah yang pintar, seperti pemain yang jago.
// Jalankan: npx tsx tests/test-runs-sealed-g6.ts
import assert from "node:assert/strict";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { boardSeed, CELLS, makeKotak } from "../lib/kotakwarna";
import { top } from "../lib/leaderboard";
import { rng } from "../lib/rng";
import { openSealed } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";
import { isHole, makePuzzle, MAX_SWAPS, swap } from "../lib/waffle";
import { isSolved } from "../lib/waffle";

let clock = Date.now();
Date.now = () => clock;
const tick = (ms: number) => {
  clock += ms;
};

let ip = 0;
/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
const who = "Jujur";
const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `72.${(++ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}` });
const URLB = "http://countdown.test/api/run";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
async function ticket(game: string, o?: string): Promise<{ status: number; body: J }> {
  const r = await runGET(new Request(`${URLB}?game=${game}${o !== undefined ? `&o=${o}` : ""}`, { headers: H() }));
  return { status: r.status, body: await r.json() };
}
async function step(game: string, token: string, move: unknown): Promise<{ status: number; body: J }> {
  const r = await stepPOST(new Request(`${URLB}/step?game=${game}`, { method: "POST", body: JSON.stringify({ token, move, name: who, key: KEY }), headers: H() }));
  return { status: r.status, body: await r.json() };
}
async function submit(game: string, token: string, name: string, data?: unknown): Promise<{ status: number; body: J }> {
  const r = await runPOST(new Request(`${URLB}?game=${game}`, { method: "POST", body: JSON.stringify({ token, name, key: KEY, data }), headers: H() }));
  return { status: r.status, body: await r.json() };
}
const seedOf = (game: string, token: string) => {
  const o = openSealed(token, game, 1e12, clock);
  assert.ok(o.ok);
  return o.st.s;
};
function sealedTicket(t: { status: number; body: J }) {
  assert.equal(t.status, 200);
  assert.equal(t.body.sealed, true);
  assert.ok(!("seed" in t.body), "seed tidak dikirim");
  return t.body.token as string;
}

async function waffle() {
  const g = "waffle";
  const t = await ticket(g);
  let token = sealedTicket(t);
  const seed = seedOf(g, token);
  const pz = makePuzzle(rng(seed));
  // Tiket = huruf + warna awal, tanpa solusi.
  const view = t.body.view as { grid?: unknown; letters?: unknown };
  assert.ok(view, "waffle: ada view");
  assert.ok(!JSON.stringify(t.body).includes("solution"), "waffle: tiket tanpa solusi");
  assert.ok(!JSON.stringify(t.body).includes(JSON.stringify(pz.solution)), "waffle: solusi tidak bocor");

  // Langkah terlalu cepat ditolak.
  const fast = await step(g, token, [0, 1]);
  assert.equal(fast.status, 429, "waffle: jeda langkah server");
  tick(400);

  // Bot "pintar": tukar sampai grid sama dengan solusi. Umpan balik tiap tukar = warna sesudahnya.
  let grid = pz.grid;
  let n = 0;
  while (!isSolved(grid, pz.solution) && n < 20) {
    const bad = [...Array(grid.length).keys()].filter((i) => grid[i] !== pz.solution[i] && !isHole(i));
    const a = bad[0]!;
    const b = bad.find((j) => j !== a && grid[j] === pz.solution[a]);
    if (b === undefined) break;
    const r = await step(g, token, [a, b]);
    assert.equal(r.status, 200, `waffle: langkah ${n}`);
    token = r.body.token;
    grid = swap(grid, a, b);
    n++;
    tick(400);
  }
  assert.ok(isSolved(grid, pz.solution), "waffle: bot menyelesaikan grid");
  assert.ok(n <= MAX_SWAPS, "waffle: dalam batas tukar");

  const done = await submit(g, token, who);
  assert.equal(done.status, 200);
  assert.deepEqual(done.body, { ok: true, score: 1, best: n });
  assert.equal((await submit(g, token, "Waffle-lain")).status, 409, "waffle: token sekali pakai");

  // Tiket biasa (seed terbuka) tidak bisa dipakai untuk game tersegel.
  assert.equal((await submit(g, issueTicket(g).token, "Waffle-curang")).status, 400, "waffle: tiket biasa ditolak");
  const board = await top(g);
  assert.ok(board.some((e) => e.name === who), "waffle: masuk papan");
}

async function warnabeda() {
  const g = "warnabeda";
  const t = await ticket(g);
  let token = sealedTicket(t);
  const seed = seedOf(g, token);
  const v = t.body.view as { lv: number; c?: unknown };
  assert.equal(v.lv, 1, "warnabeda: view = level 1");
  assert.ok(!JSON.stringify(t.body).includes("odd"), "warnabeda: tiket tanpa jawaban");

  const fast = await step(g, token, 0);
  assert.equal(fast.status, 429, "warnabeda: jeda langkah server");
  tick(450);

  // Bot pintar: pilih kotak yang benar selama mungkin, lalu salah satu kali (sesi selesai).
  let level = 1;
  for (;;) {
    const papan = makeKotak(boardSeed(seed, level), level);
    const pick = level < 8 ? papan.odd : (papan.odd + 1) % CELLS; // level 8: sengaja salah, sesi berakhir
    const r = await step(g, token, pick);
    assert.equal(r.status, 200, `warnabeda: langkah ${level}`);
    token = r.body.token;
    if (level >= 8) {
      assert.equal(r.body.done, true, "warnabeda: salah pilih = sesi selesai");
      break;
    }
    assert.equal(r.body.feedback.lv, level + 1, "warnabeda: umpan balik = papan berikutnya");
    assert.ok(Array.isArray(r.body.feedback.c) && r.body.feedback.c.length === CELLS, "warnabeda: papan berikutnya ikut");
    level++;
    tick(450);
  }

  const done = await submit(g, token, who);
  assert.equal(done.status, 200);
  assert.deepEqual(done.body, { ok: true, score: 8, keepsBest: true }, "warnabeda: skor = level terakhir");

  // Melompat ke level 9 tanpa menyelesaikan 1..8 tidak ada jalannya: tiket baru selalu mulai level 1.
  const fresh = await ticket(g);
  assert.equal((fresh.body.view as { lv: number }).lv, 1, "warnabeda: tiket baru mulai level 1");
  assert.equal((await submit(g, issueTicket(g).token, "Warna-curang")).status, 400, "warnabeda: tiket biasa ditolak");
}

async function main() {
  await waffle();
  console.log("  ok  waffle (rute tersegel)");
  await warnabeda();
  console.log("  ok  warnabeda (rute tersegel)");
  console.log("test-runs-sealed-g6: semua lolos");
}

void main();

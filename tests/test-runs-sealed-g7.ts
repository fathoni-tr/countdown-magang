// Solitaire lewat route tersegel, dimainkan seperti pemain jujur: papan berasal dari view tiket, tiap
// langkah dinilai server (feedback = kartu yang baru terbuka), selesai-otomatis lewat AUTO, skor dari
// token. Jam server virtual supaya jeda langkah tidak perlu ditunggu.
// Jalankan: npx tsx tests/test-runs-sealed-g7.ts
import assert from "node:assert/strict";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import {
  AUTO,
  allFaceUp,
  autoFinish,
  drawStock,
  encodeMove,
  findHint,
  isWon,
  moveCard,
  revealCards,
  viewGame,
  type Game,
} from "../lib/solitaire";
import { openSealed } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";
import { top } from "../lib/leaderboard";

let clock = Date.now();
Date.now = () => clock;
const tick = (ms: number) => {
  clock += ms;
};

let ip = 0;
/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
const who = "Jujur";
const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `73.${(++ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}` });
const URLB = "http://countdown.test/api/run";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const ticket = async (o = "1") => {
  const r = await runGET(new Request(`${URLB}?game=solitaire&o=${o}`, { headers: H() }));
  return { status: r.status, body: (await r.json()) as J };
};
const step = async (token: string, move: unknown) => {
  const r = await stepPOST(new Request(`${URLB}/step?game=solitaire`, { method: "POST", body: JSON.stringify({ token, move, name: who, key: KEY }), headers: H() }));
  return { status: r.status, body: (await r.json()) as J };
};
const submit = async (token: string, name: string) => {
  const r = await runPOST(new Request(`${URLB}?game=solitaire`, { method: "POST", body: JSON.stringify({ token, name, key: KEY }), headers: H() }));
  return { status: r.status, body: (await r.json()) as J };
};

/** Main satu pembagian dengan petunjuk (pemain jujur, tanpa melihat kartu tertutup). */
async function playOut(token: string, game: Game): Promise<{ token: string; game: Game; steps: number } | null> {
  let g = game;
  tick(200); // tiket baru: langkah pertama menunggu jeda server
  let n = 0;
  while (n < 1500 && !isWon(g)) {
    if (allFaceUp(g) && isWon(autoFinish(g))) {
      const r = await step(token, AUTO);
      assert.equal(r.status, 200, "solitaire: AUTO diterima");
      assert.equal(r.body.done, true, "solitaire: AUTO menutup ronde");
      return { token: r.body.token, game: autoFinish(g), steps: n };
    }
    const h = findHint(g);
    if (!h) return null;
    const code = "draw" in h ? 0 : encodeMove(h.from, h.to);
    const r = await step(token, code);
    assert.equal(r.status, 200, `solitaire: langkah ${n} (${code})`);
    token = r.body.token;
    const pairs = (r.body.feedback as { r?: [number, number][] }).r ?? [];
    if (pairs.length) g = revealCards(g, new Map(pairs));
    g = ("draw" in h ? drawStock(g) : moveCard(g, h.from, h.to)) ?? g;
    n++;
    tick(200);
  }
  return isWon(g) ? { token, game: g, steps: n } : null;
}

async function main() {
  // Tiket tersegel: tanpa seed, ada view papan, kartu tertutup hanya pegangan.
  const t = await ticket("1");
  assert.equal(t.status, 200);
  assert.equal(t.body.sealed, true);
  assert.ok(!("seed" in t.body), "solitaire: seed tidak dikirim");
  const board = viewGame(t.body.view, 1);
  assert.ok(board, "solitaire: view membentuk papan");
  assert.ok(board!.tableau.some((p) => p.some((c) => c.id >= 52)), "solitaire: ada kartu tertutup");
  assert.ok(!JSON.stringify(t.body).includes('"suit"'), "solitaire: isi kartu tertutup tidak dikirim");

  // Langkah terlalu cepat ditolak jam server.
  const token = t.body.token as string;
  const quick = await step(token, 0);
  assert.equal(quick.status, 429, "solitaire: jeda langkah server");
  tick(200);

  // Main sampai menang (coba beberapa pembagian kalau petunjuk buntu).
  let win: { token: string; steps: number } | null = null;
  for (let seed = 0; seed < 40 && !win; seed++) {
    const tk = await ticket("1");
    assert.equal(tk.status, 200);
    const b = viewGame(tk.body.view, 1);
    assert.ok(b);
    const r = await playOut(tk.body.token, b!);
    if (r) win = { token: r.token, steps: r.steps };
    else tick(1000);
  }
  assert.ok(win, "solitaire: ada pembagian yang bisa diselesaikan");

  const name = who;
  const done = await submit(win!.token, name);
  assert.equal(done.status, 200, "solitaire: ronde jujur diterima");
  assert.equal(done.body.score, 1);
  assert.ok(done.body.best >= 1, "solitaire: best = detik jam server");
  assert.equal((await submit(win!.token, "Sol-lain")).status, 409, "solitaire: token sekali pakai");
  assert.ok((await top("solitaire")).some((e) => e.name === name), "solitaire: masuk papan");

  // Tanpa langkah (lompat langsung ke kiriman) ditolak.
  const plain = await ticket("1");
  assert.equal((await submit(plain.body.token, "Sol-curang")).status, 400, "solitaire: tanpa langkah ditolak");
  // Tiket biasa (seed terbuka) tidak diterima untuk game tersegel.
  assert.equal((await submit(issueTicket("solitaire").token, "Sol-curang2")).status, 400, "solitaire: tiket biasa ditolak");
  // Aturan ambil ada di tiket: ?o= asing ditolak.
  assert.equal((await ticket("2")).status, 400, "solitaire: aturan ambil asing ditolak");
  // Token yang diubah tidak bisa dipakai.
  const bad = plain.body.token.slice(0, -6) + "AAAAAA";
  assert.equal((await submit(bad, "Sol-curang3")).status, 400, "solitaire: token rusak ditolak");
  const o = openSealed(plain.body.token, "solitaire", 1e12, clock);
  assert.ok(o.ok && o.st.o === "1", "solitaire: opt ikut di token");

  console.log("test-runs-sealed-g7: semua lolos");
}

void main();

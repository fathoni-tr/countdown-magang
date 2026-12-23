// Ronde tersegel lewat route sungguhan (GET /api/run, POST /api/run/step, POST /api/run): memory,
// minesweeper, ishihara, bluepuzzle. Jam server diganti jam virtual supaya jeda minimum langkah dan umur
// ronde bisa diuji tanpa menunggu. Bot jujur hanya memakai tiket + umpan balik; "pengetahuan" seed
// (openSealed) dipakai bot HANYA untuk memilih aksi yang pintar, seperti pemain yang jago.
// Jalankan: npx tsx tests/test-runs-sealed-g5.ts
import assert from "node:assert/strict";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { flip as bpFlip, bitsHex, gridSize, hexBoard, levelBoard, solved as bpSolved } from "../lib/bluepuzzle";
import { NONE, decodeDots, makeTest } from "../lib/ishihara";
import { boardId, top } from "../lib/leaderboard";
import { SIZES as MEM_SIZES, deal as memDeal, hiddenDeal, isWon as memWon, revealTap, type MemSize, type MemState } from "../lib/memory";
import { LEVELS as MS_LEVELS, applyFeedback, chordMask, generate, msEmpty, msFlag, sealedMove, type MineCell } from "../lib/minesweeper";
import { rng } from "../lib/rng";
import { openSealed } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";

// Jam virtual: route memakai Date.now() untuk jeda langkah, umur tiket, dan batas laju.
let clock = Date.now();
Date.now = () => clock;
const tick = (ms: number) => {
  clock += ms;
};

let ip = 0;
/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
const who = "Jujur";
const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `71.${(++ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}` });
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
/** Tiket tersegel: tanpa seed, token terenkripsi. */
function sealedTicket(t: { status: number; body: J }) {
  assert.equal(t.status, 200);
  assert.equal(t.body.sealed, true);
  assert.ok(!("seed" in t.body), "seed tidak dikirim");
  return t.body.token as string;
}

async function memory(MEM: MemSize) {
  const g = "memory";
  const t = await ticket(g, MEM.id);
  let token = sealedTicket(t);
  assert.ok(!("view" in t.body), "memory: tidak ada data kartu di tiket");
  const fast = await step(g, token, 0);
  assert.equal(fast.status, 429, "memory: langkah pertama terlalu cepat (jam server)");

  // Bot jujur: hanya tahu gambar yang sudah dibuka server.
  let st: MemState = hiddenDeal(MEM);
  let first = 0;
  const tap = async (i: number) => {
    tick(260);
    first ||= clock;
    const r = await step(g, token, i);
    assert.equal(r.status, 200, `memory: ketukan ${i}`);
    token = r.body.token;
    st = revealTap(st, i, r.body.feedback.f);
    assert.equal(r.body.done === true, memWon(st));
  };
  const known = new Map<number, number>();
  const fresh = () => st.cards.findIndex((c, x) => !c.matched && !known.has(x));
  const pairOf = (i: number) => [...known].find(([x, f]) => x !== i && f === known.get(i) && !st.cards[x]!.matched)?.[0];
  while (!memWon(st)) {
    const ready = [...known.keys()].find((x) => !st.cards[x]!.matched && pairOf(x) !== undefined);
    if (ready !== undefined) {
      const j = pairOf(ready)!;
      await tap(ready);
      await tap(j);
      continue;
    }
    const i = fresh();
    await tap(i);
    known.set(i, st.cards[i]!.face);
    const j = pairOf(i);
    if (j !== undefined) {
      await tap(j);
      continue;
    }
    // Mengintip ulang kartu yang sedang terbuka: ditolak, tidak ada umpan balik baru.
    tick(260);
    assert.equal((await step(g, token, i)).status, 400, "memory: kartu terbuka ditolak");
    const k = fresh();
    await tap(k);
    known.set(k, st.cards[k]!.face);
  }
  assert.ok(st.moves >= (MEM.cols * MEM.rows) / 2);
  const best = Math.max(1, Math.floor((clock - first) / 1000));
  tick(9000); // kiriman telat tidak menambah waktu
  const ok = await submit(g, token, "MemoriJujur", { taps: [0, 1], score: 99, best: 1 });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { ok: true, score: 1, best, level: `${MEM.id}-waktu` }, "memory: skor dari token, data klien diabaikan");
  const lb = await top(g, `${MEM.id}-waktu`);
  assert.deepEqual(lb, [{ name: who, score: 1, best }], `memory: papan ${MEM.id}`);
  assert.equal((await submit(g, token, "MemoriJujur")).status, 409, "memory: token sekali pakai");
  tick(300);
  assert.equal((await step(g, token, 0)).status, 409, "memory: ronde selesai");

  // Cara curang lama: tiket biasa (seed terbuka) + ketukan sempurna dari seed -> ditolak.
  const plain = issueTicket(g);
  const d = memDeal(MEM, rng(plain.seed));
  const perfect = d.cards.flatMap((c, i) => {
    const j = d.cards.findIndex((x, k) => k > i && x.face === c.face);
    return j > i ? [i, j] : [];
  });
  assert.equal((await submit(g, plain.token, "Curang", { taps: perfect })).status, 400, "memory: tiket biasa ditolak");
  // Token tersegel + rekaman "sempurna" di data klien: diabaikan, ronde belum selesai -> ditolak.
  const f = sealedTicket(await ticket(g));
  assert.equal((await submit(g, f, "Curang", { taps: perfect, moves: perfect })).status, 400, "memory: data klien diabaikan");
  // Token lama tidak bisa bercabang untuk mengintip kartu lain.
  tick(300);
  const a = await step(g, f, 0);
  assert.equal(a.status, 200);
  assert.deepEqual(Object.keys(a.body.feedback).sort(), ["f", "n"], "memory: umpan balik = gambar kartu itu saja");
  tick(300);
  assert.equal((await step(g, f, 1)).status, 409, "memory: token lama = stale");
  assert.equal((await ticket(g, "x")).status, 400, "memory: opt asing");
  console.log("  ok  memory (rute tersegel)");
}

/** Bot minesweeper lewat rute: papan klien hanya dari umpan balik; seed dipakai untuk memilih aksi. */
async function playMines(lvId: string, lose = false) {
  const g = "minesweeper";
  const lv = MS_LEVELS.find((l) => l.id === lvId)!;
  let token = sealedTicket(await ticket(g, lvId));
  const seed = seedOf(g, token);
  const r0 = Math.floor(lv.h / 2), c0 = Math.floor(lv.w / 2);
  const truth = generate(lv, r0, c0, rng(seed));
  let grid: MineCell[][] = msEmpty({ ...lv });
  let over = false, dead = false, chords = 0;
  const send = async (mv: number) => {
    tick(110);
    const r = await step(g, token, mv);
    assert.equal(r.status, 200, `minesweeper: aksi ${mv}`);
    token = r.body.token;
    if (!r.body.done) assert.ok(!("m" in r.body.feedback) && !("x" in r.body.feedback), "minesweeper: ranjau tidak bocor");
    const a = applyFeedback(grid, r.body.feedback);
    grid = a.grid;
    over = r.body.done === true;
    dead = a.dead;
    assert.equal(over, a.dead || a.won);
  };
  await send(sealedMove(lv, r0, c0));
  for (let k = 1; !over; k++) {
    if (lose && k === 3) {
      const i = truth.flat().findIndex((x) => x.mine);
      await send(sealedMove(lv, Math.floor(i / lv.w), i % lv.w));
      continue;
    }
    if (k % 4 === 0) {
      // Chord: bendera di semua ranjau sekitar angka (di klien saja), lalu kirim mask-nya.
      const at = grid.flat().findIndex((x, i) => {
        const r = Math.floor(i / lv.w), c = i % lv.w;
        if (!x.revealed || !x.adjacent) return false;
        let safe = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (grid[r + dr]?.[c + dc] && !grid[r + dr]![c + dc]!.revealed && !truth[r + dr]![c + dc]!.mine) safe++;
        return safe > 0;
      });
      if (at >= 0) {
        const r = Math.floor(at / lv.w), c = at % lv.w;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) if (truth[r + dr]?.[c + dc]?.mine && !grid[r + dr]![c + dc]!.flagged) grid = msFlag(grid, r + dr, c + dc);
        await send(sealedMove(lv, r, c, chordMask(grid, r, c)!));
        chords++;
        continue;
      }
    }
    const i = truth.flat().findIndex((x, j) => !x.mine && !grid[Math.floor(j / lv.w)]![j % lv.w]!.revealed);
    await send(sealedMove(lv, Math.floor(i / lv.w), i % lv.w));
  }
  return { token, dead, chords };
}

async function minesweeper() {
  const g = "minesweeper";
  assert.equal((await ticket(g)).status, 400, "minesweeper: tingkat wajib");
  assert.equal((await ticket(g, "ahli")).status, 400, "minesweeper: tingkat asing");
  const t = await ticket(g, "mudah");
  const tok = sealedTicket(t);
  assert.ok(!("view" in t.body), "minesweeper: papan belum ada sebelum klik pertama");
  tick(110);
  assert.equal((await step(g, tok, sealedMove(MS_LEVELS[0]!, 0, 0, 3))).status, 400, "minesweeper: aksi pertama harus gali");

  const easyAt = clock;
  const easy = await playMines("mudah");
  assert.equal(easy.dead, false);
  assert.ok(easy.chords > 0, "minesweeper: chord lewat rute");
  const ok = await submit(g, easy.token, "RanjauJujur", { level: "sulit", moves: [] });
  assert.deepEqual(ok.body, { ok: true, score: 1, best: Math.max(1, Math.floor((clock - easyAt) / 1000)), level: "mudah" }, "minesweeper: tingkat dari token");

  // Sulit: best = detik jam server sejak tiket.
  const issued = clock;
  const hard = await playMines("sulit");
  tick(5000);
  const hr = await submit(g, hard.token, "RanjauJujur");
  assert.deepEqual(hr.body, { ok: true, score: 1, best: Math.floor((clock - issued) / 1000), level: "sulit" });

  const lost = await playMines("sedang", true);
  assert.equal(lost.dead, true);
  assert.equal((await submit(g, lost.token, "RanjauKalah")).status, 400, "minesweeper: kalah tidak dihitung");
  tick(110);
  assert.equal((await step(g, lost.token, 0)).status, 409, "minesweeper: ronde kalah selesai");

  // Cara curang lama: tiket biasa + rekaman dari seed -> ditolak.
  const plain = issueTicket(g);
  assert.equal((await submit(g, plain.token, "Curang", { level: "mudah", moves: [0] })).status, 400, "minesweeper: tiket biasa ditolak");
  // Terlalu cepat menurut jam server.
  const q = sealedTicket(await ticket(g, "mudah"));
  tick(110);
  const a = await step(g, q, sealedMove(MS_LEVELS[0]!, 4, 4));
  assert.equal((await step(g, a.body.token, sealedMove(MS_LEVELS[0]!, 0, 0))).status, 429, "minesweeper: terlalu cepat");
  console.log("  ok  minesweeper (rute tersegel)");
}

async function ishihara() {
  const g = "ishihara";
  const t = await ticket(g);
  let token = sealedTicket(t);
  const view = t.body.view as { p: string; n: number };
  assert.equal(view.n, 12);
  assert.ok(decodeDots(view.p).length > 500, "ishihara: pelat pertama di tiket");
  assert.ok(JSON.stringify(t.body).length < 20_000, "ishihara: tiket ringkas");
  assert.equal((await step(g, token, "1")).status, 429, "ishihara: menjawab terlalu cepat");
  // Jawaban "normal" (pemain bermata normal) dari spesifikasi tes; hanya bot uji yang tahu.
  const right = makeTest(seedOf(g, token)).map((p) => (p.kind.startsWith("hidden") ? NONE : p.digit));
  assert.equal((await submit(g, token, "Mata")).status, 400, "ishihara: belum selesai");
  for (let i = 0; i < right.length; i++) {
    tick(850);
    const r = await step(g, token, right[i]);
    assert.equal(r.status, 200);
    token = r.body.token;
    assert.equal(r.body.done === true, i === right.length - 1);
    if (i < right.length - 1) assert.ok(decodeDots(r.body.feedback.p).length > 500 && !r.body.feedback.r, "ishihara: hanya pelat berikutnya");
    else assert.equal(r.body.feedback.r.length, 12, "ishihara: hasil di akhir");
  }
  const ok = await submit(g, token, "Mata", { answers: Array(12).fill("1") });
  assert.deepEqual(ok.body, { ok: true, score: 12 }, "ishihara: skor dari token");
  const plain = issueTicket(g);
  assert.equal((await submit(g, plain.token, "Curang", { answers: right })).status, 400, "ishihara: tiket biasa ditolak");
  console.log("  ok  ishihara (rute tersegel)");
}

/** Pemecah lights-out (GF(2)) dari papan yang terlihat saja. */
function solveBoard(b: boolean[][]): boolean[] {
  const k = b.length, N = k * k;
  const blank = Array.from({ length: k }, () => Array<boolean>(k).fill(false));
  // Baris i: sel yang ikut berbalik kalau sel i diklik (simetris), ruas kanan = sel i masih oranye.
  const rows = Array.from({ length: N }, (_, i) => [...bpFlip(blank, Math.floor(i / k), i % k).flat().map(Number), b.flat()[i] ? 0 : 1]);
  const where = Array<number>(N).fill(-1);
  let row = 0;
  for (let col = 0; col < N && row < N; col++) {
    let p = row;
    while (p < N && !rows[p]![col]) p++;
    if (p === N) continue;
    [rows[p], rows[row]] = [rows[row]!, rows[p]!];
    const pr = rows[row]!;
    for (let i = 0; i < N; i++) {
      const ri = rows[i]!;
      if (i !== row && ri[col]) for (let j = col; j <= N; j++) ri[j] = ri[j]! ^ pr[j]!;
    }
    where[col] = row++;
  }
  return Array.from({ length: N }, (_, col) => where[col]! >= 0 && rows[where[col]!]![N] === 1);
}

async function bluepuzzle() {
  const g = "bluepuzzle";
  const t = await ticket(g);
  let token = sealedTicket(t);
  assert.equal(t.body.view.lv, 1);
  let board = hexBoard(t.body.view.b, gridSize(1))!;
  assert.ok(board && !bpSolved(board), "bluepuzzle: papan level 1 dari server");
  assert.equal((await step(g, token, bitsHex(solveBoard(board)))).status, 429, "bluepuzzle: level terlalu cepat");
  for (let lv = 1; lv <= 3; lv++) {
    const sol = solveBoard(board);
    tick(2000 + 120 * sol.filter(Boolean).length + 50);
    const r = await step(g, token, bitsHex(sol));
    assert.equal(r.status, 200, `bluepuzzle: level ${lv}`);
    token = r.body.token;
    assert.equal(r.body.feedback.lv, lv + 1);
    board = hexBoard(r.body.feedback.b, gridSize(lv + 1))!;
    const s = await submit(g, token, "BiruJujur");
    assert.deepEqual(s.body, { ok: true, score: lv, keepsBest: true }, `bluepuzzle: skor = level ${lv}`);
  }
  assert.equal((await top(g))[0]?.score, 3);
  // Papan tidak selesai: ditolak, sesi tetap.
  tick(3000);
  assert.equal((await step(g, token, bitsHex(Array<boolean>(16).fill(false)))).status, 400, "bluepuzzle: papan belum biru");

  // Lompat level: sesi baru, kirim penyelesaian papan level 99 sesi itu (bot tahu seed!) -> ditolak.
  const skip = sealedTicket(await ticket(g));
  const sseed = seedOf(g, skip);
  tick(60_000);
  assert.equal((await step(g, skip, bitsHex(solveBoard(levelBoard(sseed, 99))))).status, 400, "bluepuzzle: lompat ke 99 ditolak");
  assert.equal((await step(g, skip, bitsHex(solveBoard(levelBoard(sseed, 2))))).status, 400, "bluepuzzle: lompat ke 2 ditolak");
  assert.equal((await submit(g, skip, "Lompat")).status, 400, "bluepuzzle: sesi tanpa level selesai");
  // Cara curang lama: tiket biasa + { level: 99, clicks } -> ditolak.
  const plain = issueTicket(g);
  assert.equal((await submit(g, plain.token, "Lompat", { level: 99, clicks: [0] })).status, 400, "bluepuzzle: tiket biasa ditolak");
  assert.deepEqual((await top(g)).map((e) => e.name), [who]);
  console.log("  ok  bluepuzzle (rute tersegel)");
}

async function main() {
  for (const size of MEM_SIZES) await memory(size);
  await minesweeper();
  await ishihara();
  await bluepuzzle();
  console.log("test-runs-sealed-g5: semua lolos");
}

void main();

// Ronde tersegel connect/phrazle/strands lewat /api/run + /api/run/step: tiket tanpa seed, view tanpa
// jawaban, bank jawaban tidak ikut bundel klien, main jujur menang, curang tidak bisa.
// Jalankan: npx tsx tests/test-runs-sealed-g4.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { COLORS, HINT as C_HINT, HINT_PENALTY as C_PENALTY, PRACTICE as C_PRACTICE, allWords, encodeUsed } from "../lib/connect";
import { PRACTICE as P_PRACTICE, HINT as P_HINT, lettersOnly, type Phrase } from "../lib/phrazle";
import { BUNDLED } from "../lib/runs/bank";
import { puzzleFor, inDict } from "../lib/runs/games/strands";
import { VERIFIERS } from "../lib/runs/registry";
import { openSealed } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";
import { CELLS, HINT as S_HINT, HINT_EVERY, neighbors, type Puzzle } from "../lib/strands";
import { ymd } from "../lib/time";

const PUZZLES = BUNDLED.connect;
const PHRASES = BUNDLED.phrazle;

type Game = "connect" | "phrazle" | "strands";
let ip = 0;
/** Kunci browser pemain, dan nama yang diikat ke ronde saat langkah pertama. */
const KEY = "0".repeat(32);
let who = "Jujur";
const H = () => ({ host: "countdown.test", origin: "http://countdown.test", "x-real-ip": `72.0.${ip >> 8}.${++ip & 255}` });
type Ticket = Record<string, unknown> & { token: string; view: Record<string, unknown> };
const ticket = async (game: Game, o = "") => {
  const r = await runGET(new Request(`http://countdown.test/api/run?game=${game}${o ? `&o=${o}` : ""}`));
  return { status: r.status, body: (await r.json()) as Ticket };
};
type StepJson = { token: string; feedback: Record<string, unknown>; done?: boolean; reason?: string };
const step = async (game: Game, token: string, move: unknown) => {
  const r = await stepPOST(new Request(`http://countdown.test/api/run/step?game=${game}`, { method: "POST", body: JSON.stringify({ token, move, name: who, key: KEY }), headers: H() }));
  return { status: r.status, body: (await r.json()) as StepJson };
};
const submit = async (game: Game, token: string, name: string, data?: unknown) => {
  const r = await runPOST(new Request(`http://countdown.test/api/run?game=${game}`, { method: "POST", body: JSON.stringify({ token, name, key: KEY, data }), headers: H() }));
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
/** Isi rahasia token -- HANYA uji (proses server). Mewakili pemain yang tahu jawabannya. */
const opened = (game: Game, token: string) => {
  const o = openSealed(token, game, 1e9);
  assert.ok(o.ok);
  return o.st;
};
const seedOf = (game: Game, token: string) => opened(game, token).s;
/** Mainkan langkah berurutan; kembalikan token terakhir + umpan balik. */
async function playAll(game: Game, token: string, moves: unknown[]) {
  const fbs: StepJson[] = [];
  for (const m of moves) {
    const r = await step(game, token, m);
    assert.equal(r.status, 200, `${game}: langkah ${JSON.stringify(m)} -> ${r.body.reason}`);
    token = r.body.token;
    fbs.push(r.body);
  }
  return { token, fbs };
}

// Bank jawaban hanya server: komponen & modul klien tidak mengimpornya (tidak ikut bundel).
for (const f of ["components/games/Connect.tsx", "components/games/Phrazle.tsx", "components/games/Strands.tsx", "lib/connect.ts", "lib/phrazle.ts", "lib/strands.ts", "lib/stepError.ts"]) {
  const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.ok(!/from\s+["'][^"']*runs\/(data|games|registry|sealed|ticket)/.test(src), `${f}: tidak boleh mengimpor modul server`);
}
const pubWords = new Set(C_PRACTICE.map((p) => [...allWords(p)].sort().join(" ")));
assert.ok(PUZZLES.every((p) => !pubWords.has([...allWords(p)].sort().join(" "))), "soal latihan connect terpisah dari bank server");
assert.ok(PHRASES.every((p) => !P_PRACTICE.some((q) => q.text === p.text)), "frasa latihan terpisah dari bank server");

const minStep: Record<Game, number> = { connect: 0, phrazle: 0, strands: 0 };

async function main() {
  // Jeda minimum realistis & tiket tanpa seed.
  for (const g of ["connect", "phrazle", "strands"] as Game[]) {
    const sp = VERIFIERS[g]!.sealed!;
    minStep[g] = sp.minStepMs;
    assert.ok(sp.minStepMs >= 1000, `${g}: jeda minimum`);
    const t = await ticket(g);
    assert.equal(t.status, 200);
    assert.equal(t.body.sealed, true);
    assert.ok(!("seed" in t.body), `${g}: seed tidak dikirim`);
    // Langkah langsung setelah tiket = terlalu cepat menurut jam server.
    const fast = await step(g, t.body.token, g === "connect" ? C_HINT : g === "phrazle" ? P_HINT : [0, 1, 2, 3]);
    assert.equal(fast.status, 429, `${g}: terlalu cepat`);
    // Tiket biasa (seed terbuka) tidak diterima; ronde tanpa langkah tidak bisa dikirim.
    assert.equal((await submit(g, issueTicket(g).token, "Curang", {})).status, 400, `${g}: tiket biasa ditolak`);
    assert.equal((await submit(g, t.body.token, "Curang", { rows: ["X"], moves: [], paths: [], hints: 0 })).status, 400, `${g}: ronde kosong ditolak`);
    sp.minStepMs = 0;
  }

  /* ---------------------------------------------------------------- phrazle */
  {
    const t = (await ticket("phrazle")).body;
    const v = t.view as { lens: number[]; cat: string };
    assert.deepEqual(Object.keys(v).sort(), ["cat", "lens"], "view hanya bentuk + kategori");
    const { text } = opened("phrazle", t.token).q as Phrase;
    assert.ok(PHRASES.some((p) => p.text === text));
    assert.deepEqual(v.lens, text.split(" ").map((w) => w.length));
    const answer = lettersOnly(text);
    const miss = "Z".repeat(answer.length);
    const a = await playAll("phrazle", t.token, [miss, P_HINT]);
    assert.equal(a.fbs[0]!.feedback.answer, undefined, "jawaban tidak dikirim sebelum selesai");
    assert.equal(a.fbs[1]!.feedback.k, "hint");
    // Token lama tidak bisa bercabang (oracle).
    assert.equal((await step("phrazle", t.token, answer)).status, 409, "token lama ditolak");
    assert.equal((await step("phrazle", a.token, answer.slice(1))).status, 400, "panjang salah");
    const b = await playAll("phrazle", a.token, [P_HINT, answer]);
    assert.equal((await step("phrazle", b.token, P_HINT)).status, 409, "selesai");
    assert.deepEqual(b.fbs[1]!.feedback, { k: "row", f: Array(answer.length).fill("hit"), won: true, done: true, answer: text });
    assert.deepEqual((await submit("phrazle", b.token, "Jujur", { rows: [answer] })).body, { ok: true, score: 1, best: 1 });
    assert.equal((await submit("phrazle", b.token, "Jujur")).status, 409, "token sekali pakai");
    const c = await playAll("phrazle", (await ticket("phrazle")).body.token, [P_HINT, P_HINT]);
    assert.equal((await step("phrazle", c.token, P_HINT)).status, 400, "maks. 2 petunjuk");
  }

  /* ---------------------------------------------------------------- connect */
  {
    const t = (await ticket("connect")).body;
    const v = t.view as { no: number; total: number; words: string[] };
    assert.deepEqual(Object.keys(v).sort(), ["no", "total", "words"], "view tanpa grup");
    const p = PUZZLES[v.no - 1]!;
    assert.equal(v.total, PUZZLES.length);
    assert.deepEqual([...v.words].sort(), [...allWords(p)].sort());
    assert.notDeepEqual(v.words, allWords(p), "kata teracak (bukan urutan grup)");
    const wrong = [...p[0]!.words.slice(0, 3), p[1]!.words[0]!];
    const a = await playAll("connect", t.token, [wrong, C_HINT]);
    assert.deepEqual(a.fbs[0]!.feedback, { k: "oneaway", done: false });
    assert.deepEqual(a.fbs[1]!.feedback, { k: "hint", color: "kuning", title: p[0]!.title });
    assert.equal((await step("connect", a.token, wrong)).status, 400, "tebakan sama ditolak");
    const b = await playAll("connect", a.token, p.map((g) => g.words));
    assert.deepEqual(b.fbs.map((f) => f.feedback.color), COLORS);
    assert.equal(b.fbs.at(-1)!.done, true);
    const won = (await submit("connect", b.token, "Jujur")).body as Record<string, unknown>;
    assert.deepEqual({ ...won, best: 0 }, { ok: true, score: 1, best: 0, level: "waktu" });
    const secs = (won.best as number) - C_PENALTY;
    assert.ok(secs >= 1 && secs <= 5, `connect: detik jam server + penalti petunjuk, dapat ${won.best}`);
    // Soal yang sama untuk nama yang sama tidak dihitung lagi (round = soal).
    const used = PUZZLES.map((_, i) => i).filter((i) => i !== v.no - 1);
    const again = (await ticket("connect", encodeUsed(used))).body;
    assert.equal((again.view as { no: number }).no, v.no, "?o= memilih soal yang belum dimainkan");
    const c = await playAll("connect", again.token, p.map((g) => g.words));
    assert.equal((await submit("connect", c.token, "Jujur")).status, 409, "soal sama sekali per pemain");
    // Tebak acak tanpa jawaban: 4 salah = kalah, jawaban baru keluar setelah selesai; langkah ditolak.
    who = "Kalah"; // nama lain: soal acaknya bisa sama dengan yang sudah dimenangkan Jujur
    const r = (await ticket("connect")).body;
    const q = PUZZLES[(r.view as { no: number }).no - 1]!;
    const lose = q[1]!.words.map((w) => [...q[0]!.words.slice(0, 3), w]);
    const l = await playAll("connect", r.token, lose);
    assert.ok(l.fbs.slice(0, 3).every((f) => !("answer" in f.feedback)));
    assert.deepEqual(l.fbs[3]!.feedback.answer, q);
    assert.equal((await step("connect", l.token, q[0]!.words)).status, 409, "kalah: selesai");
    assert.deepEqual((await submit("connect", l.token, "Kalah")).body, { ok: true, score: 0, level: "waktu" });
    assert.equal((await ticket("connect", "zz")).status, 400, "pilihan asing");
  }

  /* ---------------------------------------------------------------- strands */
  {
    // Cari tiket yang papannya punya cukup kata lain (untuk menguji petunjuk).
    let t: Ticket, p: Puzzle, ex: number[][];
    let tries = 0;
    do {
      t = (await ticket("strands")).body;
      p = puzzleFor(seedOf("strands", t.token), "");
      ex = extras(p, HINT_EVERY);
      assert.ok(++tries < 40, "papan dengan kata lain");
    } while (ex.length < HINT_EVERY);
    const v = t.view as { grid: string; theme: string; total: number };
    assert.deepEqual(Object.keys(v).sort(), ["grid", "theme", "total"], "view tanpa jalur kata");
    assert.equal(v.grid, p.grid.join(""));
    assert.equal((await step("strands", t.token, S_HINT)).status, 400, "petunjuk tanpa kata lain");
    const paths = p.words.map((w) => w.cells);
    const a = await playAll("strands", t.token, [...ex, S_HINT, ...paths]);
    assert.ok(a.fbs.slice(0, HINT_EVERY).every((f) => f.feedback.k === "extra"));
    assert.equal(a.fbs[HINT_EVERY]!.feedback.k, "hint");
    assert.equal(a.fbs.at(-1)!.done, true);
    assert.deepEqual((await submit("strands", a.token, "Jujur", { paths: [], hints: 0 })).body, { ok: true, score: 1, best: 1 });

    // Harian: papan sama untuk semua, dari seed rahasia (bukan dailyPuzzle publik), sekali per pemain.
    const day = ymd(new Date());
    const d1 = (await ticket("strands", day)).body;
    const d2 = (await ticket("strands", day)).body;
    assert.equal((d1.view as { grid: string }).grid, (d2.view as { grid: string }).grid, "harian sama");
    const dp = puzzleFor(0, day);
    const w1 = await playAll("strands", d1.token, dp.words.map((w) => w.cells));
    assert.deepEqual((await submit("strands", w1.token, "Harian")).body, { ok: true, score: 1, best: 0 });
    const w2 = await playAll("strands", d2.token, dp.words.map((w) => w.cells));
    assert.equal((await submit("strands", w2.token, "Harian")).status, 409, "harian sekali per pemain");
    assert.equal((await ticket("strands", "2020-01-01")).status, 400, "tanggal lama");
  }

  for (const g of ["connect", "phrazle", "strands"] as Game[]) VERIFIERS[g]!.sealed!.minStepMs = minStep[g];
  console.log("test-runs-sealed-g4: semua lolos");
}

/** Jalur kata kamus (bukan tema) di papan. */
function extras(p: Puzzle, want: number): number[][] {
  const theme = new Set(p.words.map((w) => w.word));
  const out: number[][] = [];
  const got = new Set<string>();
  const walk = (path: number[]) => {
    if (out.length >= want) return;
    const w = path.map((i) => p.grid[i]).join("");
    if (path.length >= 4 && inDict(w) && !theme.has(w) && !got.has(w)) {
      got.add(w);
      out.push([...path]);
    }
    if (path.length === 6) return;
    for (const nb of neighbors(path[path.length - 1]!)) if (!path.includes(nb)) walk([...path, nb]);
  };
  for (let c = 0; c < CELLS && out.length < want; c++) walk([c]);
  return out;
}

void main();

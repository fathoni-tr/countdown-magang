// Papan peringkat terverifikasi untuk Tetris: bot memainkan ronde jujur lewat jalur kode yang sama
// dengan komponen (TetrisGame(rng(seed)) + log aksi per langkah tetap), lalu verifier memutar
// ulang dan menghitung sendiri skornya. Juga: rekaman palsu / mustahil / rusak / seed salah ditolak.
// Jalankan: npx tsx tests/test-runs-tetris.ts
import assert from "node:assert/strict";
import { InputLog, plausibleSteps } from "../lib/inputlog";
import { LOG_SPEC, MAX_LOG, MAX_STEPS, STEP, STEP_MS, TetrisGame, replay, step } from "../lib/tetris";
import { rng } from "../lib/rng";
import { verifier } from "../lib/runs/games/tetris";
import type { RunCtx, RunResult } from "../lib/runs/types";

assert.ok(verifier && verifier.mode === "max", "tetris memakai mode max");
/** Verifier tetris sinkron; bungkus supaya tipe hasilnya jelas. */
const check = (data: unknown, ctx: RunCtx): RunResult | null => verifier!.verify(data, ctx) as RunResult | null;

/** Bot: geser/putar acak, turun pelan, dan kadang hard drop. Memakai step() yang sama dengan server. */
function play(seed: number) {
  const g = new TetrisGame(rng(seed));
  const log = new InputLog(LOG_SPEC.fields);
  const rnd = rng((seed ^ 0x9e3779b9) >>> 0);
  let steps = 0;
  while (!g.over && steps < 60_000) {
    const v = Array<number>(LOG_SPEC.fields).fill(0);
    if (g.active) {
      const r = rnd();
      if (r < 0.22) v[0] = 1;
      else if (r < 0.44) v[1] = 1;
      else if (r < 0.56) v[3] = 1;
      else if (r < 0.66) v[2] = 1;
      else if (r < 0.72) v[4] = 1;
      else if (r < 0.8) v[5] = 1;
      else if (r < 0.84) v[6] = 1;
      v[7] = r > 0.9 ? 1 : 0;
    }
    log.push(steps, v);
    step(g, v);
    steps++;
  }
  assert.ok(g.over, "ronde bot berakhir");
  return { steps, log: log.toString(), game: g };
}

/** Konteks server wajar: durasi nyata kira-kira sepanjang jumlah langkah. */
const ctxFor = (seed: number, steps: number) => ({ seed, issuedAt: 0, now: steps * STEP_MS, ageMs: steps * STEP_MS });

let played = 0;
let bestScore = 0;
for (let seed = 1; seed <= 6; seed++) {
  const run = play(seed);
  played++;
  bestScore = Math.max(bestScore, run.game.score);
  assert.ok(run.log.length <= MAX_LOG, "rekaman bot masuk plafon");

  // Server memutar ulang persis: skor, baris, dan papan sama.
  const again = replay(seed, run.steps, run.log);
  assert.ok(again, `seed ${seed}: ronde jujur diterima`);
  assert.equal(again.score, run.game.score, "skor hasil pemutaran ulang sama");
  assert.equal(again.lines, run.game.lines, "jumlah baris sama");
  assert.deepEqual(again.board, run.game.board, "papan sama");

  const ctx = ctxFor(seed, run.steps);
  const r = check({ steps: run.steps, log: run.log }, ctx);
  assert.deepEqual(r, { score: run.game.score }, "verifier menghitung skor sendiri");

  // Angka skor dari klien tidak pernah dipercaya.
  assert.deepEqual(check({ steps: run.steps, log: run.log, score: 9_999_999 }, ctx), { score: run.game.score });

  // Rekaman dipotong (ronde belum selesai) / ditambah setelah mati.
  assert.equal(check({ steps: run.steps - 10, log: run.log }, { ...ctx, ageMs: run.steps * STEP_MS }), null, "ronde belum berakhir");
  assert.equal(check({ steps: run.steps + 1, log: run.log }, { ...ctx, ageMs: (run.steps + 1) * STEP_MS }), null, "langkah setelah mati");

  // Seed lain (bukan seed tiket): susunan bidak berbeda, jadi hasilnya bukan skor ronde itu.
  const other = check({ steps: run.steps, log: run.log }, { ...ctx, seed: (seed ^ 0x5bd1e995) >>> 0 });
  assert.ok(other === null || other.score !== run.game.score, "seed salah tidak memberi skor ronde itu");

  // Terlalu cepat: langkah melebihi waktu nyata sejak tiket dibuat (8,3 ms/langkah).
  assert.equal(check({ steps: MAX_STEPS, log: run.log }, { ...ctx, now: 500, ageMs: 500 }), null, "mustahil terlalu cepat");
}
assert.ok(played === 6 && bestScore > 0, "bot memang mencetak poin");

/* ---------------------------------------------------------------- rekaman rusak / palsu */
{
  const run = play(7);
  const ctx = ctxFor(7, run.steps);
  const bad = (log: unknown, steps: unknown = run.steps) => check({ steps, log }, ctx);

  assert.equal(bad(run.log, "banyak"), null, "steps bukan angka");
  assert.equal(bad(run.log, 1.5), null, "steps bukan bulat");
  assert.equal(bad(run.log, 0), null, "steps nol");
  assert.equal(bad(run.log, MAX_STEPS + 1), null, "steps kebanyakan");
  assert.equal(bad(12345), null, "log bukan string");
  assert.equal(bad(run.log + "!"), null, "karakter di luar alfabet");
  assert.equal(bad(run.log + "AAAA"), null, "catatan sisa setelah langkah terakhir");
  assert.equal(bad(run.log.slice(0, 8)), null, "rekaman terpotong");
  assert.equal(check(null, ctx), null, "data null");
  assert.equal(check("x", ctx), null, "data bukan objek");
  assert.equal(check({}, ctx), null, "data kosong");

  // Nilai medan di luar rentang (mis. 9 geser dalam satu langkah) ditolak pembaca rekaman.
  const forged = new InputLog(LOG_SPEC.fields);
  forged.push(0, [9, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(bad(forged.toString() + run.log), null, "nilai medan di luar rentang");

  // Kalau log dipalsukan supaya langsung mati, skor hasil server yang dipakai -- bukan 999999.
  const cheat = { steps: 2, log: "" };
  const r = check(cheat, ctx);
  assert.ok(r === null || r.score < 1000, "skor palsu tidak lolos");
}

/* ---------------------------------------------------------------- batas murah */
assert.ok(plausibleSteps(1, STEP_MS, MAX_STEPS, 0), "langkah pertama gratis");
assert.ok(!plausibleSteps(MAX_STEPS, STEP_MS, MAX_STEPS, 60_000), "30 menit langkah tidak mungkin dalam semenit");
assert.ok(plausibleSteps(12_000, STEP_MS, MAX_STEPS, 100_000), "2 menit main = 12.000 langkah");
assert.ok(STEP > 0 && STEP_MS === STEP * 1000);

console.log("test-runs-tetris: semua lolos");

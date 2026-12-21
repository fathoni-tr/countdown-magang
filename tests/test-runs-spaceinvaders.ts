// Self-check verifier Space Invaders. Jalankan: npx tsx tests/test-runs-spaceinvaders.ts
//
// Bot memainkan satu ronde jujur lewat jalur kode yang SAMA dengan komponen (createGame(seed) ->
// step(g, STEP, dir, fire) -> InputLog.push), lalu verifier harus menghitung skor yang sama dari
// { steps, log }. Sesudah itu semua kiriman mustahil harus ditolak.
import assert from "node:assert/strict";
import { InputLog } from "../lib/inputlog";
import {
  COLS,
  DIR_LEFT,
  DIR_NONE,
  DIR_RIGHT,
  LOG_SPEC,
  MAX_LOG,
  MAX_STEPS,
  PLAYER,
  STEP,
  STEP_MS,
  alienRect,
  bottomAlien,
  createGame,
  replay,
  step,
  type MoveDir,
} from "../lib/spaceinvaders";
import { verifier } from "../lib/runs/games/spaceinvaders";
import type { RunCtx } from "../lib/runs/types";

const V = verifier!;

/**
 * Satu ronde jujur. Fase pertama bot membidik kolom terdekat dan menembak terus; fase kedua berhenti
 * menembak dan tetap membidik, jadi tembakan alien akhirnya menghabiskan tiga nyawa. Semua input
 * dicatat persis seperti komponen (satu catatan per langkah, hanya perubahan yang ditulis).
 */
function play(seed: number) {
  const g = createGame(seed);
  const log = new InputLog(LOG_SPEC.fields);
  const FIRE_STEPS = 3000;
  let steps = 0;
  while (!g.over && steps < 100_000) {
    // Kolom terdekat dari posisi meriam sekarang.
    const pcx = g.px + PLAYER.w / 2;
    let target = pcx;
    let best = Infinity;
    for (let c = 0; c < COLS; c++) {
      const r = bottomAlien(g.f, c);
      if (r === null) continue;
      const a = alienRect(g.f, r, c);
      const center = a.x + a.w / 2;
      const d = Math.abs(center - pcx);
      if (d < best) {
        best = d;
        target = center;
      }
    }
    const want = target - 6; // peluru keluar di Math.round(px) + 6
    const dir: MoveDir = g.px < want - 1.5 ? DIR_RIGHT : g.px > want + 1.5 ? DIR_LEFT : DIR_NONE;
    const fire = steps < FIRE_STEPS && best < 5;
    log.push(steps, [dir, fire ? 1 : 0]);
    step(g, STEP, dir, fire);
    steps++;
  }
  return { steps, log: log.toString(), score: g.score, over: g.over, invaded: g.invaded };
}

/** Potong log di tengah varint terakhir (karakter dengan bit lanjutan tanpa penerus). */
function cutTail(log: string): string {
  const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  for (let i = log.length - 1; i >= 0; i--) {
    if (ABC.indexOf(log[i]!) >= 32) return log.slice(0, i + 1);
  }
  return `${log}A`;
}

/** Catatan rekaman tambahan dengan nilai di luar rentang / di langkah yang salah. */
function record(vals: readonly number[], at = 0): string {
  const l = new InputLog(LOG_SPEC.fields);
  l.push(at, vals);
  return l.toString();
}

async function main() {
  assert.equal(V.mode, "max");
  assert.equal(V.maxBytes, MAX_LOG + 1024);
  assert.ok(!V.dailyCap || (V.dailyCap > 0 && V.dailyCap <= 200), "plafon harian masuk akal");

  const seed = 0x5eed1234;
  const run = play(seed);
  assert.ok(run.over, `ronde bot harus tamat (${run.steps} langkah)`);
  assert.ok(run.score > 0, `bot jujur mencetak poin (${run.score})`);
  assert.ok(run.steps <= MAX_STEPS);
  assert.ok(run.log.length <= MAX_LOG);
  const ctx: RunCtx = { seed, issuedAt: 0, now: Math.ceil(run.steps * STEP_MS), ageMs: Math.ceil(run.steps * STEP_MS) + 1000 };

  // 1. Ronde jujur: skor server = skor yang dicatat bot (dan = hasil pemutaran ulang).
  const res = await V.verify({ steps: run.steps, log: run.log }, ctx);
  assert.deepEqual(res, { score: run.score }, "skor hasil putar ulang");
  assert.equal(replay(seed, run.steps, run.log)!.score, run.score, "replay murni = skor bot");
  // Sama persis setiap kali diulang (deterministik antar-pemanggilan).
  assert.equal(replay(seed, run.steps, run.log)!.score, run.score);

  // 2. Field skor dari klien tidak dibaca.
  assert.deepEqual(await V.verify({ steps: run.steps, log: run.log, score: 999_999 }, ctx), { score: run.score });
  assert.deepEqual(await V.verify({ steps: run.steps, log: run.log, score: 0, best: 1 }, ctx), { score: run.score });

  // 3. Terlalu cepat: langkah mustahil dalam waktu nyata sejak tiket dibuat.
  assert.equal(await V.verify({ steps: run.steps, log: run.log }, { ...ctx, ageMs: 0 }), null);
  assert.equal(await V.verify({ steps: run.steps, log: run.log }, { ...ctx, ageMs: run.steps * STEP_MS * 0.5 }), null);
  assert.equal(await V.verify({ steps: run.steps + 60, log: run.log }, ctx), null, "langkah lebih banyak dari waktu");

  // 4. Rekaman terpotong / rusak.
  assert.equal(await V.verify({ steps: run.steps, log: cutTail(run.log) }, ctx), null, "varint terpotong");
  assert.equal(await V.verify({ steps: run.steps - 1, log: run.log }, ctx), null, "langkah lebih pendek, log kepanjangan");
  assert.equal(await V.verify({ steps: run.steps, log: `${run.log}!` }, ctx), null, "karakter asing");
  assert.equal(await V.verify({ steps: run.steps, log: "" }, ctx), null, "log kosong: ronde tidak tamat");
  assert.equal(await V.verify({ steps: run.steps, log: "A" }, ctx), null, "catatan mask 0");

  // 5. Rekaman diperpanjang / langkah setelah mati.
  assert.equal(await V.verify({ steps: run.steps, log: run.log + record([1, 0], run.steps - 2) }, ctx), null, "catatan melewati batas");
  assert.equal(await V.verify({ steps: run.steps, log: run.log + record([1, 0], run.steps - 1) }, ctx), null, "catatan setelah langkah terakhir");
  const plusOne: RunCtx = { ...ctx, ageMs: Math.ceil((run.steps + 1) * STEP_MS) + 1000 };
  assert.equal(await V.verify({ steps: run.steps + 1, log: run.log }, plusOne), null, "satu langkah setelah mati");
  assert.equal(await V.verify({ steps: run.steps + 100, log: run.log }, ctx), null, "langkah setelah mati");
  assert.equal(await V.verify({ steps: MAX_STEPS + 1, log: run.log }, ctx), null, "langkah kebanyakan");
  assert.equal(await V.verify({ steps: 0, log: run.log }, ctx), null);

  // 6. Nilai di luar rentang medan (arah 0..2, tembak 0..1).
  assert.equal(await V.verify({ steps: 1, log: record([3, 0]) }, ctx), null, "arah di luar rentang");
  assert.equal(await V.verify({ steps: 1, log: record([0, 2]) }, ctx), null, "tembak di luar rentang");
  assert.equal(await V.verify({ steps: 1, log: record([-1, 0]) }, ctx), null, "arah negatif");

  // 7. Seed salah: ronde yang sama tidak sah di ronde lain.
  const other = await V.verify({ steps: run.steps, log: run.log }, { ...ctx, seed: seed + 1 });
  assert.ok(other === null || other.score !== run.score, "seed lain tidak menghasilkan skor yang sama");

  // 8. Bentuk data salah.
  assert.equal(await V.verify(null, ctx), null);
  assert.equal(await V.verify("steps", ctx), null);
  assert.equal(await V.verify({}, ctx), null);
  assert.equal(await V.verify({ steps: run.steps }, ctx), null, "tanpa log");
  assert.equal(await V.verify({ steps: String(run.steps), log: run.log }, ctx), null, "langkah bukan angka");
  assert.equal(await V.verify({ steps: run.steps + 0.5, log: run.log }, ctx), null, "langkah bukan bulat");
  assert.equal(await V.verify({ steps: run.steps, log: 12 }, ctx), null, "log bukan string");
  const withExtra = await V.verify({ steps: run.steps, log: run.log, extra: {} }, ctx);
  assert.equal(withExtra!.score, run.score, "field lain diabaikan");

  // 9. Ronde lain (seed lain) juga lolos: verifier tidak bergantung pada satu ronde.
  for (const s of [1, 2, 3]) {
    const r = play(s);
    assert.ok(r.over && r.score > 0, `ronde seed ${s} tamat dengan poin`);
    const c: RunCtx = { seed: s, issuedAt: 0, now: Math.ceil(r.steps * STEP_MS), ageMs: Math.ceil(r.steps * STEP_MS) + 1000 };
    assert.deepEqual(await V.verify({ steps: r.steps, log: r.log }, c), { score: r.score }, `seed ${s}`);
  }

  console.log(
    `test-runs-spaceinvaders OK: ${run.steps} langkah, skor ${run.score}, log ${run.log.length} karakter (${run.invaded ? "invasi" : "nyawa habis"})`,
  );
}

void main();

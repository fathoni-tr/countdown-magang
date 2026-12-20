// Self-check game bertema rupiah: tes buta warna, cryptarithm, dan Flappy
// Rupiah. Jalankan: npx tsx tests/test-rupiah.ts
// Tanpa framework. Gagal = throw.
import assert from "node:assert/strict";
import { formatRupiah } from "../lib/money";
import { PLATE_ANSWERS, PLATE_R, figureRatio, makePlate, makeRound } from "../lib/ishihara";
import {
  PUZZLES,
  checkAssignment,
  leadingLetters,
  lettersOf,
  puzzleText,
  solve,
  valueOf,
} from "../lib/cryptarithm";
import {
  BIRD_X,
  GATE_BONUS,
  GAP_H,
  GROUND_Y,
  MAX_SPEED,
  NOTE_VALUES,
  PIPE_W,
  RATE0,
  RATE_DOWN,
  RATE_UP,
  WORLD_H,
  flap,
  makeFlappy,
  nextRate,
  pipeRects,
  scoreOf,
  step,
} from "../lib/flappy";

let n = 0;
function check(name: string, fn: () => void) {
  fn();
  n++;
  console.log("  ok  " + name);
}

console.log("Rupiah");

check("format rupiah memakai titik ribuan", () => {
  assert.equal(formatRupiah(0), "Rp 0");
  assert.equal(formatRupiah(1_250_000), "Rp 1.250.000");
  assert.equal(formatRupiah(12_500.4), "Rp 12.500");
});

console.log("Tes Buta Warna");

/** Jarak titik dari pusat pelat. */
const dist = (x: number, y: number) => Math.hypot(x - 160, y - 160);

check("satu ronde berisi sepuluh pelat dengan jawaban berbeda", () => {
  const round = makeRound(2026);
  assert.equal(round.length, 10);
  assert.equal(new Set(round.map((p) => p.answer)).size, 10);
  assert.ok(round.every((p) => (PLATE_ANSWERS as readonly string[]).includes(p.answer)));
});

check("pelat sama selalu menghasilkan titik yang sama", () => {
  assert.deepEqual(makePlate(77, "74"), makePlate(77, "74"));
  assert.notDeepEqual(makePlate(77, "74").dots.slice(0, 30), makePlate(78, "74").dots.slice(0, 30));
});

check("semua titik berada di dalam lingkaran pelat", () => {
  for (const plate of makeRound(11)) {
    assert.ok(plate.dots.length > 300, `titik terlalu sedikit: ${plate.dots.length}`);
    for (const d of plate.dots) {
      assert.ok(dist(d.x, d.y) <= PLATE_R, "titik keluar lingkaran");
      assert.ok(d.r > 0 && d.r < 8, "jari-jari titik janggal");
    }
  }
});

check("angka terbentuk dari titik yang cukup banyak, tanpa menenggelamkan latar", () => {
  for (const plate of makeRound(99)) {
    const ratio = figureRatio(plate);
    assert.ok(ratio > 0.05, `angka ${plate.answer} terlalu tipis: ${ratio}`);
    assert.ok(ratio < 0.45, `angka ${plate.answer} menutupi hampir seluruh pelat: ${ratio}`);
  }
});

check("empat pilihan jawaban, satu benar, panjang angka sama", () => {
  for (const plate of makeRound(31337)) {
    assert.equal(plate.choices.length, 4);
    assert.ok(plate.choices.includes(plate.answer));
    assert.equal(new Set(plate.choices).size, 4);
    assert.ok(plate.choices.every((c) => c.length === plate.answer.length && /^[1-9][0-9]?$/.test(c)));
  }
});

console.log("Cryptarithm");

check("tiap teka-teki punya tepat satu solusi", () => {
  for (const p of PUZZLES) {
    assert.ok(lettersOf(p).length <= 10, `${puzzleText(p)}: huruf lebih dari 10`);
    const sols = solve(p, 2);
    assert.equal(sols.length, 1, `${puzzleText(p)}: ${sols.length} solusi`);
    assert.equal(checkAssignment(p, sols[0]), "ok", `${puzzleText(p)}: solusi tidak lolos cek`);
  }
});

check("solver tidak pernah menaruh 0 di depan", () => {
  for (const p of PUZZLES) {
    const sol = solve(p, 1)[0];
    for (const ch of leadingLetters(p)) assert.notEqual(sol[ch], 0, `${puzzleText(p)}: ${ch} = 0`);
  }
});

check("SEND + MORE = MONEY menghasilkan 9567 + 1085 = 10652", () => {
  const p = { words: ["SEND", "MORE"], result: "MONEY" };
  const sol = solve(p, 1)[0];
  assert.deepEqual(sol, { Y: 2, D: 7, E: 5, N: 6, R: 8, O: 0, S: 9, M: 1 });
  assert.equal(valueOf("SEND", sol) + valueOf("MORE", sol), valueOf("MONEY", sol));
});

check("pemeriksaan menangkap kosong, kembar, nol di depan, dan salah", () => {
  const p = { words: ["UANG", "UANG"], result: "HARGA" };
  const sol = solve(p, 1)[0];
  assert.deepEqual(checkAssignment(p, {}), "missing");
  assert.deepEqual(checkAssignment(p, { ...sol, U: sol.A }), "repeat");
  const withZero = { ...sol, U: 0, A: sol.U };
  assert.deepEqual(checkAssignment(p, withZero), "leading-zero");
  const wrong = { ...sol, A: (sol.A + 1) % 10 };
  assert.deepEqual(checkAssignment(p, wrong), "wrong");
});

console.log("Flappy Rupiah");

check("gerbang tersusun rapi dan celahnya tidak melompat jauh", () => {
  const s = makeFlappy(123);
  assert.ok(s.pipes.length >= 3);
  for (let i = 1; i < s.pipes.length; i++) {
    assert.ok(s.pipes[i].x > s.pipes[i - 1].x, "gerbang tidak urut");
    assert.ok(Math.abs(s.pipes[i].gap - s.pipes[i - 1].gap) <= 8, "celah melompat terlalu jauh");
  }
  for (const p of s.pipes) {
    assert.ok(p.gap - GAP_H / 2 > 0 && p.gap + GAP_H / 2 < GROUND_Y, "celah di luar dunia");
    assert.ok(p.note === null || (NOTE_VALUES as readonly number[]).includes(p.note));
  }
});

check("gravitasi menjatuhkan burung, kepakan mengangkatnya", () => {
  const s = makeFlappy(5);
  const y0 = s.y;
  step(s, 1 / 60);
  assert.ok(s.y > y0, "gravitasi tidak bekerja");
  assert.ok(s.vy > 0);
  flap(s);
  assert.ok(s.vy < 0, "kepakan tidak mengangkat");
  const y1 = s.y;
  step(s, 1 / 60);
  assert.ok(s.y < y1, "burung tidak naik setelah flap");
});

check("menyentuh tanah = selesai", () => {
  const s = makeFlappy(5);
  s.y = GROUND_Y - 1.5;
  s.vy = 40;
  step(s, 1 / 60);
  assert.equal(s.alive, false);
});

check("menabrak candle = selesai", () => {
  const s = makeFlappy(5);
  // Satu gerbang tepat di posisi burung, celahnya jauh di atas.
  s.pipes = [{ x: BIRD_X - PIPE_W / 2, gap: 10, passed: false, note: null, noteTaken: false }];
  step(s, 1e-9);
  assert.equal(s.alive, false);
  assert.equal(pipeRects(s.pipes[0]).length, 2);
});

check("lolos gerbang menambah nilai tukar sekali saja", () => {
  const s = makeFlappy(5);
  s.pipes = [{ x: BIRD_X - PIPE_W - 0.5, gap: s.y, passed: false, note: null, noteTaken: false }];
  s.rate = RATE0;
  step(s, 1e-9);
  assert.ok(Math.abs(s.rate - (RATE0 + GATE_BONUS)) < 0.01, `rate ${s.rate}`);
  assert.equal(s.gates, 1);
  const after = s.rate;
  step(s, 1e-9);
  assert.ok(Math.abs(s.rate - after) < 0.01, "hadiah gerbang dihitung dua kali");
});

check("mengambil lembaran uang menambah nilai tukar sesuai bonusnya", () => {
  const s = makeFlappy(5);
  s.pipes = [{ x: BIRD_X - PIPE_W / 2, gap: s.y, passed: false, note: 1_000, noteTaken: false }];
  s.rate = RATE0;
  step(s, 1e-9);
  assert.ok(Math.abs(s.rate - (RATE0 + 1_000)) < 0.01, `rate ${s.rate}`);
  assert.equal(s.notes, 1);
});

check("kecepatan naik lalu berhenti di batas", () => {
  const s = makeFlappy(7);
  let prev = s.speed;
  for (let i = 0; i < 120; i++) {
    s.alive = true;
    s.y = WORLD_H * 0.4;
    s.vy = 0;
    step(s, 1 / 60);
    assert.ok(s.speed >= prev);
    prev = s.speed;
  }
  assert.ok(s.speed <= MAX_SPEED);
});

check("autopilot bisa bertahan 25 detik dan menaikkan kurs", () => {
  // Bukan bukti game mudah, tapi bukti fisika & celahnya bisa dilewati.
  const s = makeFlappy(42);
  let frames = 0;
  while (s.alive && frames < 60 * 25) {
    const next = s.pipes.find((p) => p.x + PIPE_W >= BIRD_X - 4);
    const target = next ? next.gap : WORLD_H * 0.4;
    if (s.y > target + 3.5) flap(s);
    step(s, 1 / 60);
    frames++;
  }
  assert.equal(s.alive, true, `autopilot mati di ${(frames / 60).toFixed(1)} detik`);
  assert.ok(s.gates >= 20, `terlalu sedikit gerbang: ${s.gates}`);
  assert.ok(s.rate > RATE0, `nilai tukar tidak naik: ${s.rate}`);
  assert.equal(scoreOf(s), Math.round(s.peak), "skor harus memakai nilai tertinggi");
});

check("nilai tukar mulai dari 18.400 per dolar", () => {
  const s = makeFlappy(1);
  assert.equal(s.rate, RATE0);
  assert.equal(s.peak, RATE0);
  assert.equal(scoreOf(s), RATE0);
});

check("burung naik menaikkan kurs, turun menurunkan kurs", () => {
  const naik = nextRate(RATE0, -10, 0);
  const turun = nextRate(RATE0, 10, 0);
  assert.ok(naik > RATE0, `naik: ${naik}`);
  assert.ok(turun < RATE0, `turun: ${turun}`);
  assert.ok(naik - RATE0 > RATE0 - turun, "kenaikan harus lebih besar daripada penurunan");
});

check("waktu mendorong nilai tukar naik walau tidak bergerak", () => {
  assert.ok(nextRate(RATE0, 0, 1) > RATE0);
  assert.equal(nextRate(RATE0, -10, 0) - RATE0, 10 * RATE_UP);
  assert.equal(RATE0 - nextRate(RATE0, 10, 0), 10 * RATE_DOWN);
});

check("nilai tukar tidak pernah negatif", () => {
  assert.equal(nextRate(10, 1000, 0), 0);
});

console.log(`\n${n} pemeriksaan lolos.`);

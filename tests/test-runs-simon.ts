// Verifier Simon: bot memainkan ronde jujur lewat jalur kode yang sama dengan komponen
// (rng(ticket.seed) + extend), lalu verifier memutar ulang tekanan pemain dari data mentah.
// Jalankan: npx tsx tests/test-runs-simon.ts
import assert from "node:assert/strict";
import { CHANCES, MAX_LEVEL, extend, type Pad } from "../lib/simon";
import { rng } from "../lib/rng";
import { verifier } from "../lib/runs/games/simon";

const v = verifier!;
assert.ok(v, "simon punya verifier");
assert.equal(v.mode, "max");
assert.equal(v.dailyCap, 200);

/** Ronde jujur: `levels` level lolos, lalu gagal di level berikutnya sampai kesempatan habis. */
function playHonest(seed: number, levels: number, finalStyle: "wrong" | "timeout" | "partial" = "wrong") {
  const rand = rng(seed);
  let seq: Pad[] = [];
  const data: number[][][] = [];
  for (let i = 0; i < levels; i++) {
    seq = extend(seq, rand); // urutan level i+1
    data.push([[...seq]]); // satu percobaan, semua benar
  }
  seq = extend(seq, rand); // level yang gagal
  if (finalStyle === "wrong") {
    const attempts: number[][] = [];
    for (let j = 0; j < CHANCES; j++) {
      const n = Math.min(seq.length - 1, j); // benar beberapa tekanan dulu, lalu salah
      const wrong = ((seq[n]! + 1) % 4) as Pad;
      attempts.push([...seq.slice(0, n), wrong]);
    }
    data.push(attempts); // kesempatan habis -> ronde selesai
  } else if (finalStyle === "timeout") {
    data.push([]); // tidak menekan apa pun
  } else {
    // Waktu habis di tengah urutan yang sejauh ini benar.
    data.push([[...seq.slice(0, Math.min(seq.length, 2))]]);
  }
  return data;
}

/** Salinan dalam, supaya mutasi uji tidak merusak data asli. */
const copy = (d: number[][][]) => d.map((lv) => lv.map((a) => [...a]));
const ctx = (seed: number, ageMs = 3_600_000) => ({ seed, issuedAt: 0, now: ageMs, ageMs });

/* ---------------------------------------------------------------- ronde jujur */

for (const seed of [1, 1234, 0xdead_beef]) {
  for (const levels of [1, 5, 12]) {
    const honest = playHonest(seed, levels);
    const r = v.verify({ levels: honest }, ctx(seed));
    assert.deepEqual(r, { score: levels, level: "biasa" }, `ronde jujur ${seed} ${levels} level`);
    // Determinisme: data yang sama, seed yang sama -> skor yang sama.
    assert.deepEqual(v.verify({ levels: honest }, ctx(seed)), r);
  }
}

// Ronde yang berakhir karena waktu habis (level terakhir tanpa tekanan) juga sah.
{
  const seed = 77;
  const levels = 3;
  assert.deepEqual(v.verify({ levels: playHonest(seed, levels, "timeout") }, ctx(seed)), { score: levels, level: "biasa" });
  assert.deepEqual(v.verify({ levels: playHonest(seed, levels, "partial") }, ctx(seed)), { score: levels, level: "biasa" });
}

// Level 1 gagal total (skor 0) tetap sah: hanya level terakhir yang tidak lolos.
{
  const seed = 9;
  const rand = rng(seed);
  const seq = extend([], rand);
  const data = [[[((seq[0]! + 1) % 4) as Pad]]];
  assert.deepEqual(v.verify({ levels: data }, ctx(seed)), { score: 0, level: "biasa" });
  // Mode ketat: satu percobaan per level. Ronde dengan percobaan ulang tidak bisa mengaku ketat.
  assert.deepEqual(v.verify({ levels: data, strict: true }, ctx(seed)), { score: 0, level: "ketat" });
  assert.equal(v.verify({ levels: playHonest(seed, 3), strict: true }, ctx(seed)), null, "percobaan ulang bukan mode ketat");
  assert.equal(v.verify({ levels: data, strict: 1 }, ctx(seed)), null);
}

/* ---------------------------------------------------------------- curang */

const seed = 2024;
const levels = 8;
const honest = playHonest(seed, levels);

// Tekanan salah: level 1 diubah jadi salah, level berikutnya tetap ada.
{
  const d = copy(honest);
  const seq = extend([], rng(seed));
  d[0]![0]![0] = ((seq[0]! + 1) % 4) as Pad;
  assert.equal(v.verify({ levels: d }, ctx(seed)), null, "tekanan salah ditolak");
}
// Urutan benar tetapi ronde "selesai" tanpa level gagal: seharusnya masih berlanjut.
{
  const d = copy(honest).slice(0, levels);
  assert.equal(v.verify({ levels: d }, ctx(seed)), null, "level terakhir lolos tapi ronde tidak lanjut");
}
// Klaim level tambahan (papan level palsu) setelah level gagal.
{
  const d = [...copy(honest), [[0]], [[1]], [[2]]];
  assert.equal(v.verify({ levels: d }, ctx(seed)), null, "level setelah gagal ditolak");
}
// Tekanan berlebih setelah urutan selesai.
{
  const d = copy(honest);
  d[0]![0]!.push(d[0]![0]![0]!);
  assert.equal(v.verify({ levels: d }, ctx(seed)), null, "tekanan berlebih ditolak");
}
// Tekanan salah bukan yang terakhir.
{
  const d = copy(honest);
  d[0]![0] = [((d[0]![0]![0]! + 1) % 4) as Pad, d[0]![0]![0]!];
  assert.equal(v.verify({ levels: d }, ctx(seed)), null, "tekanan setelah salah ditolak");
}
// Terlalu cepat: wall clock tidak cukup untuk memutar urutan.
{
  assert.equal(v.verify({ levels: copy(honest) }, ctx(seed, 1000)), null, "terlalu cepat");
  assert.equal(v.verify({ levels: copy(honest) }, ctx(seed, 0)), null, "usia nol");
}
// Seed salah: urutan yang dikirim tidak cocok dengan urutan server.
{
  assert.equal(v.verify({ levels: copy(honest) }, ctx(seed + 1)), null, "seed salah");
}
// Percobaan lebih banyak dari kesempatan.
{
  const d = copy(honest);
  const last = d[d.length - 1]!;
  d[d.length - 1] = [...last, ...last, ...last, ...last].slice(0, CHANCES + 1);
  assert.equal(v.verify({ levels: d }, ctx(seed)), null, "percobaan kebanyakan");
}
// Data rusak.
for (const bad of [
  null,
  42,
  "x",
  {},
  { levels: null },
  { levels: {} },
  { levels: [] },
  { levels: [null] },
  { levels: [["x"]] },
  { levels: [[[1.5]]] },
  { levels: [[[-1]]] },
  { levels: [[[4]]] },
  { levels: [[["1"]]] },
  { levels: [[[1, 2, 3], "x"]] },
  { levels: [[[]]] }, // percobaan kosong
  { levels: [new Array(MAX_LEVEL + 1).fill([])] },
]) {
  assert.equal(v.verify(bad, ctx(seed)), null, `data rusak ditolak: ${JSON.stringify(bad)}`);
}

// Urutan digit tidak boleh bocor lewat kunci prototipe.
assert.equal(v.verify({ levels: { length: 1, 0: [[[0]]] } }, ctx(seed)), null, "bukan array");

console.log("test-runs-simon: semua lolos");

import assert from "node:assert/strict";
import {
  CELLS,
  CRITERIA,
  CRITERIA_BY_ID,
  PER_CELL_MIN,
  SPARE,
  cellAnswers,
  isRiddleValid,
  newGeoRiddle,
  parseGeoSaved,
  solveRiddle,
  validAnswer,
  type Riddle,
} from "../lib/georiddle";

/** PRNG deterministik supaya tes bisa diulang persis. */
const mulberry32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// --- Kriteria ---
assert.ok(CRITERIA.length >= 30, `kriteria cuma ${CRITERIA.length}`);
assert.equal(CRITERIA_BY_ID.size, CRITERIA.length, "id kriteria harus unik");
for (const c of CRITERIA) {
  assert.ok(c.codes.length >= PER_CELL_MIN, `${c.id} hanya punya ${c.codes.length} negara`);
  assert.ok(c.label.length > 0, `${c.id} tanpa label`);
}

// --- Generator: 300 soal ---
const terbesar = { sel: Infinity, riddle: "" };
let totalMs = 0;
for (let i = 0; i < 300; i++) {
  const t0 = Date.now();
  const r = newGeoRiddle(mulberry32(i + 1));
  totalMs += Date.now() - t0;
  assert.equal(r.rows.length, 3);
  assert.equal(r.cols.length, 3);
  assert.equal(new Set([...r.rows, ...r.cols]).size, 6, `soal ${i}: kriteria harus 6 berbeda`);
  assert.ok(isRiddleValid(r), `soal ${i} tidak sah: ${JSON.stringify(r)}`);

  const sol = solveRiddle(r);
  assert.ok(sol, `soal ${i} tanpa solusi`);
  assert.equal(new Set(sol).size, CELLS, `soal ${i}: negara tidak boleh berulang`);
  for (let cell = 0; cell < CELLS; cell++) {
    const ri = Math.floor(cell / 3);
    const ci = cell % 3;
    const answers = cellAnswers(r, ri, ci);
    assert.ok(answers.length >= PER_CELL_MIN, `soal ${i} sel ${cell}: ${answers.length} jawaban`);
    if (answers.length < terbesar.sel) {
      terbesar.sel = answers.length;
      terbesar.riddle = `${JSON.stringify(r)} sel ${cell}`;
    }
    assert.ok(validAnswer(r, ri, ci, sol[cell]), `soal ${i} sel ${cell}: solusi tidak cocok`);
  }
}

// Generator deterministik untuk seed yang sama.
const a = newGeoRiddle(mulberry32(999));
const b = newGeoRiddle(mulberry32(999));
assert.deepEqual(a, b, "seed sama harus menghasilkan soal sama");

// Acak ekstrem tetap menghasilkan soal sah (jatuh ke cadangan).
for (const rand of [() => 0, () => 0.999999]) {
  const r = newGeoRiddle(rand);
  assert.ok(isRiddleValid(r), "soal cadangan harus sah");
}

// Kriteria baris & kolom tidak boleh dari kelompok yang sama (soal lebih beragam).
for (let i = 0; i < 100; i++) {
  const r = newGeoRiddle(mulberry32(2000 + i));
  const rowGroups = new Set(r.rows.map((id) => CRITERIA_BY_ID.get(id)!.group));
  const colGroups = new Set(r.cols.map((id) => CRITERIA_BY_ID.get(id)!.group));
  assert.equal(rowGroups.size, 3, "3 baris harus dari kelompok berbeda");
  assert.equal(colGroups.size, 3, "3 kolom harus dari kelompok berbeda");
  for (const g of colGroups) assert.ok(!rowGroups.has(g), "kelompok baris & kolom harus terpisah");
}

// --- Simpan / pulihkan ---
const r = newGeoRiddle(mulberry32(7));
const sol = solveRiddle(r)!;
const saved = { rows: r.rows, cols: r.cols, filled: [...Array(CELLS).fill(null)] as (string | null)[], wrongs: 1 };
for (let i = 0; i < 4; i++) saved.filled[i] = sol[i];
const round = parseGeoSaved(JSON.stringify(saved));
assert.deepEqual(round, { rows: r.rows, cols: r.cols, filled: saved.filled, wrongs: 1 });

assert.equal(parseGeoSaved(null), null);
assert.equal(parseGeoSaved("bukan json"), null);
assert.equal(parseGeoSaved(JSON.stringify({ ...saved, rows: ["region-asia", "region-asia", "land"] })), null, "kriteria ganda ditolak");
assert.equal(parseGeoSaved(JSON.stringify({ ...saved, filled: new Array(8).fill(null) })), null, "9 sel wajib");
assert.equal(parseGeoSaved(JSON.stringify({ ...saved, wrongs: -1 })), null);
assert.equal(parseGeoSaved(JSON.stringify({ ...saved, wrongs: SPARE + 5 })), null);
const dobel = { ...saved, filled: saved.filled.map((c, i) => (i < 2 ? sol[0] : c)) };
assert.equal(parseGeoSaved(JSON.stringify(dobel)), null, "negara ganda ditolak");
const salah = { ...saved, filled: saved.filled.map((c, i) => (i === 0 ? sol[8] : c)) };
assert.equal(parseGeoSaved(JSON.stringify(salah)), null, "jawaban yang tidak cocok sel ditolak");
const riddleSaja: Riddle = { rows: r.rows, cols: r.cols };
assert.ok(isRiddleValid(riddleSaja));

console.log(`kriteria: ${CRITERIA.length}`);
console.log(`300 soal Geo Riddle sah (${totalMs}ms, jawaban tersedikit per sel: ${terbesar.sel})`);
console.log("semua tes Geo Riddle lulus");

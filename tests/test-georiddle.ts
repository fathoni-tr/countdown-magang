import assert from "node:assert/strict";
import { COUNTRIES } from "../lib/geo/countries";
import {
  CELLS,
  CRITERIA,
  CRITERIA_BY_ID,
  GEORIDDLE,
  MAX_MOVES,
  PER_CELL_MIN,
  SPARE,
  cellAnswers,
  isRiddle,
  isRiddleF,
  isRiddleValid,
  newGeoRiddle,
  riddleFromSeed,
  solveRiddle,
  validAnswer,
  type Move,
  type Riddle,
  type RiddleF,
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

// --- View soal ---
const r = newGeoRiddle(mulberry32(7));
const riddleSaja: Riddle = { rows: r.rows, cols: r.cols };
assert.ok(isRiddleValid(riddleSaja) && isRiddle(riddleSaja));
assert.equal(isRiddle(null), false);
assert.equal(isRiddle({ rows: ["region-asia", "region-asia", "land"], cols: r.cols }), false, "kriteria ganda ditolak");
assert.equal(isRiddle({ rows: r.rows, cols: ["x", "y", "z"] }), false);

// --- Ronde tersegel (server) = ronde offline (klien): GEORIDDLE.sealed.step ---
async function rounds() {
  const sp = GEORIDDLE.sealed!;
  assert.ok(sp.minStepMs >= 1000 && sp.maxMoves === MAX_MOVES && GEORIDDLE.dailyCap === 60 && GEORIDDLE.mode === "add");
  const seed = 99;
  const riddle = riddleFromSeed(seed);
  assert.deepEqual(await sp.view!(seed, ""), riddle, "view = soal dari seed");
  const sol = solveRiddle(riddle)!;
  const wrong = COUNTRIES.find((c) => !validAnswer(riddle, 0, 0, c.code) && !sol.includes(c.code))!.code;
  const step = async (moves: Move[], m: unknown) => (await sp.step(seed, "", moves, m))?.feedback as RiddleF | undefined;

  const w = (await step([], [0, wrong]))!;
  assert.ok(isRiddleF(w) && !w.ok && !w.done && w.solution === undefined);
  assert.equal(w.rowOk, CRITERIA_BY_ID.get(riddle.rows[0])!.codes.includes(wrong));
  const moves: Move[] = [[0, wrong]];
  for (let cell = 0; cell < CELLS; cell++) {
    if (cell > 0) {
      assert.equal(await step(moves, [0, sol[1]]), undefined, "sel terisi ditolak");
      assert.equal(await step(moves, [cell, sol[0]]), undefined, "negara terpakai ditolak");
    }
    const f = (await step(moves, [cell, sol[cell]]))!;
    assert.ok(f.ok && f.rowOk && f.colOk);
    assert.equal(f.done, cell === CELLS - 1);
    moves.push([cell, sol[cell]]);
  }
  assert.equal(await step(moves, [0, "ID"]), undefined, "setelah menang ditolak");
  for (const bad of [null, [0], [9, "ID"], [0.5, "ID"], ["0", "ID"], [0, "__proto__"], [0, "ID", 1]]) assert.equal(await step([], bad), undefined);
  const v = (data: unknown) => GEORIDDLE.verify(data, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.deepEqual(await v({ opt: "", moves }), { score: 1, best: 1 });

  // Kalah: SPARE + 1 salah -> contoh jawaban lengkap dibuka.
  const wrongs = COUNTRIES.filter((c) => !validAnswer(riddle, 0, 0, c.code)).map((c) => c.code);
  const lose: Move[] = wrongs.slice(0, SPARE).map((c): Move => [0, c]);
  const last = (await step(lose, [0, wrongs[SPARE]]))!;
  assert.ok(last.done && !last.won && last.solution?.length === CELLS);
  assert.deepEqual(await v({ opt: "", moves: [...lose, [0, wrongs[SPARE]]] }), { score: 0 });
  assert.equal(await v({ opt: "", moves: moves.slice(0, -1) }), null, "belum selesai");
  console.log(`kriteria: ${CRITERIA.length}`);
  console.log(`300 soal Geo Riddle sah (${totalMs}ms, jawaban tersedikit per sel: ${terbesar.sel})`);
  console.log("semua tes Geo Riddle lulus");
}
void rounds();

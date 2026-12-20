// Self-check game Warna Beda (sembilan kotak). Jalankan: npx tsx tests/test-kotakwarna.ts
// Tanpa framework. Gagal = throw.
import assert from "node:assert/strict";
import {
  CELLS,
  MAX_LEVEL,
  MIN_HUE_DELTA,
  MIN_LIGHT_DELTA,
  levelDelta,
  makeKotak,
} from "../lib/kotakwarna";

let n = 0;
function check(name: string, fn: () => void) {
  fn();
  n++;
  console.log("  ok  " + name);
}

console.log("Warna Beda");

check("papan selalu berisi sembilan kotak", () => {
  for (const level of [1, 2, 7, 20, 99]) {
    const k = makeKotak(123 ^ level, level);
    assert.equal(k.colors.length, CELLS);
    assert.equal(k.odd >= 0 && k.odd < CELLS, true);
  }
});

check("tepat satu kotak berbeda, delapan lainnya sama", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const k = makeKotak(seed * 7919, seed % MAX_LEVEL + 1);
    assert.equal(k.colors.filter((c) => c === k.base).length, CELLS - 1);
    assert.equal(k.colors.filter((c) => c === k.oddColor).length, 1);
    assert.equal(k.colors[k.odd], k.oddColor);
    assert.notEqual(k.oddColor, k.base);
  }
});

check("selisih warna menyusut tiap level", () => {
  let prevHue = Infinity;
  let prevLight = Infinity;
  for (let level = 1; level <= 40; level++) {
    const d = levelDelta(level);
    assert.ok(d.hue <= prevHue + 1e-9, `level ${level}: hue naik`);
    assert.ok(d.light <= prevLight + 1e-9, `level ${level}: lightness naik`);
    prevHue = d.hue;
    prevLight = d.light;
  }
  assert.ok(levelDelta(30).hue > MIN_HUE_DELTA, "selisih hue mentok terlalu cepat");
  assert.ok(levelDelta(30).light > MIN_LIGHT_DELTA, "selisih lightness mentok terlalu cepat");
});

check("level yang sangat tinggi tetap punya selisih minimum", () => {
  for (const level of [MAX_LEVEL, MAX_LEVEL + 100, 1e6]) {
    const d = levelDelta(level);
    assert.equal(d.hue, MIN_HUE_DELTA);
    assert.equal(d.light, MIN_LIGHT_DELTA);
  }
});

check("level 1 paling mudah, level tinggi mendekati sama", () => {
  assert.ok(levelDelta(1).hue > levelDelta(10).hue);
  assert.ok(levelDelta(10).hue > levelDelta(40).hue);
  assert.ok(levelDelta(1).light > levelDelta(40).light);
});

check("seed dan level yang sama menghasilkan papan yang sama", () => {
  assert.deepEqual(makeKotak(42, 9), makeKotak(42, 9));
  assert.notDeepEqual(makeKotak(42, 9), makeKotak(43, 9));
  assert.notDeepEqual(makeKotak(42, 9), makeKotak(42, 10));
});

check("warna berupa CSS hsl yang sah dan posisi berbeda-beda", () => {
  const seen = new Set<number>();
  for (let seed = 1; seed <= 40; seed++) {
    const k = makeKotak(seed * 104729, 3);
    for (const c of k.colors) assert.match(c, /^hsl\(\d+ \d+(\.\d+)?% \d+(\.\d+)?%\)$/);
    seen.add(k.odd);
  }
  assert.ok(seen.size > 4, `posisi kotak berbeda hanya ${seen.size} variasi`);
});

check("level dinormalkan ke rentang 1..MAX_LEVEL", () => {
  assert.equal(makeKotak(1, 0).level, 1);
  assert.equal(makeKotak(1, -5).level, 1);
  assert.equal(makeKotak(1, 3.4).level, 3);
  assert.equal(makeKotak(1, MAX_LEVEL + 500).level, MAX_LEVEL);
});

console.log(`\n${n} pemeriksaan lolos.`);

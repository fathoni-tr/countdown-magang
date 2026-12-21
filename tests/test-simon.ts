// Self-check Simon. Jalankan: npx tsx tests/test-simon.ts
import assert from "node:assert/strict";
import { BLUE, GREEN, PADS, RED, YELLOW, check, extend, keyToPad, playbackDuration, timing, type Pad } from "../lib/simon";

// Nada klasik, urut hijau/merah/kuning/biru, makin rendah.
assert.deepEqual(
  PADS.map((p) => p.freq),
  [329.63, 277.18, 220, 164.81],
);

// Urutan bertambah satu, isi lama tetap.
let seq: Pad[] = [];
const r = (() => {
  let i = 0;
  const vals = [0, 0.3, 0.6, 0.99, 0.999999];
  return () => vals[i++ % vals.length]!;
})();
for (let i = 0; i < 5; i++) {
  const next = extend(seq, r);
  assert.equal(next.length, seq.length + 1);
  assert.deepEqual(next.slice(0, seq.length), seq);
  seq = next;
}
assert.deepEqual(seq, [GREEN, RED, YELLOW, BLUE, BLUE]);
for (let i = 0; i < 200; i++) {
  const p = extend([])[0]!;
  assert.ok(p >= 0 && p <= 3);
}

// Pemeriksaan input.
assert.equal(check(seq, 0, GREEN), "ok");
assert.equal(check(seq, 0, RED), "wrong");
assert.equal(check(seq, 4, BLUE), "done");
assert.equal(check([YELLOW], 0, YELLOW), "done");

// Tempo makin cepat seiring panjang urutan.
assert.ok(timing(1).on > timing(6).on && timing(6).on > timing(14).on);
assert.ok(timing(40).on <= timing(14).on);
assert.equal(playbackDuration(3), 3 * (timing(3).on + timing(3).gap));

// Tombol.
assert.equal(keyToPad("q"), GREEN);
assert.equal(keyToPad("W"), RED);
assert.equal(keyToPad("3"), YELLOW);
assert.equal(keyToPad("ArrowDown"), BLUE);
assert.equal(keyToPad("ArrowLeft"), YELLOW);
assert.equal(keyToPad("x"), null);

console.log("test-simon OK");

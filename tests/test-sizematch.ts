import assert from "node:assert/strict";
import {
  ITEMS,
  MAX_PAIR,
  MAX_ROUND_POINTS,
  MAX_TOTAL,
  RANGE,
  ROUNDS,
  SIZEMATCH,
  bigCm,
  cmAt,
  errorPct,
  goodPair,
  isResult,
  isRounds,
  itemById,
  pathBox,
  ratioAt,
  roundScore,
  roundsFromSeed,
  type Result,
} from "../lib/sizematch";

// ---------- siluet & ukuran ----------
assert.ok(ITEMS.length >= 25, `jumlah benda ${ITEMS.length}`);
assert.equal(itemById.size, ITEMS.length, "id ganda");
assert.deepEqual(pathBox(["M0 0L10 0L10 5Z"]), { x: 0, y: 0, w: 10, h: 5 });
// Kotak batas mengikuti lengkungan, bukan titik kendali.
assert.equal(pathBox(["M0 0C0 10 10 10 10 0Z"]).h, 7.5);
for (const it of ITEMS) {
  for (const d of it.parts) assert.match(d, /^M[MLCQZ\d .-]+$/, `${it.id}: hanya perintah absolut M L C Q Z`);
  assert.ok(it.box.w > 0 && it.box.h > 0 && Number.isFinite(it.box.w + it.box.h), it.id);
  assert.ok(Math.abs((it.axis === "w" ? it.wcm : it.hcm) - it.cm) < 1e-9, it.id);
  assert.ok(Math.abs(it.wcm / it.hcm - it.box.w / it.box.h) < 1e-9, `${it.id}: skala seragam`);
  assert.ok(goodPairs(it.id) >= 2, `${it.id}: pasangan kurang`);
}
function goodPairs(id: string) {
  return ITEMS.filter((o) => goodPair(o, itemById.get(id)!)).length;
}

// Sisi yang tidak dipatok juga harus masuk akal (cm), dari rasio gambar.
const sane: Record<string, [number, number, number, number]> = {
  // id: [lebar min, lebar maks, tinggi min, tinggi maks]
  pisang: [18, 20, 7, 11], apel: [6, 9, 7, 9], telur: [4, 5, 5.5, 6], kaleng: [6, 7, 11, 12.5], botol: [6, 7.5, 20, 25],
  galon: [25, 30, 45, 52], mug: [10, 13, 9, 10], pensil: [17, 20, 0.6, 1], sendok: [3.5, 5, 18, 21], garpu: [2, 3, 19, 21],
  gunting: [7, 10, 18, 22], kunci: [5, 7, 2, 3], bohlam: [5.5, 6.5, 10, 12], atm: [8.5, 8.6, 5.3, 5.5], ponsel: [7, 8, 15, 17],
  tenis: [6.5, 6.9, 6.5, 6.9], sepakbola: [21, 23, 21, 23], basket: [23, 25, 23, 25], gitar: [36, 42, 100, 106],
  sepeda: [165, 185, 90, 110], motor: [180, 195, 100, 115], mobil: [430, 470, 140, 155], kursi: [40, 50, 80, 100],
  pintu: [80, 100, 200, 215], orang: [45, 65, 160, 180], kucing: [25, 40, 35, 45], anjing: [75, 100, 65, 80],
  kuda: [200, 250, 190, 230], gajah: [380, 480, 300, 350], jerapah: [200, 280, 450, 550], penguin: [45, 60, 100, 120],
  ayam: [40, 55, 40, 60], kelinci: [27, 40, 30, 40], payung: [90, 110, 75, 95],
  koin: [2.7, 2.75, 2.7, 2.75], dadu: [1.5, 1.7, 1.5, 1.7], klip: [0.7, 1.2, 3.2, 3.4], baterai: [1.3, 1.6, 4.9, 5.2], kok: [6, 7, 8, 9],
  cabai: [12, 14, 2, 4], ketupat: [9, 11, 12, 16], sikatgigi: [18, 20, 2, 3], teko: [24, 32, 20, 24], nanas: [13, 18, 27, 33],
  durian: [17, 22, 23, 27], sandal: [9, 11, 25, 27], sepatu: [27, 31, 10, 15], tabunggas: [24, 28, 28, 32], wajan: [38, 42, 10, 16],
  caping: [43, 47, 15, 25], angklung: [35, 48, 45, 55], kendang: [60, 70, 35, 46], raket: [19, 23, 66, 69], kipas: [45, 60, 120, 140],
  kulkas: [60, 75, 160, 180], komodo: [250, 270, 50, 75], becak: [220, 260, 135, 170], bajaj: [255, 275, 155, 180],
  gerobak: [140, 160, 110, 135], bus: [1150, 1250, 300, 390], paus: [2400, 2600, 400, 600], pesawat: [3850, 4050, 1150, 1300],
  kelapa: [700, 1000, 1450, 1550], tugujogja: [500, 800, 1450, 1550], jamgadang: [800, 1300, 2550, 2650],
  prambanan: [2800, 3500, 4600, 4800], borobudur: [12100, 12500, 3200, 3800], monas: [4500, 8000, 13100, 13300],
};
for (const it of ITEMS) {
  const b = sane[it.id];
  assert.ok(b, `${it.id}: tambahkan rentang ukuran di tes`);
  assert.ok(it.wcm >= b[0] && it.wcm <= b[1] && it.hcm >= b[2] && it.hcm <= b[3], `${it.id}: ${it.wcm.toFixed(1)} x ${it.hcm.toFixed(1)} cm`);
}

// ---------- ronde ----------
const starts: number[] = [];
for (let seed = 0; seed < 500; seed++) {
  const rounds = roundsFromSeed(seed);
  assert.ok(isRounds(rounds));
  assert.equal(new Set(rounds.map((r) => r.target)).size, ROUNDS, "benda tebakan berulang");
  for (const r of rounds) {
    assert.ok(goodPair(itemById.get(r.ref)!, itemById.get(r.target)!), `${r.ref}/${r.target}`);
    assert.ok(r.start >= 1 / MAX_PAIR - 0.001 && r.start <= MAX_PAIR, `start ${r.start}`);
    starts.push(Math.log(r.start));
  }
}
assert.deepEqual(roundsFromSeed("abc123"), roundsFromSeed("abc123"));
assert.notDeepEqual(roundsFromSeed(1), roundsFromSeed(2));
const mean = starts.reduce((a, b) => a + b, 0) / starts.length;
assert.ok(Math.abs(mean) < 0.1, `ukuran awal miring: ${mean}`);

// ---------- nilai ----------
assert.equal(roundScore(10, 10), MAX_ROUND_POINTS);
assert.equal(roundScore(10.19, 10), MAX_ROUND_POINTS);
assert.equal(roundScore(20, 10), 0);
assert.equal(roundScore(5, 10), 0);
assert.equal(roundScore(100, 10), 0);
assert.ok(roundScore(11, 10) > 850 && roundScore(11, 10) < 900);
assert.ok(roundScore(11, 10) > roundScore(13, 10));
assert.equal(Math.round(errorPct(12.5, 10)), 25);
assert.equal(Math.round(errorPct(8, 10)), -20);
{
  const a = itemById.get("pisang")!;
  const b = itemById.get("pintu")!;
  const ratio = bigCm(b) / bigCm(a);
  assert.ok(Math.abs(cmAt(a, b, ratio) - b.cm) < 1e-9);
  assert.ok(Math.abs(ratioAt(a, b, b.cm) - ratio) < 1e-9);
}

// ---------- ronde tersegel / verifier ----------
async function sealed() {
  const sp = SIZEMATCH.sealed!;
  assert.ok(SIZEMATCH.mode === "max" && sp.maxMoves === ROUNDS && sp.minStepMs >= 1000);
  const seed = "0123456789abcdef";
  const rounds = (await sp.view!(seed, "")) as ReturnType<typeof roundsFromSeed>;
  assert.deepEqual(rounds, roundsFromSeed(seed));
  const perfect = rounds.map((r) => itemById.get(r.target)!.cm);
  const first = (await sp.step(seed, "", [], perfect[0]))!;
  assert.ok(isResult(first.feedback));
  assert.equal((first.feedback as Result).points, MAX_ROUND_POINTS);
  assert.ok(!first.done);
  assert.ok((await sp.step(seed, "", perfect.slice(0, -1), perfect.at(-1)))!.done);
  assert.equal(await sp.step(seed, "", perfect, 5), null, "lebih dari 12 ronde");
  const r0 = rounds[0]!;
  const over = cmAt(itemById.get(r0.ref)!, itemById.get(r0.target)!, RANGE * 1.1);
  for (const bad of [0, -1, NaN, Infinity, "8", null, [8], over]) assert.equal(await sp.step(seed, "", [], bad), null, String(bad));
  // Ujung penggeser (setelah dibulatkan klien) tetap diterima.
  for (const r of rounds) {
    const a = itemById.get(r.ref)!;
    const b = itemById.get(r.target)!;
    for (const ratio of [1 / RANGE, RANGE]) {
      const g = Number(cmAt(a, b, ratio).toPrecision(4));
      assert.ok(await sp.step(seed, "", new Array(rounds.indexOf(r)).fill(1), g), `${r.target} ${ratio}`);
    }
  }
  const ctx = { seed: seed as unknown as number, issuedAt: 0, now: 1e6, ageMs: 1e6 };
  assert.deepEqual(await SIZEMATCH.verify({ opt: "", moves: perfect }, ctx), { score: MAX_TOTAL });
  assert.equal(await SIZEMATCH.verify({ opt: "", moves: perfect.slice(1) }, ctx), null);
  assert.equal(await SIZEMATCH.verify({ opt: "", moves: perfect.map(() => "x") }, ctx), null);
  assert.equal(await SIZEMATCH.verify(null, ctx), null);
}

void sealed().then(() => console.log(`sizematch: semua tes lolos (${ITEMS.length} benda)`));

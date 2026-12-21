// Self-check Tes Buta Warna. Jalankan: npx tsx tests/test-ishihara.ts
// Tanpa framework. Gagal = throw.
import assert from "node:assert/strict";
import {
  NONE,
  PLATE_R,
  PLATE_SIZE,
  TEST_KINDS,
  assess,
  decodeDots,
  encodeDots,
  hexToLin,
  inGamut,
  lmsToRgb,
  makePlate,
  makeTest,
  packCircles,
  plateCode,
  rgbToLms,
  sealedAnswer,
  simulate,
  type Plate,
  type PlateKind,
} from "../lib/ishihara";

let n = 0;
function check(name: string, fn: () => void) {
  fn();
  n++;
  console.log("  ok  " + name);
}

console.log("Tes Buta Warna");

check("LMS bolak-balik tetap warna yang sama", () => {
  const c = hexToLin("#a89c70");
  const back = lmsToRgb(rgbToLms(c));
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - c[i]) < 1e-9);
});

check("lingkaran dikemas rapat tanpa tumpang tindih, semua di dalam pelat", () => {
  for (const [seed, text] of [[1, "5"], [2, "8"], [3, "1"], [4, "74"]] as const) {
    const cs = packCircles(seed, text);
    assert.ok(cs.length > 600, `terlalu sedikit: ${cs.length}`);
    const c = PLATE_SIZE / 2;
    let area = 0;
    let padded = 0;
    for (let i = 0; i < cs.length; i++) {
      const a = cs[i];
      area += Math.PI * a.r * a.r;
      padded += Math.PI * (a.r + 0.45) ** 2; // termasuk celah antar titik
      assert.ok(Math.hypot(a.x - c, a.y - c) + a.r <= PLATE_R + 0.02, "keluar pelat");
      assert.ok(a.r >= 2 && a.r < 8, `jari-jari janggal ${a.r}`);
      for (let j = i + 1; j < cs.length; j++) {
        const b = cs[j];
        // Pembulatan 2 desimal di koordinat & jari-jari -> toleransi kecil.
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r + 0.85, "lingkaran bertumpuk");
      }
    }
    const disk = Math.PI * PLATE_R * PLATE_R;
    assert.ok(area / disk > 0.5, `pelat kurang padat: ${(area / disk).toFixed(2)}`);
    assert.ok(padded / disk > 0.62, `celah terlalu banyak: ${(padded / disk).toFixed(2)}`);
    const radii = new Set(cs.map((a) => Math.round(a.r)));
    assert.ok(radii.size >= 5, "ukuran titik kurang beragam");
  }
});

check("pelat deterministik per seed", () => {
  assert.deepEqual(makePlate(9, "3", "protan"), makePlate(9, "3", "protan"));
  assert.notDeepEqual(makePlate(9, "3", "protan").dots.slice(0, 20), makePlate(10, "3", "protan").dots.slice(0, 20));
});

check("semua warna titik ada di dalam gamut sRGB tanpa terpotong", () => {
  const kinds: PlateKind[] = ["demo", "tritan", "protan", "deutan", "hidden-protan", "hidden-deutan"];
  for (const k of kinds)
    for (let s = 0; s < 4; s++)
      for (const d of makePlate(100 + s, "6", k).dots) {
        const c = hexToLin(d.color);
        assert.ok(inGamut(c) && c.every((v) => v > 0.001 && v < 0.999), `${k}: ${d.color} di tepi gamut`);
      }
});

/**
 * Seberapa terpisah angka dari latar: jarak rata-rata kelompok dibagi sebaran
 * total semua titik (kanal kecerahan + merah-hijau + biru-kuning).
 */
function separation(p: Plate, view: (v: [number, number, number]) => [number, number, number]): number {
  const opp = (v: [number, number, number]) => {
    const [r, g, b] = view(v);
    return [3 * (0.2126 * r + 0.7152 * g + 0.0722 * b), r - g, (r + g) / 2 - b];
  };
  const pts = p.dots.map((d) => ({ v: opp(hexToLin(d.color)), f: d.figure }));
  const mean = (xs: number[][]) => [0, 1, 2].map((j) => xs.reduce((s, v) => s + v[j], 0) / xs.length);
  const A = pts.filter((q) => q.f).map((q) => q.v);
  const B = pts.filter((q) => !q.f).map((q) => q.v);
  const all = mean([...A, ...B]);
  const spread = Math.sqrt(
    [...A, ...B].reduce((s, v) => s + v.reduce((t, x, j) => t + (x - all[j]) ** 2, 0), 0) / (A.length + B.length),
  );
  const [ma, mb] = [mean(A), mean(B)];
  return Math.hypot(ma[0] - mb[0], ma[1] - mb[1], ma[2] - mb[2]) / spread;
}

const normal = (v: [number, number, number]) => v;
const protan = (v: [number, number, number]) => simulate(v, "protan");
const deutan = (v: [number, number, number]) => simulate(v, "deutan");

check("pelat protan/deutan: jelas bagi mata normal, hilang bagi dikromat yang sesuai", () => {
  for (let s = 0; s < 5; s++) {
    const p = makePlate(500 + s, "5", "protan");
    assert.ok(separation(p, normal) > 1.8, `protan normal ${separation(p, normal)}`);
    assert.ok(separation(p, protan) < 0.3, `protan tetap terlihat: ${separation(p, protan)}`);
    const d = makePlate(600 + s, "5", "deutan");
    assert.ok(separation(d, normal) > 1.8, `deutan normal ${separation(d, normal)}`);
    assert.ok(separation(d, deutan) < 0.3, `deutan tetap terlihat: ${separation(d, deutan)}`);
    // Lebih mudah bagi tipe lainnya -- dasar membedakan protan vs deutan.
    assert.ok(separation(p, deutan) > separation(p, protan) * 4);
    assert.ok(separation(d, protan) > separation(d, deutan) * 4);
  }
});

check("pelat kontrol terbaca semua orang", () => {
  for (const k of ["demo", "tritan"] as const) {
    const p = makePlate(77, "4", k);
    for (const view of [normal, protan, deutan]) assert.ok(separation(p, view) > 1.5, `${k} ${separation(p, view)}`);
  }
});

check("pelat tersembunyi: tertutup derau bagi mata normal, muncul bagi dikromat", () => {
  const hp = makePlate(81, "7", "hidden-protan");
  const hd = makePlate(82, "8", "hidden-deutan");
  assert.equal(hp.answer, NONE);
  assert.ok(separation(hp, normal) < 1, `normal ${separation(hp, normal)}`);
  assert.ok(separation(hp, protan) > separation(hp, normal) * 2.5);
  assert.ok(separation(hd, normal) < 1, `normal ${separation(hd, normal)}`);
  assert.ok(separation(hd, deutan) > separation(hd, normal) * 2.5);
});

check("satu tes: 12 pelat, demo pertama, angka 1–9 tidak berurutan sama", () => {
  for (const seed of [1, 2, 3, 99, 2026]) {
    const t = makeTest(seed);
    assert.equal(t.length, TEST_KINDS.length);
    assert.equal(t[0].kind, "demo");
    assert.deepEqual([...t.map((p) => p.kind)].sort(), [...TEST_KINDS].sort());
    for (let i = 0; i < t.length; i++) {
      assert.match(t[i].digit, /^[1-9]$/);
      if (i) assert.notEqual(t[i].digit, t[i - 1].digit);
    }
  }
});

check("tafsiran: semua benar = normal", () => {
  const t = makeTest(5);
  const ok = t.map((p) => (p.kind.startsWith("hidden") ? NONE : p.digit));
  const v = assess(t, ok);
  assert.equal(v.correct, 12);
  assert.equal(v.level, "normal");
  assert.equal(v.type, null);
  assert.equal(v.shaky, false);
});

check("tafsiran: gagal di pelat protan + melihat pelat tersembunyi protan = protan", () => {
  const t = makeTest(6);
  const ans = t.map((p) =>
    p.kind === "protan" ? NONE : p.kind === "hidden-protan" ? p.digit : p.kind.startsWith("hidden") ? NONE : p.digit,
  );
  const v = assess(t, ans);
  assert.equal(v.level, "kuat");
  assert.equal(v.type, "protan");
});

check("tafsiran: gagal di pelat deutan = deutan, kontrol salah = kurang yakin", () => {
  const t = makeTest(7);
  const ans = t.map((p) => (p.kind === "deutan" || p.kind === "tritan" ? NONE : p.kind.startsWith("hidden") ? NONE : p.digit));
  const v = assess(t, ans);
  assert.equal(v.type, "deutan");
  assert.equal(v.shaky, true);
});

check("ronde tersegel: titik pelat dikodekan ringkas & utuh, tanpa angka", () => {
  let biggest = 0;
  for (const seed of [1, 2, 3]) {
    const t = makeTest(seed);
    for (let i = 0; i < t.length; i += 5) {
      const p = makePlate(t[i].seed, t[i].digit, t[i].kind);
      const code = plateCode(seed, i);
      biggest = Math.max(biggest, code.length);
      const back = decodeDots(code);
      assert.equal(back.length, p.dots.length);
      back.forEach((d, k) => {
        const o = p.dots[k];
        assert.ok(Math.abs(d.x - o.x) < 0.006 && Math.abs(d.y - o.y) < 0.006 && Math.abs(d.r - o.r) < 0.006);
        assert.equal(d.color, o.color);
        assert.ok(!("figure" in d), "tanda titik angka tidak ikut");
      });
    }
  }
  assert.ok(biggest < 20_000, `pelat ${biggest} karakter`);
  assert.deepEqual(decodeDots(encodeDots([])), []);
  assert.deepEqual(decodeDots("!!!!"), []);
  assert.deepEqual(decodeDots(5), []);
});

check("ronde tersegel: jawaban dinilai berurutan, hasil hanya di akhir", () => {
  const t = makeTest(9);
  const moves: string[] = [];
  for (let i = 0; i < t.length; i++) {
    const r = sealedAnswer(9, moves, NONE)!;
    moves.push(NONE);
    assert.equal(r.done, i === t.length - 1);
    if (r.done) assert.deepEqual(r.feedback.r, t.map((p) => [p.kind, p.digit]));
    else assert.equal(r.feedback.p, plateCode(9, i + 1));
  }
  assert.equal(sealedAnswer(9, moves, "1"), null, "jawaban ke-13");
  assert.equal(sealedAnswer(9, [], "10"), null);
  assert.equal(sealedAnswer(9, [], null), null);
});

console.log(`\n${n} pemeriksaan lolos.`);

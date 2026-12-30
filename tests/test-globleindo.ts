import assert from "node:assert/strict";
import { PROVINCES, findProvince, loadProvinces, searchProvinces } from "../lib/geo/provinces";
import { REGENCIES, findRegency, loadRegencies, regencyByCode, regencySearch, searchRegencies } from "../lib/geo/regencies";
import { regionKm } from "../lib/geo/regions";
import { GIVE_UP } from "../lib/globle";
import { GLOBLE_INDO, GLOBLE_KAB, INDO_MAX_KM, globleIndoAnswer, globleKabAnswer } from "../lib/globleindo";
import type { GuessFeedback } from "../lib/runs/guess";

async function main() {
  const map = await loadProvinces();
  const codes = PROVINCES.map((p) => p.code);
  assert.equal(codes.length, 38);
  assert.deepEqual([...map.shapes.keys()].sort(), [...codes].sort(), "tiap provinsi punya bentuk di peta");

  const km = (a: string, b: string) => {
    const [x, y] = [findProvince(a)!, findProvince(b)!];
    assert.ok(x && y, `${a} / ${b}`);
    return regionKm(map, x.code, y.code);
  };
  // Berbatasan darat = 0, termasuk provinsi baru di Tanah Papua.
  for (const [a, b] of [["Jateng", "DIY"], ["Jakarta", "Banten"], ["Papua", "Papua Pegunungan"], ["Papua Barat", "Papua Barat Daya"], ["Papua Tengah", "Papua Barat"], ["Papua Selatan", "Papua Tengah"], ["Kaltim", "Kaltara"], ["Aceh", "Sumut"]])
    assert.equal(km(a, b), 0, `${a}-${b}`);
  // Terpisah selat: dekat tapi bukan "Berbatasan".
  for (const [a, b, max] of [["Jatim", "Bali", 15], ["Bali", "NTB", 60], ["Lampung", "Banten", 50], ["Sumsel", "Babel", 40]] as const) {
    const d = km(a, b);
    assert.ok(d >= 1 && d <= max, `${a}-${b} ${d}`);
  }
  let far = 0;
  for (const a of codes) for (const b of codes) {
    const d = regionKm(map, a, b);
    assert.equal(d, regionKm(map, b, a), "simetris");
    far = Math.max(far, d);
  }
  assert.ok(far > 4000 && far <= INDO_MAX_KM, `terjauh ${far}`);

  // Nama persis menang atas nama yang lebih panjang; singkatan dikenal.
  for (const n of ["Papua", "Riau", "Maluku", "Papua Barat"]) assert.equal(searchProvinces(n)[0].name, n);
  assert.equal(findProvince("ntt")!.name, "Nusa Tenggara Timur");
  assert.equal(findProvince("jogja")!.name, "DI Yogyakarta");
  assert.equal(findProvince("Malaysia"), null);
  assert.ok(searchProvinces("papua", 6, new Set(["91"])).every((p) => p.code !== "91"));

  // Semua provinsi bisa jadi soal.
  assert.equal(new Set(Array.from({ length: 2000 }, (_, i) => globleIndoAnswer(i))).size, 38);

  const sp = GLOBLE_INDO.sealed!;
  const seed = 2024;
  const ans = globleIndoAnswer(seed);
  const wrong = codes.filter((c) => c !== ans);
  const step = async (moves: string[], m: unknown) => (await sp.step(seed, "", moves, m))?.feedback as GuessFeedback<number | null> | undefined;
  assert.deepEqual(await step([], wrong[0]), { f: regionKm(map, wrong[0], ans), won: false, done: false });
  assert.equal(await step([wrong[0]], wrong[0]), undefined, "tebakan ulang ditolak");
  assert.equal(await step([], "ID"), undefined, "kode negara ditolak");
  assert.deepEqual(await step(wrong, ans), { f: 0, won: true, done: true, answer: ans });
  assert.deepEqual(await step([wrong[0]], GIVE_UP), { f: null, won: false, done: true, answer: ans });
  const v = (moves: string[]) => GLOBLE_INDO.verify({ opt: "", moves }, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.deepEqual(await v([...wrong, ans]), { score: 1, best: 38 });
  assert.equal(await v([wrong[0], GIVE_UP]), null, "menyerah tidak dihitung");
  await regencies();
  console.log(`semua tes Globle Indonesia lulus (terjauh ${far} km)`);
}

async function regencies() {
  const map = await loadRegencies();
  const codes = REGENCIES.map((r) => r.code);
  assert.equal(new Set(codes).size, 514);
  assert.deepEqual([...map.shapes.keys()].sort(), [...codes].sort(), "tiap kabupaten/kota punya bentuk di peta");
  const perProv = new Set(codes.map((c) => c.slice(0, 2)));
  assert.equal(perProv.size, 38);

  const km = (a: string, b: string) => regionKm(map, findRegency(a)!.code, findRegency(b)!.code);
  // Kota di dalam kabupaten, lintas provinsi, dan sesama kota.
  for (const [a, b] of [["Kab. Bogor", "Kota Bogor"], ["Kab. Magelang", "Kota Magelang"], ["Sleman", "Klaten"], ["Depok", "Jaksel"], ["Kota Jayapura", "Keerom"]])
    assert.equal(km(a, b), 0, `${a}-${b}`);
  const strait = km("Banyuwangi", "Jembrana");
  assert.ok(strait >= 1 && strait <= 12, `Banyuwangi-Jembrana ${strait}`);
  const end = km("Sabang", "Merauke");
  assert.ok(end > 4000 && end < 5200, `Sabang-Merauke ${end}`);

  // Nama kembar: tanpa "Kab."/"Kota" keduanya disarankan, dan yang sudah ditebak dilewati.
  assert.deepEqual(searchRegencies("bogor").map((r) => r.name).sort(), ["Kab. Bogor", "Kota Bogor"]);
  assert.equal(findRegency("bogor", new Set(["32.01"]))!.name, "Kota Bogor");
  assert.equal(findRegency("Kabupaten Bandung")!.name, "Kab. Bandung");
  assert.equal(findRegency("solo")!.name, "Kota Surakarta");
  assert.equal(findRegency("Kota Jakarta Selatan")!.name, "Jakarta Selatan");
  assert.equal(regencyByCode.get("95.01")!.sub, "Papua Pegunungan");

  const sp = GLOBLE_KAB.sealed!;
  const ans = globleKabAnswer(7);
  const wrong = codes.filter((c) => c !== ans);
  const a = (await sp.step(7, "", [], wrong[0]))!.feedback as GuessFeedback<number>;
  assert.deepEqual(a, { f: regionKm(map, wrong[0], ans), won: false, done: false });
  assert.equal(await sp.step(7, "", [], "32"), null, "kode provinsi ditolak");
  assert.deepEqual(await GLOBLE_KAB.verify({ opt: "", moves: [...wrong, ans] }, { seed: 7, issuedAt: 0, now: 1, ageMs: 1 }), { score: 1, best: 514 });

  // Ronde kabupaten dibatasi satu provinsi: pilihan ronde wajib kode provinsi, jawaban & tebakan hanya di dalamnya.
  assert.equal(sp.opt!("34"), "34");
  for (const bad of ["", "3", "34.01", "99"]) assert.equal(sp.opt!(bad), null, `pilihan "${bad}" ditolak`);
  for (const p of PROVINCES) {
    const all = codes.filter((c) => c.startsWith(p.code));
    const got = new Set(Array.from({ length: 600 }, (_, i) => globleKabAnswer(i, p.code)));
    assert.deepEqual([...got].sort(), all, `${p.name}: semua kabupaten/kota bisa jadi soal`);
  }
  const diy = codes.filter((c) => c.startsWith("34"));
  const key = globleKabAnswer(7, "34");
  const rest = diy.filter((c) => c !== key);
  assert.equal(await sp.step(7, "34", [], "33.72"), null, "kabupaten provinsi lain ditolak");
  assert.deepEqual((await sp.step(7, "34", [], GIVE_UP))!.feedback, { f: null, won: false, done: true, answer: key });
  assert.deepEqual(await GLOBLE_KAB.verify({ opt: "34", moves: [...rest, key] }, { seed: 7, issuedAt: 0, now: 1, ageMs: 1 }), { score: 1, best: diy.length });
  const jogja = regencySearch("34");
  assert.equal(jogja.find("solo"), null);
  assert.equal(jogja.find("jogja")!.name, "Kota Yogyakarta");
  assert.ok(jogja.search("ku").every((r) => r.code.startsWith("34")));
}
void main();

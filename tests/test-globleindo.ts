import assert from "node:assert/strict";
import { PROVINCES, findProvince, loadProvinces, provinceKm, searchProvinces } from "../lib/geo/provinces";
import { GIVE_UP } from "../lib/globle";
import { GLOBLE_INDO, INDO_MAX_KM, globleIndoAnswer } from "../lib/globleindo";
import type { GuessFeedback } from "../lib/runs/guess";

async function main() {
  const map = await loadProvinces();
  const codes = PROVINCES.map((p) => p.code);
  assert.equal(codes.length, 38);
  assert.deepEqual([...map.shapes.keys()].sort(), [...codes].sort(), "tiap provinsi punya bentuk di peta");

  const km = (a: string, b: string) => {
    const [x, y] = [findProvince(a)!, findProvince(b)!];
    assert.ok(x && y, `${a} / ${b}`);
    return provinceKm(map, x.code, y.code);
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
    const d = provinceKm(map, a, b);
    assert.equal(d, provinceKm(map, b, a), "simetris");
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
  assert.deepEqual(await step([], wrong[0]), { f: provinceKm(map, wrong[0], ans), won: false, done: false });
  assert.equal(await step([wrong[0]], wrong[0]), undefined, "tebakan ulang ditolak");
  assert.equal(await step([], "ID"), undefined, "kode negara ditolak");
  assert.deepEqual(await step(wrong, ans), { f: 0, won: true, done: true, answer: ans });
  assert.deepEqual(await step([wrong[0]], GIVE_UP), { f: null, won: false, done: true, answer: ans });
  const v = (moves: string[]) => GLOBLE_INDO.verify({ opt: "", moves }, { seed, issuedAt: 0, now: 1, ageMs: 1 });
  assert.deepEqual(await v([...wrong, ans]), { score: 1, best: 38 });
  assert.equal(await v([wrong[0], GIVE_UP]), null, "menyerah tidak dihitung");
  console.log(`semua tes Globle Indonesia lulus (terjauh ${far} km)`);
}
void main();

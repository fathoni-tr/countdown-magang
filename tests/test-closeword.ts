// Cek CloseWord. Jalankan: npx tsx tests/test-closeword.ts
import assert from "node:assert/strict";
import { classify, hintWord, loadData, rankOf } from "../lib/closeword";

// Logika dengan data palsu
const list = ["kucing", "anjing", "hewan"];
assert.equal(rankOf(list, "kuda", "kuda"), 1);
assert.equal(rankOf(list, "kucing", "kuda"), 2);
assert.equal(rankOf(list, "hewan", "kuda"), 4);
assert.equal(rankOf(list, "meja", "kuda"), null);
assert.deepEqual(hintWord(list, 4, new Set()), { word: "kucing", rank: 2 });
assert.deepEqual(hintWord(list, 4, new Set(["kucing"])), { word: "anjing", rank: 3 });
assert.equal(hintWord(list, 4, new Set(list)), null);
// Petunjuk tidak membocorkan rahasia lewat kata turunan.
assert.deepEqual(hintWord(["makanan", "nasi"], 3, new Set(), "makan"), { word: "nasi", rank: 3 });

async function main() {
  const data = await loadData();
  const bad: string[] = [];
  const secrets = Object.keys(data.lists);
  for (const w of data.vocab) if (!/^[a-z]{3,12}$/.test(w)) bad.push(`vocab: '${w}'`);
  for (const [s, l] of Object.entries(data.lists)) {
    if (!data.vocab.has(s)) bad.push(`${s}: rahasia tidak ada di vocab`);
    if (l.length !== 1000) bad.push(`${s}: ${l.length} kata, harus 1000`);
    if (l.some((w) => w === undefined)) bad.push(`${s}: index di luar vocab`);
    if (new Set(l).size !== l.length) bad.push(`${s}: duplikat`);
    if (l.includes(s)) bad.push(`${s}: memuat dirinya sendiri`);
  }
  if (bad.length) console.log(bad.slice(0, 20).join("\n"));
  assert.equal(bad.length, 0, `${bad.length} masalah data`);
  assert.ok(secrets.length >= 150, `cuma ${secrets.length} rahasia`);

  // Kewarasan peringkat
  const r = (s: string, w: string) => {
    const v = classify(data, s, w);
    return v.kind === "unknown" ? Infinity : v.rank;
  };
  assert.ok(Math.min(r("nasi", "padi"), r("nasi", "makan")) <= 50, "nasi: padi/makan harus 50 teratas");
  assert.ok(r("nasi", "sekolah") > r("nasi", "makan"), "nasi: sekolah harus lebih jauh dari makan");
  assert.ok(r("kucing", "anjing") <= 20, "kucing: anjing harus 20 teratas");
  assert.equal(classify(data, "nasi", "nasi").kind, "rank");
  assert.equal(classify(data, "nasi", "cooker").kind, "unknown");
  assert.equal(classify(data, "nasi", "the").kind, "unknown");
  assert.equal(classify(data, "nasi", "xqzv").kind, "unknown");
  const far = classify(data, "kucing", "obligasi");
  assert.ok(far.kind === "far" || (far.kind === "rank" && far.rank > 100), "kucing: obligasi harus jauh");

  console.log(`ok (${secrets.length} rahasia, ${data.vocab.size} kata)`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

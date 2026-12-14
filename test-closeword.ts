// Cek CloseWord. Jalankan: npx tsx test-closeword.ts
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { hintWord, rankOf } from "./lib/closeword";

// Logika dengan data palsu
const list = ["kucing", "anjing", "hewan"];
assert.equal(rankOf(list, "kuda", "kuda"), 1);
assert.equal(rankOf(list, "kucing", "kuda"), 2);
assert.equal(rankOf(list, "hewan", "kuda"), 4);
assert.equal(rankOf(list, "meja", "kuda"), null);
assert.deepEqual(hintWord(list, 4, new Set()), { word: "kucing", rank: 2 });
assert.deepEqual(hintWord(list, 4, new Set(["kucing"])), { word: "anjing", rank: 3 });
assert.equal(hintWord(list, 4, new Set(list)), null);

// Validasi data (jika file sudah ada)
const parts = ["part1", "part2", "part3"];
const bad: string[] = [];
let total = 0;
async function main() {
for (const p of parts) {
  if (!existsSync(`./lib/closeword-data/${p}.ts`)) {
    console.log(`skip ${p}: belum ada`);
    continue;
  }
  const { DATA } = (await import(`./lib/closeword-data/${p}`)) as { DATA: Record<string, string[]> };
  for (const [s, l] of Object.entries(DATA)) {
    total++;
    if (!/^[a-z]+$/.test(s)) bad.push(`${p}:${s} bukan huruf kecil`);
    if (l.length < 100) bad.push(`${p}:${s} cuma ${l.length} kata`);
    if (new Set(l).size !== l.length) bad.push(`${p}:${s} duplikat`);
    if (l.some((w) => !/^[a-z]+$/.test(w))) bad.push(`${p}:${s} kata non-huruf-kecil: ${l.filter((w) => !/^[a-z]+$/.test(w)).slice(0, 3)}`);
    if (l.includes(s)) bad.push(`${p}:${s} memuat dirinya sendiri`);
  }
}
if (bad.length) console.log(bad.join("\n"));
assert.equal(bad.length, 0, `${bad.length} masalah data`);
console.log(`ok (${total} rahasia)`);
}
main();


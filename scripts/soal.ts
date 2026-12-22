// Periksa bank soal di branch `soal` lalu segarkan salinan cadangannya di lib/runs/data.
// Jalankan: npm run soal
import { writeFileSync } from "node:fs";
import { PARSERS, fetchBank, type BankId } from "../lib/runs/bank";

async function main() {
  for (const id of Object.keys(PARSERS) as BankId[]) {
    try {
      const { raw, data } = await fetchBank(id);
      writeFileSync(new URL(`../lib/runs/data/${id}.json`, import.meta.url), raw);
      console.log(`ok     ${id}: ${data.length} soal`);
    } catch (e) {
      console.error(`GAGAL  ${id}: ${e instanceof Error ? e.message : String(e)}`);
      process.exitCode = 1;
    }
  }
}
void main();

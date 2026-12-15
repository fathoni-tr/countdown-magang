// Simulasi pemain Krillion: cek jawaban ketikan mana yang TIDAK dikenal (akan jadi "baru", 0 poin).
// Pakai: npx tsx scripts/krillion-sim.ts <berkas.json>
// Berkas: { "<prompt-id>": ["ketikan 1", "ketikan 2", ...] }   (ketikan mentah, persis seperti diketik pemain)
// Keluaran: per prompt jumlah dikenal / tidak dikenal + daftar yang tidak dikenal. Dikenal = setelah
// normalize() + canonical() (alias + pencocokan longgar) hasilnya ada di seeds prompt itu.
import { readFileSync } from "node:fs";
import { canonical, normalize, PROMPT_BY_ID, validKey } from "../lib/krillion";

const file = process.argv[2];
if (!file) {
  console.error("pakai: npx tsx scripts/krillion-sim.ts <berkas.json>");
  process.exit(2);
}
const data = JSON.parse(readFileSync(file, "utf8")) as Record<string, string[]>;
let known = 0;
let unknown = 0;
for (const [id, list] of Object.entries(data)) {
  const p = PROMPT_BY_ID[id];
  if (!p) {
    console.log(`!! prompt tidak dikenal: ${id}`);
    continue;
  }
  const miss: string[] = [];
  let ok = 0;
  for (const raw of new Set(list)) {
    const key = canonical(id, normalize(raw));
    if (validKey(key) && key in p.seeds) ok++;
    else miss.push(raw);
  }
  known += ok;
  unknown += miss.length;
  const pct = Math.round((100 * ok) / Math.max(1, ok + miss.length));
  console.log(`${id}: dikenal ${ok}/${ok + miss.length} (${pct}%)${miss.length ? "\n   baru: " + miss.join(" | ") : ""}`);
}
console.log(`TOTAL dikenal ${known}/${known + unknown} (${Math.round((100 * known) / Math.max(1, known + unknown))}%)`);

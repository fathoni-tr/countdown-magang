// Jaga agar CSP (next.config.ts) selalu mengizinkan domain gambar yang benar-
// benar dipakai game. Dulu img-src hanya 'self' sehingga bendera Flagle dan
// foto GeoGuesser diblokir browser tanpa pesan yang jelas di layar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUNDLED } from "../lib/runs/bank";
import { flagUrl } from "../lib/geo/guess";

const cfg = readFileSync("next.config.ts", "utf8");
const line = cfg.split("\n").find((l) => l.includes('"img-src '));
assert.ok(line, "baris img-src tidak ditemukan di next.config.ts");
const policy = line.match(/"img-src ([^"]+)"/)?.[1];
assert.ok(policy, "nilai img-src tidak bisa dibaca");
const src = policy as string;

// Domain yang harus diizinkan: semua host foto GeoGuesser + host bendera Flagle.
const hosts = new Set([...BUNDLED.geoguesser.map((p) => new URL(p.photo).origin), new URL(flagUrl("ID")).origin]);
for (const h of hosts) assert.ok(src.includes(h), `img-src harus mengizinkan ${h}, sekarang: ${src}`);

// Dasar-dasar yang tidak boleh hilang.
for (const must of ["'self'", "blob:", "data:"]) assert.ok(src.includes(must), `img-src kehilangan ${must}`);

// Peta GeoGuesser (components/games/GeoMap.tsx) mengambil ubin dari sini.
assert.match(cfg, /"connect-src [^"]*https:\/\/tiles\.openfreemap\.org/, "connect-src harus mengizinkan ubin peta GeoGuesser");

console.log(`semua tes CSP lulus (${hosts.size} domain gambar diizinkan)`);

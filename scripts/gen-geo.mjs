// Buat lib/geo/countries.ts dari paket world-countries (devDependency).
// Jalankan ulang: node scripts/gen-geo.mjs
// Nama negara & ibu kota pakai Intl.DisplayNames bahasa Indonesia; data lain apa adanya.
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const all = require("world-countries");

const names = new Intl.DisplayNames(["id"], { type: "region" });
const REGION = { Africa: "Afrika", Americas: "Amerika", Asia: "Asia", Europe: "Eropa", Oceania: "Oseania", Antarctic: "Antarktika" };
const byCca3 = new Map(all.map((c) => [c.cca3, c.cca2]));

const rows = all
  .filter((c) => c.independent || c.unMember)
  .map((c) => ({
    code: c.cca2,
    num: c.ccn3,
    name: names.of(c.cca2) ?? c.name.common,
    en: c.name.common,
    capital: c.capital?.[0] ?? "",
    region: REGION[c.region] ?? c.region,
    subregion: c.subregion ?? "",
    lat: +c.latlng[0].toFixed(2),
    lng: +c.latlng[1].toFixed(2),
    area: Math.round(c.area),
    landlocked: c.landlocked,
    borders: (c.borders ?? []).map((b) => byCca3.get(b)).filter(Boolean),
  }))
  .sort((a, b) => a.name.localeCompare(b.name, "id"));

mkdirSync("lib/geo", { recursive: true });
writeFileSync(
  "lib/geo/countries.ts",
  `// DIBUAT OTOMATIS oleh scripts/gen-geo.mjs dari world-countries (ODbL). Jangan diedit manual.
// code = ISO 3166-1 alpha-2, num = ISO numerik (cocok dengan id di world-atlas), area dalam km².

export type Country = {
  code: string;
  num: string;
  name: string;
  en: string;
  capital: string;
  region: string;
  subregion: string;
  lat: number;
  lng: number;
  area: number;
  landlocked: boolean;
  borders: string[];
};

export const COUNTRIES: Country[] = ${JSON.stringify(rows)};

export const byCode = new Map(COUNTRIES.map((c) => [c.code, c]));
export const byNum = new Map(COUNTRIES.map((c) => [c.num, c]));
`,
);
console.log(`${rows.length} negara ditulis ke lib/geo/countries.ts`);

// 38 provinsi Indonesia untuk Globle mode Indonesia: nama, pencarian, dan bentuk.
// code = kode wilayah Kemendagri. Bentuk (provinces-topo.json, disederhanakan) dari
// github.com/denyherianto/indonesia-geojson-topojson-maps-with-38-provinces (CC BY 4.0);
// diubah: properti dibuang dan id diganti kode Kemendagri (aslinya ganda di Tanah Papua).
import { findIn, normalizeName, searchIn, type NameEntry } from "./map";
import { regionLoader, type Region } from "./regions";

// kode, nama, alias
const ROWS: [string, string, ...string[]][] = [
  ["11", "Aceh", "NAD", "Nanggroe Aceh Darussalam"],
  ["12", "Sumatera Utara", "Sumut", "Sumatra Utara"],
  ["13", "Sumatera Barat", "Sumbar", "Sumatra Barat"],
  ["14", "Riau"],
  ["15", "Jambi"],
  ["16", "Sumatera Selatan", "Sumsel", "Sumatra Selatan"],
  ["17", "Bengkulu"],
  ["18", "Lampung"],
  ["19", "Kepulauan Bangka Belitung", "Babel", "Bangka Belitung"],
  ["21", "Kepulauan Riau", "Kepri"],
  ["31", "DKI Jakarta", "Jakarta", "DKJ", "Daerah Khusus Jakarta"],
  ["32", "Jawa Barat", "Jabar"],
  ["33", "Jawa Tengah", "Jateng"],
  ["34", "DI Yogyakarta", "DIY", "Yogyakarta", "Jogja", "Yogya", "Jogjakarta", "Daerah Istimewa Yogyakarta"],
  ["35", "Jawa Timur", "Jatim"],
  ["36", "Banten"],
  ["51", "Bali"],
  ["52", "Nusa Tenggara Barat", "NTB"],
  ["53", "Nusa Tenggara Timur", "NTT"],
  ["61", "Kalimantan Barat", "Kalbar"],
  ["62", "Kalimantan Tengah", "Kalteng"],
  ["63", "Kalimantan Selatan", "Kalsel"],
  ["64", "Kalimantan Timur", "Kaltim"],
  ["65", "Kalimantan Utara", "Kaltara"],
  ["71", "Sulawesi Utara", "Sulut"],
  ["72", "Sulawesi Tengah", "Sulteng"],
  ["73", "Sulawesi Selatan", "Sulsel"],
  ["74", "Sulawesi Tenggara", "Sultra"],
  ["75", "Gorontalo"],
  ["76", "Sulawesi Barat", "Sulbar"],
  ["81", "Maluku"],
  ["82", "Maluku Utara", "Malut"],
  ["91", "Papua"],
  ["92", "Papua Barat"],
  ["93", "Papua Selatan"],
  ["94", "Papua Tengah"],
  ["95", "Papua Pegunungan"],
  ["96", "Papua Barat Daya"],
];

export const PROVINCES: readonly Region[] = ROWS.map(([code, name]) => ({ code, name }));
export const provinceByCode: ReadonlyMap<string, Region> = new Map(PROVINCES.map((p) => [p.code, p]));

const INDEX: NameEntry<Region>[] = ROWS.map(([, ...names], i) => ({ c: PROVINCES[i], keys: names.map(normalizeName) }));
export const findProvince = (q: string, exclude?: Set<string>) => findIn(INDEX, q, exclude);
export const searchProvinces = (q: string, limit?: number, exclude?: Set<string>) => searchIn(INDEX, q, limit, exclude);

export const loadProvinces = regionLoader(() => import("./provinces-topo.json"));

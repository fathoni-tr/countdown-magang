// 514 kabupaten/kota Indonesia untuk Globle mode Indonesia. Nama & bentuk dari BIG (scripts/gen-regencies.mjs).
import { findIn, normalizeName, searchIn, type NameEntry } from "./map";
import { provinceByCode } from "./provinces";
import { REGENCY_ROWS } from "./regencies-data";
import { regionLoader, type Region } from "./regions";

export const REGENCIES: readonly Region[] = REGENCY_ROWS.map(([code, name]) => ({ code, name, sub: provinceByCode.get(code.slice(0, 2))!.name }));
export const regencyByCode: ReadonlyMap<string, Region> = new Map(REGENCIES.map((r) => [r.code, r]));

/** Singkatan dan ejaan lain yang umum. */
const ALIASES: Record<string, string[]> = {
  "12.01": ["Tapteng"], "12.02": ["Taput"], "12.03": ["Tapsel"], "12.13": ["Madina"], "12.16": ["Humbahas"], "12.18": ["Sergai"],
  "12.20": ["Paluta"], "12.21": ["Palas"], "12.22": ["Labusel"], "12.23": ["Labura"], "12.72": ["Siantar", "Pematang Siantar"],
  "12.74": ["Tanjung Balai"], "12.77": ["Padang Sidempuan", "Padangsidempuan", "Sidimpuan"],
  "14.02": ["Inhu"], "14.04": ["Inhil"], "14.06": ["Rohul"], "14.07": ["Rohil"], "14.09": ["Kuansing"],
  "15.04": ["Batang Hari"], "15.06": ["Tanjabbar"], "15.07": ["Tanjabtim"],
  "16.01": ["OKU"], "16.02": ["OKI"], "16.06": ["Muba"], "16.08": ["OKU Timur"], "16.09": ["OKU Selatan"], "16.12": ["PALI"], "16.13": ["Muratara"],
  "16.72": ["Pagaralam"], "16.73": ["Lubuklinggau"], "17.06": ["Muko Muko"], "18.12": ["Tubaba"], "18.71": ["Bandarlampung"],
  "19.71": ["Pangkalpinang"], "21.72": ["Tanjungpinang"],
  "31.71": ["Jakpus"], "31.72": ["Jakut"], "31.73": ["Jakbar"], "31.74": ["Jaksel"], "31.75": ["Jaktim"],
  "32.17": ["KBB"], "33.72": ["Solo"], "34.01": ["Kulonprogo"], "34.03": ["Gunung Kidul"], "34.71": ["Jogja", "Yogya", "Jogjakarta"], "36.74": ["Tangsel"],
  "52.01": ["Lobar"], "52.02": ["Loteng"], "52.03": ["Lotim"], "52.07": ["KSB"], "52.08": ["KLU"],
  "53.02": ["TTS"], "53.03": ["TTU"], "53.15": ["Mabar"], "53.18": ["SBD"], "53.19": ["Matim"],
  "62.01": ["Kobar"], "62.02": ["Kotim"], "62.71": ["Palangka Raya"], "63.02": ["Kota Baru"], "63.06": ["HSS"], "63.07": ["HST"], "63.08": ["HSU"],
  "64.02": ["Kukar"], "64.07": ["Kubar"], "64.08": ["Kutim"], "64.09": ["PPU"], "64.11": ["Mahulu"],
  "71.01": ["Bolmong"], "71.08": ["Bolmut"], "71.09": ["Sitaro", "Kepulauan Siau Tagulandang Biaro"], "71.10": ["Boltim"], "71.11": ["Bolsel"],
  "72.04": ["Tolitoli"], "72.07": ["Bangkep"], "72.08": ["Parimo"], "72.09": ["Touna"],
  "73.10": ["Pangkep"], "73.14": ["Sidrap"], "73.18": ["Tator"], "73.71": ["Ujung Pandang"], "73.72": ["Pare Pare"], "74.72": ["Baubau"],
  "76.04": ["Polman"], "81.03": ["Maluku Tenggara Barat"], "91.05": ["Yapen"], "91.06": ["Biak"], "92.03": ["Fakfak"],
};

/** "Kab. Bogor" juga dikenal sebagai "Bogor" dan "Kabupaten Bogor"; "Kota Bogor" juga "Bogor". */
function namesOf({ code, name }: Region): string[] {
  const bare = name.replace(/^(Kab\.|Kota) /, "");
  const formal = `${name.startsWith("Kota ") || code.startsWith("31.7") ? "Kota" : "Kabupaten"} ${bare}`;
  return [name, bare, formal, ...(ALIASES[code] ?? [])];
}

const INDEX: NameEntry<Region>[] = REGENCIES.map((c) => ({ c, keys: namesOf(c).map(normalizeName) }));
export const findRegency = (q: string, exclude?: Set<string>) => findIn(INDEX, q, exclude);
export const searchRegencies = (q: string, limit?: number, exclude?: Set<string>) => searchIn(INDEX, q, limit, exclude);

/** Pencarian yang hanya mengenal kabupaten/kota satu provinsi. */
export function regencySearch(prov: string) {
  const index = INDEX.filter((e) => e.c.code.startsWith(prov));
  return {
    find: (q: string, exclude?: Set<string>) => findIn(index, q, exclude),
    search: (q: string, limit?: number, exclude?: Set<string>) => searchIn(index, q, limit, exclude),
  };
}

export const loadRegencies = regionLoader(() => import("./regencies-topo.json"));

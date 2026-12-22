// Bank soal RONDE BERPERINGKAT (hanya server). Jangan diimpor komponen klien: isinya kunci jawaban.
//
// Sumber utama: berkas JSON di branch `soal` repo ini, bisa dibaca dan diedit langsung di GitHub. Server
// mengambilnya paling sering tiap 5 menit, jadi menambah soal tidak perlu deploy. Salinan di ./data dipakai
// kalau GitHub gagal, isinya tidak sah, atau saat dev/tes. Segarkan salinan itu dengan `npm run soal`.
//
// Soal yang terpilih disimpan DI DALAM token ronde (SealedSpec.draw), jadi mengubah bank tidak pernah
// mengganggu ronde yang sedang berjalan.
import { COLORS, type Puzzle } from "../connect";
import { byCode } from "../geo/countries";
import type { Place } from "../geoguesser";
import { isYmd, type Shot } from "../geotimeline";
import type { Fact } from "../mothshot";
import type { Phrase } from "../phrazle";
import connect from "./data/connect.json";
import geoguesser from "./data/geoguesser.json";
import geotimeline from "./data/geotimeline.json";
import mothshot from "./data/mothshot.json";
import phrazle from "./data/phrazle.json";

const SOURCE = "https://raw.githubusercontent.com/fathoni-tr/countdown-magang/soal";
const TTL_MS = 5 * 60_000;
/** Setelah gagal, coba lagi lebih cepat dari TTL tapi tidak di tiap permintaan. */
const RETRY_MS = 30_000;
const TIMEOUT_MS = 2500; // klien menunggu tiket 4 detik (lib/player.ts)
const MAX_CHARS = 2_000_000;

/* ------------------------------------------------ pemeriksaan (isi berkas bisa salah ketik) */

function need(ok: unknown, where: string, why: string): asserts ok {
  if (!ok) throw new Error(`${where}: ${why}`);
}
const text = (v: unknown, max = 400): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
const obj = (v: unknown, where: string): Record<string, unknown> => {
  need(typeof v === "object" && v !== null && !Array.isArray(v), where, "harus objek { ... }");
  return v as Record<string, unknown>;
};
const list = (v: unknown, min: number): unknown[] => {
  need(Array.isArray(v), "berkas", "harus daftar [ ... ]");
  need(v.length >= min, "berkas", `minimal ${min} soal`);
  return v;
};
const unique = (keys: string[], what: string) => {
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  need(dup === undefined, what, `ganda: ${dup}`);
};
// Server mengunduh foto ini (app/api/run/photo): hanya Wikimedia, tidak boleh alamat lain.
const PHOTO = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[^\s?#\\]+\.(jpe?g|png)$/i;

export function parseConnect(raw: unknown): Puzzle[] {
  const out = list(raw, 1).map((v, i) => {
    const at = `soal ${i + 1}`;
    const o = obj(v, at);
    const p = COLORS.map((color) => {
      const g = o[color];
      need(Array.isArray(g) && g.length === 2 && text(g[0], 60) && text(g[1]), `${at} ${color}`, 'harus ["Judul", "EMPAT KATA HURUF BESAR"]');
      const words = (g[1] as string).split(" ");
      need(words.length === 4 && words.every((w) => /^[A-Z]{1,11}$/.test(w)), `${at} ${color}`, "harus 4 kata huruf besar, maksimal 11 huruf");
      return { title: g[0] as string, color, words };
    });
    unique(p.flatMap((g) => g.words), `${at} kata`);
    return p;
  });
  unique(out.map((p) => p.flatMap((g) => g.words).sort().join(" ")), "soal");
  return out;
}

export function parsePhrazle(raw: unknown): Phrase[] {
  const out = Object.entries(obj(raw, "berkas")).flatMap(([hint, texts]) => {
    need(text(hint, 60) && Array.isArray(texts), hint, 'harus "Kategori": ["FRASA", ...]');
    return texts.map((t: unknown) => {
      need(typeof t === "string" && t.length <= 60 && /^[A-Z]+( [A-Z]+){2,5}$/.test(t), `${hint}: ${String(t)}`, "harus 3-6 kata huruf besar tanpa tanda baca");
      return { text: t, hint };
    });
  });
  need(out.length >= 1, "berkas", "kosong");
  unique(out.map((p) => p.text), "frasa");
  return out;
}

export function parseMothshot(raw: unknown): Fact[] {
  const out = list(raw, 5).map((v, i) => {
    const { q, a, unit, cat, note } = obj(v, `soal ${i + 1}`);
    const at = `soal ${i + 1} (${String(q)})`;
    need(text(q) && q.endsWith("?"), at, "q harus pertanyaan berakhiran ?");
    need(typeof a === "number" && Number.isFinite(a) && a > 0, at, "a harus angka lebih dari 0");
    need(text(unit, 40) && text(note) && typeof cat === "string" && /^[A-Z]{2,20}$/.test(cat), at, "unit, note, dan cat (huruf besar) wajib diisi");
    return { q, a, unit, cat, note };
  });
  unique(out.map((f) => f.q), "soal");
  return out;
}

export function parseGeoguesser(raw: unknown): Place[] {
  const out = list(raw, 5).map((v, i) => {
    const { id, name, country, lat, lng, photo } = obj(v, `tempat ${i + 1}`);
    const at = `tempat ${i + 1} (${String(id)})`;
    need(text(id, 40) && text(name, 100), at, "id dan name wajib diisi");
    need(typeof country === "string" && byCode.has(country), at, "country harus kode negara 2 huruf");
    need(typeof lat === "number" && Math.abs(lat) <= 85 && typeof lng === "number" && Math.abs(lng) <= 180, at, "lat/lng di luar peta");
    need(text(photo, 1000) && PHOTO.test(photo), at, "photo harus https://upload.wikimedia.org/wikipedia/commons/... (jpg/png)");
    return { id, name, country, lat, lng, photo };
  });
  unique(out.map((p) => p.id), "id");
  unique(out.map((p) => p.photo), "foto");
  return out;
}

export function parseGeotimeline(raw: unknown): Shot[] {
  const out = list(raw, 5).map((v, i) => {
    const { id, date, name, desc, photo } = obj(v, `foto ${i + 1}`);
    const at = `foto ${i + 1} (${String(id)})`;
    need(text(id, 40) && text(name, 100) && text(desc), at, "id, name, dan desc wajib diisi");
    need(isYmd(date), at, "date harus [tahun, bulan, tanggal] yang ada");
    need(text(photo, 1000) && PHOTO.test(photo), at, "photo harus https://upload.wikimedia.org/wikipedia/commons/... (jpg/png)");
    return { id, date, name, desc, photo };
  });
  unique(out.map((p) => p.id), "id");
  unique(out.map((p) => p.photo), "foto");
  return out;
}

export const PARSERS = {
  connect: parseConnect,
  phrazle: parsePhrazle,
  mothshot: parseMothshot,
  geoguesser: parseGeoguesser,
  geotimeline: parseGeotimeline,
};
export type BankId = keyof typeof PARSERS;
type Banks = { [K in BankId]: ReturnType<(typeof PARSERS)[K]> };

/** Salinan yang ikut deploy. */
export const BUNDLED: Banks = {
  connect: parseConnect(connect),
  phrazle: parsePhrazle(phrazle),
  mothshot: parseMothshot(mothshot),
  geoguesser: parseGeoguesser(geoguesser),
  geotimeline: parseGeotimeline(geotimeline),
};

/* ------------------------------------------------ pengambilan */

/** Ambil dan periksa satu berkas dari branch `soal`. Melempar error kalau gagal atau isinya tidak sah. */
export async function fetchBank(id: BankId): Promise<{ raw: string; data: Banks[BankId] }> {
  const r = await fetch(`${SOURCE}/${id}.json`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const raw = await r.text();
  if (raw.length > MAX_CHARS) throw new Error("berkas terlalu besar");
  return { raw, data: PARSERS[id](JSON.parse(raw)) };
}

type Slot = { data: Banks[BankId]; next: number; pending?: Promise<void> };
const slots = new Map<BankId, Slot>();

/** Bank terbaru. Tidak pernah gagal: isi terakhir yang sah (atau salinan deploy) tetap dipakai. */
export async function bank<K extends BankId>(id: K, remote = process.env.NODE_ENV === "production"): Promise<Banks[K]> {
  let s = slots.get(id);
  if (!s) slots.set(id, (s = { data: BUNDLED[id], next: 0 }));
  const slot = s;
  if (remote && Date.now() >= slot.next) {
    slot.pending ??= fetchBank(id)
      .then(
        ({ data }) => {
          slot.data = data;
          slot.next = Date.now() + TTL_MS;
        },
        (e: unknown) => {
          console.error(`[soal] ${id}: pakai isi terakhir.`, e);
          slot.next = Date.now() + RETRY_MS;
        },
      )
      .finally(() => {
        slot.pending = undefined;
      });
    await slot.pending;
  }
  return slot.data as Banks[K];
}

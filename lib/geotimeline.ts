// Logika GeoGuesser Timeline: 5 ronde menebak tanggal, bulan, dan tahun sebuah foto bersejarah.
//
// Foto dari Wikimedia Commons. Tiap tanggal dicocokkan dengan metadata berkasnya di Commons (hari persis),
// dan tiap foto sudah diperiksa dengan mata: memang peristiwa itu, tanpa tanggal tertulis di gambarnya.
// Catatan tanggal peluncuran roket: tanggal setempat di lokasi peluncuran.
//
// Ronde tersegel (GEOTIMELINE), sama seperti GeoGuesser: foto dipilih server dari bank di branch `soal`
// (lib/runs/bank.ts, hanya server); gambarnya dikirim lewat /api/run/photo/timeline (nama berkas Commons bisa
// membocorkan tanggal), tebakan dinilai server dan tanggal asli baru dibuka setelah menebak. PRACTICE di
// sini hanya untuk main offline.
import { commonsPage } from "./geoguesser";
import { rng, type Seed } from "./rng";
import type { Verifier } from "./runs/types";

export const ROUNDS = 5;
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2025;
/** Bagian poin: tahun paling besar, bulan dan tanggal tetap dihitung. */
export const YEAR_POINTS = 3500;
export const MONTH_POINTS = 900;
export const DAY_POINTS = 600;
export const MAX_ROUND_POINTS = YEAR_POINTS + MONTH_POINTS + DAY_POINTS;
export const MAX_TOTAL = ROUNDS * MAX_ROUND_POINTS;
/** Tercepat yang masuk akal per ronde (jam server). */
export const MIN_MS_PER_ROUND = 2000;

export const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
] as const;

/** [tahun, bulan 1-12, tanggal]. */
export type Ymd = [number, number, number];

/** Jumlah hari bulan `m` (1-12) pada tahun `y`. */
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Tanggal yang benar-benar ada, dalam rentang slider. */
export const isYmd = (v: unknown): v is Ymd => {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => Number.isInteger(n))) return false;
  const [y, m, d] = v as Ymd;
  return y >= MIN_YEAR && y <= MAX_YEAR && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
};

export const fmtDate = ([y, m, d]: Ymd) => `${d} ${MONTHS[m - 1]} ${y}`;

export type Shot = {
  id: string;
  date: Ymd;
  /** Judul peristiwa. */
  name: string;
  /** Keterangan singkat, dibuka setelah menebak. */
  desc: string;
  photo: string;
};

const W = "https://upload.wikimedia.org/wikipedia/commons";

/** Foto latihan offline (publik, tidak berperingkat; tidak ada di bank server). Berkasnya di public/latihan/<id>.jpg. */
export const PRACTICE: Shot[] = [
  { id: "wright", date: [1903, 12, 17], name: "Penerbangan pertama Wright bersaudara", desc: "Orville Wright menerbangkan Wright Flyer di Kill Devil Hills, penerbangan bermesin terkendali pertama.", photo: `${W}/thumb/8/86/First_flight2.jpg/960px-First_flight2.jpg` },
  { id: "titanic", date: [1912, 4, 10], name: "Titanic meninggalkan Southampton", desc: "RMS Titanic berangkat dari Southampton untuk pelayaran perdana sekaligus terakhirnya.", photo: `${W}/thumb/f/fd/RMS_Titanic_3.jpg/960px-RMS_Titanic_3.jpg` },
  { id: "proklamasi", date: [1945, 8, 17], name: "Proklamasi Kemerdekaan Indonesia", desc: "Soekarno, didampingi Hatta, membacakan proklamasi di Pegangsaan Timur 56, Jakarta.", photo: `${W}/thumb/f/f1/Indonesia_declaration_of_independence_17_August_1945.jpg/960px-Indonesia_declaration_of_independence_17_August_1945.jpg` },
  { id: "earthrise", date: [1968, 12, 24], name: "Earthrise", desc: "Bill Anders memotret Bumi terbit di cakrawala Bulan dari Apollo 8.", photo: `${W}/thumb/a/a8/NASA-Apollo8-Dec24-Earthrise.jpg/960px-NASA-Apollo8-Dec24-Earthrise.jpg` },
  { id: "berlinwall", date: [1989, 11, 9], name: "Runtuhnya Tembok Berlin", desc: "Warga memanjat tembok di depan Gerbang Brandenburg.", photo: `${W}/thumb/2/25/BerlinWall-BrandenburgGate.jpg/960px-BerlinWall-BrandenburgGate.jpg` },
  { id: "suharto", date: [1998, 5, 21], name: "Presiden Soeharto mundur", desc: "Soeharto membacakan pernyataan berhenti sebagai presiden di Istana Merdeka.", photo: `${W}/1/14/Suharto_resigns.jpg` },
  { id: "obama", date: [2009, 1, 20], name: "Pelantikan Presiden Barack Obama", desc: "Obama mengucapkan sumpah sebagai presiden ke-44 Amerika Serikat.", photo: `${W}/thumb/d/d7/US_President_Barack_Obama_taking_his_Oath_of_Office_-_2009Jan20.jpg/960px-US_President_Barack_Obama_taking_his_Oath_of_Office_-_2009Jan20.jpg` },
  { id: "jwst", date: [2021, 12, 25], name: "Peluncuran Teleskop James Webb", desc: "Roket Ariane 5 membawa teleskop James Webb dari Kourou, Guyana Prancis.", photo: `${W}/thumb/7/76/Webb_liftoff_on_Ariane_5_%28webb_liftoff_on_ariane_5_g%29.tiff/lossy-page1-960px-Webb_liftoff_on_Ariane_5_%28webb_liftoff_on_ariane_5_g%29.tiff.jpg` },
];

export type Parts = { year: number; month: number; day: number };
export type Score = { days: number; years: number; points: number; parts: Parts };

/**
 * Poin satu tebakan. Tahun: 3500, meluruh e^-1 tiap 10 tahun. Bulan: 900, habis bila selisih 6 bulan
 * (melingkar: Desember dan Januari bersebelahan). Tanggal: 600, habis bila selisih 15 hari.
 */
export function scoreDate(actual: Ymd, guess: Ymd): Score {
  const ms = ([y, m, d]: Ymd) => Date.UTC(y, m - 1, d);
  const years = Math.abs(guess[0] - actual[0]);
  const gap = Math.abs(guess[1] - actual[1]);
  const parts: Parts = {
    year: Math.round(YEAR_POINTS * Math.exp(-years / 10)),
    month: Math.round(MONTH_POINTS * (1 - Math.min(gap, 12 - gap) / 6)),
    day: Math.round(DAY_POINTS * Math.max(0, 1 - Math.abs(guess[2] - actual[2]) / 15)),
  };
  return { days: Math.round(Math.abs(ms(guess) - ms(actual)) / 86_400_000), years, points: parts.year + parts.month + parts.day, parts };
}

/** Lima foto satu permainan dari seed tiket: bank server, atau latihan kalau offline. */
export function shotsFromSeed(seed: Seed, list: readonly Shot[] = PRACTICE): Shot[] {
  const rand = rng(seed);
  const pool = [...list];
  return Array.from({ length: ROUNDS }, () => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
}

/** Hasil satu ronde: nilai tebakan + jawaban aslinya (dibuka setelah menebak). */
export type RoundF = Score & { date: Ymd; name: string; desc: string; page: string };

export const isRoundF = (f: unknown): f is RoundF => {
  const x = f as RoundF | null;
  return (
    typeof x === "object" &&
    x !== null &&
    [x.days, x.years, x.points, x.parts?.year, x.parts?.month, x.parts?.day].every((n) => Number.isFinite(n)) &&
    isYmd(x.date) &&
    [x.name, x.desc, x.page].every((t) => typeof t === "string")
  );
};

/** Foto ronde ini: dari token (server), atau latihan dari seed lokal (offline). */
const roundShots = (seed: Seed, q: unknown) => (q as Shot[] | undefined) ?? shotsFromSeed(seed);

/** Ronde tersegel: 5 langkah [tahun, bulan, tanggal]; skor = total poin dihitung server (mode "max"). */
export const GEOTIMELINE: Verifier = {
  mode: "max",
  dailyCap: 50,
  sealed: {
    maxMoves: ROUNDS,
    minStepMs: MIN_MS_PER_ROUND,
    step(seed, _opt, moves, move, q) {
      if (moves.length >= ROUNDS || !isYmd(move)) return null;
      const s = roundShots(seed, q)[moves.length];
      const f: RoundF = { ...scoreDate(s.date, move), date: s.date, name: s.name, desc: s.desc, page: commonsPage(s.photo) };
      return { feedback: f, done: moves.length + 1 >= ROUNDS };
    },
  },
  // data = { opt, moves } dari token tersegel; poin dihitung ulang di sini.
  verify(data, ctx) {
    const moves = (data as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(moves) || moves.length !== ROUNDS || !moves.every(isYmd)) return null;
    const shots = roundShots(ctx.seed, ctx.q);
    return { score: moves.reduce((n: number, g: Ymd, k) => n + scoreDate(shots[k].date, g).points, 0) };
  },
};

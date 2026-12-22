// Mothshot: satu tebakan untuk tiap fakta, lima soal per ronde. Makin dekat
// tebakanmu, makin tinggi ngengat terbang: Taman → Atap → … → Bulan.
//
// Ronde tersegel (MOTHSHOT): soal dipilih server dari bank di branch `soal` (lib/runs/bank.ts, hanya
// server); klien hanya menerima pertanyaannya, tiap tebakan dinilai server dan jawabannya baru dikirim
// setelah menebak. PRACTICE di sini hanya untuk main offline.
import { rng } from "./rng";
import type { Verifier } from "./runs/types";

export type Fact = { q: string; a: number; unit: string; cat: string; note: string };

/** Jumlah soal per ronde. */
export const ROUND = 5;
/** Poin maksimal per soal (ngengat sampai Bulan). */
export const MAX_POINTS = 200;
/** Soal latihan offline (publik, tidak berperingkat; tidak ada di bank server). */
export const PRACTICE: Fact[] = [
  { q: "Berapa tinggi Monumen Nasional (Monas) di Jakarta?", a: 132, unit: "meter", cat: "BANGUNAN", note: "Tugu Monas setinggi 132 m, dibuka untuk umum tahun 1975." },
  { q: "Berapa jumlah arca Buddha di Candi Borobudur?", a: 504, unit: "arca", cat: "BUDAYA", note: "Borobudur memiliki 504 arca Buddha (UNESCO / Balai Konservasi Borobudur)." },
  { q: "Berapa panjang Jembatan Suramadu?", a: 5438, unit: "meter", cat: "BANGUNAN", note: "Suramadu yang menghubungkan Surabaya–Madura panjangnya 5.438 m." },
  { q: "Berapa jumlah provinsi di Indonesia saat ini?", a: 38, unit: "provinsi", cat: "NEGARA", note: "38 provinsi sejak pemekaran Papua tahun 2022." },
  { q: "Berapa tinggi Puncak Jaya (Carstensz) di Papua, puncak tertinggi Indonesia?", a: 4884, unit: "meter", cat: "GEOGRAFI", note: "Puncak Jaya: 4.884 m di atas permukaan laut." },
  { q: "Berapa tinggi Gunung Everest menurut pengukuran 2020?", a: 8849, unit: "meter", cat: "DUNIA", note: "Pengukuran bersama Nepal–Tiongkok 2020: 8.848,86 m." },
  { q: "Berapa kedalaman Challenger Deep di Palung Mariana?", a: 10935, unit: "meter", cat: "ALAM", note: "Sekitar 10.900–11.000 m; titik terdalam samudra yang diketahui." },
  { q: "Berapa tinggi Burj Khalifa di Dubai?", a: 828, unit: "meter", cat: "BANGUNAN", note: "Gedung tertinggi di dunia sejak 2010: 828 m." },
  { q: "Berapa jumlah tulang pada kerangka manusia dewasa?", a: 206, unit: "tulang", cat: "TUBUH", note: "Orang dewasa memiliki 206 tulang; bayi lahir dengan sekitar 270." },
  { q: "Berapa kecepatan suara di udara pada suhu 20 °C?", a: 343, unit: "meter/detik", cat: "SAINS", note: "Sekitar 343 m/detik di udara kering 20 °C." },
  { q: "Berapa jarak rata-rata Bumi ke Bulan?", a: 384400, unit: "km", cat: "ANTARIKSA", note: "Rata-rata 384.400 km (NASA)." },
  { q: "Berapa panjang lintasan lari maraton?", a: 42195, unit: "meter", cat: "OLAHRAGA", note: "Jarak resmi maraton: 42,195 km." },
  { q: "Berapa jumlah tuts pada piano standar?", a: 88, unit: "tuts", cat: "MUSIK", note: "52 tuts putih dan 36 tuts hitam." },
  { q: "Berapa jumlah kotak pada papan catur?", a: 64, unit: "kotak", cat: "PERMAINAN", note: "Papan 8 × 8 = 64 kotak." },
  { q: "Berapa jumlah menit dalam satu minggu?", a: 10080, unit: "menit", cat: "WAKTU", note: "7 × 24 × 60 = 10.080 menit." },
];

/** Tingkat ketinggian dari bawah ke atas. */
export const LEVELS = ["Taman", "Atap", "Pohon", "Puncak", "Awan", "Aurora", "Angkasa", "Orbit", "Bulan"] as const;
export type Level = (typeof LEVELS)[number];

/** Rasio meleset maksimal (max(tebakan/jawaban, jawaban/tebakan)) untuk mencapai tingkat 1..8.
    Contoh: meleset paling banyak 3% -> Bulan, paling banyak 2 kali lipat -> Puncak. */
export const STEPS = [10, 5, 3, 2, 1.5, 1.25, 1.1, 1.03] as const;

/**
 * Logaritma natural dengan operasi dasar saja (+ - * /), supaya hasilnya identik bit-demi-bit di
 * semua mesin JS (browser & server). Math.log tidak dijamin sama antar-mesin, padahal poin dihitung
 * ulang di server. Untuk x > 0 dan berhingga.
 */
export function ln(x: number): number {
  let k = 0;
  // Skala pangkat dua itu eksak: x -> m * 2^k dengan m di [1/akar2, akar2].
  while (x >= Math.SQRT2) {
    x /= 2;
    k++;
  }
  while (x < Math.SQRT1_2) {
    x *= 2;
    k--;
  }
  // ln(m) = 2 atanh(s), s = (m-1)/(m+1), |s| <= 0,172: 14 suku sudah jauh di bawah presisi double.
  const s = (x - 1) / (x + 1);
  const s2 = s * s;
  let term = s;
  let sum = 0;
  for (let n = 1; n <= 27; n += 2) {
    sum += term / n;
    term *= s2;
  }
  return k * Math.LN2 + 2 * sum;
}

const LN10 = ln(10);

/** Ketinggian kontinu 0..8 dari rasio meleset (skala log, simetris). Deterministik (lihat ln). */
export function altitude(ratio: number): number {
  if (!(ratio >= 1)) return 0;
  const top = STEPS[STEPS.length - 1];
  if (ratio <= top) return LEVELS.length - 1;
  // Di bawah Atap: 10x -> 1, 100x atau lebih -> 0.
  if (ratio >= STEPS[0] * 10) return 0;
  if (ratio > STEPS[0]) return Math.max(0, 1 - ln(ratio / STEPS[0]) / LN10);
  let k = 1;
  while (ratio <= STEPS[k]) k++;
  // STEPS[k] < ratio <= STEPS[k-1]  ->  tingkat k, sisa pecahan dalam skala log.
  return k + ln(STEPS[k - 1] / ratio) / ln(STEPS[k - 1] / STEPS[k]);
}

export type Shot = {
  /** Rasio meleset, >= 1. */
  ratio: number;
  /** Akurasi dalam persen, 0..100 (100 / rasio). */
  acc: number;
  /** Ketinggian kontinu 0..8. */
  alt: number;
  /** Indeks tingkat yang dicapai (0 = Taman, 8 = Bulan). */
  level: number;
  points: number;
  /** Arah jawaban dibanding tebakan: "up" = jawabannya lebih besar. */
  dir: "up" | "down" | "exact";
};

export function judge(guess: number, answer: number): Shot {
  const ratio = Math.max(guess / answer, answer / guess);
  const alt = altitude(ratio);
  return {
    ratio,
    acc: Math.floor((100 / ratio) * 10) / 10,
    alt,
    level: Math.floor(alt + 1e-9),
    points: Math.round((alt / (LEVELS.length - 1)) * MAX_POINTS),
    dir: guess === answer ? "exact" : answer > guess ? "up" : "down",
  };
}

/** Pilih ROUND soal berbeda dengan kategori seberagam mungkin. */
export function pickRound(list: readonly Fact[], rnd: () => number): Fact[] {
  const out: Fact[] = [];
  while (out.length < ROUND && out.length < list.length) {
    const free = list.filter((f) => !out.includes(f));
    const varied = free.filter((f) => !out.some((o) => o.cat === f.cat));
    const pool = varied.length ? varied : free;
    out.push(pool[Math.floor(rnd() * pool.length)]);
  }
  return out;
}

/** Bagian soal yang boleh dilihat sebelum menebak. */
export type Ask = Pick<Fact, "q" | "unit" | "cat">;
export const isAsks = (v: unknown): v is Ask[] =>
  Array.isArray(v) && v.length === ROUND && v.every((x: Ask | null) => typeof x?.q === "string" && typeof x.unit === "string" && typeof x.cat === "string");

/** Hasil satu tebakan: nilainya + jawaban aslinya. */
export type ShotF = Shot & { a: number; note: string };
export const isShotF = (f: unknown): f is ShotF => {
  const x = f as ShotF | null;
  return (
    typeof x === "object" &&
    x !== null &&
    [x.acc, x.alt, x.points, x.a].every((n) => Number.isFinite(n)) &&
    Number.isInteger(x.level) &&
    x.level >= 0 &&
    x.level < LEVELS.length &&
    ["up", "down", "exact"].includes(x.dir) &&
    typeof x.note === "string"
  );
};

const isGuess = (m: unknown): m is number => typeof m === "number" && Number.isFinite(m) && m > 0;
/** Soal ronde ini: dari token (server), atau latihan dari seed lokal (offline). */
const roundFacts = (seed: number | string, q: unknown) => (q as Fact[] | undefined) ?? pickRound(PRACTICE, rng(seed));

/** Ronde tersegel: ROUND langkah, tiap langkah satu angka; skor = total poin dihitung server (mode "max"). */
export const MOTHSHOT: Verifier = {
  mode: "max",
  dailyCap: 60,
  sealed: {
    maxMoves: ROUND,
    // Tercepat yang masuk akal (baca soal + ketik angka), jam server.
    minStepMs: 1000,
    view: (seed, _opt, q): Ask[] => roundFacts(seed, q).map(({ q, unit, cat }) => ({ q, unit, cat })),
    step(seed, _opt, moves, move, q) {
      if (moves.length >= ROUND || !isGuess(move)) return null;
      const { a, note } = roundFacts(seed, q)[moves.length];
      const f: ShotF = { ...judge(move, a), a, note };
      return { feedback: f, done: moves.length + 1 >= ROUND };
    },
  },
  // data = { opt, moves } dari token tersegel; poin dihitung ulang di sini.
  verify(data, ctx) {
    const moves = (data as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(moves) || moves.length !== ROUND || !moves.every(isGuess)) return null;
    const facts = roundFacts(ctx.seed, ctx.q);
    return { score: moves.reduce((n: number, g, k) => n + judge(g, facts[k].a).points, 0) };
  },
};

const MULT: Record<string, number> = { k: 3, rb: 3, ribu: 3, jt: 6, juta: 6, m: 9, mlr: 9, miliar: 9, t: 12, triliun: 12 };

/** Angka gaya Indonesia tanpa akhiran -> string desimal biasa ("1.234,5" -> "1234.5"). */
function plain(s: string): string | null {
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^(\d+(\.\d*)?|\.\d+)$/.test(s) ? s : null;
}

/** Baca tebakan: "17.504", "661,5", "8 000", "2,5rb", "2.5k", "3jt", "1,2M" (miliar), "1.2e6". */
export function parseGuess(raw: string): number | null {
  let s = raw.trim().replace(/[\s_]/g, "");
  if (!s) return null;
  let exp = 0;
  const suf = /^(.*?)(k|rb|ribu|jt|juta|m|mlr|miliar|t|triliun)\.?$/i.exec(s);
  if (suf) {
    // "m" kecil bisa dibaca meter atau juta (million) -> ambigu, tolak. "M" besar = miliar.
    if (suf[2] === "m") return null;
    exp += MULT[suf[2].toLowerCase()];
    s = suf[1];
  }
  const e = /^(.+?)e([+-]?\d{1,3})$/i.exec(s);
  if (e) {
    exp += Number(e[2]);
    s = e[1];
  }
  const base = plain(s);
  if (base === null) return null;
  const n = Number(`${base}e${exp}`);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Format angka gaya Indonesia (titik ribuan, koma desimal); sangat besar/kecil -> notasi e. */
export function fmt(n: number): string {
  if (n >= 1e15 || (n > 0 && n < 0.01)) return n.toExponential(2).replace(".", ",").replace("e+", "e");
  return n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

/** Teks ringkasan ronde untuk dibagikan. */
export function shareText(shots: Shot[], total: number): string {
  const lines = shots.map((s, i) => {
    const bar = "▮".repeat(s.level + 1) + "▯".repeat(LEVELS.length - 1 - s.level);
    return `${i + 1}. ${bar} ${LEVELS[s.level]} · ${Math.floor(s.acc)}%`;
  });
  return [`Mothshot · ${total}/${shots.length * MAX_POINTS} poin`, ...lines].join("\n");
}

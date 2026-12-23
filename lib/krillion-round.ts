// Bagian Krillion yang aman dan ringan untuk browser: daftar soal (tanpa jawaban), pemilihan ronde, dan
// kedalaman. Kunci jawaban + penilaian ada di lib/krillion.ts (server); jangan diimpor komponen klien.

export type Question = { id: string; text: string };

/** Batas lama jumlah jawaban per prompt (dipertahankan untuk kompatibilitas). */
export const MAX_ANSWERS = 10;
export const MAX_POINTS = 100;
/** Satu ronde = sekian prompt acak berbeda, satu jawaban per prompt. */
export const ROUND_PROMPTS = 7;
/** Skor ronde tertinggi yang mungkin (7 x 100 = 700). */
export const MAX_ROUND_SCORE = ROUND_PROMPTS * MAX_POINTS;

/* ---------------------------------------------------------------- penyelaman */

/** Meter per poin: 5 poin -> 50 m, 100 poin -> 1000 m (tambahan kedalaman per jawaban). */
export const METERS_PER_POINT = 10;
export const MAX_DEPTH = MAX_POINTS * METERS_PER_POINT;
/** Kedalaman terdalam satu ronde: tiap jawaban menambah kedalaman, tidak kembali ke permukaan. */
export const MAX_DIVE = ROUND_PROMPTS * MAX_DEPTH;

/** Kedalaman (m) untuk sejumlah poin. Monoton naik, dijepit 0..MAX_DEPTH. */
export const depthOf = (pts: number): number =>
  Math.round(Math.min(MAX_POINTS, Math.max(0, Number.isFinite(pts) ? pts : 0)) * METERS_PER_POINT);

/** Tekanan air dalam kelipatan tekanan permukaan (1 atm tiap 10 m). */
export const pressureAt = (m: number): number => Math.round(Math.max(0, m) / 10 + 1);

export type Tier = { name: string; from: number; color: string };

/** Tingkat kelangkaan satu jawaban menurut tambahan kedalamannya (m), urut naik. */
export const TIERS: Tier[] = [
  { name: "PERMUKAAN", from: 0, color: "#7dd3fc" },
  { name: "PERENANG", from: 100, color: "#34d399" },
  { name: "PENYELAM", from: 250, color: "#facc15" },
  { name: "PEMBURU DALAM", from: 500, color: "#fb923c" },
  { name: "LEGENDA PALUNG", from: 750, color: "#f43f5e" },
];

export function tierOf(depth: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (depth >= x.from) t = x;
  return t;
}

/** Zona laut sungguhan menurut kedalaman total ronde (m), digambar sebagai garis di laut. */
export const ZONES: Tier[] = [
  { name: "ZONA SENJA", from: 200, color: "#38bdf8" },
  { name: "ZONA TENGAH MALAM", from: 1000, color: "#818cf8" },
  { name: "ZONA ABISAL", from: 4000, color: "#c084fc" },
  { name: "ZONA HADAL", from: 6000, color: "#f43f5e" },
];

/** Catatan kecil yang muncul di laut pada kedalaman total tertentu (m), urut naik. */
export const DEPTH_FACTS: { m: number; text: string }[] = [
  { m: 10, text: "Tekanan sudah 2× permukaan" },
  { m: 40, text: "Batas penyelam rekreasi" },
  { m: 100, text: "Cahaya matahari mulai redup" },
  { m: 200, text: "Zona senja — tumbuhan tak bisa berfotosintesis" },
  { m: 332, text: "Rekor selam scuba manusia" },
  { m: 500, text: "Penguin kaisar menyelam sedalam ini" },
  { m: 600, text: "Kapal selam militer jarang turun lebih dalam" },
  { m: 800, text: "Ikan lentera memancarkan cahayanya sendiri" },
  { m: 1000, text: "Zona tengah malam — tanpa cahaya matahari" },
  { m: 1500, text: "Cumi-cumi vampir hidup di kegelapan ini" },
  { m: 2250, text: "Paus sperma menyelam memburu cumi raksasa" },
  { m: 2992, text: "Rekor selam paus paruh Cuvier" },
  { m: 3800, text: "Bangkai kapal Titanic beristirahat di sini" },
  { m: 4000, text: "Zona abisal — air nyaris membeku" },
  { m: 5000, text: "Ikan tripod berdiri di atas lumpur dasar laut" },
  { m: 6000, text: "Zona hadal — palung terdalam di Bumi" },
  { m: 7000, text: "Palung Jawa, titik terdalam Samudra Hindia" },
];

/** Bentuk baku jawaban: huruf kecil, hanya huruf + spasi tunggal, maks 30 karakter. */
export function normalize(answer: string): string {
  return answer
    .normalize("NFKC")
    .toLowerCase()
    // Penulisan ulang ala chat: "kupu2" -> "kupu kupu".
    .replace(/(\p{L}+)2(?!\p{L}|\d)/gu, "$1 $1")
    .replace(/[^\p{L} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 30)
    .trim();
}

/** Jawaban sah: 2-30 karakter, huruf/spasi. */
export const validKey = (k: string) => /^[\p{L}]+( [\p{L}]+)*$/u.test(k) && k.length >= 2 && k.length <= 30;

/** Pilih n prompt acak berbeda (Fisher-Yates parsial). */
export function pickRound(rand: () => number = Math.random, n = ROUND_PROMPTS): Question[] {
  const a = QUESTIONS.slice();
  const k = Math.min(n, a.length);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rand() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
}

/* ---------------------------------------------------------------- soal harian */

const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Nomor hari (hari ke-0 = 1 Jan 2025) menurut waktu Jakarta (WIB, UTC+7): ganti soal tiap tengah malam WIB. */
export const dayIndex = (now = Date.now()): number => Math.floor((now + 7 * 3600_000) / 86_400_000) - 20089;

/**
 * Ronde harian: sama untuk semua pemain pada hari yang sama, beda tiap hari. Soal diambil berurutan dari
 * kocokan seluruh prompt (kocokan baru tiap daftar habis), jadi tidak ada prompt yang berulang sebelum
 * semua prompt lain keluar. Dihitung dari hari ke-0 supaya hasilnya deterministik.
 */
export function dailyRound(day: number = dayIndex(), n = ROUND_PROMPTS): Question[] {
  const ids = QUESTIONS.map((p) => p.id);
  const k = Math.min(n, ids.length);
  let epoch = 0;
  let pool: string[] = [];
  const refill = (avoid: Set<string>) => {
    const rand = mulberry32(0x5eed + epoch++);
    const a = ids.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    // Yang sudah keluar hari ini ditaruh paling belakang supaya tidak dobel dalam satu ronde.
    pool = [...a.filter((x) => !avoid.has(x)), ...a.filter((x) => avoid.has(x))];
  };
  refill(new Set());
  let today: string[] = [];
  for (let d = 0; d <= Math.max(0, day); d++) {
    today = [];
    while (today.length < k) {
      if (!pool.length) refill(new Set(today));
      const x = pool.shift()!;
      if (!today.includes(x)) today.push(x);
    }
  }
  return today.map((id) => QUESTION_BY_ID.get(id)!);
}

/* ---------------------------------------------------------------- daftar soal */

/** Harus sama urutannya dengan PROMPTS di lib/krillion.ts (dicek tests/test-krillion.ts): menentukan soal harian. */
export const QUESTIONS: Question[] = [
  { id: "hewan-kaki-empat", text: "Sebutkan nama hewan berkaki empat" },
  { id: "buah", text: "Sebutkan nama buah" },
  { id: "warna", text: "Sebutkan nama warna" },
  { id: "kota-indonesia", text: "Sebutkan nama kota di Indonesia" },
  { id: "makanan-indonesia", text: "Sebutkan makanan khas Indonesia" },
  { id: "profesi", text: "Sebutkan nama pekerjaan atau profesi" },
  { id: "alat-musik", text: "Sebutkan nama alat musik" },
  { id: "olahraga", text: "Sebutkan nama cabang olahraga" },
  { id: "sayuran", text: "Sebutkan nama sayuran" },
  { id: "negara", text: "Sebutkan nama negara" },
  { id: "hewan-laut", text: "Sebutkan hewan yang hidup di laut" },
  { id: "benda-dapur", text: "Sebutkan benda yang ada di dapur" },
  { id: "pakaian", text: "Sebutkan nama pakaian atau busana" },
  { id: "transportasi", text: "Sebutkan alat transportasi" },
  { id: "bagian-tubuh", text: "Sebutkan nama bagian tubuh" },
  { id: "minuman", text: "Sebutkan nama minuman" },
  { id: "tanaman-bunga", text: "Sebutkan nama bunga" },
  { id: "benda-sekolah", text: "Sebutkan benda yang ada di sekolah" },
  { id: "pahlawan", text: "Sebutkan nama pahlawan nasional Indonesia" },
  { id: "hewan-terbang", text: "Sebutkan hewan yang bisa terbang" },
  { id: "bumbu-dapur", text: "Sebutkan bumbu atau rempah dapur" },
  { id: "superhero-kartun", text: "Sebutkan nama tokoh kartun atau pahlawan super" },
  { id: "bahasa-daerah", text: "Sebutkan nama suku atau bahasa daerah di Indonesia" },
  { id: "planet-angkasa", text: "Sebutkan benda langit atau hal di luar angkasa" },
  { id: "hewan-peliharaan", text: "Sebutkan hewan peliharaan" },
  { id: "pelajaran", text: "Sebutkan mata pelajaran di sekolah" },
  { id: "barang-di-tas", text: "Sebutkan barang yang biasa ada di dalam tas" },
  { id: "kata-sifat", text: "Sebutkan kata sifat untuk manusia" },
  { id: "jajanan-pasar", text: "Sebutkan jajanan pasar atau kue tradisional Indonesia" },
  { id: "camilan", text: "Sebutkan makanan ringan atau camilan" },
  { id: "makanan-luar-negeri", text: "Sebutkan makanan dari luar negeri" },
  { id: "lauk-pauk", text: "Sebutkan lauk pauk teman makan nasi" },
  { id: "benda-kamar-tidur", text: "Sebutkan benda yang ada di kamar tidur" },
  { id: "benda-kamar-mandi", text: "Sebutkan benda yang ada di kamar mandi" },
  { id: "perabot-ruang-tamu", text: "Sebutkan benda atau perabot di ruang tamu" },
  { id: "alat-tukang", text: "Sebutkan alat tukang atau perkakas" },
  { id: "elektronik-rumah", text: "Sebutkan peralatan elektronik di rumah" },
  { id: "sarapan", text: "Sebutkan menu sarapan" },
  { id: "serangga", text: "Sebutkan nama serangga" },
  { id: "jenis-burung", text: "Sebutkan nama jenis burung" },
  { id: "reptil-amfibi", text: "Sebutkan nama reptil atau amfibi" },
  { id: "pohon", text: "Sebutkan nama pohon" },
  { id: "ikan-air-tawar", text: "Sebutkan nama ikan air tawar" },
  { id: "gunung", text: "Sebutkan nama gunung" },
  { id: "pulau", text: "Sebutkan nama pulau" },
  { id: "sungai-danau", text: "Sebutkan nama sungai atau danau" },
  { id: "fenomena-alam", text: "Sebutkan fenomena alam atau bencana alam" },
  { id: "ibu-kota", text: "Sebutkan nama ibu kota suatu negara" },
  { id: "aplikasi-hp", text: "Sebutkan nama aplikasi di HP" },
  { id: "game-populer", text: "Sebutkan nama game populer" },
  { id: "genre-musik", text: "Sebutkan genre atau aliran musik" },
  { id: "tarian-daerah", text: "Sebutkan nama tarian daerah di Indonesia" },
  { id: "rumah-adat", text: "Sebutkan nama rumah adat di Indonesia" },
  { id: "permainan-tradisional", text: "Sebutkan nama permainan tradisional" },
  { id: "merek-kendaraan", text: "Sebutkan merek mobil atau motor" },
  { id: "merek-hp-laptop", text: "Sebutkan merek HP atau laptop" },
  { id: "penyanyi-band-indonesia", text: "Sebutkan nama penyanyi atau band Indonesia" },
  { id: "merek-makanan-kemasan", text: "Sebutkan merek makanan atau minuman kemasan" },
  { id: "hobi", text: "Sebutkan nama hobi" },
  { id: "tempat-wisata", text: "Sebutkan nama tempat wisata di Indonesia" },
  { id: "benda-di-pantai", text: "Sebutkan benda atau hal yang ada di pantai" },
  { id: "hal-menakutkan", text: "Sebutkan hal yang bikin takut" },
  { id: "perasaan", text: "Sebutkan nama perasaan atau emosi" },
  { id: "kata-kerja", text: "Sebutkan kata kerja" },
  { id: "barang-camping", text: "Sebutkan barang yang dibawa saat camping" },
  { id: "mata-uang", text: "Sebutkan nama mata uang" },
  { id: "tempat-di-kota", text: "Sebutkan tempat umum yang ada di dalam kota" },
  { id: "benda-di-kantor", text: "Sebutkan benda yang ada di kantor" },
  { id: "nama-laki", text: "Sebutkan nama depan laki-laki Indonesia" },
  { id: "nama-perempuan", text: "Sebutkan nama depan perempuan Indonesia" },
  { id: "kabupaten", text: "Sebutkan nama kabupaten di Indonesia" },
  { id: "klub-bola", text: "Sebutkan nama klub sepak bola" },
  { id: "pesepak-bola", text: "Sebutkan nama pemain sepak bola" },
  { id: "film-indonesia", text: "Sebutkan judul film Indonesia" },
  { id: "film-luar", text: "Sebutkan judul film Hollywood atau mancanegara" },
  { id: "anime", text: "Sebutkan judul anime atau manga" },
  { id: "aktor-indonesia", text: "Sebutkan nama aktor atau aktris Indonesia" },
  { id: "tokoh-dunia", text: "Sebutkan nama tokoh terkenal dunia" },
  { id: "ilmuwan", text: "Sebutkan nama ilmuwan atau penemu" },
  { id: "kerajaan", text: "Sebutkan nama kerajaan atau kekaisaran dalam sejarah" },
  { id: "tokoh-wayang", text: "Sebutkan nama tokoh wayang" },
  { id: "cerita-rakyat", text: "Sebutkan judul cerita rakyat atau dongeng" },
  { id: "dewa", text: "Sebutkan nama dewa atau dewi dari mitologi mana pun" },
  { id: "makhluk-mitos", text: "Sebutkan makhluk mitos atau hantu" },
  { id: "novel-buku", text: "Sebutkan judul novel atau buku terkenal" },
  { id: "merek-fashion", text: "Sebutkan merek pakaian, sepatu, atau aksesori" },
  { id: "merek-kosmetik", text: "Sebutkan merek kosmetik, skincare, atau perawatan tubuh" },
  { id: "bank", text: "Sebutkan nama bank atau layanan keuangan" },
  { id: "universitas", text: "Sebutkan nama universitas atau kampus" },
  { id: "acara-tv", text: "Sebutkan nama acara TV atau serial Indonesia" },
  { id: "bahasa-dunia", text: "Sebutkan nama bahasa di dunia" },
  { id: "penyakit", text: "Sebutkan nama penyakit atau gangguan kesehatan" },
  { id: "obat", text: "Sebutkan nama obat atau merek obat" },
  { id: "unsur-senyawa", text: "Sebutkan nama unsur atau senyawa kimia" },
  { id: "batu-mineral", text: "Sebutkan nama batu mulia, mineral, atau batuan" },
  { id: "dinosaurus", text: "Sebutkan nama dinosaurus atau hewan purba" },
  { id: "ras-hewan", text: "Sebutkan ras kucing atau anjing" },
  { id: "istilah-komputer", text: "Sebutkan istilah atau komponen komputer" },
  { id: "istilah-bola", text: "Sebutkan istilah dalam sepak bola" },
  { id: "istilah-ekonomi", text: "Sebutkan istilah ekonomi atau keuangan" },
  { id: "landmark", text: "Sebutkan bangunan atau monumen terkenal di dunia" },
  { id: "senjata", text: "Sebutkan nama senjata, tradisional maupun modern" },
  { id: "benda-bulat", text: "Sebutkan benda yang berbentuk bulat" },
  { id: "benda-putih", text: "Sebutkan benda yang berwarna putih" },
  { id: "benda-kayu", text: "Sebutkan benda yang terbuat dari kayu" },
  { id: "benda-plastik", text: "Sebutkan benda yang terbuat dari plastik" },
  { id: "benda-logam", text: "Sebutkan benda yang terbuat dari logam" },
  { id: "benda-tajam", text: "Sebutkan benda yang tajam atau runcing" },
  { id: "benda-empuk", text: "Sebutkan benda yang empuk atau lembut" },
  { id: "benda-bunyi", text: "Sebutkan benda yang bisa mengeluarkan bunyi" },
  { id: "pesta-ulang-tahun", text: "Sebutkan benda atau hal yang ada di pesta ulang tahun" },
  { id: "pernikahan", text: "Sebutkan benda atau hal yang ada di acara pernikahan" },
  { id: "pasar", text: "Sebutkan barang atau hal yang bisa ditemui di pasar tradisional" },
  { id: "minimarket", text: "Sebutkan barang yang dijual di minimarket" },
  { id: "di-mobil", text: "Sebutkan bagian atau benda yang ada di mobil" },
  { id: "rumah-sakit", text: "Sebutkan benda atau alat yang ada di rumah sakit" },
  { id: "perlengkapan-bayi", text: "Sebutkan perlengkapan atau kebutuhan bayi" },
  { id: "alat-olahraga", text: "Sebutkan peralatan olahraga" },
  { id: "kebun-sawah", text: "Sebutkan benda atau hal yang ada di sawah atau kebun" },
  { id: "di-bandara", text: "Sebutkan benda atau hal yang ada di bandara" },
  { id: "di-hutan", text: "Sebutkan benda atau hal yang ada di hutan" },
  { id: "taman-hiburan", text: "Sebutkan wahana atau hal di taman hiburan atau pasar malam" },
  { id: "di-stadion", text: "Sebutkan benda atau hal yang ada di stadion" },
  { id: "di-restoran", text: "Sebutkan benda atau hal yang ada di restoran" },
  { id: "di-masjid", text: "Sebutkan benda atau hal yang ada di masjid" },
  { id: "di-jalan", text: "Sebutkan benda atau hal yang ada di jalan raya" },
  { id: "di-desa", text: "Sebutkan benda atau hal yang identik dengan pedesaan" },
  { id: "hadiah", text: "Sebutkan barang yang cocok dijadikan hadiah atau kado" },
  { id: "bahan-kue", text: "Sebutkan bahan atau alat untuk membuat kue" },
  { id: "kain-motif", text: "Sebutkan jenis kain atau motif batik" },
  { id: "panggilan", text: "Sebutkan kata sapaan atau panggilan untuk seseorang" },
  { id: "benda-merah", text: "Sebutkan benda yang berwarna merah" },
  { id: "benda-dingin", text: "Sebutkan hal atau benda yang identik dengan dingin" },
  { id: "benda-panas", text: "Sebutkan hal atau benda yang panas" },
  { id: "di-perpustakaan", text: "Sebutkan benda atau hal yang ada di perpustakaan" },
  { id: "benda-beroda", text: "Sebutkan benda yang memiliki roda" },
];
const QUESTION_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

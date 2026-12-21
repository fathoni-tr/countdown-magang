// Mothshot: satu tebakan untuk tiap fakta, lima soal per ronde. Makin dekat
// tebakanmu, makin tinggi ngengat terbang: Taman → Atap → … → Bulan.
// Bank soal: fakta yang angkanya mapan dan mudah dicek.

export type Cat =
  | "ALAM" | "ANTARIKSA" | "BANGUNAN" | "BUDAYA" | "DUNIA" | "GEOGRAFI" | "MUSIK"
  | "NEGARA" | "OLAHRAGA" | "PERMAINAN" | "SAINS" | "SEJARAH" | "TRANSPORTASI" | "TUBUH" | "WAKTU";

export type Fact = { q: string; a: number; unit: string; cat: Cat; note: string };

/** Jumlah soal per ronde. */
export const ROUND = 5;
/** Poin maksimal per soal (ngengat sampai Bulan). */
export const MAX_POINTS = 200;
export const FACTS: Fact[] = [
  // Indonesia: monumen & bangunan
  { q: "Berapa tinggi Monumen Nasional (Monas) di Jakarta?", a: 132, unit: "meter", cat: "BANGUNAN", note: "Tugu Monas setinggi 132 m, dibuka untuk umum tahun 1975." },
  { q: "Berapa kilogram emas yang melapisi lidah api di puncak Monas?", a: 50, unit: "kg", cat: "SEJARAH", note: "Awalnya 35 kg, ditambah menjadi 50 kg pada 1995 (Pemprov DKI)." },
  { q: "Berapa jumlah arca Buddha di Candi Borobudur?", a: 504, unit: "arca", cat: "BUDAYA", note: "Borobudur memiliki 504 arca Buddha (UNESCO / Balai Konservasi Borobudur)." },
  { q: "Berapa jumlah panel relief di Candi Borobudur?", a: 2672, unit: "panel", cat: "BUDAYA", note: "2.672 panel relief: 1.460 naratif dan 1.212 dekoratif." },
  { q: "Berapa jumlah stupa berterawang (berlubang) di teras melingkar Borobudur?", a: 72, unit: "stupa", cat: "BUDAYA", note: "72 stupa berterawang mengelilingi satu stupa induk." },
  { q: "Berapa tinggi Candi Borobudur saat ini?", a: 35, unit: "meter", cat: "BANGUNAN", note: "Sekitar 35 m sekarang; tinggi aslinya diperkirakan 42 m." },
  { q: "Berapa tinggi candi utama (Candi Siwa) di kompleks Prambanan?", a: 47, unit: "meter", cat: "BANGUNAN", note: "Candi Siwa Prambanan setinggi 47 m." },
  { q: "Berapa tinggi total patung Garuda Wisnu Kencana (GWK) di Bali beserta alasnya?", a: 121, unit: "meter", cat: "BANGUNAN", note: "Patung 75 m di atas alas 46 m, total 121 m (diresmikan 2018)." },
  { q: "Berapa panjang Jembatan Suramadu?", a: 5438, unit: "meter", cat: "BANGUNAN", note: "Suramadu yang menghubungkan Surabaya–Madura panjangnya 5.438 m." },
  { q: "Berapa kapasitas kursi Stadion Utama Gelora Bung Karno setelah renovasi 2018?", a: 77193, unit: "kursi", cat: "OLAHRAGA", note: "GBK berkapasitas 77.193 kursi setelah renovasi untuk Asian Games 2018." },
  { q: "Berapa tinggi Autograph Tower, gedung tertinggi di Indonesia?", a: 383, unit: "meter", cat: "BANGUNAN", note: "Autograph Tower (Thamrin Nine, Jakarta) tingginya sekitar 382,9 m." },
  { q: "Berapa luas Kebun Raya Bogor?", a: 87, unit: "hektare", cat: "ALAM", note: "Kebun Raya Bogor luasnya sekitar 87 ha (BRIN)." },

  // Indonesia: alam & geografi
  { q: "Berapa jumlah pulau di Indonesia menurut data Kemendagri?", a: 17504, unit: "pulau", cat: "GEOGRAFI", note: "Angka yang paling sering dipakai: 17.504 pulau." },
  { q: "Berapa jumlah provinsi di Indonesia saat ini?", a: 38, unit: "provinsi", cat: "NEGARA", note: "38 provinsi sejak pemekaran Papua tahun 2022." },
  { q: "Berapa jumlah provinsi Indonesia saat awal kemerdekaan tahun 1945?", a: 8, unit: "provinsi", cat: "SEJARAH", note: "Sidang PPKI 19 Agustus 1945 menetapkan 8 provinsi." },
  { q: "Berapa luas daratan Indonesia?", a: 1904569, unit: "km²", cat: "GEOGRAFI", note: "Luas daratan Indonesia sekitar 1.904.569 km²." },
  { q: "Berapa tinggi Puncak Jaya (Carstensz) di Papua, puncak tertinggi Indonesia?", a: 4884, unit: "meter", cat: "GEOGRAFI", note: "Puncak Jaya: 4.884 m di atas permukaan laut." },
  { q: "Berapa tinggi Gunung Kerinci, gunung api tertinggi di Indonesia?", a: 3805, unit: "meter", cat: "GEOGRAFI", note: "Kerinci di Jambi–Sumatra Barat: 3.805 m." },
  { q: "Berapa tinggi Gunung Rinjani di Lombok?", a: 3726, unit: "meter", cat: "GEOGRAFI", note: "Rinjani: 3.726 m, tertinggi kedua di antara gunung api Indonesia." },
  { q: "Berapa tinggi Gunung Semeru, puncak tertinggi di Pulau Jawa?", a: 3676, unit: "meter", cat: "GEOGRAFI", note: "Puncak Mahameru, Semeru: 3.676 m." },
  { q: "Berapa tinggi Gunung Bromo?", a: 2329, unit: "meter", cat: "GEOGRAFI", note: "Bromo di kawasan Tengger: 2.329 m." },
  { q: "Berapa tinggi Gunung Tambora sekarang (setelah letusan 1815)?", a: 2850, unit: "meter", cat: "SEJARAH", note: "Sekitar 2.850 m; sebelum letusan 1815 diduga lebih dari 4.000 m." },
  { q: "Berapa jumlah korban jiwa letusan Krakatau tahun 1883?", a: 36417, unit: "jiwa", cat: "SEJARAH", note: "Angka resmi yang tercatat: 36.417 korban jiwa, sebagian besar akibat tsunami." },
  { q: "Berapa jumlah gunung api aktif di Indonesia?", a: 127, unit: "gunung", cat: "ALAM", note: "Indonesia memiliki 127 gunung api aktif (PVMBG)." },
  { q: "Berapa luas Danau Toba?", a: 1130, unit: "km²", cat: "ALAM", note: "Danau Toba, danau vulkanik terbesar di dunia, luasnya sekitar 1.130 km²." },
  { q: "Berapa kedalaman maksimum Danau Toba?", a: 505, unit: "meter", cat: "ALAM", note: "Titik terdalam Danau Toba sekitar 505 m." },
  { q: "Berapa panjang Sungai Kapuas, sungai terpanjang di Indonesia?", a: 1143, unit: "km", cat: "GEOGRAFI", note: "Kapuas di Kalimantan Barat: sekitar 1.143 km." },
  { q: "Berapa panjang Sungai Mahakam di Kalimantan Timur?", a: 920, unit: "km", cat: "GEOGRAFI", note: "Mahakam panjangnya sekitar 920 km." },
  { q: "Berapa panjang Bengawan Solo, sungai terpanjang di Pulau Jawa?", a: 548, unit: "km", cat: "GEOGRAFI", note: "Bengawan Solo: sekitar 548 km." },
  { q: "Berapa luas Pulau Kalimantan (Borneo) seluruhnya?", a: 743330, unit: "km²", cat: "GEOGRAFI", note: "Pulau terbesar ketiga di dunia, sekitar 743.330 km²." },
  { q: "Berapa luas Pulau Sumatra?", a: 473481, unit: "km²", cat: "GEOGRAFI", note: "Sumatra: sekitar 473.481 km², pulau terbesar keenam dunia." },
  { q: "Berapa luas Pulau Papua (Nugini) seluruhnya?", a: 785753, unit: "km²", cat: "GEOGRAFI", note: "Pulau terbesar kedua di dunia setelah Greenland: sekitar 785.753 km²." },
  { q: "Berapa luas daratan Provinsi DKI Jakarta?", a: 661.5, unit: "km²", cat: "GEOGRAFI", note: "Daratan DKI Jakarta sekitar 661,5 km² (BPS)." },
  { q: "Berapa luas Taman Nasional Komodo?", a: 1733, unit: "km²", cat: "ALAM", note: "Sekitar 1.733 km² daratan dan perairan (UNESCO)." },

  // Indonesia: masyarakat & negara
  { q: "Berapa jumlah penduduk Indonesia menurut Sensus Penduduk 2020?", a: 270.2, unit: "juta jiwa", cat: "NEGARA", note: "SP2020 (BPS): 270,20 juta jiwa." },
  { q: "Berapa jumlah suku bangsa di Indonesia menurut BPS (Sensus 2010)?", a: 1340, unit: "suku", cat: "BUDAYA", note: "Sensus Penduduk 2010 mencatat 1.340 suku bangsa." },
  { q: "Berapa jumlah bahasa daerah di Indonesia menurut Badan Bahasa?", a: 718, unit: "bahasa", cat: "BUDAYA", note: "Badan Pengembangan dan Pembinaan Bahasa mencatat 718 bahasa daerah." },
  { q: "Berapa jumlah kursi anggota DPR RI periode 2024–2029?", a: 580, unit: "kursi", cat: "NEGARA", note: "DPR RI 2024–2029 beranggotakan 580 orang." },
  { q: "Berapa jumlah pasal UUD 1945 yang asli (sebelum amandemen)?", a: 37, unit: "pasal", cat: "SEJARAH", note: "UUD 1945 asli terdiri atas 37 pasal." },
  { q: "Berapa helai bulu pada leher burung Garuda Pancasila?", a: 45, unit: "helai", cat: "NEGARA", note: "17 (sayap) – 8 (ekor) – 19 (pangkal ekor) – 45 (leher): 17-8-1945." },
  { q: "Berapa helai bulu pada pangkal ekor burung Garuda Pancasila?", a: 19, unit: "helai", cat: "NEGARA", note: "Pangkal ekor berbulu 19 helai, melambangkan tahun 19(45)." },
  { q: "Berapa jumlah aksara dasar (carakan) dalam aksara Jawa?", a: 20, unit: "aksara", cat: "BUDAYA", note: "Ha-na-ca-ra-ka … ma-ga-ba-tha-nga: 20 aksara dasar." },
  { q: "Berapa kecepatan operasional maksimum kereta cepat Whoosh (Jakarta–Bandung)?", a: 350, unit: "km/jam", cat: "TRANSPORTASI", note: "Whoosh dirancang dan dioperasikan hingga 350 km/jam." },
  { q: "Berapa panjang jalur kereta cepat Whoosh Jakarta–Bandung?", a: 142.3, unit: "km", cat: "TRANSPORTASI", note: "Jalur Halim–Tegalluar sepanjang sekitar 142,3 km." },
  { q: "Berapa jumlah stasiun MRT Jakarta fase 1 (Lebak Bulus–Bundaran HI)?", a: 13, unit: "stasiun", cat: "TRANSPORTASI", note: "Fase 1 (2019): 7 stasiun layang dan 6 stasiun bawah tanah." },
  { q: "Berapa panjang jalur MRT Jakarta fase 1 (Lebak Bulus–Bundaran HI)?", a: 15.7, unit: "km", cat: "TRANSPORTASI", note: "Lintasan fase 1 sepanjang sekitar 15,7 km." },

  // Dunia
  { q: "Berapa tinggi Gunung Everest menurut pengukuran 2020?", a: 8849, unit: "meter", cat: "DUNIA", note: "Pengukuran bersama Nepal–Tiongkok 2020: 8.848,86 m." },
  { q: "Berapa tinggi Gunung Kilimanjaro, puncak tertinggi Afrika?", a: 5895, unit: "meter", cat: "DUNIA", note: "Puncak Uhuru, Kilimanjaro: 5.895 m." },
  { q: "Berapa tinggi Gunung Fuji di Jepang?", a: 3776, unit: "meter", cat: "DUNIA", note: "Fuji-san: 3.776 m." },
  { q: "Berapa kedalaman Challenger Deep di Palung Mariana?", a: 10935, unit: "meter", cat: "ALAM", note: "Sekitar 10.900–11.000 m; titik terdalam samudra yang diketahui." },
  { q: "Berapa panjang Sungai Nil?", a: 6650, unit: "km", cat: "DUNIA", note: "Nil, sungai terpanjang di dunia: sekitar 6.650 km." },
  { q: "Berapa panjang total Tembok Besar Tiongkok (semua cabangnya)?", a: 21196, unit: "km", cat: "SEJARAH", note: "Survei pemerintah Tiongkok 2012: 21.196 km." },
  { q: "Berapa tinggi Burj Khalifa di Dubai?", a: 828, unit: "meter", cat: "BANGUNAN", note: "Gedung tertinggi di dunia sejak 2010: 828 m." },
  { q: "Berapa tinggi Menara Petronas di Kuala Lumpur?", a: 452, unit: "meter", cat: "BANGUNAN", note: "Menara Kembar Petronas: 451,9 m." },
  { q: "Berapa tinggi Menara Eiffel saat ini (dengan antena)?", a: 330, unit: "meter", cat: "BANGUNAN", note: "Awalnya 300 m (1889); kini sekitar 330 m dengan antena." },
  { q: "Berapa jumlah negara anggota PBB?", a: 193, unit: "negara", cat: "DUNIA", note: "193 negara anggota sejak Sudan Selatan bergabung tahun 2011." },
  { q: "Berapa jumlah penduduk dunia yang tercapai pada November 2022?", a: 8, unit: "miliar jiwa", cat: "DUNIA", note: "PBB menetapkan 15 November 2022 sebagai hari penduduk ke-8 miliar." },
  { q: "Berapa jumlah bintang pada bendera Amerika Serikat?", a: 50, unit: "bintang", cat: "DUNIA", note: "Satu bintang untuk tiap negara bagian: 50." },

  // Sains & tubuh
  { q: "Berapa jumlah tulang pada kerangka manusia dewasa?", a: 206, unit: "tulang", cat: "TUBUH", note: "Orang dewasa memiliki 206 tulang; bayi lahir dengan sekitar 270." },
  { q: "Berapa jumlah tulang pada satu tangan manusia (termasuk pergelangan)?", a: 27, unit: "tulang", cat: "TUBUH", note: "8 karpal, 5 metakarpal, dan 14 falang = 27." },
  { q: "Berapa jumlah gigi permanen orang dewasa (termasuk gigi bungsu)?", a: 32, unit: "gigi", cat: "TUBUH", note: "32 gigi permanen; gigi susu hanya 20." },
  { q: "Berapa jumlah kromosom dalam sel tubuh manusia?", a: 46, unit: "kromosom", cat: "TUBUH", note: "23 pasang, jadi 46 kromosom." },
  { q: "Berapa kecepatan cahaya dalam ruang hampa?", a: 299792, unit: "km/detik", cat: "SAINS", note: "Tepatnya 299.792,458 km/detik." },
  { q: "Berapa kecepatan suara di udara pada suhu 20 °C?", a: 343, unit: "meter/detik", cat: "SAINS", note: "Sekitar 343 m/detik di udara kering 20 °C." },
  { q: "Berapa jarak rata-rata Bumi ke Bulan?", a: 384400, unit: "km", cat: "ANTARIKSA", note: "Rata-rata 384.400 km (NASA)." },
  { q: "Berapa jarak rata-rata Bumi ke Matahari?", a: 149.6, unit: "juta km", cat: "ANTARIKSA", note: "Satu satuan astronomi ≈ 149,6 juta km." },
  { q: "Berapa diameter Bumi di khatulistiwa?", a: 12756, unit: "km", cat: "ANTARIKSA", note: "Sekitar 12.756 km di khatulistiwa (12.742 km rata-rata)." },
  { q: "Berapa keliling Bumi di garis khatulistiwa?", a: 40075, unit: "km", cat: "ANTARIKSA", note: "Keliling khatulistiwa sekitar 40.075 km." },
  { q: "Berapa diameter Bulan?", a: 3474, unit: "km", cat: "ANTARIKSA", note: "Bulan berdiameter sekitar 3.474 km (NASA)." },
  { q: "Berapa diameter Matahari?", a: 1392700, unit: "km", cat: "ANTARIKSA", note: "Sekitar 1,39 juta km, kira-kira 109 kali diameter Bumi." },
  { q: "Berapa suhu permukaan Matahari dalam kelvin?", a: 5772, unit: "K", cat: "ANTARIKSA", note: "Suhu efektif permukaan (fotosfer) Matahari: 5.772 K." },
  { q: "Berapa hari Bumi yang dibutuhkan Mars untuk sekali mengelilingi Matahari?", a: 687, unit: "hari", cat: "ANTARIKSA", note: "Satu tahun Mars = 687 hari Bumi." },
  { q: "Berapa kecepatan rata-rata Bumi mengelilingi Matahari?", a: 29.78, unit: "km/detik", cat: "ANTARIKSA", note: "Sekitar 29,78 km/detik, lebih dari 107.000 km/jam." },
  { q: "Berapa perkiraan usia Bumi?", a: 4.54, unit: "miliar tahun", cat: "SAINS", note: "Sekitar 4,54 miliar tahun berdasarkan penanggalan radiometrik." },
  { q: "Berapa perkiraan usia alam semesta?", a: 13.8, unit: "miliar tahun", cat: "ANTARIKSA", note: "Sekitar 13,8 miliar tahun (misi Planck)." },
  { q: "Berapa jumlah unsur kimia dalam tabel periodik saat ini?", a: 118, unit: "unsur", cat: "SAINS", note: "118 unsur telah dikonfirmasi IUPAC; terakhir oganeson (118)." },
  { q: "Berapa titik lebur besi murni?", a: 1538, unit: "°C", cat: "SAINS", note: "Besi murni melebur pada sekitar 1.538 °C." },
  { q: "Berapa titik didih air di permukaan laut dalam derajat Fahrenheit?", a: 212, unit: "°F", cat: "SAINS", note: "100 °C = 212 °F." },

  // Olahraga, waktu & lain-lain
  { q: "Berapa panjang lintasan lari maraton?", a: 42195, unit: "meter", cat: "OLAHRAGA", note: "Jarak resmi maraton: 42,195 km." },
  { q: "Berapa tinggi ring basket dari lantai?", a: 305, unit: "cm", cat: "OLAHRAGA", note: "Ring basket dipasang 3,05 m (10 kaki) dari lantai." },
  { q: "Berapa tinggi net bulu tangkis di bagian tengah lapangan?", a: 152.4, unit: "cm", cat: "OLAHRAGA", note: "1,524 m di tengah dan 1,55 m di tiang (BWF)." },
  { q: "Berapa panjang kolam renang standar Olimpiade?", a: 50, unit: "meter", cat: "OLAHRAGA", note: "Kolam Olimpiade: 50 m × 25 m." },
  { q: "Berapa jumlah tuts pada piano standar?", a: 88, unit: "tuts", cat: "MUSIK", note: "52 tuts putih dan 36 tuts hitam." },
  { q: "Berapa jumlah kotak pada papan catur?", a: 64, unit: "kotak", cat: "PERMAINAN", note: "Papan 8 × 8 = 64 kotak." },
  { q: "Berapa jumlah kartu dalam satu set kartu remi (tanpa joker)?", a: 52, unit: "kartu", cat: "PERMAINAN", note: "4 jenis × 13 kartu = 52." },
  { q: "Berapa jumlah detik dalam satu hari?", a: 86400, unit: "detik", cat: "WAKTU", note: "24 × 60 × 60 = 86.400 detik." },
  { q: "Berapa jumlah menit dalam satu minggu?", a: 10080, unit: "menit", cat: "WAKTU", note: "7 × 24 × 60 = 10.080 menit." },
  { q: "Berapa jumlah jam dalam satu tahun biasa (365 hari)?", a: 8760, unit: "jam", cat: "WAKTU", note: "365 × 24 = 8.760 jam." },

  // Tambahan olahraga
  { q: "Berapa detik rekor dunia lari 100 meter putra milik Usain Bolt?", a: 9.58, unit: "detik", cat: "OLAHRAGA", note: "Usain Bolt mencatat 9,58 detik di Berlin, 2009." },
  { q: "Berapa lebar gawang sepak bola standar FIFA?", a: 732, unit: "cm", cat: "OLAHRAGA", note: "Gawang selebar 7,32 m (8 yard) dan setinggi 2,44 m." },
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

/** Pilih n soal berbeda: utamakan yang belum pernah keluar, lalu kategori yang beragam. */
export function pickRound(seen: number[], n: number = ROUND, rnd: () => number = Math.random): number[] {
  const s = new Set(seen);
  const out: number[] = [];
  const cats = new Set<Cat>();
  for (let k = 0; k < n && k < FACTS.length; k++) {
    const free = FACTS.map((_, i) => i).filter((i) => !out.includes(i));
    const fresh = free.filter((i) => !s.has(i));
    let pool = fresh.length ? fresh : free;
    const varied = pool.filter((i) => !cats.has(FACTS[i].cat));
    if (varied.length) pool = varied;
    const i = pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
    out.push(i);
    cats.add(FACTS[i].cat);
  }
  return out;
}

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

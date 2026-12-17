// Mothshot: tebak angka dari sebuah fakta. Tiap tebakan diberi arah (lebih
// tinggi / lebih rendah) dan seberapa dekat -- ngengat makin dekat ke lampu.
// Bank soal: fakta yang angkanya mapan dan mudah dicek. Angka yang sering
// sedikit berbeda antarsumber ditoleransi oleh ambang menang 5%.

export type Fact = { q: string; a: number; unit: string; note: string };

export const TRIES = 6;
/** Tebakan dianggap kena bila selisihnya paling banyak 5% dari jawaban. */
export const WIN_ERR = 0.05;

export const FACTS: Fact[] = [
  // Indonesia: monumen & bangunan
  { q: "Berapa tinggi Monumen Nasional (Monas) di Jakarta?", a: 132, unit: "meter", note: "Tugu Monas setinggi 132 m, dibuka untuk umum tahun 1975." },
  { q: "Berapa kilogram emas yang melapisi lidah api di puncak Monas?", a: 50, unit: "kg", note: "Awalnya 35 kg, ditambah menjadi 50 kg pada 1995 (Pemprov DKI)." },
  { q: "Berapa jumlah arca Buddha di Candi Borobudur?", a: 504, unit: "arca", note: "Borobudur memiliki 504 arca Buddha (UNESCO / Balai Konservasi Borobudur)." },
  { q: "Berapa jumlah panel relief di Candi Borobudur?", a: 2672, unit: "panel", note: "2.672 panel relief: 1.460 naratif dan 1.212 dekoratif." },
  { q: "Berapa jumlah stupa berterawang (berlubang) di teras melingkar Borobudur?", a: 72, unit: "stupa", note: "72 stupa berterawang mengelilingi satu stupa induk." },
  { q: "Berapa tinggi Candi Borobudur saat ini?", a: 35, unit: "meter", note: "Sekitar 35 m sekarang; tinggi aslinya diperkirakan 42 m." },
  { q: "Berapa tinggi candi utama (Candi Siwa) di kompleks Prambanan?", a: 47, unit: "meter", note: "Candi Siwa Prambanan setinggi 47 m." },
  { q: "Berapa tinggi total patung Garuda Wisnu Kencana (GWK) di Bali beserta alasnya?", a: 121, unit: "meter", note: "Patung 75 m di atas alas 46 m, total 121 m (diresmikan 2018)." },
  { q: "Berapa panjang Jembatan Suramadu?", a: 5438, unit: "meter", note: "Suramadu yang menghubungkan Surabaya–Madura panjangnya 5.438 m." },
  { q: "Berapa kapasitas kursi Stadion Utama Gelora Bung Karno setelah renovasi 2018?", a: 77193, unit: "kursi", note: "GBK berkapasitas 77.193 kursi setelah renovasi untuk Asian Games 2018." },
  { q: "Berapa tinggi Autograph Tower, gedung tertinggi di Indonesia?", a: 383, unit: "meter", note: "Autograph Tower (Thamrin Nine, Jakarta) tingginya sekitar 382,9 m." },
  { q: "Berapa luas Kebun Raya Bogor?", a: 87, unit: "hektare", note: "Kebun Raya Bogor luasnya sekitar 87 ha (BRIN)." },

  // Indonesia: alam & geografi
  { q: "Berapa jumlah pulau di Indonesia menurut data Kemendagri?", a: 17504, unit: "pulau", note: "Angka yang paling sering dipakai: 17.504 pulau." },
  { q: "Berapa jumlah provinsi di Indonesia saat ini?", a: 38, unit: "provinsi", note: "38 provinsi sejak pemekaran Papua tahun 2022." },
  { q: "Berapa jumlah provinsi Indonesia saat awal kemerdekaan tahun 1945?", a: 8, unit: "provinsi", note: "Sidang PPKI 19 Agustus 1945 menetapkan 8 provinsi." },
  { q: "Berapa luas daratan Indonesia?", a: 1904569, unit: "km²", note: "Luas daratan Indonesia sekitar 1.904.569 km²." },
  { q: "Berapa tinggi Puncak Jaya (Carstensz) di Papua, puncak tertinggi Indonesia?", a: 4884, unit: "meter", note: "Puncak Jaya: 4.884 m di atas permukaan laut." },
  { q: "Berapa tinggi Gunung Kerinci, gunung api tertinggi di Indonesia?", a: 3805, unit: "meter", note: "Kerinci di Jambi–Sumatra Barat: 3.805 m." },
  { q: "Berapa tinggi Gunung Rinjani di Lombok?", a: 3726, unit: "meter", note: "Rinjani: 3.726 m, tertinggi kedua di antara gunung api Indonesia." },
  { q: "Berapa tinggi Gunung Semeru, puncak tertinggi di Pulau Jawa?", a: 3676, unit: "meter", note: "Puncak Mahameru, Semeru: 3.676 m." },
  { q: "Berapa tinggi Gunung Bromo?", a: 2329, unit: "meter", note: "Bromo di kawasan Tengger: 2.329 m." },
  { q: "Berapa tinggi Gunung Tambora sekarang (setelah letusan 1815)?", a: 2850, unit: "meter", note: "Sekitar 2.850 m; sebelum letusan 1815 diduga lebih dari 4.000 m." },
  { q: "Berapa jumlah korban jiwa letusan Krakatau tahun 1883?", a: 36417, unit: "jiwa", note: "Angka resmi yang tercatat: 36.417 korban jiwa, sebagian besar akibat tsunami." },
  { q: "Berapa jumlah gunung api aktif di Indonesia?", a: 127, unit: "gunung", note: "Indonesia memiliki 127 gunung api aktif (PVMBG)." },
  { q: "Berapa luas Danau Toba?", a: 1130, unit: "km²", note: "Danau Toba, danau vulkanik terbesar di dunia, luasnya sekitar 1.130 km²." },
  { q: "Berapa kedalaman maksimum Danau Toba?", a: 505, unit: "meter", note: "Titik terdalam Danau Toba sekitar 505 m." },
  { q: "Berapa panjang Sungai Kapuas, sungai terpanjang di Indonesia?", a: 1143, unit: "km", note: "Kapuas di Kalimantan Barat: sekitar 1.143 km." },
  { q: "Berapa panjang Sungai Mahakam di Kalimantan Timur?", a: 920, unit: "km", note: "Mahakam panjangnya sekitar 920 km." },
  { q: "Berapa panjang Bengawan Solo, sungai terpanjang di Pulau Jawa?", a: 548, unit: "km", note: "Bengawan Solo: sekitar 548 km." },
  { q: "Berapa luas Pulau Kalimantan (Borneo) seluruhnya?", a: 743330, unit: "km²", note: "Pulau terbesar ketiga di dunia, sekitar 743.330 km²." },
  { q: "Berapa luas Pulau Sumatra?", a: 473481, unit: "km²", note: "Sumatra: sekitar 473.481 km², pulau terbesar keenam dunia." },
  { q: "Berapa luas Pulau Papua (Nugini) seluruhnya?", a: 785753, unit: "km²", note: "Pulau terbesar kedua di dunia setelah Greenland: sekitar 785.753 km²." },
  { q: "Berapa luas daratan Provinsi DKI Jakarta?", a: 661.5, unit: "km²", note: "Daratan DKI Jakarta sekitar 661,5 km² (BPS)." },
  { q: "Berapa luas Taman Nasional Komodo?", a: 1733, unit: "km²", note: "Sekitar 1.733 km² daratan dan perairan (UNESCO)." },

  // Indonesia: masyarakat & negara
  { q: "Berapa jumlah penduduk Indonesia menurut Sensus Penduduk 2020?", a: 270.2, unit: "juta jiwa", note: "SP2020 (BPS): 270,20 juta jiwa." },
  { q: "Berapa jumlah suku bangsa di Indonesia menurut BPS (Sensus 2010)?", a: 1340, unit: "suku", note: "Sensus Penduduk 2010 mencatat 1.340 suku bangsa." },
  { q: "Berapa jumlah bahasa daerah di Indonesia menurut Badan Bahasa?", a: 718, unit: "bahasa", note: "Badan Pengembangan dan Pembinaan Bahasa mencatat 718 bahasa daerah." },
  { q: "Berapa jumlah kursi anggota DPR RI periode 2024–2029?", a: 580, unit: "kursi", note: "DPR RI 2024–2029 beranggotakan 580 orang." },
  { q: "Berapa jumlah pasal UUD 1945 yang asli (sebelum amandemen)?", a: 37, unit: "pasal", note: "UUD 1945 asli terdiri atas 37 pasal." },
  { q: "Berapa helai bulu pada leher burung Garuda Pancasila?", a: 45, unit: "helai", note: "17 (sayap) – 8 (ekor) – 19 (pangkal ekor) – 45 (leher): 17-8-1945." },
  { q: "Berapa helai bulu pada pangkal ekor burung Garuda Pancasila?", a: 19, unit: "helai", note: "Pangkal ekor berbulu 19 helai, melambangkan tahun 19(45)." },
  { q: "Berapa jumlah aksara dasar (carakan) dalam aksara Jawa?", a: 20, unit: "aksara", note: "Ha-na-ca-ra-ka … ma-ga-ba-tha-nga: 20 aksara dasar." },
  { q: "Berapa kecepatan operasional maksimum kereta cepat Whoosh (Jakarta–Bandung)?", a: 350, unit: "km/jam", note: "Whoosh dirancang dan dioperasikan hingga 350 km/jam." },
  { q: "Berapa panjang jalur kereta cepat Whoosh Jakarta–Bandung?", a: 142.3, unit: "km", note: "Jalur Halim–Tegalluar sepanjang sekitar 142,3 km." },
  { q: "Berapa jumlah stasiun MRT Jakarta fase 1 (Lebak Bulus–Bundaran HI)?", a: 13, unit: "stasiun", note: "Fase 1 (2019): 7 stasiun layang dan 6 stasiun bawah tanah." },
  { q: "Berapa panjang jalur MRT Jakarta fase 1 (Lebak Bulus–Bundaran HI)?", a: 15.7, unit: "km", note: "Lintasan fase 1 sepanjang sekitar 15,7 km." },

  // Dunia
  { q: "Berapa tinggi Gunung Everest menurut pengukuran 2020?", a: 8849, unit: "meter", note: "Pengukuran bersama Nepal–Tiongkok 2020: 8.848,86 m." },
  { q: "Berapa tinggi Gunung Kilimanjaro, puncak tertinggi Afrika?", a: 5895, unit: "meter", note: "Puncak Uhuru, Kilimanjaro: 5.895 m." },
  { q: "Berapa tinggi Gunung Fuji di Jepang?", a: 3776, unit: "meter", note: "Fuji-san: 3.776 m." },
  { q: "Berapa kedalaman Challenger Deep di Palung Mariana?", a: 10935, unit: "meter", note: "Sekitar 10.900–11.000 m; titik terdalam samudra yang diketahui." },
  { q: "Berapa panjang Sungai Nil?", a: 6650, unit: "km", note: "Nil, sungai terpanjang di dunia: sekitar 6.650 km." },
  { q: "Berapa panjang total Tembok Besar Tiongkok (semua cabangnya)?", a: 21196, unit: "km", note: "Survei pemerintah Tiongkok 2012: 21.196 km." },
  { q: "Berapa tinggi Burj Khalifa di Dubai?", a: 828, unit: "meter", note: "Gedung tertinggi di dunia sejak 2010: 828 m." },
  { q: "Berapa tinggi Menara Petronas di Kuala Lumpur?", a: 452, unit: "meter", note: "Menara Kembar Petronas: 451,9 m." },
  { q: "Berapa tinggi Menara Eiffel saat ini (dengan antena)?", a: 330, unit: "meter", note: "Awalnya 300 m (1889); kini sekitar 330 m dengan antena." },
  { q: "Berapa jumlah negara anggota PBB?", a: 193, unit: "negara", note: "193 negara anggota sejak Sudan Selatan bergabung tahun 2011." },
  { q: "Berapa jumlah penduduk dunia yang tercapai pada November 2022?", a: 8, unit: "miliar jiwa", note: "PBB menetapkan 15 November 2022 sebagai hari penduduk ke-8 miliar." },
  { q: "Berapa jumlah bintang pada bendera Amerika Serikat?", a: 50, unit: "bintang", note: "Satu bintang untuk tiap negara bagian: 50." },

  // Sains & tubuh
  { q: "Berapa jumlah tulang pada kerangka manusia dewasa?", a: 206, unit: "tulang", note: "Orang dewasa memiliki 206 tulang; bayi lahir dengan sekitar 270." },
  { q: "Berapa jumlah tulang pada satu tangan manusia (termasuk pergelangan)?", a: 27, unit: "tulang", note: "8 karpal, 5 metakarpal, dan 14 falang = 27." },
  { q: "Berapa jumlah gigi permanen orang dewasa (termasuk gigi bungsu)?", a: 32, unit: "gigi", note: "32 gigi permanen; gigi susu hanya 20." },
  { q: "Berapa jumlah kromosom dalam sel tubuh manusia?", a: 46, unit: "kromosom", note: "23 pasang, jadi 46 kromosom." },
  { q: "Berapa kecepatan cahaya dalam ruang hampa?", a: 299792, unit: "km/detik", note: "Tepatnya 299.792,458 km/detik." },
  { q: "Berapa kecepatan suara di udara pada suhu 20 °C?", a: 343, unit: "meter/detik", note: "Sekitar 343 m/detik di udara kering 20 °C." },
  { q: "Berapa jarak rata-rata Bumi ke Bulan?", a: 384400, unit: "km", note: "Rata-rata 384.400 km (NASA)." },
  { q: "Berapa jarak rata-rata Bumi ke Matahari?", a: 149.6, unit: "juta km", note: "Satu satuan astronomi ≈ 149,6 juta km." },
  { q: "Berapa diameter Bumi di khatulistiwa?", a: 12756, unit: "km", note: "Sekitar 12.756 km di khatulistiwa (12.742 km rata-rata)." },
  { q: "Berapa keliling Bumi di garis khatulistiwa?", a: 40075, unit: "km", note: "Keliling khatulistiwa sekitar 40.075 km." },
  { q: "Berapa diameter Bulan?", a: 3474, unit: "km", note: "Bulan berdiameter sekitar 3.474 km (NASA)." },
  { q: "Berapa diameter Matahari?", a: 1392700, unit: "km", note: "Sekitar 1,39 juta km, kira-kira 109 kali diameter Bumi." },
  { q: "Berapa suhu permukaan Matahari dalam kelvin?", a: 5772, unit: "K", note: "Suhu efektif permukaan (fotosfer) Matahari: 5.772 K." },
  { q: "Berapa hari Bumi yang dibutuhkan Mars untuk sekali mengelilingi Matahari?", a: 687, unit: "hari", note: "Satu tahun Mars = 687 hari Bumi." },
  { q: "Berapa kecepatan rata-rata Bumi mengelilingi Matahari?", a: 29.78, unit: "km/detik", note: "Sekitar 29,78 km/detik, lebih dari 107.000 km/jam." },
  { q: "Berapa perkiraan usia Bumi?", a: 4.54, unit: "miliar tahun", note: "Sekitar 4,54 miliar tahun berdasarkan penanggalan radiometrik." },
  { q: "Berapa perkiraan usia alam semesta?", a: 13.8, unit: "miliar tahun", note: "Sekitar 13,8 miliar tahun (misi Planck)." },
  { q: "Berapa jumlah unsur kimia dalam tabel periodik saat ini?", a: 118, unit: "unsur", note: "118 unsur telah dikonfirmasi IUPAC; terakhir oganeson (118)." },
  { q: "Berapa titik lebur besi murni?", a: 1538, unit: "°C", note: "Besi murni melebur pada sekitar 1.538 °C." },
  { q: "Berapa titik didih air di permukaan laut dalam derajat Fahrenheit?", a: 212, unit: "°F", note: "100 °C = 212 °F." },

  // Olahraga, waktu & lain-lain
  { q: "Berapa panjang lintasan lari maraton?", a: 42195, unit: "meter", note: "Jarak resmi maraton: 42,195 km." },
  { q: "Berapa tinggi ring basket dari lantai?", a: 305, unit: "cm", note: "Ring basket dipasang 3,05 m (10 kaki) dari lantai." },
  { q: "Berapa tinggi net bulu tangkis di bagian tengah lapangan?", a: 152.4, unit: "cm", note: "1,524 m di tengah dan 1,55 m di tiang (BWF)." },
  { q: "Berapa panjang kolam renang standar Olimpiade?", a: 50, unit: "meter", note: "Kolam Olimpiade: 50 m × 25 m." },
  { q: "Berapa jumlah tuts pada piano standar?", a: 88, unit: "tuts", note: "52 tuts putih dan 36 tuts hitam." },
  { q: "Berapa jumlah kotak pada papan catur?", a: 64, unit: "kotak", note: "Papan 8 × 8 = 64 kotak." },
  { q: "Berapa jumlah kartu dalam satu set kartu remi (tanpa joker)?", a: 52, unit: "kartu", note: "4 jenis × 13 kartu = 52." },
  { q: "Berapa jumlah detik dalam satu hari?", a: 86400, unit: "detik", note: "24 × 60 × 60 = 86.400 detik." },
  { q: "Berapa jumlah menit dalam satu minggu?", a: 10080, unit: "menit", note: "7 × 24 × 60 = 10.080 menit." },
  { q: "Berapa jumlah jam dalam satu tahun biasa (365 hari)?", a: 8760, unit: "jam", note: "365 × 24 = 8.760 jam." },
];

/** Baca angka gaya Indonesia: "17.504", "1.904.569", "661,5", "149.6", "8 000". */
export function parseGuess(raw: string): number | null {
  let s = raw.trim().replace(/[\s_]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export type Band = "hit" | "hot" | "warm" | "cool" | "cold" | "frozen";

export const BANDS: { band: Band; max: number; label: string; range: string }[] = [
  { band: "hit", max: WIN_ERR, label: "Kena!", range: "≤5%" },
  { band: "hot", max: 0.1, label: "Panas", range: "<10%" },
  { band: "warm", max: 0.25, label: "Hangat", range: "<25%" },
  { band: "cool", max: 0.5, label: "Sejuk", range: "<50%" },
  { band: "cold", max: 1, label: "Dingin", range: "<100%" },
  { band: "frozen", max: Infinity, label: "Beku", range: "≥100%" },
];

export type Judge = { dir: "up" | "down" | "hit"; err: number; band: Band; close: number };

/** dir = arah jawaban dibanding tebakan ("up": jawabannya lebih besar). */
export function judge(guess: number, answer: number): Judge {
  const err = Math.abs(guess - answer) / answer;
  const band = BANDS.find((b) => err <= b.max)!.band;
  // Kedekatan 0..1 berskala log, simetris untuk tebakan terlalu besar/kecil:
  // meleset 20 kali lipat atau lebih = 0.
  const close = Math.max(0, 1 - Math.abs(Math.log(guess / answer)) / Math.log(20));
  return { dir: band === "hit" ? "hit" : answer > guess ? "up" : "down", err, band, close };
}

/** Poin satu ronde: menang di tebakan ke-k -> 100, 85, 70, …; kalah -> 0–20 sesuai tebakan terdekat. */
export function roundPoints(won: boolean, tries: number, bestClose: number): number {
  return won ? 100 - (tries - 1) * 15 : Math.round(20 * Math.max(0, Math.min(1, bestClose)) ** 2);
}

/** Pilih soal yang belum pernah keluar; kalau semua sudah, mulai dari awal. */
export function pickFact(seen: number[], rnd: () => number = Math.random): number {
  const s = new Set(seen);
  let pool = FACTS.map((_, i) => i).filter((i) => !s.has(i));
  if (!pool.length) pool = FACTS.map((_, i) => i);
  return pool[Math.floor(rnd() * pool.length)];
}

/** Format angka gaya Indonesia (titik ribuan, koma desimal). */
export const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });

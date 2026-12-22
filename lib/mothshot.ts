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

  // Tambahan Indonesia
  { q: "Berapa tinggi Gunung Latimojong (puncak Rante Mario), puncak tertinggi di Sulawesi Selatan?", a: 3478, unit: "meter", cat: "GEOGRAFI", note: "Puncak Rante Mario di Pegunungan Latimojong: 3.478 m." },
  { q: "Berapa tinggi Gunung Arjuno di Jawa Timur?", a: 3339, unit: "meter", cat: "GEOGRAFI", note: "Puncak Ogal-Agil, Arjuno: 3.339 m." },
  { q: "Berapa tinggi Gunung Lawu di perbatasan Jawa Tengah dan Jawa Timur?", a: 3265, unit: "meter", cat: "GEOGRAFI", note: "Puncak Lawu (Hargo Dumilah): 3.265 m." },
  { q: "Berapa tinggi Gunung Ciremai, gunung tertinggi di Jawa Barat?", a: 3078, unit: "meter", cat: "GEOGRAFI", note: "Ciremai: 3.078 m di atas permukaan laut." },
  { q: "Berapa tinggi Gunung Binaiya, puncak tertinggi di Maluku?", a: 3027, unit: "meter", cat: "GEOGRAFI", note: "Binaiya di Pulau Seram: 3.027 m." },
  { q: "Berapa tinggi Tugu Pahlawan di Surabaya?", a: 41.15, unit: "meter", cat: "BANGUNAN", note: "Tugu Pahlawan setinggi 41,15 m, diresmikan tahun 1952." },
  { q: "Berapa panjang Jalan Tol Bali Mandara yang membentang di atas laut?", a: 12.7, unit: "km", cat: "TRANSPORTASI", note: "Jalan tol Nusa Duaâ€“Ngurah Raiâ€“Benoa sepanjang 12,7 km (2013)." },
  { q: "Berapa kira-kira panjang Jalan Raya Pos dari Anyer sampai Panarukan yang dibangun masa Daendels?", a: 1000, unit: "km", cat: "SEJARAH", note: "Jalan Raya Pos membentang sekitar 1.000 km di Pulau Jawa." },
  { q: "Berapa jumlah bangunan candi di kompleks Candi Sewu menurut denah aslinya?", a: 249, unit: "candi", cat: "BUDAYA", note: "1 candi induk, 8 candi apit, dan 240 candi perwara = 249." },
  { q: "Berapa medali emas yang diraih Indonesia di Asian Games 2018?", a: 31, unit: "medali", cat: "OLAHRAGA", note: "Indonesia meraih 31 emas dan finis di peringkat ke-4." },
  { q: "Berapa jumlah negara peserta Konferensi Asiaâ€“Afrika di Bandung tahun 1955?", a: 29, unit: "negara", cat: "SEJARAH", note: "KAA 18â€“24 April 1955 dihadiri 29 negara." },
  { q: "Berapa jumlah kabupaten di Indonesia (termasuk kabupaten administrasi) pada tahun 2024?", a: 416, unit: "kabupaten", cat: "NEGARA", note: "416 kabupaten, termasuk Kabupaten Administrasi Kepulauan Seribu." },
  { q: "Berapa jumlah kota di Indonesia (termasuk kota administrasi) pada tahun 2024?", a: 98, unit: "kota", cat: "NEGARA", note: "98 kota, termasuk 5 kota administrasi di Jakarta." },
  { q: "Berapa jumlah provinsi di Pulau Sumatra dan kepulauan sekitarnya?", a: 10, unit: "provinsi", cat: "GEOGRAFI", note: "Aceh sampai Lampung, termasuk Kepulauan Riau dan Bangka Belitung: 10 provinsi." },
  { q: "Berapa jumlah provinsi di wilayah Kalimantan milik Indonesia?", a: 5, unit: "provinsi", cat: "GEOGRAFI", note: "Kalbar, Kalteng, Kalsel, Kaltim, dan Kaltara." },
  { q: "Berapa jumlah provinsi di Pulau Sulawesi?", a: 6, unit: "provinsi", cat: "GEOGRAFI", note: "Sulut, Gorontalo, Sulteng, Sulbar, Sulsel, dan Sultra." },
  { q: "Berapa jumlah zona waktu di Indonesia?", a: 3, unit: "zona", cat: "WAKTU", note: "WIB (UTC+7), WITA (UTC+8), dan WIT (UTC+9)." },
  { q: "Berapa jumlah penduduk Indonesia menurut Sensus Penduduk 2010?", a: 237.6, unit: "juta jiwa", cat: "NEGARA", note: "SP2010 (BPS): sekitar 237,6 juta jiwa." },
  { q: "Berapa jumlah anggota DPD RI periode 2024â€“2029?", a: 152, unit: "orang", cat: "NEGARA", note: "4 anggota Ã— 38 provinsi = 152." },
  { q: "Berapa jumlah anggota MPR RI periode 2024â€“2029?", a: 732, unit: "orang", cat: "NEGARA", note: "580 anggota DPR + 152 anggota DPD = 732." },
  { q: "Berapa jumlah pasal UUD 1945 setelah amandemen keempat?", a: 73, unit: "pasal", cat: "SEJARAH", note: "Secara isi kini 73 pasal, meski penomorannya tetap sampai Pasal 37." },
  { q: "Berapa kali UUD 1945 diamandemen antara 1999 dan 2002?", a: 4, unit: "kali", cat: "SEJARAH", note: "Amandemen dilakukan tahun 1999, 2000, 2001, dan 2002." },
  { q: "Berapa helai bulu pada tiap sayap burung Garuda Pancasila?", a: 17, unit: "helai", cat: "NEGARA", note: "17 helai, melambangkan tanggal 17 Agustus." },
  { q: "Berapa helai bulu pada ekor burung Garuda Pancasila?", a: 8, unit: "helai", cat: "NEGARA", note: "8 helai, melambangkan bulan Agustus." },
  { q: "Berapa lama Perang Diponegoro (Perang Jawa) berlangsung?", a: 5, unit: "tahun", cat: "SEJARAH", note: "Perang Jawa berkobar dari 1825 sampai 1830." },

  // Geografi & alam dunia
  { q: "Berapa tinggi K2, puncak tertinggi kedua di dunia?", a: 8611, unit: "meter", cat: "GEOGRAFI", note: "K2 di Pegunungan Karakoram: 8.611 m." },
  { q: "Berapa tinggi Gunung Kangchenjunga, puncak tertinggi ketiga di dunia?", a: 8586, unit: "meter", cat: "GEOGRAFI", note: "Kangchenjunga di perbatasan Nepalâ€“India: 8.586 m." },
  { q: "Berapa tinggi Gunung Aconcagua, puncak tertinggi Amerika Selatan?", a: 6961, unit: "meter", cat: "GEOGRAFI", note: "Aconcagua di Argentina: sekitar 6.961 m." },
  { q: "Berapa tinggi Gunung Denali di Alaska, puncak tertinggi Amerika Utara?", a: 6190, unit: "meter", cat: "GEOGRAFI", note: "Survei 2015: 6.190 m." },
  { q: "Berapa tinggi Gunung Elbrus di Kaukasus?", a: 5642, unit: "meter", cat: "GEOGRAFI", note: "Elbrus, gunung tertinggi di Rusia: 5.642 m." },
  { q: "Berapa tinggi Vinson Massif, puncak tertinggi Antarktika?", a: 4892, unit: "meter", cat: "GEOGRAFI", note: "Vinson Massif: 4.892 m." },
  { q: "Berapa tinggi Gunung Kosciuszko, puncak tertinggi di daratan utama Australia?", a: 2228, unit: "meter", cat: "GEOGRAFI", note: "Kosciuszko: 2.228 m." },
  { q: "Berapa tinggi air terjun Angel Falls di Venezuela?", a: 979, unit: "meter", cat: "ALAM", note: "Air terjun tertinggi di dunia: 979 m." },
  { q: "Berapa kedalaman maksimum Danau Baikal di Siberia?", a: 1642, unit: "meter", cat: "ALAM", note: "Danau terdalam di dunia: sekitar 1.642 m." },
  { q: "Berapa luas Gurun Sahara?", a: 9.2, unit: "juta kmÂ²", cat: "GEOGRAFI", note: "Gurun panas terluas di dunia, sekitar 9,2 juta kmÂ²." },
  { q: "Berapa luas Pulau Greenland?", a: 2166086, unit: "kmÂ²", cat: "GEOGRAFI", note: "Pulau terbesar di dunia: sekitar 2.166.086 kmÂ²." },
  { q: "Berapa luas negara Rusia?", a: 17.1, unit: "juta kmÂ²", cat: "GEOGRAFI", note: "Negara terluas di dunia: sekitar 17,1 juta kmÂ²." },
  { q: "Berapa luas negara Australia?", a: 7.69, unit: "juta kmÂ²", cat: "GEOGRAFI", note: "Australia: sekitar 7,69 juta kmÂ²." },
  { q: "Berapa luas negara Nauru di Pasifik?", a: 21, unit: "kmÂ²", cat: "DUNIA", note: "Nauru, salah satu negara terkecil di dunia: 21 kmÂ²." },
  { q: "Berapa luas negara Vatikan?", a: 44, unit: "hektare", cat: "DUNIA", note: "Sekitar 44 ha, negara terkecil di dunia." },
  { q: "Berapa jumlah negara di benua Afrika yang menjadi anggota PBB?", a: 54, unit: "negara", cat: "DUNIA", note: "Ada 54 negara Afrika anggota PBB." },
  { q: "Berapa jumlah negara anggota ASEAN sejak Timor-Leste bergabung tahun 2025?", a: 11, unit: "negara", cat: "DUNIA", note: "Timor-Leste resmi menjadi anggota ke-11 pada Oktober 2025." },
  { q: "Berapa jumlah negara anggota Uni Eropa setelah Inggris keluar tahun 2020?", a: 27, unit: "negara", cat: "DUNIA", note: "Uni Eropa beranggotakan 27 negara." },

  // Bangunan & transportasi dunia
  { q: "Berapa tinggi Menara Merdeka 118 di Kuala Lumpur?", a: 678.9, unit: "meter", cat: "BANGUNAN", note: "Merdeka 118 (rampung 2023): 678,9 m." },
  { q: "Berapa tinggi Shanghai Tower?", a: 632, unit: "meter", cat: "BANGUNAN", note: "Shanghai Tower: 632 m." },
  { q: "Berapa tinggi Tokyo Skytree?", a: 634, unit: "meter", cat: "BANGUNAN", note: "Tokyo Skytree: 634 m." },
  { q: "Berapa tinggi CN Tower di Toronto?", a: 553, unit: "meter", cat: "BANGUNAN", note: "CN Tower: sekitar 553 m." },
  { q: "Berapa tinggi gedung Taipei 101?", a: 508, unit: "meter", cat: "BANGUNAN", note: "Taipei 101: 508 m." },
  { q: "Berapa tinggi Statue of Unity di India, patung tertinggi di dunia (tanpa alas)?", a: 182, unit: "meter", cat: "BANGUNAN", note: "Patung Sardar Patel, diresmikan 2018: 182 m." },
  { q: "Berapa tinggi asli Piramida Agung Giza saat baru selesai dibangun?", a: 146.6, unit: "meter", cat: "SEJARAH", note: "Aslinya sekitar 146,6 m; kini sekitar 138,5 m." },
  { q: "Berapa panjang bentang utama Jembatan Golden Gate?", a: 1280, unit: "meter", cat: "BANGUNAN", note: "Bentang utama 4.200 kaki, sekitar 1.280 m." },
  { q: "Berapa panjang bentang utama Jembatan Akashi Kaikyo di Jepang?", a: 1991, unit: "meter", cat: "BANGUNAN", note: "Bentang utama Akashi Kaikyo: 1.991 m." },
  { q: "Berapa panjang Terusan Suez?", a: 193.3, unit: "km", cat: "TRANSPORTASI", note: "Terusan Suez: sekitar 193,3 km." },
  { q: "Berapa panjang Terusan Panama?", a: 82, unit: "km", cat: "TRANSPORTASI", note: "Terusan Panama: sekitar 82 km." },
  { q: "Berapa panjang Channel Tunnel antara Inggris dan Prancis?", a: 50.46, unit: "km", cat: "TRANSPORTASI", note: "Channel Tunnel: 50,46 km." },
  { q: "Berapa panjang Terowongan Dasar Gotthard di Swiss?", a: 57.1, unit: "km", cat: "TRANSPORTASI", note: "Terowongan kereta terpanjang di dunia: sekitar 57,1 km." },
  { q: "Berapa rentang sayap pesawat Airbus A380?", a: 79.75, unit: "meter", cat: "TRANSPORTASI", note: "Rentang sayap A380: 79,75 m." },

  // Antariksa & sains
  { q: "Berapa diameter ekuator planet Jupiter?", a: 142984, unit: "km", cat: "ANTARIKSA", note: "Sekitar 142.984 km, kira-kira 11 kali diameter Bumi." },
  { q: "Berapa diameter rata-rata planet Mars?", a: 6779, unit: "km", cat: "ANTARIKSA", note: "Sekitar 6.779 km, kira-kira separuh Bumi (NASA)." },
  { q: "Berapa hari Bumi yang dibutuhkan Merkurius untuk sekali mengelilingi Matahari?", a: 88, unit: "hari", cat: "ANTARIKSA", note: "Satu tahun Merkurius sekitar 88 hari." },
  { q: "Berapa hari Bumi yang dibutuhkan Venus untuk sekali mengelilingi Matahari?", a: 225, unit: "hari", cat: "ANTARIKSA", note: "Satu tahun Venus sekitar 225 hari." },
  { q: "Berapa tahun Bumi yang dibutuhkan Neptunus untuk sekali mengelilingi Matahari?", a: 165, unit: "tahun", cat: "ANTARIKSA", note: "Satu tahun Neptunus sekitar 165 tahun Bumi." },
  { q: "Berapa detik yang dibutuhkan cahaya Matahari untuk sampai ke Bumi?", a: 499, unit: "detik", cat: "ANTARIKSA", note: "Sekitar 499 detik, atau 8 menit 19 detik." },
  { q: "Berapa jarak bintang Proxima Centauri dari Matahari?", a: 4.24, unit: "tahun cahaya", cat: "ANTARIKSA", note: "Bintang terdekat dari Matahari: sekitar 4,24 tahun cahaya." },
  { q: "Berapa kecepatan lepas dari permukaan Bumi?", a: 11.2, unit: "km/detik", cat: "ANTARIKSA", note: "Kecepatan lepas Bumi sekitar 11,2 km/detik." },
  { q: "Berapa ketinggian orbit geostasioner di atas khatulistiwa?", a: 35786, unit: "km", cat: "ANTARIKSA", note: "Satelit geostasioner mengorbit 35.786 km di atas khatulistiwa." },
  { q: "Berapa jumlah manusia yang pernah berjalan di Bulan selama program Apollo?", a: 12, unit: "orang", cat: "ANTARIKSA", note: "12 astronaut Apollo berjalan di Bulan (1969â€“1972)." },
  { q: "Berapa percepatan gravitasi standar di permukaan Bumi?", a: 9.81, unit: "m/sÂ²", cat: "SAINS", note: "Nilai standar 9,80665 m/sÂ²." },
  { q: "Berapa persen kandungan nitrogen di udara kering?", a: 78, unit: "persen", cat: "SAINS", note: "Udara kering: sekitar 78% nitrogen dan 21% oksigen." },
  { q: "Berapa titik lebur emas murni?", a: 1064, unit: "Â°C", cat: "SAINS", note: "Emas melebur pada sekitar 1.064 Â°C." },
  { q: "Berapa nomor atom emas?", a: 79, unit: "proton", cat: "SAINS", note: "Emas (Au) bernomor atom 79." },

  // Tubuh
  { q: "Berapa jumlah ruas tulang belakang manusia, termasuk yang menyatu di sakrum dan tulang ekor?", a: 33, unit: "ruas", cat: "TUBUH", note: "Umumnya 33 ruas; sebagian menyatu menjadi sakrum dan koksigis." },
  { q: "Berapa jumlah tulang rusuk manusia pada umumnya?", a: 24, unit: "tulang", cat: "TUBUH", note: "12 pasang tulang rusuk." },
  { q: "Berapa perkiraan jumlah neuron di otak manusia dewasa?", a: 86, unit: "miliar sel", cat: "TUBUH", note: "Perkiraan yang umum dipakai: sekitar 86 miliar neuron." },

  // Olahraga, permainan & musik
  { q: "Berapa panjang lapangan bulu tangkis?", a: 13.4, unit: "meter", cat: "OLAHRAGA", note: "Lapangan bulu tangkis 13,4 m Ã— 6,1 m (ganda)." },
  { q: "Berapa panjang lapangan tenis dari garis belakang ke garis belakang?", a: 23.77, unit: "meter", cat: "OLAHRAGA", note: "Panjang lapangan tenis: 23,77 m." },
  { q: "Berapa tinggi net bola voli putra?", a: 243, unit: "cm", cat: "OLAHRAGA", note: "Putra 2,43 m, putri 2,24 m." },
  { q: "Berapa panjang meja tenis meja standar?", a: 274, unit: "cm", cat: "OLAHRAGA", note: "Meja pingpong: 274 cm Ã— 152,5 cm, tinggi 76 cm." },
  { q: "Berapa skor break maksimum biasa (tanpa free ball) dalam snooker?", a: 147, unit: "poin", cat: "OLAHRAGA", note: "15 merah + 15 hitam + semua bola warna = 147." },
  { q: "Berapa jumlah kartu domino dalam satu set standar (angka 0 sampai 6)?", a: 28, unit: "kartu", cat: "PERMAINAN", note: "Set double-six berisi 28 kartu." },
  { q: "Berapa jumlah petak pada papan Monopoli standar?", a: 40, unit: "petak", cat: "PERMAINAN", note: "Papan Monopoli klasik punya 40 petak." },
  { q: "Berapa jumlah stiker (kotak warna) pada kubus Rubik 3Ã—3?", a: 54, unit: "kotak", cat: "PERMAINAN", note: "6 sisi Ã— 9 kotak = 54." },
  { q: "Berapa jumlah dawai pada harpa konser dengan pedal?", a: 47, unit: "dawai", cat: "MUSIK", note: "Harpa pedal umumnya memiliki 47 dawai." },

  // Indonesia lagi
  { q: "Berapa jumlah provinsi di Pulau Jawa?", a: 6, unit: "provinsi", cat: "GEOGRAFI", note: "Banten, Jakarta, Jawa Barat, Jawa Tengah, DI Yogyakarta, dan Jawa Timur." },
  { q: "Berapa jumlah provinsi di wilayah Papua saat ini?", a: 6, unit: "provinsi", cat: "GEOGRAFI", note: "6 provinsi sejak pemekaran tahun 2022." },
  { q: "Berapa jumlah mata rantai pada lambang sila kedua Pancasila?", a: 17, unit: "mata rantai", cat: "NEGARA", note: "17 mata rantai: 9 bulat dan 8 persegi." },
  { q: "Berapa jumlah partai politik peserta Pemilu 1999?", a: 48, unit: "partai", cat: "SEJARAH", note: "Pemilu 1999 diikuti 48 partai politik." },
  { q: "Berapa jumlah partai politik nasional peserta Pemilu 2024?", a: 18, unit: "partai", cat: "NEGARA", note: "18 partai nasional, ditambah 6 partai lokal Aceh (KPU)." },
  { q: "Berapa jumlah orang yang pernah menjadi Presiden RI dari 1945 sampai 2024?", a: 8, unit: "presiden", cat: "SEJARAH", note: "Dari Soekarno sampai Prabowo Subianto: 8 orang." },
  { q: "Berapa tahun Soeharto menjabat sebagai presiden (dibulatkan)?", a: 32, unit: "tahun", cat: "SEJARAH", note: "Dari 1966/1967 hingga Mei 1998, lazim disebut 32 tahun." },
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

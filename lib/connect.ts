// Connect: logika murni + data teka-teki (gaya NYT Connections, bahasa Indonesia).
export type Color = "kuning" | "hijau" | "biru" | "ungu";
export const COLORS: Color[] = ["kuning", "hijau", "biru", "ungu"];
export const MAX_MISTAKES = 4;

export type Group = { title: string; color: Color; words: string[] };
export type Puzzle = Group[];

// Singkatan penulisan data: kuning (termudah) -> ungu (tersulit).
const P = (k: [string, string], h: [string, string], b: [string, string], u: [string, string]): Puzzle =>
  [k, h, b, u].map(([title, w], i) => ({ title, color: COLORS[i], words: w.split(" ") }));

export const PUZZLES: Puzzle[] = [
  P(["Bumbu dapur", "BAWANG JAHE KUNYIT LENGKUAS"], ["Sayuran", "KOL BAYAM KANGKUNG WORTEL"], ["Alat musik", "GONG KENDANG SULING ANGKLUNG"], ["TELUR ___", "DADAR ASIN CEPLOK REBUS"]),
  P(["Hewan ternak", "SAPI KAMBING BEBEK DOMBA"], ["Warna", "BIRU KUNING HIJAU JINGGA"], ["Planet", "BUMI MARS VENUS SATURNUS"], ["LAMPU ___", "MERAH TIDUR JALAN SOROT"]),
  P(["Pulau", "BALI JAWA SUMBA FLORES"], ["Kendaraan umum", "BECAK BAJAJ ANGKOT OJEK"], ["Bagian wajah", "ALIS PIPI DAGU DAHI"], ["KAKI ___", "LIMA TANGAN LANGIT GUNUNG"]),
  P(["Minuman", "TEH KOPI JUS SUSU"], ["Makanan khas", "RENDANG GUDEG RAWON PEMPEK"], ["Nama hari", "SENIN RABU KAMIS SABTU"], ["ES ___", "KRIM BATU CENDOL DAWET"]),
  P(["Anggota tubuh", "TANGAN KAKI LENGAN BETIS"], ["Profesi", "GURU DOKTER PETANI NELAYAN"], ["Suku & bahasa", "JAWA SUNDA BATAK BUGIS"], ["SAKIT ___", "KEPALA GIGI HATI PERUT"]),
  P(["Kendaraan", "MOBIL MOTOR KERETA KAPAL"], ["Perabot rumah", "MEJA KURSI LEMARI RAK"], ["Alat dapur", "WAJAN PANCI SPATULA TALENAN"], ["KURSI ___", "RODA GOYANG MALAS LIPAT"]),
  P(["Bagian rumah", "ATAP DINDING LANTAI PINTU"], ["Negara ASEAN", "LAOS BRUNEI MYANMAR THAILAND"], ["Kota di Sumatra", "MEDAN PADANG JAMBI BATAM"], ["JAM ___", "TANGAN KARET PASIR MALAM"]),
  P(["Perlengkapan sekolah", "PENSIL PENGGARIS BUKU TAS"], ["Mata pelajaran", "FISIKA KIMIA BIOLOGI SEJARAH"], ["Alat musik", "GITAR BIOLA PIANO DRUM"], ["BUKU ___", "HARIAN TAMU KAS SAKU"]),
  P(["Burung", "ELANG MERPATI GAGAK KUTILANG"], ["Hewan buas", "SINGA HARIMAU BUAYA SERIGALA"], ["Serangga", "LEBAH SEMUT KUPU LALAT"], ["ORANG ___", "TUA UTAN LAIN PINTAR"]),
  P(["Rasa", "MANIS ASIN PAHIT ASAM"], ["Sifat", "RAJIN MALAS JUJUR PELIT"], ["Cuaca", "HUJAN MENDUNG CERAH BADAI"], ["NASI ___", "GORENG UDUK KUNING PADANG"]),
  P(["Lauk", "TEMPE TAHU IKAN AYAM"], ["Olahraga", "BOLA TENIS RENANG SILAT"], ["Kota Jawa Tengah", "SOLO TEGAL KUDUS SEMARANG"], ["PAPAN ___", "TULIS CATUR SELANCAR KETIK"]),
  P(["Nama bulan", "JULI MEI JUNI MARET"], ["Keluarga", "AYAH IBU KAKAK ADIK"], ["Mata uang", "RUPIAH DOLAR EURO YEN"], ["MATA ___", "HARI ANGIN AIR UANG"]),
  P(["Pakaian", "BAJU CELANA ROK JAKET"], ["Aksesori", "TOPI SYAL DASI SABUK"], ["Alas kaki", "SEPATU SANDAL BOT SELOP"], ["ANAK ___", "TANGGA EMAS BUAH KUNCI"]),
  P(["Gunung", "MERAPI BROMO RINJANI SEMERU"], ["Danau", "TOBA SINGKARAK MANINJAU TEMPE"], ["Selat", "SUNDA MAKASSAR MALAKA LOMBOK"], ["BATU ___", "BARA BATA AKIK API"]),
  P(["Tokoh wayang", "ARJUNA BIMA SEMAR GATOTKACA"], ["Pahlawan", "KARTINI HATTA SUDIRMAN HASANUDIN"], ["Candi", "BOROBUDUR PRAMBANAN MENDUT SEWU"], ["RUMAH ___", "SAKIT MAKAN TANGGA ADAT"]),
  P(["Perangkat", "LAPTOP PONSEL TABLET KAMERA"], ["Media sosial", "TIKTOK TWITTER THREADS WHATSAPP"], ["Komputer", "MOUSE LAYAR CPU KEYBOARD"], ["MEJA ___", "MAKAN TULIS HIJAU RIAS"]),
  P(["Ikan", "LELE NILA GURAME BANDENG"], ["Reptil & amfibi", "KODOK KADAL ULAR KURA"], ["Hewan peliharaan", "KUCING ANJING HAMSTER KELINCI"], ["SATE ___", "AYAM KAMBING PADANG USUS"]),
  P(["Hari raya", "LEBARAN NATAL NYEPI WAISAK"], ["Bulan Hijriah", "RAMADAN SYAWAL MUHARAM RAJAB"], ["Kue Lebaran", "KETUPAT OPOR NASTAR KASTENGEL"], ["AIR ___", "MATA TERJUN MINUM KELAPA"]),
  P(["Permainan papan/kartu", "CATUR DOMINO UNO MONOPOLI"], ["Permainan tradisional", "ENGKLEK GASING CONGKLAK GOBAK"], ["Perlengkapan olahraga", "RAKET BOLA JARING SEPATU"], ["TANGAN ___", "KANAN BESI DINGIN PANJANG"]),
  P(["Rempah", "PALA CENGKEH KETUMBAR LADA"], ["Bagian pohon", "AKAR BATANG RANTING DAUN"], ["Bunga", "MAWAR MELATI ANGGREK TERATAI"], ["BUAH ___", "TANGAN HATI BIBIR PIKIRAN"]),
  P(["Organ tubuh", "JANTUNG PARU GINJAL HATI"], ["Gejala penyakit", "FLU BATUK DEMAM PUSING"], ["Tenaga kesehatan", "DOKTER PERAWAT BIDAN APOTEKER"], ["KAMAR ___", "MANDI TIDUR TAMU KERJA"]),
  P(["Tempat belanja", "PASAR TOKO MALL WARUNG"], ["Tempat ibadah", "MASJID GEREJA PURA VIHARA"], ["Tempat belajar", "SEKOLAH KAMPUS PESANTREN SANGGAR"], ["KEPALA ___", "DESA BATU SUKU KELUARGA"]),
  P(["Tokoh kartun", "DORAEMON NOBITA SHINCHAN UPIN"], ["Superhero", "BATMAN THOR HULK FLASH"], ["Karakter Disney", "ELSA MICKEY SIMBA MOANA"], ["KUDA ___", "LAUT NIL TROYA LUMPING"]),
  P(["Satuan ukur", "METER LITER GRAM DETIK"], ["Bangun ruang/datar", "BULAT KUBUS SEGITIGA KERUCUT"], ["Operasi hitung", "TAMBAH KURANG KALI BAGI"], ["UANG ___", "SAKU LOGAM KERTAS MUKA"]),
  P(["Arah mata angin", "UTARA SELATAN TIMUR BARAT"], ["Waktu dalam sehari", "PAGI SIANG SORE SUBUH"], ["Benda langit", "BULAN BINTANG MATAHARI KOMET"], ["PASAR ___", "MALAM SENI LOAK MURAH"]),
  P(["Tarian daerah", "SAMAN KECAK PENDET JAIPONG"], ["Senjata tradisional", "KERIS CELURIT MANDAU RENCONG"], ["Kain & busana adat", "BATIK KEBAYA SONGKET ULOS"], ["KOPI ___", "SUSU HITAM TUBRUK JAHE"]),
];

// Fisher-Yates; rnd bisa disuntik supaya bisa dites.
export function shuffle<T>(a: readonly T[], rnd: () => number = Math.random): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export const allWords = (p: Puzzle): string[] => p.flatMap((g) => g.words);

export type Verdict = { kind: "correct"; group: Group } | { kind: "oneaway" } | { kind: "wrong" };

// Menilai 4 kata terpilih terhadap grup yang belum terpecahkan.
export function judge(p: Puzzle, picked: string[], solved: Color[]): Verdict {
  let best = 0;
  for (const g of p) {
    if (solved.includes(g.color)) continue;
    const hit = picked.filter((w) => g.words.includes(w)).length;
    if (hit === 4) return { kind: "correct", group: g };
    best = Math.max(best, hit);
  }
  return best === 3 ? { kind: "oneaway" } : { kind: "wrong" };
}

// Pilih teka-teki yang belum dipakai; semua terpakai -> putaran baru.
// Mengembalikan indeks dan daftar terpakai terbaru.
export function pickPuzzle(used: number[], total = PUZZLES.length, rnd: () => number = Math.random) {
  let pool = used.filter((i) => i >= 0 && i < total);
  let free = Array.from({ length: total }, (_, i) => i).filter((i) => !pool.includes(i));
  if (free.length === 0) {
    pool = [];
    free = Array.from({ length: total }, (_, i) => i);
  }
  const index = free[Math.floor(rnd() * free.length)];
  return { index, used: [...pool, index] };
}


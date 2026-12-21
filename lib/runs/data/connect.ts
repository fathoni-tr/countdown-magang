// Bank soal Connect RONDE BERPERINGKAT (hanya server). Jangan diimpor komponen klien: kalau ikut
// bundel, 16 kata di `view` langsung bisa dicocokkan ke grupnya. Klien offline memakai PRACTICE di
// lib/connect.ts (tidak pernah dipakai ronde berperingkat).
import { P, type Puzzle } from "../../connect";

export const PUZZLES: Puzzle[] = [
  P(["Bumbu dapur", "BAWANG JAHE KUNYIT LENGKUAS"], ["Sayuran", "KOL BAYAM KANGKUNG WORTEL"], ["Alat musik", "GONG KENDANG SULING ANGKLUNG"], ["TELUR ___", "DADAR ASIN CEPLOK REBUS"]),
  P(["Pulau", "BALI JAWA SUMBA FLORES"], ["Kendaraan umum", "BECAK BAJAJ ANGKOT OJEK"], ["Bagian wajah", "ALIS PIPI DAGU DAHI"], ["KAKI ___", "LIMA TANGAN LANGIT GUNUNG"]),
  P(["Minuman", "TEH KOPI JUS SUSU"], ["Makanan khas", "RENDANG GUDEG RAWON PEMPEK"], ["Nama hari", "SENIN RABU KAMIS SABTU"], ["ES ___", "KRIM BATU CENDOL DAWET"]),
  P(["Anggota tubuh", "TANGAN KAKI LENGAN BETIS"], ["Profesi", "GURU DOKTER PETANI NELAYAN"], ["Suku & bahasa", "JAWA SUNDA BATAK BUGIS"], ["SAKIT ___", "KEPALA GIGI HATI PERUT"]),
  P(["Bagian rumah", "ATAP DINDING LANTAI PINTU"], ["Negara ASEAN", "LAOS BRUNEI MYANMAR THAILAND"], ["Kota di Sumatra", "MEDAN PADANG JAMBI BATAM"], ["JAM ___", "TANGAN KARET PASIR MALAM"]),
  P(["Perlengkapan sekolah", "PENSIL PENGGARIS BUKU TAS"], ["Mata pelajaran", "FISIKA KIMIA BIOLOGI SEJARAH"], ["Alat musik", "GITAR BIOLA PIANO DRUM"], ["BUKU ___", "HARIAN TAMU KAS SAKU"]),
  P(["Burung", "ELANG MERPATI GAGAK KUTILANG"], ["Hewan buas", "SINGA HARIMAU BUAYA SERIGALA"], ["Serangga", "LEBAH SEMUT KUPU LALAT"], ["ORANG ___", "TUA UTAN LAIN PINTAR"]),
  P(["Lauk", "TEMPE TAHU IKAN AYAM"], ["Olahraga", "BOLA TENIS RENANG SILAT"], ["Kota Jawa Tengah", "SOLO TEGAL KUDUS SEMARANG"], ["PAPAN ___", "TULIS CATUR SELANCAR KETIK"]),
  P(["Nama bulan", "JULI MEI JUNI MARET"], ["Keluarga", "AYAH IBU KAKAK ADIK"], ["Mata uang", "RUPIAH DOLAR EURO YEN"], ["MATA ___", "HARI ANGIN AIR UANG"]),
  P(["Pakaian", "BAJU CELANA ROK JAKET"], ["Aksesori", "TOPI SYAL DASI SABUK"], ["Alas kaki", "SEPATU SANDAL BOT SELOP"], ["ANAK ___", "TANGGA EMAS BUAH KUNCI"]),
  P(["Tokoh wayang", "ARJUNA BIMA SEMAR GATOTKACA"], ["Pahlawan", "KARTINI HATTA SUDIRMAN HASANUDIN"], ["Candi", "BOROBUDUR PRAMBANAN MENDUT SEWU"], ["RUMAH ___", "SAKIT MAKAN TANGGA ADAT"]),
  P(["Perangkat", "LAPTOP PONSEL TABLET KAMERA"], ["Media sosial", "TIKTOK TWITTER THREADS WHATSAPP"], ["Komputer", "MOUSE LAYAR CPU KEYBOARD"], ["MEJA ___", "MAKAN TULIS HIJAU RIAS"]),
  P(["Ikan", "LELE NILA GURAME BANDENG"], ["Reptil & amfibi", "KODOK KADAL ULAR KURA"], ["Hewan peliharaan", "KUCING ANJING HAMSTER KELINCI"], ["SATE ___", "AYAM KAMBING PADANG USUS"]),
  P(["Hari raya", "LEBARAN NATAL NYEPI WAISAK"], ["Bulan Hijriah", "RAMADAN SYAWAL MUHARAM RAJAB"], ["Kue Lebaran", "KETUPAT OPOR NASTAR KASTENGEL"], ["AIR ___", "MATA TERJUN MINUM KELAPA"]),
  P(["Permainan papan/kartu", "CATUR DOMINO UNO MONOPOLI"], ["Permainan tradisional", "ENGKLEK GASING CONGKLAK GOBAK"], ["Perlengkapan olahraga", "RAKET BOLA JARING SEPATU"], ["TANGAN ___", "KANAN BESI DINGIN PANJANG"]),
  P(["Rempah", "PALA CENGKEH KETUMBAR LADA"], ["Bagian pohon", "AKAR BATANG RANTING DAUN"], ["Bunga", "MAWAR MELATI ANGGREK TERATAI"], ["BUAH ___", "TANGAN HATI BIBIR PIKIRAN"]),
  P(["Organ tubuh", "JANTUNG PARU GINJAL HATI"], ["Gejala penyakit", "FLU BATUK DEMAM PUSING"], ["Tenaga kesehatan", "DOKTER PERAWAT BIDAN APOTEKER"], ["KAMAR ___", "MANDI TIDUR TAMU KERJA"]),
  P(["Tempat belanja", "PASAR TOKO MALL WARUNG"], ["Tempat ibadah", "MASJID GEREJA PURA VIHARA"], ["Tempat belajar", "SEKOLAH KAMPUS PESANTREN SANGGAR"], ["KEPALA ___", "DESA BATU SUKU KELUARGA"]),
  P(["Satuan ukur", "METER LITER GRAM DETIK"], ["Bangun ruang/datar", "BULAT KUBUS SEGITIGA KERUCUT"], ["Operasi hitung", "TAMBAH KURANG KALI BAGI"], ["UANG ___", "SAKU LOGAM KERTAS MUKA"]),
  P(["Arah mata angin", "UTARA SELATAN TIMUR BARAT"], ["Waktu dalam sehari", "PAGI SIANG SORE SUBUH"], ["Benda langit", "BULAN BINTANG MATAHARI KOMET"], ["PASAR ___", "MALAM SENI LOAK MURAH"]),
  P(["Tarian daerah", "SAMAN KECAK PENDET JAIPONG"], ["Senjata tradisional", "KERIS CELURIT MANDAU RENCONG"], ["Kain & busana adat", "BATIK KEBAYA SONGKET ULOS"], ["KOPI ___", "SUSU HITAM TUBRUK JAHE"]),
];

// Phrazle: tebak frasa (gaya gantung/Wheel of Fortune). Logika murni + data.
export const MAX_WRONG = 6;
export const MAX_HINTS = 2;

export type Phrase = { text: string; hint: string };

const L = (hint: string, ...texts: string[]): Phrase[] => texts.map((text) => ({ text, hint }));

export const PHRASES: Phrase[] = [
  ...L("Peribahasa",
    "AIR BERIAK TANDA TAK DALAM",
    "SEDIA PAYUNG SEBELUM HUJAN",
    "NASI SUDAH MENJADI BUBUR",
    "TAK ADA GADING YANG TAK RETAK",
    "BIAR LAMBAT ASAL SELAMAT",
    "BERSATU KITA TEGUH BERCERAI KITA RUNTUH",
    "GAJAH DI PELUPUK MATA TAK KELIHATAN",
    "SEPANDAI PANDAI TUPAI MELOMPAT",
    "MALU BERTANYA SESAT DI JALAN",
    "BAGAI KUCING DENGAN ANJING",
    "ADA GULA ADA SEMUT",
    "LAIN LADANG LAIN BELALANG",
    "LAIN LUBUK LAIN IKANNYA",
    "DI MANA BUMI DIPIJAK",
    "BUAH JATUH TAK JAUH DARI POHONNYA",
    "SEKALI DAYUNG DUA PULAU TERLAMPAUI",
    "TONG KOSONG NYARING BUNYINYA",
    "ANJING MENGGONGGONG KAFILAH BERLALU",
    "KACANG LUPA AKAN KULITNYA",
    "BAGAI AUR DENGAN TEBING",
    "SEPERTI KATAK DALAM TEMPURUNG",
    "AIR TENANG MENGHANYUTKAN",
    "ADA UDANG DI BALIK BATU",
    "TIDAK ADA ASAP TANPA API",
    "BERMAIN API AKHIRNYA TERBAKAR",
    "SAMBIL MENYELAM MINUM AIR",
    "BAGAI PUNGGUK MERINDUKAN BULAN",
    "HUJAN BATU DI NEGERI SENDIRI",
    "MENCARI JARUM DALAM JERAMI",
    "DUDUK SAMA RENDAH BERDIRI SAMA TINGGI",
    "RAJIN PANGKAL PANDAI",
    "HEMAT PANGKAL KAYA",
    "BERKACA DI AIR KERUH",
    "BERAT SAMA DIPIKUL RINGAN SAMA DIJINJING",
    "BERDIRI BULU ROMA",
  ),
  ...L("Sapaan & ucapan",
    "SELAMAT PAGI DUNIA",
    "TERIMA KASIH BANYAK",
    "SELAMAT ULANG TAHUN",
    "SAMPAI JUMPA LAGI",
    "MAAF LAHIR DAN BATIN",
    "SELAMAT MAKAN SIANG",
    "TIDAK APA APA",
    "APA KABAR HARI INI",
    "SELAMAT HARI RAYA",
    "SELAMAT TIDUR NYENYAK",
  ),
  ...L("Makanan & minuman",
    "NASI GORENG SPESIAL",
    "SOTO AYAM LAMONGAN",
    "GADO GADO BETAWI",
    "BAKSO URAT PEDAS",
    "ES TEH MANIS",
    "MIE AYAM BAKSO",
    "AYAM GORENG KREMES",
    "SATE AYAM MADURA",
    "BUBUR AYAM KUAH KUNING",
    "KOPI SUSU GULA AREN",
  ),
  ...L("Tempat di Indonesia",
    "MONUMEN NASIONAL JAKARTA",
    "PANTAI KUTA BALI",
    "KEBUN RAYA BOGOR",
    "DANAU TOBA SUMATERA UTARA",
    "CANDI BOROBUDUR MAGELANG",
    "GUNUNG BROMO JAWA TIMUR",
    "TAMAN MINI INDONESIA INDAH",
    "RAJA AMPAT PAPUA BARAT",
  ),
  ...L("Kebangsaan",
    "INDONESIA TANAH AIR BETA",
    "BHINNEKA TUNGGAL IKA",
    "BENDERA MERAH PUTIH",
    "HARI KEMERDEKAAN INDONESIA",
    "SATU NUSA SATU BANGSA",
  ),
  ...L("Kehidupan sehari-hari",
    "MAKAN TIDUR LALU KERJA",
    "LAMPU LALU LINTAS MERAH",
    "PERGI KE KANTOR PAGI HARI",
    "HUJAN TURUN DI SORE HARI",
    "BELAJAR DI PERPUSTAKAAN KAMPUS",
    "SEGELAS KOPI HANGAT",
  ),
];

// Hanya huruf A-Z yang ditebak; spasi memisahkan kata.
export const lettersOf = (text: string): string[] => [...new Set(text.replace(/[^A-Z]/g, "").split(""))];

export const wrongOf = (text: string, guessed: readonly string[]): string[] =>
  guessed.filter((g) => !text.includes(g));

export const isSolved = (text: string, guessed: readonly string[]): boolean =>
  lettersOf(text).every((l) => guessed.includes(l));

// Huruf bantuan: acak dari huruf frasa yang belum terbuka.
export function pickHintLetter(text: string, guessed: readonly string[], rnd: () => number = Math.random): string | null {
  const left = lettersOf(text).filter((l) => !guessed.includes(l));
  return left.length ? left[Math.floor(rnd() * left.length)] : null;
}

export const pickPhrase = (rnd: () => number = Math.random): number => Math.floor(rnd() * PHRASES.length);


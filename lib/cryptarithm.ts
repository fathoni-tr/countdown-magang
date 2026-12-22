// Cryptarithm: tiap huruf mewakili satu angka 0–9, dan persamaan penjumlahan
// harus benar. Solver bekerja per kolom dari kanan ke kiri (bukan 10! brute
// force), jadi bisa dipakai untuk memastikan tiap teka-teki punya tepat satu
// jawaban -- syarat supaya game tidak bisa dimenangkan dengan tebakan asal.
//
// Huruf pertama sebuah bilangan tidak boleh 0. Semua teka-teki di sini adalah
// penjumlahan; pengurangan tidak didukung.

export type Puzzle = {
  words: string[];
  result: string;
};

export type Assignment = Record<string, number>;

/** Huruf unik, urut kemunculan. */
export function lettersOf(p: Puzzle): string[] {
  const out: string[] = [];
  for (const ch of [...p.words, p.result].join("")) if (!out.includes(ch)) out.push(ch);
  return out;
}

/** Huruf yang tidak boleh 0: huruf pertama bilangan dengan lebih dari satu angka. */
export function leadingLetters(p: Puzzle): string[] {
  const set = new Set<string>();
  for (const w of [...p.words, p.result]) if (w.length > 1) set.add(w[0]);
  return [...set];
}

/** true kalau huruf-hurufnya cukup sedikit untuk dipetakan ke angka 0–9. */
export const isSolvable = (p: Puzzle): boolean => lettersOf(p).length <= 10;

const uniqueLetters = (xs: (string | undefined)[]): string[] => [...new Set(xs.filter((x): x is string => !!x))];

/**
 * Cari solusi. `limit` membatasi jumlah solusi yang dikumpulkan (2 cukup untuk
 * membuktikan jawaban unik).
 */
export function solve(p: Puzzle, limit = 2): Assignment[] {
  const out: Assignment[] = [];
  const cols = Math.max(p.result.length, ...p.words.map((w) => w.length));
  const leading = new Set(leadingLetters(p));
  const assign: Assignment = {};
  const used = new Set<number>();

  const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  // `col` dihitung dari kanan: 0 = satuan. Teks dibaca dari belakang supaya
  // penjumlahan bersusun tidak perlu membalik string tiap langkah.
  const at = (s: string, col: number): string | undefined => s[s.length - 1 - col];

  const finishColumn = (col: number, carry: number) => {
    const rch = at(p.result, col);
    if (!rch) return;
    let sum = carry;
    for (const w of p.words) {
      const ch = at(w, col);
      if (ch) sum += assign[ch];
    }
    if (sum % 10 !== assign[rch]) return;
    dfs(col + 1, Math.floor(sum / 10));
  };

  const assignFree = (col: number, letters: string[], carry: number, i: number) => {
    if (out.length >= limit) return;
    if (i === letters.length) {
      finishColumn(col, carry);
      return;
    }
    const ch = letters[i];
    for (const d of digits) {
      if (used.has(d)) continue;
      if (d === 0 && leading.has(ch)) continue;
      assign[ch] = d;
      used.add(d);
      assignFree(col, letters, carry, i + 1);
      used.delete(d);
      delete assign[ch];
      if (out.length >= limit) return;
    }
  };

  const dfs = (col: number, carry: number) => {
    if (out.length >= limit) return;
    if (col >= cols) {
      // Sisa carry berarti hasil butuh digit ekstra.
      if (carry === 0) out.push({ ...assign });
      return;
    }
    if (!at(p.result, col)) return; // hasil lebih pendek dari suku -> mustahil
    const letters = uniqueLetters([
      at(p.result, col),
      ...p.words.map((w) => at(w, col)),
    ]);
    const free = letters.filter((l) => assign[l] === undefined);
    if (!free.length) {
      finishColumn(col, carry);
      return;
    }
    assignFree(col, free, carry, 0);
  };

  dfs(0, 0);
  return out;
}

/** Nilai numerik sebuah kata menurut pemetaan. */
export function valueOf(word: string, a: Assignment): number {
  let v = 0;
  for (const ch of word) v = v * 10 + (a[ch] ?? NaN);
  return v;
}

export type Check = "ok" | "missing" | "repeat" | "leading-zero" | "wrong";

/** Validasi pemetaan pemain: lengkap, tidak kembar, tanpa nol di depan, dan benar. */
export function checkAssignment(p: Puzzle, a: Assignment): Check {
  const letters = lettersOf(p);
  if (letters.some((l) => a[l] === undefined)) return "missing";
  const digits = letters.map((l) => a[l]);
  if (new Set(digits).size !== digits.length) return "repeat";
  if (leadingLetters(p).some((l) => a[l] === 0)) return "leading-zero";
  const sum = p.words.reduce((s, w) => s + valueOf(w, a), 0);
  return sum === valueOf(p.result, a) ? "ok" : "wrong";
}

/** Persamaan siap tampil: "BELI + BUKU = BAYAR". */
export const puzzleText = (p: Puzzle): string => `${p.words.join(" + ")} = ${p.result}`;

/**
 * 9 soal pertama bertema belanja & uang, sisanya kata Indonesia umum. Semuanya sudah diperiksa punya tepat satu
 * solusi oleh tests/test-rupiah.ts; jangan menambah soal tanpa menjalankan tes.
 * Soal baru ditambahkan di akhir: papan peringkat menyimpan indeks soal.
 */
export const PUZZLES: readonly Puzzle[] = [
  { words: ["UANG", "UANG"], result: "HARGA" },
  { words: ["NASI", "NASI"], result: "MAKAN" },
  { words: ["SATU", "SATU"], result: "LUNAS" },
  { words: ["LIMA", "LIMA"], result: "TOTAL" },
  { words: ["UANG", "UANG"], result: "MAKAN" },
  { words: ["SATU", "DUA", "DUA"], result: "EMPAT" },
  { words: ["SATU", "JASA"], result: "LUNAS" },
  { words: ["BUKU", "JUAL"], result: "BAYAR" },
  { words: ["SEND", "MORE"], result: "MONEY" },
  { words: ["GIGI", "SAWAH"], result: "BURUNG" },
  { words: ["SOTO", "RUSA"], result: "MALAM" },
  { words: ["ANGSA", "SUSU"], result: "HUTAN" },
  { words: ["GAJAH", "TINTA"], result: "ANGIN" },
  { words: ["LAMPU", "TINTA"], result: "MENANG" },
  { words: ["MINUM", "MANGGA"], result: "LOMPAT" },
  { words: ["KAKAK", "ANGSA"], result: "SIANG" },
  { words: ["AYAH", "TANAH"], result: "HIDUNG" },
  { words: ["KERA", "RAGA"], result: "SALAK" },
  { words: ["MASAK", "KAKAK"], result: "SINGA" },
  { words: ["KUDA", "LABA"], result: "BADAK" },
  { words: ["LARI", "ROTI"], result: "TANAH" },
  { words: ["BULAN", "KAKI"], result: "RINDU" },
  { words: ["AIR", "SUKA"], result: "PINTU" },
  { words: ["BEBEK", "KOTA"], result: "KALAH" },
  { words: ["ULAR", "LARI"], result: "MINUM" },
  { words: ["MATA", "TIGA"], result: "ATAP" },
  { words: ["TAHU", "TIDUR"], result: "PANTAI" },
  { words: ["EMPAT", "GARAM"], result: "SEPEDA" },
  { words: ["API", "SUSU"], result: "BECAK" },
  { words: ["KEPALA", "EMPAT"], result: "GUNUNG" },
  { words: ["MAKAN", "LABA"], result: "BEBEK" },
  { words: ["HUTAN", "TAMAN"], result: "MANGGA" },
  { words: ["GIGI", "PADI"], result: "TAMAN" },
  { words: ["GURU", "KUAT"], result: "GAJAH" },
  { words: ["RUSA", "BAHAGIA"], result: "BINTANG" },
  { words: ["JUARA", "PAUS"], result: "DANAU" },
  { words: ["SALAK", "KALAH"], result: "LAMPU" },
  { words: ["SOTO", "RINDU"], result: "MURID" },
  { words: ["SAPI", "KAKI"], result: "DAMAI" },
  { words: ["TIDUR", "ADIK"], result: "KEPALA" },
  { words: ["ATAP", "APEL"], result: "JALAN" },
  { words: ["AYAM", "TOKO"], result: "TEMPE" },
  { words: ["TULIS", "PAUS"], result: "KAPAL" },
  { words: ["RUGI", "RAGA"], result: "PASAR" },
  { words: ["GARAM", "MEJA"], result: "KEBUN" },
  { words: ["GULA", "HIU"], result: "LEBAH" },
  { words: ["BULAN", "BURUNG"], result: "LANGIT" },
  { words: ["IKAN", "ANAK"], result: "KERA" },
  { words: ["MADU", "GULA"], result: "MODAL" },
  { words: ["BAKSO", "SORE"], result: "MOTOR" },
  { words: ["JAYA", "MEJA"], result: "AYAH" },
  { words: ["CINTA", "MATA"], result: "MACAN" },
  { words: ["AWAN", "TIGA"], result: "TULIS" },
  { words: ["DANAU", "MASAK"], result: "SEMUT" },
  { words: ["HARI", "API"], result: "PULAU" },
  { words: ["BAYAR", "BATU"], result: "JUARA" },
  { words: ["ANGIN", "HARGA"], result: "RUMAH" },
  { words: ["KURSI", "SAPI"], result: "PASIR" },
  { words: ["LAUT", "PULAU"], result: "CINTA" },
  { words: ["MAKAN", "KURSI"], result: "SAYANG" },
];

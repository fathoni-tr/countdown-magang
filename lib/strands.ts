// Strands: papan huruf 6 kolom x 8 baris yang terbagi habis oleh kata-kata
// bertema (jalur "ular", tetangga 8 arah, tanpa pakai ulang sel) plus satu
// spangram yang membentang dari sisi ke sisi seberang.
//
// Ronde berperingkat TERSEGEL (lib/runs/games/strands.ts): papan dibuat server dari seed rahasia (Harian:
// seed rahasia per tanggal), klien cuma dapat huruf papan + tema; tiap jalur & petunjuk dinilai server
// (strandsStep). Generator di sini publik dan dipakai klien offline (tidak berperingkat).

export const COLS = 6;
export const ROWS = 8;
export const CELLS = COLS * ROWS;

export type Theme = {
  id: string;
  title: string;
  /** Kumpulan kata tema (huruf kecil, 4-8 huruf). Subset dipilih saat membuat papan. */
  words: string[];
  /** Kandidat spangram (6-10 huruf). */
  spans: string[];
};

export type PlacedWord = {
  word: string;
  /** Indeks sel (baris * COLS + kolom) berurutan sesuai huruf kata. */
  cells: number[];
  spangram: boolean;
};

export type Puzzle = {
  theme: string;
  themeId: string;
  /** 48 huruf kecil, urut baris. */
  grid: string[];
  words: PlacedWord[];
  /** true bila memakai tata letak cadangan (ular lurus), bukan hasil acak. */
  fallback: boolean;
};

export const THEMES: Theme[] = [
  {
    id: "buah",
    title: "Buah",
    words: ["durian", "mangga", "pisang", "anggur", "pepaya", "manggis", "rambutan", "semangka", "stroberi", "alpukat", "markisa", "kelapa", "nangka", "jambu", "melon"],
    spans: ["tropis", "buahbuah"],
  },
  {
    id: "hewan",
    title: "Hewan",
    words: ["kucing", "harimau", "jerapah", "kelinci", "monyet", "kerbau", "kambing", "burung", "belalang", "kangguru", "gajah", "buaya", "zebra"],
    spans: ["hewani", "binatang"],
  },
  {
    id: "kota-jawa",
    title: "Kota di Jawa",
    words: ["bandung", "semarang", "magelang", "cirebon", "kediri", "madiun", "jember", "malang", "bekasi", "cilacap", "sukabumi", "surabaya", "bogor"],
    spans: ["kraton", "priangan", "pulaujawa"],
  },
  {
    id: "warna",
    title: "Warna",
    words: ["kuning", "jingga", "cokelat", "oranye", "abuabu", "magenta", "lavender", "violet", "kelabu", "merah", "hijau", "putih", "hitam"],
    spans: ["warnai", "pelangi", "spektrum", "berwarna"],
  },
  {
    id: "makanan",
    title: "Makanan Khas",
    words: ["rendang", "gadogado", "siomay", "lontong", "ketoprak", "batagor", "martabak", "serabi", "klepon", "cendol", "gudeg", "rawon", "bakso"],
    spans: ["sajian", "hidangan", "kuliner"],
  },
  {
    id: "tubuh",
    title: "Anggota Tubuh",
    words: ["kepala", "tangan", "hidung", "telinga", "rambut", "jantung", "pinggang", "punggung", "lengan", "jemari", "kening", "tumit", "lidah"],
    spans: ["tulang", "badaniah", "anatomi"],
  },
  {
    id: "profesi",
    title: "Profesi",
    words: ["dokter", "petani", "nelayan", "polisi", "perawat", "montir", "tentara", "arsitek", "pedagang", "teknisi", "pelukis", "penulis", "satpam"],
    spans: ["karier", "keahlian", "jabatan"],
  },
  {
    id: "cuaca",
    title: "Cuaca",
    words: ["lembab", "dingin", "mendung", "gerimis", "kemarau", "berawan", "pelangi", "tornado", "banjir", "kering", "hujan", "petir", "kabut"],
    spans: ["langit", "atmosfer", "prakiraan"],
  },
  {
    id: "sekolah",
    title: "Alat Sekolah",
    words: ["pensil", "bolpen", "spidol", "kertas", "rautan", "penjepit", "mistar", "stabilo", "lembar", "jangka", "seragam", "sepatu", "bangku"],
    spans: ["pintar", "pengajar", "belajar"],
  },
  {
    id: "transportasi",
    title: "Transportasi",
    words: ["kereta", "pesawat", "sepeda", "angkot", "perahu", "delman", "skuter", "ambulans", "minibus", "trailer", "gerobak", "andong", "mobil", "motor", "kapal", "becak", "taksi"],
    spans: ["tujuan", "angkutan", "rodaroda"],
  },
  {
    id: "planet",
    title: "Tata Surya",
    words: ["saturnus", "jupiter", "uranus", "neptunus", "bintang", "matahari", "asteroid", "meteor", "satelit", "nebula", "venus", "bulan", "komet"],
    spans: ["kosmos", "astronot", "antariksa"],
  },
  {
    id: "musik",
    title: "Alat Musik",
    words: ["seruling", "angklung", "gamelan", "kendang", "sasando", "ukulele", "trompet", "saksofon", "keyboard", "suling", "kecapi", "rebana", "gitar"],
    spans: ["melodi", "orkestra", "harmoni"],
  },
  {
    id: "bumbu",
    title: "Bumbu Dapur",
    words: ["ketumbar", "kemiri", "lengkuas", "kunyit", "kencur", "merica", "bawang", "cabai", "serai", "terasi", "cengkih", "jahe", "pala", "garam", "kemangi"],
    spans: ["rempah", "penyedap", "masakan"],
  },
  {
    id: "sayur",
    title: "Sayuran",
    words: ["bayam", "kangkung", "wortel", "kubis", "buncis", "terong", "timun", "brokoli", "kentang", "selada", "tomat", "labu", "lobak", "pare", "seledri", "sawi", "kecambah", "labusiam", "kecipir", "kailan", "rebung", "jamur"],
    spans: ["nabati", "berserat", "lalapan", "sayuran"],
  },
  {
    id: "laut",
    title: "Hewan Laut",
    words: ["gurita", "kepiting", "udang", "kerang", "teripang", "penyu", "paus", "cumicumi", "lobster", "tongkol", "kakap", "kerapu", "tenggiri"],
    spans: ["lautan", "bahari", "samudra"],
  },
  {
    id: "burung",
    title: "Jenis Burung",
    words: ["merpati", "kenari", "elang", "gagak", "bangau", "kakaktua", "merak", "pipit", "jalak", "kutilang", "angsa", "camar", "perkutut", "rajawali", "pelikan"],
    spans: ["unggas", "bersayap", "kicauan"],
  },
  {
    id: "alam",
    title: "Bentang Alam",
    words: ["gunung", "sungai", "danau", "pantai", "lembah", "bukit", "hutan", "sawah", "tebing", "muara", "rawa", "teluk", "pulau", "kawah", "jurang", "samudra", "tanjung", "gletser", "daratan", "perairan", "pesisir", "ngarai", "sabana"],
    spans: ["panorama", "alamraya", "geografi"],
  },
  {
    id: "perabot",
    title: "Perabot Rumah",
    words: ["lemari", "kursi", "meja", "sofa", "kasur", "bantal", "guling", "cermin", "karpet", "tirai", "lampu", "bufet", "gorden", "selimut", "ranjang", "wastafel", "televisi", "akuarium", "kelambu", "lukisan", "etalase", "brankas", "kulkas"],
    spans: ["perabot", "furnitur", "perabotan"],
  },
  {
    id: "dapur",
    title: "Peralatan Dapur",
    words: ["wajan", "panci", "sendok", "garpu", "piring", "mangkuk", "pisau", "talenan", "cobek", "ulekan", "kompor", "spatula", "saringan", "parutan", "dandang", "kukusan"],
    spans: ["memasak", "perkakas", "peralatan"],
  },
  {
    id: "olahraga",
    title: "Olahraga",
    words: ["renang", "tinju", "voli", "basket", "tenis", "catur", "senam", "panahan", "silat", "karate", "futsal", "golf", "anggar", "gulat", "judo", "selancar", "maraton", "berkuda", "softbol"],
    spans: ["atletik", "olahraga", "kebugaran"],
  },
  {
    id: "pakaian",
    title: "Pakaian",
    words: ["kemeja", "celana", "jaket", "sweter", "kebaya", "sarung", "daster", "gamis", "rompi", "jubah", "peci", "topi", "dasi", "piama", "mantel", "kerudung", "kardigan", "seragam", "celemek"],
    spans: ["busana", "sandang", "pakaian"],
  },
  {
    id: "bunga",
    title: "Bunga",
    words: ["mawar", "melati", "anggrek", "kamboja", "teratai", "kenanga", "tulip", "dahlia", "aster", "bugenvil", "cempaka", "seroja", "sakura", "lili", "lavender"],
    spans: ["kuntum", "puspita", "kembang"],
  },
  {
    id: "minuman",
    title: "Minuman",
    words: ["kopi", "susu", "jamu", "bandrek", "bajigur", "wedang", "sirup", "limun", "cokelat", "yogurt", "dawet", "sekoteng", "soda", "cincau", "koktail", "markisa", "serbat", "secang", "rosela"],
    spans: ["dahaga", "minuman", "kesegaran"],
  },
  {
    id: "kota-sumatra",
    title: "Kota di Sumatra",
    words: ["medan", "padang", "jambi", "bengkulu", "binjai", "dumai", "sibolga", "langsa", "sabang", "solok", "pariaman", "metro", "kisaran", "bireuen", "kotabumi", "tarutung", "takengon", "muaradua"],
    spans: ["minang", "andalas", "sumatra"],
  },
];
export type Rng = () => number;

const shuffle = <T,>(a: T[], rng: Rng): T[] => {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
};

/** Tetangga 8 arah dari sel i. */
export function neighbors(i: number): number[] {
  const r = Math.floor(i / COLS);
  const c = i % COLS;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) out.push(rr * COLS + cc);
    }
  }
  return out;
}
const NB: number[][] = Array.from({ length: CELLS }, (_, i) => neighbors(i));

export const isAdjacent = (a: number, b: number): boolean => NB[a].includes(b);

/** Apakah jalur menyentuh dua sisi berseberangan (kiri-kanan atau atas-bawah)? */
export function spansBoard(cells: number[]): boolean {
  const cols = cells.map((i) => i % COLS);
  const rows = cells.map((i) => Math.floor(i / COLS));
  return (cols.includes(0) && cols.includes(COLS - 1)) || (rows.includes(0) && rows.includes(ROWS - 1));
}

type Combo = { span: string; words: string[] };

/** Semua kombinasi spangram + 4-6 kata tema yang total panjangnya tepat 48. */
export function combosFor(theme: Theme): Combo[] {
  const out: Combo[] = [];
  const pool = theme.words;
  const n = pool.length;
  for (const span of theme.spans) {
    const need = CELLS - span.length;
    const pick = (start: number, chosen: string[], sum: number) => {
      if (chosen.length >= 4 && sum === need) out.push({ span, words: [...chosen] });
      if (chosen.length === 6) return;
      for (let i = start; i < n; i++) {
        const s = sum + pool[i].length;
        if (s <= need) pick(i + 1, [...chosen, pool[i]], s);
      }
    };
    pick(0, [], 0);
  }
  return out;
}

/** Cek apakah ukuran `size` bisa dijumlahkan dari sebagian panjang kata sisa. */
function reachable(lengths: number[], max: number): boolean[] {
  const ok = new Array<boolean>(max + 1).fill(false);
  ok[0] = true;
  for (const l of lengths) {
    for (let s = max; s >= l; s--) if (ok[s - l]) ok[s] = true;
  }
  return ok;
}

type Item = { word: string; spangram: boolean };

/** Satu percobaan penempatan acak (backtracking dengan anggaran langkah). */
function attempt(combo: Combo, rng: Rng, budget: number): PlacedWord[] | null {
  const owner = new Array<number>(CELLS).fill(-1);
  const placed: PlacedWord[] = [];
  let nodes = 0;

  // Spangram: jalur acak yang menyentuh dua sisi berseberangan.
  const span = combo.span;
  const spanPath: number[] = [];
  const used = new Array<boolean>(CELLS).fill(false);
  const seedWalk = (cell: number): boolean => {
    if (++nodes > budget) return false;
    spanPath.push(cell);
    used[cell] = true;
    if (spanPath.length === span.length) {
      if (spansBoard(spanPath)) return true;
    } else {
      for (const nb of shuffle(NB[cell], rng)) {
        if (!used[nb] && seedWalk(nb)) return true;
      }
    }
    spanPath.pop();
    used[cell] = false;
    return false;
  };
  const edges = shuffle(
    Array.from({ length: CELLS }, (_, i) => i).filter((i) => i % COLS === 0 || i % COLS === COLS - 1 || i < COLS || i >= CELLS - COLS),
    rng,
  );
  let ok = false;
  for (const s of edges) {
    if (seedWalk(s)) {
      ok = true;
      break;
    }
    if (nodes > budget) return null;
  }
  if (!ok) return null;
  spanPath.forEach((c) => (owner[c] = 0));
  placed.push({ word: span, cells: [...spanPath], spangram: true });

  const remaining: Item[] = combo.words.map((w) => ({ word: w, spangram: false }));

  // Komponen sel kosong harus bisa diisi pas oleh sisa kata.
  const feasible = (rest: Item[]): boolean => {
    const ok2 = reachable(rest.map((r) => r.word.length), CELLS);
    const seen = new Array<boolean>(CELLS).fill(false);
    for (let i = 0; i < CELLS; i++) {
      if (owner[i] !== -1 || seen[i]) continue;
      let size = 0;
      const st = [i];
      seen[i] = true;
      while (st.length) {
        const x = st.pop() as number;
        size++;
        for (const nb of NB[x]) {
          if (owner[nb] === -1 && !seen[nb]) {
            seen[nb] = true;
            st.push(nb);
          }
        }
      }
      if (!ok2[size]) return false;
    }
    return true;
  };

  const solve = (rest: Item[], depth: number): boolean => {
    if (!rest.length) return true;
    if (nodes > budget) return false;
    // Sel kosong yang paling terjepit harus jadi ujung sebuah kata.
    let best = -1;
    let bestN = 99;
    for (let i = 0; i < CELLS; i++) {
      if (owner[i] !== -1) continue;
      let n = 0;
      for (const nb of NB[i]) if (owner[nb] === -1) n++;
      if (n < bestN || (n === bestN && rng() < 0.3)) {
        best = i;
        bestN = n;
      }
    }
    if (best < 0) return false;
    for (const item of shuffle(rest, rng)) {
      const len = item.word.length;
      for (const rev of shuffle([false, true], rng)) {
        const path: number[] = [];
        const walk = (cell: number): boolean => {
          if (++nodes > budget) return false;
          owner[cell] = depth + 1;
          path.push(cell);
          if (path.length === len) {
            const rest2 = rest.filter((r) => r !== item);
            if (feasible(rest2)) {
              const cells = rev ? [...path].reverse() : [...path];
              placed.push({ word: item.word, cells, spangram: false });
              if (solve(rest2, depth + 1)) return true;
              placed.pop();
            }
          } else {
            for (const nb of shuffle(NB[cell], rng)) {
              if (owner[nb] === -1 && walk(nb)) return true;
            }
          }
          owner[cell] = -1;
          path.pop();
          return false;
        };
        if (walk(best)) return true;
        if (nodes > budget) return false;
      }
    }
    return false;
  };

  return solve(remaining, 0) ? placed : null;
}

function toPuzzle(theme: Theme, words: PlacedWord[], fallback: boolean): Puzzle {
  const grid = new Array<string>(CELLS).fill("");
  for (const w of words) w.cells.forEach((c, i) => (grid[c] = w.word[i]));
  return { theme: theme.title, themeId: theme.id, grid, words, fallback };
}

/** Tata letak cadangan: ular lurus per baris (spangram 6) atau per kolom (spangram 8). */
export function fallbackPuzzle(theme: Theme, rng: Rng = Math.random): Puzzle | null {
  const combos = shuffle(
    combosFor(theme).filter((c) => c.span.length === COLS || c.span.length === ROWS),
    rng,
  );
  const combo = combos[0];
  if (!combo) return null;
  const order: number[] = [];
  if (combo.span.length === COLS) {
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) order.push(r * COLS + (r % 2 ? COLS - 1 - k : k));
  } else {
    for (let c = 0; c < COLS; c++) for (let k = 0; k < ROWS; k++) order.push((c % 2 ? ROWS - 1 - k : k) * COLS + c);
  }
  const words: PlacedWord[] = [];
  let pos = 0;
  for (const w of [combo.span, ...shuffle(combo.words, rng)]) {
    words.push({ word: w, cells: order.slice(pos, pos + w.length), spangram: pos === 0 });
    pos += w.length;
  }
  return toPuzzle(theme, words, true);
}

/**
 * Buat papan untuk sebuah tema. Mencoba acak sampai `maxTries` kali, lalu
 * jatuh ke tata letak cadangan (selalu sah bila tema punya spangram 6/8 huruf).
 */
export function generatePuzzle(theme: Theme, rng: Rng = Math.random, maxTries = 80): Puzzle {
  const combos = shuffle(combosFor(theme), rng);
  if (combos.length) {
    for (let t = 0; t < maxTries; t++) {
      const placed = attempt(combos[t % combos.length], rng, 6000);
      if (placed) return toPuzzle(theme, placed, false);
    }
  }
  const fb = fallbackPuzzle(theme, rng);
  if (!fb) throw new Error(`Tema ${theme.id} tidak bisa dibuat`);
  return fb;
}

/** RNG deterministik (mulberry32) dari string, untuk papan harian: `dailyRng("strands-YYYY-MM-DD")`. */
export function dailyRng(s: string): Rng {
  let a = 0;
  for (const ch of s) a = (Math.imul(a, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Papan harian (sama untuk semua pemain) untuk tanggal `day` (YYYY-MM-DD). */
export const dailyPuzzle = (day: string): Puzzle => randomPuzzle(dailyRng(`strands-${day}`));

/** Papan acak dari tema acak. */
export function randomPuzzle(rng: Rng = Math.random): Puzzle {
  return generatePuzzle(THEMES[Math.floor(rng() * THEMES.length)], rng);
}

/** Pemeriksa kesahihan papan (dipakai tes). Mengembalikan daftar masalah. */
export function validatePuzzle(p: Puzzle): string[] {
  const errs: string[] = [];
  const seen = new Array<number>(CELLS).fill(0);
  let spans = 0;
  let total = 0;
  for (const w of p.words) {
    total += w.word.length;
    if (w.cells.length !== w.word.length) errs.push(`panjang ${w.word}`);
    w.cells.forEach((c, i) => {
      seen[c]++;
      if (p.grid[c] !== w.word[i]) errs.push(`huruf ${w.word}@${c}`);
      if (i && !isAdjacent(w.cells[i - 1], c)) errs.push(`tidak bertetangga ${w.word}`);
    });
    if (!/^[a-z]+$/.test(w.word)) errs.push(`bukan huruf ${w.word}`);
    if (w.spangram) {
      spans++;
      if (!spansBoard(w.cells)) errs.push("spangram tidak menyentuh dua sisi");
    } else if (w.word.length < 4 || w.word.length > 8) errs.push(`panjang kata tema ${w.word}`);
  }
  if (total !== CELLS) errs.push(`total ${total}`);
  if (seen.some((n) => n !== 1)) errs.push("sel tidak terbagi tepat satu kali");
  if (spans !== 1) errs.push(`jumlah spangram ${spans}`);
  const themeWords = p.words.length - spans;
  if (themeWords < 4 || themeWords > 6) errs.push(`jumlah kata tema ${themeWords}`);
  return errs;
}

/** Kata non-tema per petunjuk. */
export const HINT_EVERY = 3;
/** Jalur terpanjang yang mungkin bermakna (spangram <= 10 huruf; kamus 4-6). */
export const MAX_PATH = 10;
/** Langkah petunjuk; langkah lain = jalur sel. */
export const HINT = "?";

export type StrandsFeedback =
  /** Kata tema / spangram ketemu (`cells` = jalur resmi). `done` = semua kata ketemu. */
  | { k: "theme"; word: string; cells: number[]; span: boolean; done: boolean }
  /** Kata kamus, bukan tema (menambah kemajuan petunjuk). */
  | { k: "extra"; word: string }
  /** Bukan kata. */
  | { k: "none" }
  /** Petunjuk: sel satu kata tema yang belum ketemu. */
  | { k: "hint"; cells: number[] };

export type StrandsState = { found: string[]; extra: string[]; hinted: string[]; done: boolean };

/** Jalur sah: 4..MAX_PATH sel di papan, bertetangga, tanpa sel ganda. */
export function isPath(m: unknown): m is number[] {
  if (!Array.isArray(m) || m.length < 4 || m.length > MAX_PATH) return false;
  for (let i = 0; i < m.length; i++) {
    const c: unknown = m[i];
    if (typeof c !== "number" || !Number.isInteger(c) || c < 0 || c >= CELLS || m.indexOf(c) !== i) return false;
    if (i > 0 && !isAdjacent(m[i - 1] as number, c)) return false;
  }
  return true;
}

/**
 * Nilai satu langkah. null = tidak sah (bentuk jalur salah, kata sudah ketemu/dihitung, petunjuk
 * belum ada, ronde selesai). `inDict` = kamus kata non-tema (disuntik supaya modul ini tidak ikut
 * menarik kamus besar ke bundel lain).
 */
export function strandsStep(p: Puzzle, moves: readonly unknown[], move: unknown, inDict: (w: string) => boolean): StrandsFeedback | null {
  const st = strandsReplay(p, moves, inDict);
  return st && !st.done ? judgeMove(p, st, move, inDict) : null;
}

/** Putar ulang langkah; null kalau ada langkah tidak sah. */
export function strandsReplay(p: Puzzle, moves: readonly unknown[], inDict: (w: string) => boolean): StrandsState | null {
  const st: StrandsState = { found: [], extra: [], hinted: [], done: false };
  for (const m of moves) {
    if (st.done) return null;
    const fb = judgeMove(p, st, m, inDict);
    if (!fb) return null;
    if (fb.k === "theme") {
      st.found.push(fb.word);
      st.done = fb.done;
    } else if (fb.k === "extra") st.extra.push(fb.word);
    // Sel terbagi habis: sel pertama menunjuk satu kata.
    else if (fb.k === "hint") st.hinted.push(p.words.find((w) => w.cells[0] === fb.cells[0])!.word);
  }
  return st;
}

function judgeMove(p: Puzzle, st: StrandsState, move: unknown, inDict: (w: string) => boolean): StrandsFeedback | null {
  if (move === HINT) {
    if (Math.floor(st.extra.length / HINT_EVERY) <= st.hinted.length) return null;
    // Kata tema (bukan spangram dulu) yang belum ketemu dan belum pernah disorot.
    const left = p.words.filter((w) => !st.found.includes(w.word)).sort((a, b) => Number(a.spangram) - Number(b.spangram));
    const w = left.find((x) => !st.hinted.includes(x.word)) ?? left[0];
    return w ? { k: "hint", cells: w.cells } : null;
  }
  if (!isPath(move)) return null;
  const word = move.map((i) => p.grid[i]).join("");
  if (st.found.includes(word) || st.extra.includes(word)) return null;
  const hit = p.words.find((w) => w.word === word);
  if (hit) return { k: "theme", word, cells: hit.cells, span: hit.spangram, done: st.found.length + 1 === p.words.length };
  return inDict(word) ? { k: "extra", word } : { k: "none" };
}

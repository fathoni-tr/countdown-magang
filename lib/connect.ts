// Connect: logika murni + bank latihan (gaya NYT Connections, bahasa Indonesia).
//
// Ronde berperingkat TERSEGEL (lib/runs/games/connect.ts): soal dipilih server dari seed rahasia dan
// bank di branch `soal` (lib/runs/bank.ts, hanya server); klien cuma dapat 16 kata teracak, tiap kiriman 4 kata
// & petunjuk dinilai server (connectStep). PRACTICE di sini hanya untuk main offline.
export type Color = "kuning" | "hijau" | "biru" | "ungu";
export const COLORS: Color[] = ["kuning", "hijau", "biru", "ungu"];
export const MAX_MISTAKES = 4;

export type Group = { title: string; color: Color; words: string[] };
export type Puzzle = Group[];

// Singkatan penulisan data: kuning (termudah) -> ungu (tersulit).
export const P = (k: [string, string], h: [string, string], b: [string, string], u: [string, string]): Puzzle =>
  [k, h, b, u].map(([title, w], i) => ({ title, color: COLORS[i], words: w.split(" ") }));

/** Bank latihan offline (publik, tidak berperingkat; tidak beririsan dengan bank server). */
export const PRACTICE: Puzzle[] = [
  P(["Hewan ternak", "SAPI KAMBING BEBEK DOMBA"], ["Warna", "BIRU KUNING HIJAU JINGGA"], ["Planet", "BUMI MARS VENUS SATURNUS"], ["LAMPU ___", "MERAH TIDUR JALAN SOROT"]),
  P(["Kendaraan", "MOBIL MOTOR KERETA KAPAL"], ["Perabot rumah", "MEJA KURSI LEMARI RAK"], ["Alat dapur", "WAJAN PANCI SPATULA TALENAN"], ["KURSI ___", "RODA GOYANG MALAS LIPAT"]),
  P(["Rasa", "MANIS ASIN PAHIT ASAM"], ["Sifat", "RAJIN MALAS JUJUR PELIT"], ["Cuaca", "HUJAN MENDUNG CERAH BADAI"], ["NASI ___", "GORENG UDUK KUNING PADANG"]),
  P(["Gunung", "MERAPI BROMO RINJANI SEMERU"], ["Danau", "TOBA SINGKARAK MANINJAU TEMPE"], ["Selat", "SUNDA MAKASSAR MALAKA LOMBOK"], ["BATU ___", "BARA BATA AKIK API"]),
  P(["Tokoh kartun", "DORAEMON NOBITA SHINCHAN UPIN"], ["Superhero", "BATMAN THOR HULK FLASH"], ["Karakter Disney", "ELSA MICKEY SIMBA MOANA"], ["KUDA ___", "LAUT NIL TROYA LUMPING"]),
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
export function pickPuzzle(used: number[], total: number, rnd: () => number = Math.random) {
  let pool = used.filter((i) => i >= 0 && i < total);
  let free = Array.from({ length: total }, (_, i) => i).filter((i) => !pool.includes(i));
  if (free.length === 0) {
    pool = [];
    free = Array.from({ length: total }, (_, i) => i);
  }
  const index = free[Math.floor(rnd() * free.length)];
  return { index, used: [...pool, index] };
}

/** Panjang maksimum pilihan ronde (sama dengan batas ?o= di /api/run): 4 soal per karakter = 128 soal. */
export const MAX_USED_CHARS = 32;

// Daftar soal terpakai -> pilihan ronde (?o=): heksadesimal, tiap karakter = 4 soal (bit i%4).
export function encodeUsed(used: readonly number[]): string {
  const d: number[] = [];
  for (const i of used) if (Number.isInteger(i) && i >= 0 && i < 4 * MAX_USED_CHARS) d[i >> 2] = (d[i >> 2] ?? 0) | (1 << (i & 3));
  return Array.from(d, (x) => (x ?? 0).toString(16)).join("").replace(/0+$/, "");
}

export function decodeUsed(s: string): number[] {
  const out: number[] = [];
  [...s].forEach((ch, k) => {
    const x = parseInt(ch, 16);
    for (let b = 0; b < 4; b++) if (x & (1 << b)) out.push(k * 4 + b);
  });
  return out;
}

/** Langkah ronde: 4 kata, atau HINT (buka nama kategori termudah yang belum terpecahkan/dibuka). */
export const HINT = "?";
/** Penalti waktu tiap petunjuk, detik. */
export const HINT_PENALTY = 15;

export type ConnectFeedback =
  | { k: "correct"; color: Color; title: string; words: string[]; done: boolean }
  /** Salah. `answer` (semua grup) hanya saat kesempatan habis. */
  | { k: "oneaway" | "wrong"; done: boolean; answer?: Puzzle }
  | { k: "hint"; color: Color; title: string };

export type ConnectState = { solved: Color[]; mistakes: number; hints: Color[]; tried: string[]; done: boolean };

/** Nilai satu langkah. null = tidak sah (kata asing/kembar/sudah terpecahkan, sudah dicoba, ronde selesai). */
export function connectStep(p: Puzzle, moves: readonly unknown[], move: unknown): ConnectFeedback | null {
  const st = connectReplay(p, moves);
  return st && !st.done ? judgeMove(p, st, move) : null;
}

/** Putar ulang langkah; null kalau ada langkah tidak sah. */
export function connectReplay(p: Puzzle, moves: readonly unknown[]): ConnectState | null {
  const st: ConnectState = { solved: [], mistakes: 0, hints: [], tried: [], done: false };
  for (const m of moves) {
    if (st.done) return null;
    const fb = judgeMove(p, st, m);
    if (!fb) return null;
    if (fb.k === "hint") st.hints.push(fb.color);
    else {
      st.tried.push(key(m as string[]));
      if (fb.k === "correct") st.solved.push(fb.color);
      else st.mistakes++;
      st.done = fb.done;
    }
  }
  return st;
}

const key = (m: readonly string[]) => [...m].sort().join(" ");

function judgeMove(p: Puzzle, st: ConnectState, move: unknown): ConnectFeedback | null {
  if (move === HINT) {
    const c = COLORS.find((x) => !st.solved.includes(x) && !st.hints.includes(x));
    const g = p.find((x) => x.color === c);
    return g ? { k: "hint", color: g.color, title: g.title } : null;
  }
  if (!Array.isArray(move) || move.length !== 4 || new Set(move).size !== 4) return null;
  const words = allWords(p);
  if (!move.every((w) => typeof w === "string" && words.includes(w))) return null;
  const picked = move as string[];
  // Ubin grup yang sudah terpecahkan sudah hilang dari papan; tebakan sama tidak dihitung dua kali.
  if (p.some((g) => st.solved.includes(g.color) && g.words.some((w) => picked.includes(w)))) return null;
  if (st.tried.includes(key(picked))) return null;
  const v = judge(p, picked, st.solved);
  if (v.kind === "correct") {
    const { color, title, words: ws } = v.group;
    return { k: "correct", color, title, words: ws, done: st.solved.length + 1 === 4 };
  }
  const done = st.mistakes + 1 >= MAX_MISTAKES;
  return { k: v.kind, done, ...(done ? { answer: p } : {}) };
}

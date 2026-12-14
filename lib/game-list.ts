// Daftar game: satu sumber untuk halaman /games (kartu), GameDock (game yang
// dibuka lewat ?game=<id>), dan sitemap. id = kunci papan peringkat di
// lib/leaderboard.ts (GAMES) kalau gamenya punya peringkat.
//
// Multidle tampil sebagai empat kartu (Dordle..Sedecordle) dengan id yang sama;
// `mode` = indeks mode yang disimpan Multidle di localStorage "multidle-mode".

export type GameCard = {
  id: string;
  name: string;
  /** Deskripsi singkat untuk kartu, 1–2 baris. */
  desc: string;
  /** Latar area ilustrasi kartu (pastel, sama di kedua tema). */
  color: string;
  /** Khusus multidle: 0 Dordle, 1 Quordle, 2 Octordle, 3 Sedecordle. */
  mode?: number;
};

export const GAME_LIST = [
  { id: "krillion", name: "Krillion", desc: "Sebut jawaban yang jarang dipikir orang. Makin langka, makin besar poin.", color: "#bfe3f5" },
  { id: "closeword", name: "CloseWord", desc: "Tebak kata rahasia dari seberapa dekat maknanya.", color: "#d9d2f5" },
  { id: "spellbee", name: "SpellBee", desc: "Rangkai kata dari tujuh huruf di sarang lebah.", color: "#fbe7a1" },
  { id: "connect", name: "Connect Game", desc: "Kelompokkan 16 kata menjadi empat kategori.", color: "#f6cfd9" },
  { id: "squares", name: "Squares", desc: "Geser lewat huruf yang bersebelahan untuk membentuk kata.", color: "#cdeccd" },
  { id: "combinations", name: "Combinations", desc: "Susun kata sebanyak mungkin dari enam ubin dalam 90 detik.", color: "#fcd9bd" },
  { id: "phrazle", name: "Phrazle", desc: "Tebak frasa tersembunyi huruf demi huruf.", color: "#c9e7e4" },
  { id: "waffle", name: "Waffle", desc: "Tukar huruf di grid wafel sampai enam katanya benar.", color: "#f5dfb0" },
  { id: "crosswordle", name: "Crosswordle", desc: "Kotak kata 4×4: tiap baris dan kolom harus jadi kata.", color: "#e3e6ea" },
  { id: "strands", name: "Strands", desc: "Temukan kata bertema yang tersambung di papan huruf.", color: "#d6e4fb" },
  { id: "multidle", mode: 0, name: "Dordle", desc: "Tebak 2 kata sekaligus dalam 7 kesempatan.", color: "#d3efd6" },
  { id: "multidle", mode: 1, name: "Quordle", desc: "Tebak 4 kata sekaligus dalam 9 kesempatan.", color: "#e6f0c2" },
  { id: "multidle", mode: 2, name: "Octordle", desc: "Tebak 8 kata sekaligus dalam 13 kesempatan.", color: "#f7ecb5" },
  { id: "multidle", mode: 3, name: "Sedecordle", desc: "Tebak 16 kata sekaligus dalam 21 kesempatan.", color: "#fbdcc4" },
  { id: "weaver", name: "Weaver", desc: "Ganti satu huruf tiap langkah sampai tiba di kata tujuan.", color: "#e5d8f2" },
  { id: "sudoku", name: "Sudoku", desc: "Isi angka 1–9 tanpa berulang di baris, kolom, dan kotak.", color: "#dbe2ec" },
  { id: "furdle", name: "Furdle", desc: "Wordle bahasa Indonesia: tebak kata dalam enam kali.", color: "#c8ebd1" },
  { id: "game2048", name: "2048", desc: "Geser dan gabungkan ubin angka sampai mencapai 2048.", color: "#f6e3b8" },
  { id: "bluepuzzle", name: "Blue Puzzle", desc: "Balik warna kotak sampai semuanya biru.", color: "#cfe0fb" },
  { id: "blockblast", name: "Block Blast", desc: "Taruh keping balok dan hapus baris atau kolom yang penuh.", color: "#f3d3ee" },
  { id: "minesweeper", name: "Minesweeper", desc: "Buka kotak aman dan tandai semua ranjau.", color: "#d8e6d0" },
] as const satisfies readonly GameCard[];

export type GameId = (typeof GAME_LIST)[number]["id"];

export const isGameId = (v: unknown): v is GameId =>
  typeof v === "string" && GAME_LIST.some((g) => g.id === v);

/** Tautan ke halaman utama dengan game langsung terbuka. */
export const gameHref = (g: GameCard) =>
  g.mode === undefined ? `/?game=${g.id}` : `/?game=${g.id}&mode=${g.mode}`;

/** Nama di bilah game. Multidle bisa ganti mode di dalam game, jadi pakai nama gabungan. */
export const gameName = (id: GameId) =>
  id === "multidle" ? "Dordle · Quordle · Octordle · Sedecordle" : GAME_LIST.find((g) => g.id === id)!.name;

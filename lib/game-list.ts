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
  /** Tab di halaman /games. */
  cat: GameCat;
  /** Tanggal rilis (YYYY-MM-DD): menentukan urutan kartu dan label "Baru". */
  added: string;
  /** Khusus multidle: 0 Dordle, 1 Quordle, 2 Octordle, 3 Sedecordle. */
  mode?: number;
};

export type GameCat = "word" | "geo" | "math" | "arcade" | "other";
export const CATS: { id: GameCat; label: string }[] = [
  { id: "word", label: "Game Kata" },
  { id: "geo", label: "Game Geografi" },
  { id: "math", label: "Matematika & Logika" },
  { id: "arcade", label: "Arkade" },
  { id: "other", label: "Lainnya" },
];

export const GAME_LIST = [
  { id: "tetris", name: "Tetris", desc: "Putar dan jatuhkan tujuh bentuk balok; baris penuh hilang, kecepatan naik tiap level.", color: "#d6defa", cat: "arcade", added: "2026-12-21" },
  { id: "snake", name: "Snake", desc: "Arahkan ular memakan apel tanpa menabrak dinding atau ekornya sendiri.", color: "#d9eec8", cat: "arcade", added: "2026-12-21" },
  { id: "pacman", name: "PAC-MAN", desc: "Makan semua titik di labirin sambil menghindari empat hantu.", color: "#f6e7a8", cat: "arcade", added: "2026-12-21" },
  { id: "blockbreaker", name: "Block Breaker", desc: "Pantulkan bola, pecahkan semua balok, dan tangkap power-up yang jatuh.", color: "#e0d6f5", cat: "arcade", added: "2026-12-21" },
  { id: "spaceinvaders", name: "Space Invaders", desc: "Tahan serbuan alien yang berbaris makin cepat dari balik bunker.", color: "#d3e4ee", cat: "arcade", added: "2026-12-21" },
  { id: "dinorun", name: "Dino Run", desc: "Lompati kaktus dan merunduk dari burung; makin lama makin cepat.", color: "#e9e6df", cat: "arcade", added: "2026-12-21" },
  { id: "gardengnomes", name: "Garden Gnomes", desc: "Lontarkan kurcaci taman dengan ketapel sejauh mungkin.", color: "#d8ecd0", cat: "arcade", added: "2026-12-21" },
  { id: "memory", name: "Memory", desc: "Balik dua kartu sekali jalan dan temukan semua pasangannya.", color: "#f4dccb", cat: "math", added: "2026-12-21" },
  { id: "tictacgo", name: "Tic-Tac-Go", desc: "Tic-tac-toe dengan tiga bidak: bidak tertua hilang saat menaruh yang keempat.", color: "#efe1c6", cat: "math", added: "2026-12-21" },
  { id: "connectfour", name: "Connect Four", desc: "Jatuhkan keping dan susun empat sejajar; lawan komputer atau teman.", color: "#f6d3d3", cat: "math", added: "2026-12-21" },
  { id: "blocade", name: "Blocade", desc: "Balapan pion ke seberang papan sambil memasang tembok; lawan komputer atau teman.", color: "#d9dee6", cat: "math", added: "2026-12-22" },
  { id: "colortiles", name: "Color Tiles", desc: "Klik petak kosong untuk menghapus petak berwarna sama di empat arahnya.", color: "#f5e0c0", cat: "math", added: "2026-12-21" },
  { id: "puzzle15", name: "Puzzle 15", desc: "Geser ubin angka 1–15 sampai urut dengan langkah sesedikit mungkin.", color: "#dde3ea", cat: "math", added: "2026-12-21" },
  { id: "simon", name: "Simon", desc: "Ulangi urutan warna dan nada yang terus bertambah panjang.", color: "#e4dcf3", cat: "other", added: "2026-12-21" },
  { id: "flappyrupiah", name: "Flappy Rupiah", desc: "Terbang mengikuti nilai tukar USD/IDR: naik-turun burung menggerakkan kurs, dan tiap gerbang menambah bonus.", color: "#d6ecd8", cat: "arcade", added: "2026-12-19" },
  { id: "ishihara", name: "Tes Buta Warna", desc: "Dua belas pelat Ishihara: temukan angkanya, lalu lihat perkiraan buta warna merah-hijau.", color: "#f3ddd0", cat: "other", added: "2026-12-19" },
  { id: "warnabeda", name: "Warna Beda", desc: "Pilih satu dari sembilan kotak yang warnanya berbeda; tiap level selisihnya makin tipis.", color: "#e7e0f2", cat: "other", added: "2026-12-19" },
  { id: "colormatch", name: "Color Match", desc: "Hafalkan sebuah warna, lalu buat ulang dengan slider rona, saturasi, dan kecerahan.", color: "#f6dccf", cat: "other", added: "2026-12-22" },
  { id: "sizematch", name: "Skala Asli", desc: "Ubah ukuran siluet merah sampai pas dengan skala aslinya dibanding acuan biru.", color: "#d7ddf2", cat: "other", added: "2026-12-22" },
  { id: "cryptarithm", name: "Cryptarithm", desc: "Ganti tiap huruf dengan satu angka sampai penjumlahan bersusunnya benar.", color: "#e2dcf5", cat: "math", added: "2026-12-19" },
  { id: "worldle", name: "Worldle", desc: "Tebak negara dari siluetnya dalam 6 kali, dibantu jarak dan arah.", color: "#cfe8d8", cat: "geo", added: "2026-12-17" },
  { id: "globle", name: "Globle", desc: "Tebak negara di globe, atau provinsi lalu kabupaten/kotanya di peta Indonesia; makin merah, makin dekat.", color: "#f6d6c8", cat: "geo", added: "2026-12-17" },
  { id: "flagle", name: "Flagle", desc: "Tebak negara dari bendera yang perlahan terbuka di balik enam ubin.", color: "#d7e7f5", cat: "geo", added: "2026-12-17" },
  { id: "georiddle", name: "Geo Riddle", desc: "Isi grid 3×3 dengan negara yang cocok untuk kriteria baris dan kolomnya.", color: "#dcebcf", cat: "geo", added: "2026-12-17" },
  { id: "townle", name: "Townle", desc: "Tebak kota misteri dari jarak, arah, dan selisih populasinya.", color: "#f0dbe8", cat: "geo", added: "2026-12-17" },
  { id: "geoguesser", name: "GeoGuesser", desc: "Tandai lokasi foto, lalu lihat seberapa jauh tebakanmu dari tempat aslinya.", color: "#cfe6e2", cat: "geo", added: "2026-12-17" },
  { id: "geotimeline", name: "GeoGuesser Timeline", desc: "Lihat foto bersejarah, lalu tebak tanggal, bulan, dan tahunnya.", color: "#e8dfc8", cat: "geo", added: "2026-12-22" },
  { id: "numberle", name: "Numberle", desc: "Wordle versi matematika: tebak persamaan 8 karakter dalam enam kali.", color: "#d6e4f7", cat: "math", added: "2026-12-17" },
  { id: "mothshot", name: "Mothshot", desc: "Tebak angka sebuah fakta; makin tepat, makin tinggi ngengat terbang — dari taman sampai Bulan.", color: "#f3e3b5", cat: "word", added: "2026-12-17" },
  { id: "solitaire", name: "Solitaire", desc: "Klondike klasik: pindahkan semua kartu ke empat fondasi, satu jenis per tumpukan.", color: "#dfe8d8", cat: "other", added: "2026-12-17" },
  { id: "snowrider", name: "Snow Rider", desc: "Bawa kereta menuruni lereng: hindari pinus, batu, dan manusia salju, kumpulkan kado.", color: "#dfeefb", cat: "arcade", added: "2026-12-17" },
  { id: "driftboss", name: "Drift Boss", desc: "Satu tombol: tahan dan lepas untuk berbelok di jalan isometrik; kumpulkan koin.", color: "#f2e0c2", cat: "arcade", added: "2026-12-17" },
  { id: "wordsearch", name: "Word Search", desc: "Cari kata bertema yang tersembunyi mendatar, menurun, atau diagonal.", color: "#d4ecf7", cat: "word", added: "2026-12-17" },
  { id: "unwordle", name: "Unwordle", desc: "Wordle terbalik: jawaban sudah terlihat, cari kata yang cocok dengan tiap pola warna.", color: "#e3dcc4", cat: "word", added: "2026-12-17" },
  { id: "krillion", name: "Krillion", desc: "Sebut jawaban yang jarang dipikir orang. Makin langka, makin besar poin.", color: "#bfe3f5", cat: "word", added: "2026-12-14" },
  { id: "closeword", name: "CloseWord", desc: "Tebak kata rahasia dari seberapa dekat maknanya.", color: "#d9d2f5", cat: "word", added: "2026-12-14" },
  { id: "spellbee", name: "SpellBee", desc: "Rangkai kata dari tujuh huruf di sarang lebah.", color: "#fbe7a1", cat: "word", added: "2026-12-14" },
  { id: "connect", name: "Connect Game", desc: "Kelompokkan 16 kata menjadi empat kategori.", color: "#f6cfd9", cat: "word", added: "2026-12-14" },
  { id: "squares", name: "Squares", desc: "Geser lewat huruf yang bersebelahan untuk membentuk kata.", color: "#cdeccd", cat: "word", added: "2026-12-14" },
  { id: "combinations", name: "Combinations", desc: "Susun kata sebanyak mungkin dari enam ubin dalam 90 detik.", color: "#fcd9bd", cat: "word", added: "2026-12-14" },
  { id: "phrazle", name: "Phrazle", desc: "Wordle versi frasa: tebak seluruh peribahasa dalam enam kali.", color: "#c9e7e4", cat: "word", added: "2026-12-14" },
  { id: "waffle", name: "Waffle", desc: "Tukar huruf di grid wafel sampai enam katanya benar.", color: "#f5dfb0", cat: "word", added: "2026-12-14" },
  { id: "crosswordle", name: "Crosswordle", desc: "Kotak kata 4×4: tiap baris dan kolom harus jadi kata.", color: "#e3e6ea", cat: "word", added: "2026-12-14" },
  { id: "strands", name: "Strands", desc: "Temukan kata bertema yang tersambung di papan huruf.", color: "#d6e4fb", cat: "word", added: "2026-12-14" },
  { id: "multidle", mode: 0, name: "Dordle", desc: "Tebak 2 kata sekaligus dalam 7 kesempatan.", color: "#d3efd6", cat: "word", added: "2026-12-14" },
  { id: "multidle", mode: 1, name: "Quordle", desc: "Tebak 4 kata sekaligus dalam 9 kesempatan.", color: "#e6f0c2", cat: "word", added: "2026-12-14" },
  { id: "multidle", mode: 2, name: "Octordle", desc: "Tebak 8 kata sekaligus dalam 13 kesempatan.", color: "#f7ecb5", cat: "word", added: "2026-12-14" },
  { id: "multidle", mode: 3, name: "Sedecordle", desc: "Tebak 16 kata sekaligus dalam 21 kesempatan.", color: "#fbdcc4", cat: "word", added: "2026-12-14" },
  { id: "weaver", name: "Weaver", desc: "Ganti satu huruf tiap langkah sampai tiba di kata tujuan.", color: "#e5d8f2", cat: "word", added: "2026-12-14" },
  { id: "sudoku", name: "Sudoku", desc: "Isi angka 1–9 tanpa berulang di baris, kolom, dan kotak.", color: "#dbe2ec", cat: "math", added: "2026-12-14" },
  { id: "furdle", name: "Furdle", desc: "Wordle bahasa Indonesia: tebak kata 4–7 huruf dalam enam kali.", color: "#c8ebd1", cat: "word", added: "2026-09-14" },
  { id: "word500", name: "Word500", desc: "Tebak kata 4–7 huruf dari jumlah huruf hijau, kuning, dan merah saja.", color: "#dcefd0", cat: "word", added: "2026-12-22" },
  { id: "game2048", name: "2048", desc: "Geser dan gabungkan ubin angka sampai mencapai 2048.", color: "#f6e3b8", cat: "math", added: "2026-09-14" },
  { id: "bluepuzzle", name: "Blue Puzzle", desc: "Balik warna kotak sampai semuanya biru.", color: "#cfe0fb", cat: "math", added: "2026-09-14" },
  { id: "blockblast", name: "Block Blast", desc: "Taruh keping balok dan hapus baris atau kolom yang penuh.", color: "#f3d3ee", cat: "other", added: "2026-09-23" },
  { id: "minesweeper", name: "Minesweeper", desc: "Gaya Google: buka kotak aman dan tandai semua ranjau; klik pertama selalu aman.", color: "#d8e6d0", cat: "math", added: "2026-09-23" },
] as const satisfies readonly GameCard[];

export type GameId = (typeof GAME_LIST)[number]["id"];

export const isGameId = (v: unknown): v is GameId =>
  typeof v === "string" && GAME_LIST.some((g) => g.id === v);

/** Game satu kategori, terbaru dulu (tanggal sama: urut daftar). isNew = rilis terakhir di kategori itu. */
export const gamesIn = (cat: GameCat) => {
  const games = GAME_LIST.filter((g) => g.cat === cat).sort((a, b) => b.added.localeCompare(a.added));
  return games.map((game) => ({ game, isNew: game.added === games[0].added }));
};

/** Tautan ke halaman utama dengan game langsung terbuka. */
export const gameHref = (g: GameCard) =>
  g.mode === undefined ? `/?game=${g.id}` : `/?game=${g.id}&mode=${g.mode}`;

/** Nama di bilah game. Multidle bisa ganti mode di dalam game, jadi pakai nama gabungan. */
export const gameName = (id: GameId) =>
  id === "multidle" ? "Dordle · Quordle · Octordle · Sedecordle" : GAME_LIST.find((g) => g.id === id)!.name;

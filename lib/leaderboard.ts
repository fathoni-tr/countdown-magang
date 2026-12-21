// Leaderboard. Penyimpanan: Supabase Postgres (PostgREST lewat fetch, tanpa dependensi tambahan) kalau
// env-nya ada; kalau tidak, Map di memori supaya dev lokal tetap jalan.
//
// Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (hanya server, jangan NEXT_PUBLIC).
// Skema: supabase/schema.sql.
//
// ponytail: tidak ada akun -- identitas = nama yang diketik pemain, jadi skor
// tidak bisa dipercaya penuh. Plafon skor per game + rate limit membatasi
// kerusakannya; jangan dipakai untuk hadiah.

// Ukuran peringkat ("score" selalu makin besar makin baik):
//   - game menang-kalah: score = jumlah menang; seri diputus oleh `best` (makin kecil makin baik),
//     mis. tebakan paling sedikit, langkah paling sedikit, atau waktu tercepat dalam detik.
//   - game poin / kata / level: score = poin tertinggi, tanpa `best`.
type BestSpec = { unit: string; word: string; max: number };
const guess = (unit: string, max = 999): BestSpec => ({ unit, word: "terbaik", max });

export const GAMES: Record<string, { label: string; unit: string; max: number; best?: BestSpec }> = {
  flappyrupiah: { label: "Flappy Rupiah (USD/IDR)", unit: "rupiah", max: 1_000_000 },
  ishihara: { label: "Tes Buta Warna", unit: "benar", max: 10_000 },
  warnabeda: { label: "Warna Beda", unit: "level", max: 200 },
  cryptarithm: { label: "Cryptarithm", unit: "teka-teki", max: 5000 },
  furdle: { label: "Furdle", unit: "beruntun", max: 500 },
  multidle: { label: "Dordle/Quordle/Octordle", unit: "menang", max: 5000, best: guess("tebakan ekstra") },
  spellbee: { label: "SpellBee", unit: "kata", max: 200 },
  sudoku: { label: "Sudoku", unit: "menang", max: 5000, best: { unit: "detik", word: "tercepat (sulit)", max: 86400 } },
  bluepuzzle: { label: "Blue Puzzle", unit: "level", max: 99 },
  game2048: { label: "2048", unit: "poin", max: 4_000_000 },
  blockblast: { label: "Block Blast", unit: "poin", max: 1_000_000 },
  weaver: { label: "Weaver", unit: "menang", max: 5000, best: guess("langkah") },
  waffle: { label: "Waffle", unit: "menang", max: 5000, best: guess("tukar") },
  squares: { label: "Squares", unit: "kata", max: 100 },
  combinations: { label: "Combinations", unit: "poin", max: 200 },
  connect: { label: "Connect Game", unit: "menang", max: 5000, best: guess("salah") },
  phrazle: { label: "Phrazle", unit: "menang", max: 5000, best: guess("salah") },
  strands: { label: "Strands", unit: "menang", max: 5000, best: guess("petunjuk") },
  krillion: { label: "Krillion", unit: "poin", max: 700 },
  closeword: { label: "CloseWord", unit: "menang", max: 5000, best: guess("tebakan") },
  crosswordle: { label: "Crosswordle", unit: "menang", max: 5000, best: guess("tebakan") },
  wordsearch: { label: "Word Search", unit: "menang", max: 5000, best: { unit: "detik", word: "tercepat (sulit)", max: 86400 } },
  unwordle: { label: "Unwordle", unit: "menang", max: 5000, best: { unit: "detik", word: "tercepat", max: 86400 } },
  mothshot: { label: "Mothshot", unit: "poin", max: 1_000_000 },
  numberle: { label: "Numberle", unit: "menang", max: 5000, best: guess("tebakan", 6) },
  worldle: { label: "Worldle", unit: "menang", max: 5000, best: guess("tebakan") },
  globle: { label: "Globle", unit: "menang", max: 5000, best: guess("tebakan") },
  flagle: { label: "Flagle", unit: "menang", max: 5000, best: guess("tebakan", 6) },
  georiddle: { label: "Geo Riddle", unit: "teka-teki", max: 5000, best: { unit: "salah", word: "paling sedikit", max: 99 } },
  townle: { label: "Townle", unit: "menang", max: 5000, best: guess("tebakan", 6) },
  geoguesser: { label: "GeoGuesser", unit: "poin", max: 25000 },
  solitaire: { label: "Solitaire", unit: "menang", max: 5000, best: { unit: "detik", word: "tercepat", max: 86400 } },
  snowrider: { label: "Snow Rider", unit: "poin", max: 1_000_000 },
  driftboss: { label: "Drift Boss", unit: "poin", max: 1_000_000 },
  minesweeper: { label: "Minesweeper", unit: "menang", max: 5000, best: { unit: "detik", word: "tercepat (sulit)", max: 86400 } },
  tetris: { label: "Tetris", unit: "poin", max: 10_000_000 },
  snake: { label: "Snake", unit: "apel", max: 1000 },
  blockbreaker: { label: "Block Breaker", unit: "poin", max: 1_000_000 },
  pacman: { label: "PAC-MAN", unit: "poin", max: 1_000_000 },
  memory: { label: "Memory", unit: "menang", max: 5000, best: guess("langkah") },
  tictacgo: { label: "Tic-Tac-Go", unit: "menang", max: 5000 },
  colortiles: { label: "Color Tiles", unit: "poin", max: 100_000 },
  gardengnomes: { label: "Garden Gnomes", unit: "meter", max: 1000 },
  dinorun: { label: "Dino Run", unit: "poin", max: 1_000_000 },
  spaceinvaders: { label: "Space Invaders", unit: "poin", max: 1_000_000 },
  connectfour: { label: "Connect Four", unit: "menang", max: 5000 },
  puzzle15: { label: "Puzzle 15", unit: "menang", max: 5000, best: { unit: "langkah", word: "paling sedikit", max: 99_999 } },
  simon: { label: "Simon", unit: "level", max: 500 },
};

export type GameId = string;
export const isGame = (g: unknown): g is GameId => typeof g === "string" && Object.hasOwn(GAMES, g);

/** best = null kalau game tidak punya ukuran kedua atau pemain belum pernah mengirimnya. */
export type Entry = { name: string; score: number; best?: number | null };

export const NAME_RE = /^[\p{L}\p{N}_ .-]{2,16}$/u;
export const cleanName = (n: unknown): string | null => {
  if (typeof n !== "string") return null;
  const s = n.trim().replace(/\s+/g, " ");
  return NAME_RE.test(s) ? s : null;
};

const TOP = 10;
const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
const token = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const persistent = !!(base && token);

async function sb(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: token!,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase ${res.status}`);
  return res;
}

const mem = new Map<GameId, Map<string, Entry>>();

/** Urutan peringkat: score besar dulu, seri -> best kecil dulu (kosong paling bawah). */
const rank = (a: Entry, b: Entry) =>
  b.score - a.score || (a.best ?? Infinity) - (b.best ?? Infinity);

/**
 * Simpan skor kalau lebih tinggi dari yang sudah ada, dan best kalau lebih kecil
 * (GREATEST/LEAST ada di fungsi SQL; supabase/leaderboard-best.sql).
 */
export async function submit(game: GameId, name: string, score: number, best?: number): Promise<void> {
  if (persistent) {
    try {
      await sb("rpc/submit_score", {
        method: "POST",
        // Tanpa best, p_best tidak dikirim supaya cocok juga dengan fungsi SQL lama (3 parameter).
        body: JSON.stringify(best === undefined ? { p_game: game, p_name: name, p_score: score } : { p_game: game, p_name: name, p_score: score, p_best: best }),
      });
    } catch (e) {
      // Migrasi leaderboard-best.sql belum dijalankan: simpan skor saja pakai fungsi lama.
      if (best === undefined) throw e;
      await sb("rpc/submit_score", {
        method: "POST",
        body: JSON.stringify({ p_game: game, p_name: name, p_score: score }),
      });
    }
    return;
  }
  const g = mem.get(game) ?? mem.set(game, new Map()).get(game)!;
  const cur = g.get(name);
  g.set(name, {
    name,
    score: Math.max(cur?.score ?? 0, score),
    best: cur?.best == null ? (best ?? null) : best === undefined ? cur.best : Math.min(cur.best, best),
  });
}

export async function top(game: GameId): Promise<Entry[]> {
  if (persistent) {
    const q = `leaderboard?game=eq.${game}&limit=${TOP}`;
    try {
      const res = await sb(`${q}&select=name,score,best&order=score.desc,best.asc.nullslast,updated_at.asc`);
      return (await res.json()) as Entry[];
    } catch (e) {
      // Kolom best belum ada (migrasi belum dijalankan): pakai query lama untuk semua game.
      void e;
      const res = await sb(`${q}&select=name,score&order=score.desc,updated_at.asc`);
      return (await res.json()) as Entry[];
    }
  }
  return [...(mem.get(game)?.values() ?? [])].sort(rank).slice(0, TOP);
}

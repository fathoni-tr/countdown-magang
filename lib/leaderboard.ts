import type { RunMode } from "./runs/types";
import { shared } from "./shared";

// Leaderboard. Penyimpanan: Supabase Postgres (PostgREST lewat fetch, tanpa dependensi tambahan) kalau
// env-nya ada; kalau tidak, Map di memori supaya dev lokal tetap jalan.
//
// Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (hanya server, jangan NEXT_PUBLIC).
// Skema: supabase/verified-runs.sql (tabel scores + score_runs).
//
// Skor TIDAK PERNAH diterima dari klien. Satu-satunya jalan masuk adalah recordRun(), dipanggil
// /api/run setelah verifier game (lib/runs/games/<id>.ts) memeriksa / memutar ulang rondenya.
// Nama dimiliki kunci acak browser yang pertama memakainya (tabel player_names).
// Sisa risiko: tidak ada akun (satu orang bisa membuat banyak nama) dan bot yang benar-benar memainkan
// ronde yang sah tetap bisa; plafon harian + rate limit membatasinya. Jangan dipakai untuk hadiah.

// Ukuran peringkat ("score" selalu makin besar makin baik):
//   - game menang-kalah: score = jumlah menang; seri diputus oleh `best` (makin kecil makin baik),
//     mis. tebakan paling sedikit atau langkah paling sedikit.
//   - game waktu (best.timed): papan tingkat diurutkan dari waktu TERCEPAT; jumlah menang hanya memutus
//     seri dan menjadi urutan papan Total (waktu antar tingkat tidak sebanding).
//   - game poin / kata / level: score = poin tertinggi, tanpa `best`.
// perLevel: ukuran kedua hanya sebanding di tingkat yang sama (langkah di papan 4x3 vs 6x4), jadi hanya
// tampil dan memutus seri di papan tingkat, tidak di papan total.
type BestSpec = { unit: string; word: string; max: number; perLevel?: true; timed?: true };
const guess = (unit: string, max = 999): BestSpec => ({ unit, word: "terbaik", max });
const TIMED: BestSpec = { unit: "detik", word: "tercepat", max: 86_400, perLevel: true, timed: true };
// Game dengan tingkat / ukuran / mode: selain papan total, tiap jenis punya papan sendiri (id
// `${game}-${jenis}`). Jenis ditentukan verifier di server. Snake tanpa kecepatan: server tidak bisa
// membuktikan kecepatan yang dipilih (ronde boleh dijeda), jadi tidak dijadikan papan.
const LV = { mudah: "Mudah", sedang: "Sedang", sulit: "Sulit" };
const LEN = { "4": "4 huruf", "5": "5 huruf", "6": "6 huruf", "7": "7 huruf" };

// max: plafon kewarasan untuk skor satu ronde (mode "max") / total (mode "add").
export const GAMES: Record<
  string,
  { label: string; unit: string; max: number; best?: BestSpec; levels?: Record<string, string> }
> = {
  flappyrupiah: { label: "Flappy Rupiah (USD/IDR)", unit: "rupiah", max: 1_000_000 },
  ishihara: { label: "Tes Buta Warna", unit: "benar", max: 10_000 },
  warnabeda: { label: "Warna Beda", unit: "level", max: 200 },
  cryptarithm: { label: "Cryptarithm", unit: "teka-teki", max: 5000 },
  furdle: { label: "Furdle", unit: "menang", max: 5000, best: guess("tebakan", 6), levels: LEN },
  multidle: { label: "Dordle/Quordle/Octordle", unit: "menang", max: 5000, best: guess("tebakan ekstra"), levels: { dordle: "Dordle", quordle: "Quordle", octordle: "Octordle", sedecordle: "Sedecordle", "dordle-7": "Dordle 7 huruf", "quordle-7": "Quordle 7 huruf", "octordle-7": "Octordle 7 huruf", "sedecordle-7": "Sedecordle 7 huruf" } },
  spellbee: { label: "SpellBee", unit: "kata", max: 200 },
  sudoku: { label: "Sudoku", unit: "menang", max: 5000, best: TIMED, levels: LV },
  bluepuzzle: { label: "Blue Puzzle", unit: "level", max: 99 },
  game2048: { label: "2048", unit: "poin", max: 4_000_000 },
  blockblast: { label: "Block Blast", unit: "poin", max: 1_000_000 },
  weaver: { label: "Weaver", unit: "menang", max: 5000, best: guess("langkah") },
  waffle: { label: "Waffle", unit: "menang", max: 5000, best: guess("tukar") },
  squares: { label: "Squares", unit: "kata", max: 100 },
  combinations: { label: "Combinations", unit: "poin", max: 200 },
  // Id "waktu": `best` di papan `connect` lama berisi jumlah salah, jangan sampai terbaca sebagai detik.
  connect: { label: "Connect Game", unit: "menang", max: 5000, best: TIMED, levels: { waktu: "Tercepat" } },
  phrazle: { label: "Phrazle", unit: "menang", max: 5000, best: guess("salah") },
  strands: { label: "Strands", unit: "menang", max: 5000, best: guess("petunjuk"), levels: { harian: "Harian", bebas: "Bebas" } },
  krillion: { label: "Krillion", unit: "poin", max: 700, levels: { harian: "Harian", latihan: "Latihan" } },
  closeword: { label: "CloseWord", unit: "menang", max: 5000, best: guess("tebakan") },
  crosswordle: { label: "Crosswordle", unit: "menang", max: 5000, best: guess("tebakan") },
  wordsearch: {
    label: "Word Search",
    unit: "menang",
    max: 5000,
    best: TIMED,
    levels: { mudah: "Mudah", normal: "Normal", sulit: "Sulit" },
  },
  unwordle: { label: "Unwordle", unit: "menang", max: 5000, best: TIMED, levels: { "5": "5 huruf", "7": "7 huruf" } },
  mothshot: { label: "Mothshot", unit: "poin", max: 1000 },
  numberle: { label: "Numberle", unit: "menang", max: 5000, best: guess("tebakan", 6) },
  worldle: { label: "Worldle", unit: "menang", max: 5000, best: guess("tebakan") },
  globle: { label: "Globle", unit: "menang", max: 5000, best: guess("tebakan") },
  globleindo: { label: "Globle Indonesia", unit: "menang", max: 5000, best: guess("tebakan", 38) },
  globlekab: { label: "Globle Kabupaten/Kota", unit: "menang", max: 5000, best: guess("tebakan", 514) },
  flagle: { label: "Flagle", unit: "menang", max: 5000, best: guess("tebakan", 6) },
  georiddle: { label: "Geo Riddle", unit: "teka-teki", max: 5000, best: { unit: "salah", word: "paling sedikit", max: 99 } },
  townle: { label: "Townle", unit: "menang", max: 5000, best: guess("tebakan", 6) },
  geoguesser: { label: "GeoGuesser", unit: "poin", max: 25000 },
  solitaire: { label: "Solitaire", unit: "menang", max: 5000, best: TIMED, levels: { "1": "Ambil 1", "3": "Ambil 3" } },
  snowrider: { label: "Snow Rider", unit: "poin", max: 1_000_000 },
  driftboss: { label: "Drift Boss", unit: "poin", max: 1_000_000 },
  minesweeper: { label: "Minesweeper", unit: "menang", max: 5000, best: TIMED, levels: LV },
  tetris: { label: "Tetris", unit: "poin", max: 10_000_000 },
  snake: {
    label: "Snake",
    unit: "apel",
    max: 500,
    levels: {
      kecil: "Kecil",
      sedang: "Sedang",
      besar: "Besar",
      "kecil-tembus": "Kecil tembus",
      "sedang-tembus": "Sedang tembus",
      "besar-tembus": "Besar tembus",
    },
  },
  blockbreaker: { label: "Block Breaker", unit: "poin", max: 1_000_000 },
  pacman: { label: "PAC-MAN", unit: "poin", max: 1_000_000 },
  memory: {
    label: "Memory",
    unit: "menang",
    max: 5000,
    best: TIMED,
    // Akhiran "-waktu": papan `memory-4x3` dst. yang lama menyimpan langkah, bukan detik.
    levels: { "4x3-waktu": "4×3", "4x4-waktu": "4×4", "6x4-waktu": "6×4" },
  },
  tictacgo: { label: "Tic-Tac-Go", unit: "menang", max: 5000, levels: LV },
  colortiles: { label: "Color Tiles", unit: "poin", max: 100_000, levels: { besar: "23×15", ringkas: "15×11" } },
  gardengnomes: { label: "Garden Gnomes", unit: "meter", max: 1000 },
  dinorun: { label: "Dino Run", unit: "poin", max: 1_000_000 },
  spaceinvaders: { label: "Space Invaders", unit: "poin", max: 1_000_000 },
  connectfour: { label: "Connect Four", unit: "menang", max: 5000, levels: LV },
  puzzle15: { label: "Puzzle 15", unit: "menang", max: 5000, best: { unit: "langkah", word: "paling sedikit", max: 99_999, perLevel: true }, levels: { "3x3": "3×3", "4x4": "4×4", "5x5": "5×5" } },
  simon: { label: "Simon", unit: "level", max: 500, levels: { biasa: "Biasa", ketat: "Ketat" } },
  geotimeline: { label: "GeoGuesser Timeline", unit: "poin", max: 25000 },
  blocade: { label: "Blocade", unit: "menang", max: 5000, levels: LV },
  sizematch: { label: "Skala Asli", unit: "poin", max: 12000 },
  colormatch: { label: "Color Match", unit: "poin", max: 500 },
  word500: { label: "Word500", unit: "menang", max: 5000, best: guess("tebakan", 8), levels: LEN },
};

export type GameId = string;
export const isGame = (g: unknown): g is GameId => typeof g === "string" && Object.hasOwn(GAMES, g);
export const isLevel = (g: GameId, l: unknown): l is string =>
  typeof l === "string" && Object.hasOwn(GAMES[g]!.levels ?? {}, l);
/** Id papan di penyimpanan: game itu sendiri (total) atau `${game}-${tingkat}`. */
export const boardId = (g: GameId, level?: string | null) => (level ? `${g}-${level}` : g);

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

/** Plafon harian per pemain untuk game tanpa dailyCap. */
export const DEFAULT_DAILY_CAP = 200;

/**
 * Hasil penyimpanan satu ronde terverifikasi. "banned" = nama diblokir admin (tabel banned_names),
 * "taken" = nama milik browser lain (tabel player_names).
 */
export type RunStatus = "ok" | "used" | "capped" | "banned" | "taken";
/** Hasil mendaftarkan ronde tersegel. "stale" = tiket sudah dipakai untuk langkah lain; selain itu dan "ok" = tidak masuk papan. */
export type StartStatus = "ok" | "stale" | "noname" | "capped" | "banned" | "taken";

type Row = Entry & { at: number };
const mem = shared("lb-mem", () => new Map<GameId, Map<string, Row>>());
const memRuns = shared("lb-runs", () => new Map<string, { nonce: string; at: number }>());
const memNonceRound = shared("lb-nonces", () => new Set<string>());
const memSteps = shared("lb-steps", () => new Map<string, { n: number; h: string; at: number; start: number; owner: string; status: StartStatus }>());
const memNames = shared("lb-names", () => new Map<string, string>());
/** Nama milik key? Nama yang belum dimiliki langsung diklaim. */
const memClaim = (k: string, key: string) => (memNames.has(k) ? memNames.get(k) === key : !!memNames.set(k, key));
/** Dev lokal / tes: nama yang diblokir (cermin tabel banned_names). */
export const memBanned = new Set<string>();

/**
 * Langkah PERTAMA ronde tersegel: kunci langkahnya dan ikat ronde ke nama pemain dalam satu transaksi
 * (supabase/verified-runs.sql, fungsi start_run). Ronde yang terikat dihitung ke plafon harian walaupun
 * tidak pernah dikirim. Kiriman ulang langkah yang sama mendapat hasil pertama, dan tidak bisa pindah nama.
 */
export async function startRun(r: { nonce: string; hash: string; game: GameId; name: string | null; key: string | null; cap: number }): Promise<StartStatus> {
  if (persistent) {
    const res = await sb("rpc/start_run", {
      method: "POST",
      body: JSON.stringify({ p_nonce: r.nonce, p_hash: r.hash, p_game: r.game, p_name: r.name, p_key: r.key, p_cap: r.cap }),
    });
    const s = (await res.json()) as unknown;
    if (s === "ok" || s === "stale" || s === "noname" || s === "capped" || s === "banned" || s === "taken") return s;
    throw new Error(`start_run: ${String(s)}`);
  }
  const now = Date.now();
  const k = r.name?.toLowerCase();
  const owner = `${r.game}\u0000${k}`;
  const cur = memSteps.get(r.nonce);
  if (cur) {
    if (cur.n !== 1 || cur.h !== r.hash) return "stale";
    return cur.status === "ok" && cur.owner !== owner ? "taken" : cur.status;
  }
  let started = 0;
  for (const v of memSteps.values()) if (v.status === "ok" && v.owner === owner && now - v.start < 86_400_000) started++;
  const status: StartStatus = !k || !r.key ? "noname" : memBanned.has(k) ? "banned" : !memClaim(k, r.key) ? "taken" : started >= r.cap ? "capped" : "ok";
  memSteps.set(r.nonce, { n: 1, h: r.hash, at: now, start: now, owner, status });
  if (memSteps.size > 50_000) for (const [n, v] of memSteps) if (now - v.at > 86_400_000) memSteps.delete(n);
  return status;
}

/**
 * Kunci langkah ronde tersegel berikutnya (compare-and-swap, from >= 1): langkah ke-`from` boleh diterima SEKALI untuk satu
 * nonce. Token lama tidak bisa dipakai lagi untuk mencoba langkah lain (oracle jawaban). Kiriman
 * ulang langkah yang SAMA (hash sama) setelah diterima dianggap sukses supaya jaringan putus tidak
 * membuat ronde macet. Lihat supabase/verified-runs.sql, fungsi advance_run.
 */
export async function advanceRun(nonce: string, from: number, hash: string): Promise<boolean> {
  if (persistent) {
    const res = await sb("rpc/advance_run", {
      method: "POST",
      body: JSON.stringify({ p_nonce: nonce, p_from: from, p_hash: hash }),
    });
    return ((await res.json()) as unknown) === true;
  }
  const now = Date.now();
  const cur = memSteps.get(nonce);
  if (!cur) return false;
  if (cur.n === from) {
    memSteps.set(nonce, { ...cur, n: from + 1, h: hash, at: now });
    return true;
  }
  return cur.n === from + 1 && cur.h === hash;
}

/** Cache GET /api/leaderboard per papan; /api/run menghapus papan yang baru diisi. */
export const topCache = shared("lb-top", () => new Map<GameId, { at: number; entries: Entry[] }>());

/** Urutan peringkat: score besar dulu, seri -> best kecil dulu (kosong paling bawah), lalu yang duluan. */
const byBest = (a: Row, b: Row) => (a.best ?? 1e9) - (b.best ?? 1e9);
const rank = (a: Row, b: Row) => b.score - a.score || byBest(a, b) || a.at - b.at;
/** Papan waktu: tercepat dulu, seri -> menang terbanyak. Baris lama tanpa waktu paling bawah. */
const rankTimed = (a: Row, b: Row) => byBest(a, b) || b.score - a.score || a.at - b.at;

/**
 * Simpan SATU ronde yang sudah diverifikasi server (lihat supabase/verified-runs.sql, fungsi submit_run).
 * mode "max" = simpan tertinggi, "add" = jumlahkan, "sum" = papan total dijumlahkan, papan tingkat tertinggi. Satu (game, pemain, round) dan satu (nonce, round)
 * hanya dihitung sekali; maksimal `cap` ronde per pemain per 24 jam. Dengan `level`, skor juga masuk
 * ke papan tingkat `boardId(game, level)` (ronde & plafon tetap dihitung sekali, di game-nya).
 */
export async function recordRun(r: {
  game: GameId;
  name: string;
  /** Sidik kunci pemain (lib/runs/ticket.ts playerKeyHash). */
  key: string;
  round: string;
  nonce: string;
  mode: RunMode;
  score: number;
  best?: number;
  cap: number;
  level?: string;
}): Promise<RunStatus> {
  if (persistent) {
    const submit = (mode: RunMode) =>
      sb("rpc/submit_run", {
        method: "POST",
        body: JSON.stringify({
          p_game: r.game,
          p_name: r.name,
          p_key: r.key,
          p_round: r.round,
          p_nonce: r.nonce,
          p_mode: mode,
          p_score: r.score,
          p_best: r.best ?? null,
          p_cap: r.cap,
          p_level: r.level ?? null,
        }),
      });
    const res = await submit(r.mode).catch((e: unknown) => {
      // submit_run lama belum kenal "sum" dan menolak tanpa menyimpan apa pun: skor pemain tetap masuk
      // sebagai skor tertinggi sampai supabase/verified-runs.sql dijalankan ulang.
      if (r.mode !== "sum" || !(e instanceof Error) || e.message !== "supabase 400") throw e;
      console.error("[leaderboard] submit_run belum kenal mode sum; jalankan ulang supabase/verified-runs.sql");
      return submit("max");
    });
    const s = (await res.json()) as unknown;
    if (s === "ok" || s === "used" || s === "capped" || s === "banned" || s === "taken") return s;
    throw new Error(`submit_run: ${String(s)}`);
  }
  // Cermin semantik SQL untuk dev lokal / tes.
  const now = Date.now();
  const k = r.name.toLowerCase();
  if (memBanned.has(k)) return "banned";
  if (!memClaim(k, r.key)) return "taken";
  const prefix = `${r.game}\u0000${k}\u0000`;
  let recent = 0;
  for (const [key, v] of memRuns) if (key.startsWith(prefix) && now - v.at < 86_400_000) recent++;
  if (recent >= r.cap) return "capped";
  const key = prefix + r.round;
  const nr = `${r.nonce}\u0000${r.round}`;
  if (memRuns.has(key) || memNonceRound.has(nr)) return "used";
  memRuns.set(key, { nonce: r.nonce, at: now });
  memNonceRound.add(nr);
  if (r.score > 0) {
    for (const board of r.level ? [r.game, boardId(r.game, r.level)] : [r.game]) {
      const g = mem.get(board) ?? mem.set(board, new Map()).get(board)!;
      const cur = g.get(k);
      const add = r.mode === "add" || (r.mode === "sum" && board === r.game);
      const best = cur?.best == null ? (r.best ?? null) : r.best === undefined ? cur.best : Math.min(cur.best, r.best);
      g.set(k, {
        name: r.name,
        score: !cur ? r.score : add ? cur.score + r.score : Math.max(cur.score, r.score),
        best,
        at: cur && !add && r.score <= cur.score && best === cur.best ? cur.at : now,
      });
    }
  }
  return "ok";
}

/** 10 teratas satu papan (game & tingkat sudah divalidasi pemanggil). */
export async function top(game: GameId, level?: string | null): Promise<Entry[]> {
  // Papan total game yang `best`-nya tidak sebanding antar tingkat: urut skor saja (lihat BestSpec.perLevel).
  const board = boardId(game, level);
  const spec = GAMES[game]!.best;
  const noBest = !level && !!spec?.perLevel;
  const timed = !!level && !!spec?.timed;
  if (persistent) {
    const cols = noBest ? "name,score" : "name,score,best";
    const order = noBest ? "score.desc,updated_at.asc" : timed ? "best.asc.nullslast,score.desc,updated_at.asc" : "score.desc,best.asc.nullslast,updated_at.asc";
    const res = await sb(`scores?game=eq.${encodeURIComponent(board)}&limit=${TOP}&select=${cols}&order=${order}`);
    return (await res.json()) as Entry[];
  }
  return [...(mem.get(board)?.values() ?? [])]
    .map((r) => (noBest ? { ...r, best: null } : r))
    .sort(timed ? rankTimed : rank)
    .slice(0, TOP)
    .map(({ name, score, best }) => ({ name, score, best }));
}

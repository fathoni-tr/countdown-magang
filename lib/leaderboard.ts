// Leaderboard. Penyimpanan: Supabase Postgres (PostgREST lewat fetch, tanpa dependensi tambahan) kalau
// env-nya ada; kalau tidak, Map di memori supaya dev lokal tetap jalan.
//
// Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (hanya server, jangan NEXT_PUBLIC).
// Skema: supabase/schema.sql.
//
// ponytail: tidak ada akun -- identitas = nama yang diketik pemain, jadi skor
// tidak bisa dipercaya penuh. Plafon skor per game + rate limit membatasi
// kerusakannya; jangan dipakai untuk hadiah.

export const GAMES = {
  furdle: { label: "Furdle", unit: "beruntun", max: 500 },
  multidle: { label: "Dordle/Quordle/Octordle", unit: "menang", max: 5000 },
  spellbee: { label: "SpellBee", unit: "kata", max: 200 },
  sudoku: { label: "Sudoku", unit: "menang", max: 5000 },
  bluepuzzle: { label: "Blue Puzzle", unit: "level", max: 99 },
  game2048: { label: "2048", unit: "poin", max: 4_000_000 },
  blockblast: { label: "Block Blast", unit: "poin", max: 1_000_000 },
  weaver: { label: "Weaver", unit: "menang", max: 5000 },
  waffle: { label: "Waffle", unit: "menang", max: 5000 },
  squares: { label: "Squares", unit: "kata", max: 100 },
  combinations: { label: "Combinations", unit: "poin", max: 200 },
  connect: { label: "Connect Game", unit: "menang", max: 5000 },
  phrazle: { label: "Phrazle", unit: "menang", max: 5000 },
  strands: { label: "Strands", unit: "menang", max: 5000 },
  krillion: { label: "Krillion", unit: "poin", max: 1000 },
  closeword: { label: "CloseWord", unit: "menang", max: 5000 },
  crosswordle: { label: "Crosswordle", unit: "menang", max: 5000 },
} as const;

export type GameId = keyof typeof GAMES;
export const isGame = (g: unknown): g is GameId => typeof g === "string" && g in GAMES;

export type Entry = { name: string; score: number };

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

const mem = new Map<GameId, Map<string, number>>();

/** Simpan skor kalau lebih tinggi dari yang sudah ada (logika GREATEST ada di fungsi SQL). */
export async function submit(game: GameId, name: string, score: number): Promise<void> {
  if (persistent) {
    await sb("rpc/submit_score", {
      method: "POST",
      body: JSON.stringify({ p_game: game, p_name: name, p_score: score }),
    });
    return;
  }
  const g = mem.get(game) ?? mem.set(game, new Map()).get(game)!;
  if ((g.get(name) ?? -1) < score) g.set(name, score);
}

export async function top(game: GameId): Promise<Entry[]> {
  if (persistent) {
    const res = await sb(`leaderboard?game=eq.${game}&select=name,score&order=score.desc,updated_at.asc&limit=${TOP}`);
    return (await res.json()) as Entry[];
  }
  return [...(mem.get(game) ?? [])]
    .map(([name, score]) => ({ name, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP);
}
// Verifier papan peringkat untuk "strands" (mode add: 1 = menang, best = petunjuk dipakai).
//
// Klien mengirim { paths, hints, day? }: jalur sel tiap kata tema yang ditemukan (urut), jumlah
// petunjuk, dan untuk mode Harian tanggal papannya. Papan dibuat ulang server: Bebas dari
// randomPuzzle(rng(ticket.seed)), Harian dari dailyPuzzle(day). Tiap jalur harus sel bertetangga
// tanpa sel ganda dan mengeja kata tema yang belum ditemukan; ronde sah = semua kata tema ketemu.
// Harian: round = `d${day}` (papan hari itu dihitung sekali per pemain), tanggal harus "hari ini"
// di salah satu zona waktu (UTC-12..UTC+14) menurut jam server.
import { CELLS, dailyPuzzle, isAdjacent, randomPuzzle } from "../../strands";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Kata tema tercepat yang masuk akal (cari + seret 4-10 huruf), ms. */
export const MIN_MS_PER_WORD = 1500;
/** Batas atas jumlah kata tema satu papan (spangram + 4-6 kata). */
const MAX_WORDS = 7;

const ymdUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Tanggal yang sedang berlaku di suatu tempat di Bumi saat `now`. */
export function liveDays(now: number): string[] {
  const a = ymdUTC(now - 12 * 3600_000);
  const b = ymdUTC(now + 14 * 3600_000);
  const mid = ymdUTC(now);
  return [...new Set([a, mid, b])];
}

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 40,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { paths?: unknown; hints?: unknown; day?: unknown };
    const { paths, hints, day } = d;
    if (typeof hints !== "number" || !Number.isInteger(hints) || hints < 0 || hints > 99) return null;
    if (day !== undefined && (typeof day !== "string" || !liveDays(ctx.now).includes(day))) return null;
    if (!Array.isArray(paths) || paths.length < 1 || paths.length > MAX_WORDS) return null;
    if (ctx.ageMs < paths.length * MIN_MS_PER_WORD) return null;
    // Bentuk jalur diperiksa dulu (murah) sebelum membuat papan.
    for (const p of paths as unknown[]) {
      if (!Array.isArray(p) || p.length < 4 || p.length > CELLS) return null;
      const seen = new Set<number>();
      for (let i = 0; i < p.length; i++) {
        const c: unknown = p[i];
        if (typeof c !== "number" || !Number.isInteger(c) || c < 0 || c >= CELLS || seen.has(c)) return null;
        if (i > 0 && !isAdjacent(p[i - 1] as number, c)) return null;
        seen.add(c);
      }
    }
    const puzzle = typeof day === "string" ? dailyPuzzle(day) : randomPuzzle(rng(ctx.seed));
    if (paths.length !== puzzle.words.length) return null;
    const found = new Set<string>();
    for (const p of paths as number[][]) {
      const word = p.map((i) => puzzle.grid[i]).join("");
      if (found.has(word) || !puzzle.words.some((w) => w.word === word)) return null;
      found.add(word);
    }
    return { score: 1, best: hints, ...(typeof day === "string" ? { round: `d${day}` } : {}) };
  },
};

// Verifier papan peringkat untuk "strands" (mode add: 1 = menang, best = petunjuk dipakai). TERSEGEL.
//
// Papan dibuat server: Bebas dari seed rahasia tiket, Harian (?o=YYYY-MM-DD) dari seed rahasia per
// tanggal (HMAC runSecret) -- sama untuk semua pemain, tapi TIDAK bisa dihitung dari kode klien
// (dailyPuzzle() publik hanya untuk main offline). Klien menerima view { grid, theme, total }; tiap
// jalur / HINT ("?") dinilai server lewat /api/run/step (strandsStep): kata tema/spangram, kata kamus
// (kemajuan petunjuk), bukan kata, atau sel petunjuk. verify() memutar ulang langkah DARI TOKEN:
// sah = semua kata tema ketemu. Harian: round = `d${day}` (sekali per pemain), tanggal harus "hari
// ini" di salah satu zona waktu (UTC-12..UTC+14) menurut jam server, saat tiket dibuat DAN dikirim.
import { createHmac } from "node:crypto";
import { HINT, randomPuzzle, strandsReplay, strandsStep, type Puzzle } from "../../strands";
import { rng, type Seed } from "../../rng";
import { WORDS } from "../../words";
import { runSecret } from "../ticket";
import type { Verifier } from "../types";

/** Jeda minimum antar-langkah (cari + seret 4-10 huruf), ms jam server. */
export const MIN_MS_PER_WORD = 1500;
/** Plafon langkah satu ronde (kata tema + kata lain + coba-coba + petunjuk); token tetap < 24 KB. */
const MAX_MOVES = 150;

const ymdUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Tanggal yang sedang berlaku di suatu tempat di Bumi saat `now`. */
export function liveDays(now: number): string[] {
  const a = ymdUTC(now - 12 * 3600_000);
  const b = ymdUTC(now + 14 * 3600_000);
  const mid = ymdUTC(now);
  return [...new Set([a, mid, b])];
}

/** Seed papan Harian: rahasia server, sama untuk semua pemain pada tanggal itu. */
export const daySeed = (day: string) => createHmac("sha256", runSecret).update(`strands-daily|${day}`).digest("hex").slice(0, 32);

// Papan dibuat ulang tiap langkah: simpan beberapa terakhir (pembuatan papan = backtracking).
const cache = new Map<string, Puzzle>();
export function puzzleFor(seed: Seed, day: string): Puzzle {
  const k = day ? `d${day}` : `s${seed}`;
  let p = cache.get(k);
  if (!p) {
    p = randomPuzzle(rng(day ? daySeed(day) : seed));
    if (cache.size >= 256) cache.delete(cache.keys().next().value!);
    cache.set(k, p);
  }
  return p;
}

let dict: Record<number, Set<string>> | null = null;
export const inDict = (w: string): boolean => {
  if (w.length < 4 || w.length > 6) return false;
  dict ??= { 4: new Set(WORDS[4]), 5: new Set(WORDS[5]), 6: new Set(WORDS[6]) };
  return dict[w.length]!.has(w);
};

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 40,
  sealed: {
    // "" = Bebas, YYYY-MM-DD = Harian (harus tanggal yang sedang berlaku).
    opt: (raw) => (raw === "" || liveDays(Date.now()).includes(raw) ? raw : null),
    view(seed, opt) {
      const p = puzzleFor(seed, opt);
      return { grid: p.grid.join(""), theme: p.theme, total: p.words.length };
    },
    step(seed, opt, moves, move) {
      const fb = strandsStep(puzzleFor(seed, opt), moves, move, inDict);
      if (!fb) return null;
      return { feedback: fb, ...(fb.k === "theme" && fb.done ? { done: true } : {}) };
    },
    maxMoves: MAX_MOVES,
    minStepMs: MIN_MS_PER_WORD,
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const { opt: day, moves } = data as { opt?: unknown; moves?: unknown };
    if (typeof day !== "string" || !Array.isArray(moves) || moves.length > MAX_MOVES) return null;
    if (day !== "" && !liveDays(ctx.now).includes(day)) return null;
    const st = strandsReplay(puzzleFor(ctx.seed, day), moves, inDict);
    if (!st?.done) return null;
    const hints = moves.filter((m) => m === HINT).length;
    return { score: 1, best: hints, level: day ? "harian" : "bebas", ...(day ? { round: `d${day}` } : {}) };
  },
};

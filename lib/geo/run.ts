// Bantuan papan peringkat terverifikasi untuk game tebak-tebakan geografi (Worldle, Globle,
// Flagle, Townle, Geo Riddle). Klien mengirim daftar tebakan; server membuat ulang jawaban dari
// seed tiket dan menilai sendiri menang/kalah serta jumlah tebakan.
import type { RunTicket } from "../player";
import type { Verifier } from "../runs/types";

/** Tebakan tercepat yang masuk akal untuk manusia (ketik nama + pilih), ms per tebakan. */
export const MIN_MS_PER_GUESS = 1000;

/** Tiket yang ikut disimpan bersama permainan yang sedang berjalan (localStorage); null bila rusak/tidak ada. */
export function savedTicket(raw: string | null, game: string): RunTicket | null {
  try {
    const t = (JSON.parse(raw ?? "") as { ticket?: { token?: unknown; seed?: unknown } } | null)?.ticket;
    if (!t || typeof t.seed !== "number" || !Number.isInteger(t.seed) || t.seed < 0 || t.seed >= 2 ** 32) return null;
    if (t.token !== null && typeof t.token !== "string") return null;
    return { game, token: t.token, seed: t.seed };
  } catch {
    return null;
  }
}

/** Daftar tebakan dari klien: 1..max string berbeda yang lolos `valid`. null bila tidak sah. */
export function readGuesses(raw: unknown, max: number, valid: (s: string) => boolean): string[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > max) return null;
  const seen = new Set<string>();
  for (const g of raw) {
    if (typeof g !== "string" || g.length > 64 || seen.has(g) || !valid(g)) return null;
    seen.add(g);
  }
  return raw as string[];
}

/**
 * Nilai satu ronde tebak: menang = tebakan terakhir adalah jawaban (UI berhenti saat benar).
 * Kalah = `max` tebakan tanpa jawaban. Selain itu ronde belum selesai / mustahil -> null.
 */
export function judgeGuesses(guesses: readonly string[], answer: string, max: number): { won: boolean } | null {
  const at = guesses.indexOf(answer);
  if (at >= 0 && at !== guesses.length - 1) return null;
  if (at >= 0) return { won: true };
  return guesses.length >= max ? { won: false } : null;
}

/**
 * Verifier untuk game "tebak satu jawaban dalam maksimal `max` tebakan".
 * data = { guesses: string[] } (urut kronologis). Skor 1 = menang (mode "add"), best = jumlah tebakan.
 */
export function guessVerifier(opts: { max: number; valid: (s: string) => boolean; answer: (seed: number) => string }): Verifier {
  return {
    mode: "add",
    dailyCap: 60,
    maxBytes: 4096,
    verify(data, ctx) {
      if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
      const guesses = readGuesses((data as { guesses?: unknown }).guesses, opts.max, opts.valid);
      if (!guesses) return null;
      if (ctx.ageMs < guesses.length * MIN_MS_PER_GUESS) return null;
      const r = judgeGuesses(guesses, opts.answer(ctx.seed), opts.max);
      if (!r) return null;
      return r.won ? { score: 1, best: guesses.length } : { score: 0 };
    },
  };
}

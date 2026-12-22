// Bantuan verifier untuk game ronde TERSEGEL "temukan kata di papan" (SpellBee, Squares, Combinations):
// papan dan daftar kata dibuat server dari seed rahasia, klien mengirim satu kata / petunjuk per langkah
// ke /api/run/step, dan verify() memutar ulang langkah DARI TOKEN (bukan dari klien).
import { createHmac } from "node:crypto";
import { rng, subSeed, type Seed } from "../../rng";
import { runSecret } from "../ticket";

/** Daftar kata dari klien: 1..max string pendek, tanpa duplikat, semuanya ada di `valid`. null bila tidak sah. */
export function readWords(data: unknown, max: number, valid: ReadonlySet<string>): string[] | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const raw = (data as { words?: unknown }).words;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > max) return null;
  const seen = new Set<string>();
  for (const x of raw) {
    if (typeof x !== "string" || x.length > 12 || seen.has(x) || !valid.has(x)) return null;
    seen.add(x);
  }
  return raw as string[];
}

/** Kata tercepat yang masuk akal untuk manusia (susun 4-6 huruf + kirim), ms per kata. */
export const MIN_MS_PER_WORD = 1000;

/* Ronde TERSEGEL (lib/wordfind.ts): langkah = kata / petunjuk / akhir, dinilai server dari seed rahasia. */

/** Langkah dari token tersegel (data = { opt, moves }): array, paling banyak `max`. */
export function sealedMoves(data: unknown, max: number): unknown[] | null {
  if (typeof data !== "object" || data === null) return null;
  const moves = (data as { moves?: unknown }).moves;
  return Array.isArray(moves) && moves.length <= max ? moves : null;
}

/** Papan dari seed, disimpan beberapa terakhir (dibuat ulang tiap langkah; membuat papan = memindai kamus). */
export function memoSeed<T>(make: (seed: Seed) => T): (seed: Seed) => T {
  const cache = new Map<Seed, T>();
  return (seed) => {
    let v = cache.get(seed);
    if (v === undefined) {
      v = make(seed);
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(seed, v);
    }
    return v;
  };
}

/** Pilihan kata petunjuk: tetap untuk (seed, nomor langkah), jadi kiriman ulang langkah sama hasilnya. */
export const hintPick = (seed: Seed, n: number) => Math.floor(rng(subSeed(seed, Math.imul(n + 1, 0x9e3779b1)))() * 2 ** 32);

/** Kunci ronde tanpa seed terbuka (round disimpan di database): HMAC pendek dari game + seed. */
export const roundTag = (game: string, seed: Seed) =>
  createHmac("sha256", runSecret).update(`round|${game}|${seed}`).digest("base64url").slice(0, 16);

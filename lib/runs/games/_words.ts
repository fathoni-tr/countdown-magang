// Bantuan verifier untuk game "temukan kata di papan" (SpellBee, Squares, Combinations): klien mengirim
// { words: string[] } = kata yang ditemukan; server membuat ulang papan dari seed tiket dan memeriksa
// setiap kata memang ada di daftar papan itu.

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

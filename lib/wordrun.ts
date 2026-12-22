// Bantuan verifier papan peringkat untuk game tebak kata (Furdle, Multidle, Numberle, CloseWord,
// Crosswordle, Unwordle). Data dari klien TIDAK tepercaya: tiap bentuk diperiksa ketat di sini.

/** Tebakan tercepat yang masuk akal untuk manusia (ketik kata + Enter), ms per tebakan. */
export const MIN_MS_PER_GUESS = 1000;

/** Objek biasa (bukan null / array). */
export const isObj = (d: unknown): d is Record<string, unknown> =>
  typeof d === "object" && d !== null && !Array.isArray(d);

/** Daftar string pendek min..max item yang semuanya lolos `valid`. null bila tidak sah. */
export function strings(raw: unknown, min: number, max: number, valid: (s: string) => boolean): string[] | null {
  if (!Array.isArray(raw) || raw.length < min || raw.length > max) return null;
  for (const s of raw) if (typeof s !== "string" || s.length > 16 || !valid(s)) return null;
  return raw as string[];
}

/** Menang di tebakan terakhir: UI berhenti saat jawaban tertebak, jadi jawaban tidak boleh muncul lebih awal. */
export const wonAtEnd = (guesses: readonly string[], answer: string): boolean =>
  guesses.indexOf(answer) === guesses.length - 1;

/** Data ronde tersegel dari token (app/api/run): { opt, moves }. null bila bentuknya lain. */
export function sealedData(d: unknown): { opt: string; moves: unknown[] } | null {
  if (!isObj(d) || typeof d.opt !== "string" || !Array.isArray(d.moves)) return null;
  return { opt: d.opt, moves: d.moves };
}

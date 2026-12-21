// Verifier papan peringkat untuk "cryptarithm" (mode add: 1 per teka-teki terpecahkan).
//
// Klien mengirim { puzzle, assign }: indeks soal dan pemetaan huruf -> angka yang lolos "Periksa".
// Server memeriksa ulang dengan checkAssignment() yang sama (lengkap, tidak kembar, tanpa 0 di depan,
// penjumlahan benar). Soalnya tetap (bank kecil, jawabannya bisa dihitung siapa pun), jadi
// round = `p${puzzle}`: tiap soal hanya dihitung SEKALI per pemain -- skor = jumlah soal berbeda yang
// pernah dipecahkan, bukan berapa kali soal hafalan diulang.
import { PUZZLES, checkAssignment, lettersOf, type Assignment } from "../../cryptarithm";
import type { Verifier } from "../types";

/** Waktu tercepat yang masuk akal per huruf (pilih huruf + angka), ms. */
export const MIN_MS_PER_LETTER = 400;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 30,
  maxBytes: 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { puzzle?: unknown; assign?: unknown };
    const pi = d.puzzle;
    if (typeof pi !== "number" || !Number.isInteger(pi) || pi < 0 || pi >= PUZZLES.length) return null;
    const raw = d.assign;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    const p = PUZZLES[pi]!;
    const letters = lettersOf(p);
    if (Object.keys(raw).length !== letters.length) return null;
    if (ctx.ageMs < letters.length * MIN_MS_PER_LETTER) return null;
    const a: Assignment = {};
    for (const l of letters) {
      const v: unknown = Object.hasOwn(raw, l) ? (raw as Record<string, unknown>)[l] : undefined;
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 9) return null;
      a[l] = v;
    }
    return checkAssignment(p, a) === "ok" ? { score: 1, round: `p${pi}` } : null;
  },
};

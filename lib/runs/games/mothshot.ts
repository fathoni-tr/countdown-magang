// Verifier papan peringkat untuk "mothshot" (mode max: poin satu ronde, 0..ROUND*MAX_POINTS).
//
// Klien mengirim { facts, guesses }: ROUND indeks soal berbeda dan tebakan angkanya (number JSON,
// tepat seperti yang dinilai di klien). Server menghitung poin sendiri dengan judge() yang sama;
// judge/altitude hanya memakai operasi dasar (lihat ln di lib/mothshot.ts) jadi hasilnya identik
// di browser mana pun dan di Node.
//
// Soal dipilih klien (pickRound mengutamakan yang belum pernah keluar, catatannya di localStorage).
// Semua jawaban toh ada di bundel klien, jadi memilih soal tidak memberi keuntungan tambahan.
import { FACTS, ROUND, judge } from "../../mothshot";
import type { Verifier } from "../types";

/** Tebakan tercepat yang masuk akal (baca soal + ketik angka), ms. */
export const MIN_MS_PER_GUESS = 1000;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 60,
  maxBytes: 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { facts?: unknown; guesses?: unknown };
    const { facts, guesses } = d;
    if (!Array.isArray(facts) || !Array.isArray(guesses) || facts.length !== ROUND || guesses.length !== ROUND) return null;
    if (ctx.ageMs < ROUND * MIN_MS_PER_GUESS) return null;
    if (new Set(facts).size !== ROUND) return null;
    let score = 0;
    for (let i = 0; i < ROUND; i++) {
      const f: unknown = facts[i];
      const g: unknown = guesses[i];
      if (typeof f !== "number" || !Number.isInteger(f) || f < 0 || f >= FACTS.length) return null;
      if (typeof g !== "number" || !Number.isFinite(g) || g <= 0) return null;
      score += judge(g, FACTS[f]!.a).points;
    }
    return { score };
  },
};

// Verifier papan peringkat untuk "ishihara". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien membuat tes dengan makeTest(ticket.seed) dan saat selesai mengirim { answers } (12 jawaban:
// "1".."9" atau NONE). Server membuat ulang pelat dari seed dan menghitung sendiri jawaban benar.
// Mode "add": papan menjumlahkan jawaban benar per tes (sama dengan "total benar" di perangkat).
import { NONE, TEST_KINDS, assess, makeTest } from "../../ishihara";
import type { Verifier } from "../types";

/** Melihat satu pelat lalu menjawab, paling cepat yang masuk akal (ms). */
const MIN_MS_PER_PLATE = 300;
const VALID = new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9", NONE]);

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 30,
  maxBytes: 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const answers = (data as { answers?: unknown }).answers;
    if (!Array.isArray(answers) || answers.length !== TEST_KINDS.length) return null;
    if (!answers.every((a) => typeof a === "string" && VALID.has(a))) return null;
    if (ctx.ageMs < answers.length * MIN_MS_PER_PLATE) return null;
    return { score: assess(makeTest(ctx.seed), answers as string[]).correct };
  },
};

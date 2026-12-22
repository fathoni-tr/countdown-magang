// Verifier papan peringkat untuk "ishihara". Kontrak: lib/runs/types.ts.
//
// Ronde TERSEGEL: seed tes (= jawaban) tidak pernah dikirim ke klien. Tiket membawa titik pelat pertama
// (view), tiap jawaban dikirim sebagai satu langkah dan dibalas titik pelat berikutnya; setelah jawaban
// ke-12 server mengirim jenis + angka semua pelat untuk layar hasil (lib/ishihara.ts sealedAnswer).
// Satu tes penuh terlalu besar untuk view (12 x ~10 KB), jadi pelat dikirim satu per langkah.
// Mode "add": papan menjumlahkan jawaban benar per tes (sama dengan "total benar" di perangkat).
import { NONE, TEST_KINDS, assess, makeTest, plateCode, sealedAnswer } from "../../ishihara";
import type { Verifier } from "../types";

/** Melihat satu pelat lalu menjawab, jeda minimum menurut jam server (ms). */
export const MIN_STEP_MS = 800;
const VALID = new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9", NONE]);

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 30,
  sealed: {
    maxMoves: TEST_KINDS.length,
    minStepMs: MIN_STEP_MS,
    view: (seed) => ({ p: plateCode(seed, 0), n: TEST_KINDS.length }),
    step: (seed, _opt, moves, move) => sealedAnswer(seed, moves, move),
  },
  // data = { opt, moves } dari token tersegel (app/api/run), bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const answers = (data as { moves?: unknown }).moves;
    if (!Array.isArray(answers) || answers.length !== TEST_KINDS.length) return null;
    if (!answers.every((a) => typeof a === "string" && VALID.has(a))) return null;
    if (ctx.ageMs < answers.length * MIN_STEP_MS) return null;
    return { score: assess(makeTest(ctx.seed), answers as string[]).correct };
  },
};

// Verifier papan peringkat untuk "mothshot" (mode max: poin satu ronde, 0..ROUND*MAX_POINTS). TERSEGEL.
//
// Lima soal dipilih server dari bank khusus server (lib/runs/bank.ts) dan disegel di token; klien hanya
// menerima pertanyaannya. Tiap tebakan dinilai server, jawabannya baru dikirim setelah tebakan dikunci.
// Aturan di lib/mothshot.ts (MOTHSHOT).
import { MOTHSHOT, pickRound } from "../../mothshot";
import { rng } from "../../rng";
import { bank } from "../bank";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  ...MOTHSHOT,
  sealed: { ...MOTHSHOT.sealed!, draw: async (seed) => pickRound(await bank("mothshot"), rng(seed)) },
};

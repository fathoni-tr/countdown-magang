// Verifier papan peringkat untuk "worldle": ronde TERSEGEL (lib/runs/guess.ts). Jawaban dari seed rahasia,
// siluet dikirim sebagai view, tiap tebakan dinilai server (/api/run/step). Aturan di lib/worldle.ts.
import { WORLDLE } from "../../worldle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = WORLDLE;

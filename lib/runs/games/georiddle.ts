// Verifier papan peringkat untuk "georiddle": ronde TERSEGEL. Soal dari seed rahasia dikirim sebagai view,
// tiap isian [sel, negara] dinilai server; skor dari langkah di token (menang = skor 1, best = jumlah salah).
// Aturan di lib/georiddle.ts (GEORIDDLE).
import { GEORIDDLE } from "../../georiddle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = GEORIDDLE;

// Verifier papan peringkat untuk "sizematch" (Skala Asli): ronde TERSEGEL. 12 pasangan dari seed rahasia; tiap
// tebakan ukuran dikunci server (tidak bisa diulang setelah jawaban terlihat). Skor = total poin dari tebakan
// di token (mode "max"). Aturan di lib/sizematch.ts (SIZEMATCH).
import { SIZEMATCH } from "../../sizematch";
import type { Verifier } from "../types";

export const verifier: Verifier | null = SIZEMATCH;

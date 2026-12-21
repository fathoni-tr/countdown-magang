// Verifier papan peringkat untuk "globle". Klien mengirim { guesses: kode negara[] } (tanpa batas tebakan,
// jadi batasnya = jumlah negara); jawaban dibuat ulang dari seed tiket (globleAnswer). Menyerah = tidak dikirim.
import { COUNTRIES, byCode } from "../../geo/countries";
import { guessVerifier } from "../../geo/run";
import { globleAnswer } from "../../globle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = guessVerifier({ max: COUNTRIES.length, valid: (c) => byCode.has(c), answer: globleAnswer });

// Verifier papan peringkat untuk "townle". Klien mengirim { guesses: nama kota[] }; kota misteri dibuat
// ulang dari seed tiket (townleAnswer), menang/kalah dan jumlah tebakan dinilai server.
import { cityByName } from "../../geo/cities";
import { guessVerifier } from "../../geo/run";
import { MAX_GUESSES, townleAnswer } from "../../townle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = guessVerifier({ max: MAX_GUESSES, valid: (n) => cityByName.has(n), answer: townleAnswer });

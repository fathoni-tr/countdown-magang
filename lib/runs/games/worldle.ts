// Verifier papan peringkat untuk "worldle". Klien mengirim { guesses: kode negara[] }; jawaban dibuat
// ulang dari seed tiket (worldleAnswer), menang/kalah dan jumlah tebakan dinilai server (lib/geo/run.ts).
import { byCode } from "../../geo/countries";
import { guessVerifier } from "../../geo/run";
import { MAX_GUESSES, worldleAnswer } from "../../worldle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = guessVerifier({ max: MAX_GUESSES, valid: (c) => byCode.has(c), answer: worldleAnswer });

// Verifier papan peringkat untuk "flagle". Klien mengirim { guesses: kode negara[] }; negara misteri
// dibuat ulang dari seed tiket (flagleFromSeed), menang/kalah dan jumlah tebakan dinilai server.
import { MAX_GUESSES, flagleFromSeed } from "../../flagle";
import { byCode } from "../../geo/countries";
import { guessVerifier } from "../../geo/run";
import type { Verifier } from "../types";

export const verifier: Verifier | null = guessVerifier({
  max: MAX_GUESSES,
  valid: (c) => byCode.has(c),
  answer: (seed) => flagleFromSeed(seed).code,
});

// Verifier papan peringkat untuk "numberle".
//
// Ronde TERSEGEL (lib/runs/guess.ts): persamaan = makeTarget(rng(seed rahasia)), tiap tebakan (persamaan
// sah, boleh diulang) dinilai server lewat /api/run/step. Di akhir, data = { opt, moves } dari token.
// Skor 1 per menang (mode "add"), best = jumlah tebakan.
import type { Mark } from "../../games";
import { ROWS, checkEquation, makeTarget, scoreGuess } from "../../numberle";
import { rng } from "../../rng";
import { sealedGuessVerifier } from "../guess";
import type { Verifier } from "../types";

export const verifier: Verifier = sealedGuessVerifier<string, string, Mark[]>({
  answer: (seed) => makeTarget(rng(seed)),
  valid: (m): m is string => typeof m === "string" && checkEquation(m) === "ok",
  feedback: (a, g) => scoreGuess(g, a),
  solved: (a, g) => a === g,
  max: () => ROWS,
  maxMoves: ROWS,
  minStepMs: 1000,
  dailyCap: 60,
});

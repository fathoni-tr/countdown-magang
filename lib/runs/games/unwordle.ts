// Verifier papan peringkat untuk "unwordle".
//
// Klien: teka-teki = makePuzzle(rng(ticket.seed)), tiket diminta saat ronde dimulai. Saat semua baris
// terisi mengirim { fills, hints }. Server: buat ulang teka-teki, periksa tiap isian cocok dengan pola
// barisnya (checkGuess) dan berbeda satu sama lain. Skor 1 per menang (mode "add").
// best = waktu HASIL HITUNGAN SERVER: detik sejak tiket dibuat + penalti petunjuk. Jeda di klien tidak
// mengurangi waktu papan (jam klien tidak bisa dibuktikan).
import { HINT_PENALTY, LEN, MAX_HINTS, PATTERN_ROWS, checkGuess, makePuzzle } from "../../unwordle";
import { rng } from "../../rng";
import { MIN_MS_PER_GUESS, isObj, strings } from "../../wordrun";
import type { Verifier } from "../types";

/** Plafon `best` di GAMES (detik). */
const MAX_SECONDS = 86_400;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 1024,
  verify(data, ctx) {
    if (!isObj(data)) return null;
    const hints = data.hints;
    if (typeof hints !== "number" || !Number.isInteger(hints) || hints < 0 || hints > MAX_HINTS) return null;
    const fills = strings(data.fills, PATTERN_ROWS, PATTERN_ROWS, (w) => w.length === LEN);
    if (!fills || ctx.ageMs < fills.length * MIN_MS_PER_GUESS) return null;
    const pz = makePuzzle(rng(ctx.seed));
    const ok = fills.every((w, i) => checkGuess(w, pz.answer, pz.patterns[i], fills.filter((_, j) => j !== i)) === "ok");
    if (!ok) return null;
    return { score: 1, best: Math.min(MAX_SECONDS, Math.floor(ctx.ageMs / 1000) + hints * HINT_PENALTY) };
  },
};

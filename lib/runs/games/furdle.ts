// Verifier papan peringkat untuk "furdle". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: jawaban = pickAnswer(len, rng(ticket.seed)); saat menang mengirim { len, guesses }.
// Server: buat ulang jawaban dari seed, periksa tiap tebakan ada di kamus dan jawaban baru tertebak di
// tebakan terakhir. Skor 1 per menang (mode "add"), best = jumlah tebakan. Beruntun lama hanya hidup di
// localStorage (tidak bisa dibuktikan: kekalahan cukup tidak dikirim), jadi papan menghitung menang.
import { ROWS } from "../../games";
import { isLen, isWord, pickAnswer } from "../../furdle";
import { rng } from "../../rng";
import { MIN_MS_PER_GUESS, isObj, strings, wonAtEnd } from "../../wordrun";
import type { Verifier } from "../types";

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 2048,
  verify(data, ctx) {
    if (!isObj(data) || !isLen(data.len)) return null;
    const len = data.len;
    const guesses = strings(data.guesses, 1, ROWS, (w) => w.length === len && isWord(len, w));
    if (!guesses || ctx.ageMs < guesses.length * MIN_MS_PER_GUESS) return null;
    if (!wonAtEnd(guesses, pickAnswer(len, rng(ctx.seed)))) return null;
    return { score: 1, best: guesses.length };
  },
};

// Verifier papan peringkat untuk "combinations". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: ubin dibuat dengan makeRound(rng(ticket.seed)); saat waktu habis klien mengirim { words } (kata yang
// ditemukan). Server membuat ulang ronde, memeriksa tiap kata ada di daftar ronde, lalu menjumlahkan poin
// sendiri (scoreWord). Batas 90 detik tidak bisa dipastikan (ubin sudah tampil sebelum "Mulai").
import { makeRound, scoreWord } from "../../combinations";
import { rng } from "../../rng";
import type { Verifier } from "../types";
import { MIN_MS_PER_WORD, readWords } from "./_words";

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 100,
  maxBytes: 4096,
  verify(data, ctx) {
    const round = makeRound(rng(ctx.seed));
    const words = readWords(data, round.words.length, new Set(round.words));
    if (!words || ctx.ageMs + 1000 < words.length * MIN_MS_PER_WORD) return null;
    return { score: words.reduce((s, w) => s + scoreWord(w), 0) };
  },
};

// Verifier papan peringkat untuk "squares". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: grid dibuat dengan makeBoard(rng(ticket.seed)); kata yang ditemukan dikirim { words } saat ganti
// grid / semua kata ketemu / tab ditinggal. Server membuat ulang grid (memutar grid tidak mengubah daftar
// kata) dan menghitung kata yang sah. Satu grid boleh dikirim lagi selama jumlah katanya bertambah.
import { rng } from "../../rng";
import { makeBoard } from "../../squares";
import type { Verifier } from "../types";
import { MIN_MS_PER_WORD, readWords } from "./_words";

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  maxBytes: 4096,
  verify(data, ctx) {
    const board = makeBoard(rng(ctx.seed));
    const words = readWords(data, board.words.length, new Set(board.words));
    if (!words || ctx.ageMs + 1000 < words.length * MIN_MS_PER_WORD) return null;
    return { score: words.length, round: `${ctx.seed}:${words.length}` };
  },
};

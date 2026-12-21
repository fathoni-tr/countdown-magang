// Verifier papan peringkat untuk "sudoku". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: minta tiket saat soal baru, membuat soal dengan seededPuzzle(tingkat, ticket.seed), lalu saat
// selesai mengirim { level, board } (81 angka papan akhir). Server membuat ulang soal yang sama; soal
// bersolusi tunggal, jadi papan sah = sama persis dengan kuncinya. Waktu = jam server sejak tiket
// dibuat (soal muncul begitu tiket tiba), bukan angka dari klien.
import { LEVELS, MAX_HINTS, seededPuzzle, type Difficulty } from "../../sudoku";
import type { Verifier } from "../types";

/** Waktu tercepat yang masuk akal untuk mengisi satu sel kosong (baca + pilih sel + ketik). */
const MIN_MS_PER_CELL = 400;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { level?: unknown; board?: unknown };
    if (typeof d.level !== "string" || !(LEVELS as string[]).includes(d.level)) return null;
    const level = d.level as Difficulty;
    const board = d.board;
    if (!Array.isArray(board) || board.length !== 81) return null;
    const { puzzle, solution } = seededPuzzle(level, ctx.seed);
    for (let i = 0; i < 81; i++) if (board[i] !== solution[i]) return null;
    // Bantuan boleh mengisi MAX_HINTS sel; sisanya harus diisi sendiri.
    const holes = puzzle.filter((v) => v === 0).length;
    if (ctx.ageMs < (holes - MAX_HINTS) * MIN_MS_PER_CELL) return null;
    if (level !== "sulit") return { score: 1, level };
    return { score: 1, level, best: Math.max(1, Math.round(ctx.ageMs / 1000)) };
  },
};

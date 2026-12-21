// Verifier papan peringkat untuk "connect" (mode add: 1 = menang, best = jumlah salah).
//
// Klien mengirim { puzzle, moves }: indeks soal dan tiap kiriman 4 kata, berurutan. Server memutar
// ulang dengan judge() yang sama dengan klien: menang = keempat grup ketemu sebelum salah ke-4,
// kalah = salah 4 kali. Semua langkah setelah ronde selesai / kata asing / kata grup yang sudah
// terpecahkan = ditolak.
//
// Soal dipilih klien (urutan "belum pernah keluar" ada di localStorage) dan memang tidak bisa dibuat
// rahasia: semua soal & jawabannya ada di bundel klien. Karena itu round = `p${puzzle}`: tiap soal
// hanya dihitung SEKALI per pemain (percobaan pertama, termasuk kalah -- setelah kalah jawabannya
// ditampilkan). Mengulang soal yang sudah dihafal tidak menambah skor.
import { MAX_MISTAKES, PUZZLES, allWords, judge, type Color } from "../../connect";
import type { Verifier } from "../types";

/** Kiriman 4 kata tercepat yang masuk akal (pilih 4 ubin + Kirim), ms. */
export const MIN_MS_PER_MOVE = 1000;
/** 4 grup + paling banyak MAX_MISTAKES - 1 salah (menang), atau MAX_MISTAKES salah + 3 grup (kalah). */
const MAX_MOVES = 4 + MAX_MISTAKES - 1;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 40,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { puzzle?: unknown; moves?: unknown };
    const pi = d.puzzle;
    if (typeof pi !== "number" || !Number.isInteger(pi) || pi < 0 || pi >= PUZZLES.length) return null;
    const moves = d.moves;
    if (!Array.isArray(moves) || moves.length < 1 || moves.length > MAX_MOVES) return null;
    if (ctx.ageMs < moves.length * MIN_MS_PER_MOVE) return null;
    const p = PUZZLES[pi]!;
    const words = allWords(p);
    const solved: Color[] = [];
    let mistakes = 0;
    for (const m of moves as unknown[]) {
      if (solved.length === 4 || mistakes >= MAX_MISTAKES) return null; // langkah setelah ronde selesai
      if (!Array.isArray(m) || m.length !== 4) return null;
      if (!m.every((w) => typeof w === "string" && words.includes(w)) || new Set(m).size !== 4) return null;
      const picked = m as string[];
      // Ubin grup yang sudah terpecahkan sudah hilang dari papan.
      if (p.some((g) => solved.includes(g.color) && g.words.some((w) => picked.includes(w)))) return null;
      const v = judge(p, picked, solved);
      if (v.kind === "correct") solved.push(v.group.color);
      else mistakes++;
    }
    const won = solved.length === 4;
    if (!won && mistakes < MAX_MISTAKES) return null; // ronde belum selesai
    return won ? { score: 1, best: mistakes, round: `p${pi}` } : { score: 0, round: `p${pi}` };
  },
};

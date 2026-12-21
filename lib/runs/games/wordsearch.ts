// Verifier papan peringkat untuk "wordsearch" (mode add: 1 = menang; bertingkat mudah/normal/sulit).
//
// Klien membuat papan dengan makeBoard(level, rng(ticket.seed)) SETELAH tiket datang (jam mulai di
// situ) dan di akhir mengirim { level, finds, hints, secs }: ujung-ujung tiap garis yang menemukan
// kata (urut), jumlah petunjuk, dan waktu tampilan klien. Server membuat ulang papan, memeriksa tiap
// garis lurus mengeja kata yang belum ketemu (matchWord yang sama), dan semua kata ketemu.
// best (hanya Sulit) = detik + penalti petunjuk. Detik diambil dari jam SERVER (ctx.ageMs = sejak
// tiket dibuat); angka klien hanya dipakai bila <= jam server dan paling banyak 3 detik lebih
// cepat (selisih jaringan saat mengambil tiket/mengirim), selain itu dipakai jam server.
import { HINT_PENALTY, LEVELS, SIZE, lineCells, makeBoard, matchWord, type Difficulty } from "../../wordsearch";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Kata tercepat yang masuk akal (cari + seret), ms. Sulit (10 kata) >= 15 detik. */
export const MIN_MS_PER_WORD = 1500;
/** Kelonggaran jam klien terhadap jam server, detik. */
const CLOCK_SLACK = 3;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { level?: unknown; finds?: unknown; hints?: unknown; secs?: unknown };
    const { level, finds, hints, secs } = d;
    if (typeof level !== "string" || !Object.hasOwn(LEVELS, level)) return null;
    const lv = LEVELS[level as Difficulty];
    if (typeof hints !== "number" || !Number.isInteger(hints) || hints < 0 || hints > 999) return null;
    if (!Array.isArray(finds) || finds.length !== lv.count) return null;
    if (ctx.ageMs < lv.count * MIN_MS_PER_WORD) return null;
    const lines: number[][] = [];
    for (const f of finds as unknown[]) {
      if (!Array.isArray(f) || f.length !== 2) return null;
      const [a, b] = f as unknown[];
      const cell = (c: unknown): c is number => typeof c === "number" && Number.isInteger(c) && c >= 0 && c < SIZE * SIZE;
      if (!cell(a) || !cell(b) || a === b) return null;
      const line = lineCells(a, b);
      if (!line) return null;
      lines.push(line);
    }
    const board = makeBoard(level as Difficulty, rng(ctx.seed));
    const found: string[] = [];
    for (const line of lines) {
      const w = matchWord(board, line, found);
      if (!w) return null;
      found.push(w);
    }
    if (level !== "sulit") return { score: 1, level };
    const server = Math.max(1, Math.round(ctx.ageMs / 1000));
    const ok = typeof secs === "number" && Number.isInteger(secs) && secs <= server && secs >= server - CLOCK_SLACK;
    const t = ok ? Math.max(1, secs) : server;
    return { score: 1, best: Math.min(86_400, t + hints * HINT_PENALTY), level };
  },
};

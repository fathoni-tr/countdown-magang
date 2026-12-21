// Verifier papan peringkat untuk "game2048". Kontrak: lib/runs/types.ts.
//
// Klien: ubin awal dan ubin baru tiap langkah diambil dari rng(seed tiket); tiap langkah yang
// menggeser papan direkam sebagai satu huruf (u/d/l/r). Klien mengirim { moves } saat papan buntu,
// saat ronde diulang, dan saat halaman/game ditutup -- ronde yang belum selesai pun sah (mode max:
// skor sejauh itu). Kiriman ulang tiket yang sama dengan rekaman lebih panjang dihitung lagi
// (round = tiket + panjang), jadi kiriman saat menutup tab tidak menghalangi kiriman berikutnya.
// Server: tolak kalau langkah lebih banyak dari yang mungkin sejak tiket dibuat, lalu putar ulang
// (lib/game2048.ts) -> skor = jumlah gabungan hasil pemutaran ulang.
import { replay } from "../../game2048";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Rekaman terpanjang (huruf). Ubin 65536 butuh ~30 ribu langkah. */
export const MAX_MOVES = 120_000;
/** Rata-rata tercepat yang masuk akal untuk manusia (ms per langkah). */
const MIN_MS_PER_MOVE = 60;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 150,
  maxBytes: MAX_MOVES + 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const moves = (data as { moves?: unknown }).moves;
    if (typeof moves !== "string" || moves.length < 1 || moves.length > MAX_MOVES || !/^[udlr]+$/.test(moves)) return null;
    if (ctx.ageMs + 1000 < moves.length * MIN_MS_PER_MOVE) return null;
    const score = replay(moves, rng(ctx.seed));
    return score === null ? null : { score, round: `${ctx.seed}.${ctx.issuedAt}.${moves.length}` };
  },
};

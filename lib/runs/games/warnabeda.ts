// Verifier papan peringkat untuk "warnabeda". Kontrak: lib/runs/types.ts.
//
// Klien: satu tiket per sesi; papan level L = makeKotak(boardSeed(seed, L), L). Saat salah pilih
// (sesi selesai) klien mengirim { picks } -- kotak yang dipilih di level 1, 2, ... berurutan.
// Server membuat ulang tiap papan: semua pilihan kecuali terakhir harus kotak yang beda, yang
// terakhir harus salah. Skor = level tempat sesi berakhir = jumlah pilihan (sama dengan "Terbaik"
// di layar). Tiap level ada jeda 380 ms sebelum papan berikutnya, jadi sesi tidak bisa lebih cepat.
import { boardSeed, CELLS, makeKotak } from "../../kotakwarna";
import type { Verifier } from "../types";

const MAX_PICKS = 200;
/** Jeda antar-level di klien (380 ms) + waktu melihat dan mengetuk. */
const MIN_MS_PER_LEVEL = 450;

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 200,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const picks = (data as { picks?: unknown }).picks;
    if (!Array.isArray(picks) || picks.length < 1 || picks.length > MAX_PICKS) return null;
    if (!picks.every((p) => typeof p === "number" && Number.isInteger(p) && p >= 0 && p < CELLS)) return null;
    if (ctx.ageMs + 1000 < (picks.length - 1) * MIN_MS_PER_LEVEL) return null;
    for (let i = 0; i < picks.length; i++) {
      const level = i + 1;
      const right = makeKotak(boardSeed(ctx.seed, level), level).odd === picks[i];
      if (right !== (i < picks.length - 1)) return null;
    }
    return { score: picks.length };
  },
};

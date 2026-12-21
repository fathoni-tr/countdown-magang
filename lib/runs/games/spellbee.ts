// Verifier papan peringkat untuk "spellbee". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: sarang dibuat dengan makeHive(rng(ticket.seed)); kata yang ditemukan dikirim { words } saat ganti
// sarang / semua kata ketemu / tab ditinggal. Server membuat ulang sarang dan menghitung kata yang sah.
// Satu sarang boleh dikirim berkali-kali selama jumlah katanya bertambah (round = seed:jumlah).
import { rng } from "../../rng";
import { makeHive } from "../../spellbee";
import type { Verifier } from "../types";
import { MIN_MS_PER_WORD, readWords } from "./_words";

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 300,
  maxBytes: 4096,
  verify(data, ctx) {
    const hive = makeHive(rng(ctx.seed));
    const words = readWords(data, hive.words.length, new Set(hive.words));
    if (!words || ctx.ageMs + 1000 < words.length * MIN_MS_PER_WORD) return null;
    return { score: words.length, round: `${ctx.seed}:${words.length}` };
  },
};

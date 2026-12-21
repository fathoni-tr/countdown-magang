// Verifier papan peringkat untuk "closeword".
//
// Klien: rahasia = undian ke-`draws` dari rng(ticket.seed) (undi ulang kata yang baru keluar, maks
// MAX_DRAWS); saat menang mengirim { draws, moves } dengan moves = kata tebakan atau "?" (petunjuk).
// Server: buat ulang rahasia, putar ulang tebakan & petunjuk dengan logika yang sama (lib/closeword.ts).
// Skor 1 per menang (mode "add"), best = jumlah tebakan termasuk petunjuk (sama dengan tampilan).
import { HINT, MAX_DRAWS, loadData, nthSecret, replay, type Data } from "../../closeword";
import { rng } from "../../rng";
import { MIN_MS_PER_GUESS, isObj, strings } from "../../wordrun";
import type { Verifier } from "../types";

/** Plafon tebakan per ronde (= plafon `best` di GAMES). */
const MAX_MOVES = 999;

// Data (~700 KB sumber) dimuat sekali per proses, baru saat kiriman pertama.
let data: Promise<Data> | null = null;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 60,
  maxBytes: 24 * 1024,
  async verify(raw, ctx) {
    if (!isObj(raw)) return null;
    const draws = raw.draws;
    if (typeof draws !== "number" || !Number.isInteger(draws) || draws < 1 || draws > MAX_DRAWS) return null;
    const moves = strings(raw.moves, 1, MAX_MOVES, (m) => m === HINT || /^[a-z]{1,16}$/.test(m));
    if (!moves) return null;
    const typed = moves.filter((m) => m !== HINT).length;
    if (ctx.ageMs < typed * MIN_MS_PER_GUESS) return null;
    const d = await (data ??= loadData().catch((e) => {
      data = null; // gagal muat: coba lagi di kiriman berikutnya
      throw e;
    }));
    const tries = replay(d, nthSecret(d, rng(ctx.seed), draws), moves);
    return tries === null ? null : { score: 1, best: tries };
  },
};

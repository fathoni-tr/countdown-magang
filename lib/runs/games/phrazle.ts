// Verifier papan peringkat untuk "phrazle" (mode add: 1 = menang, best = baris salah).
//
// Klien memilih frasa dengan pickPhrase(rng(ticket.seed)) dan mengirim { rows }: semua baris tebakan
// (huruf A-Z tanpa spasi), berurutan. Server membuat ulang frasa dari seed dan menilai sendiri:
// menang = baris terakhir adalah jawaban (UI berhenti saat benar), kalah = ROWS baris tanpa jawaban.
import { PHRASES, ROWS, lettersOnly, pickPhrase } from "../../phrazle";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Baris tercepat yang masuk akal (mengetik seluruh frasa + ENTER), ms. */
export const MIN_MS_PER_ROW = 1000;

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 40,
  maxBytes: 2048,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const rows = (data as { rows?: unknown }).rows;
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > ROWS) return null;
    if (ctx.ageMs < rows.length * MIN_MS_PER_ROW) return null;
    const answer = lettersOnly(PHRASES[pickPhrase(rng(ctx.seed))]!.text);
    for (const r of rows as unknown[]) {
      if (typeof r !== "string" || r.length !== answer.length || !/^[A-Z]+$/.test(r)) return null;
    }
    const at = rows.indexOf(answer);
    if (at >= 0 && at !== rows.length - 1) return null; // baris setelah frasa terpecahkan
    if (at < 0) return rows.length === ROWS ? { score: 0 } : null;
    return { score: 1, best: rows.length - 1 };
  },
};

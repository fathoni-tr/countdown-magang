// Verifier papan peringkat untuk "krillion". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: ronde harian = dailyRound(day) (sama untuk semua pemain), ronde latihan = pickRound(rng(ticket.seed)).
// Tiap jawaban tetap dicatat lewat /api/krillion seperti biasa (umpan balik langsung; kata yang belum ada
// ditolak di sana, dan di sini pun tidak pernah berpoin). Di akhir ronde klien
// mengirim { daily, day, answers } (7 jawaban baku, "" = dilewati). Server membuat ulang daftar soal lalu
// MENILAI ULANG tiap jawaban dari hitungan di store (standing: count/total saat ini, hanya jawaban resmi
// berpoin), jadi angka poin dari klien tidak pernah dipakai. Ronde harian dihitung sekali per pemain per hari.
import { canonical, dailyRound, dayIndex, normalize, pickRound, points, ROUND_PROMPTS, validKey } from "../../krillion";
import { standing } from "../../krillion-store";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Tiap soal: tenggelam minimal 1,5 detik sebelum bisa lanjut. Jawaban yang diketik: +1 detik. */
const MIN_MS_PER_PROMPT = 1500;
const MIN_MS_PER_ANSWER = 1000;

export const verifier: Verifier | null = {
  mode: "sum",
  dailyCap: 50,
  maxBytes: 4096,
  // Ronde harian boleh dilanjutkan setelah browser ditutup (lib/krillion-daily.ts), jadi tiketnya berlaku sehari.
  ttlMs: 24 * 60 * 60 * 1000,
  async verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { daily?: unknown; day?: unknown; answers?: unknown };
    if (typeof d.daily !== "boolean" || !Array.isArray(d.answers) || d.answers.length !== ROUND_PROMPTS) return null;
    let prompts;
    if (d.daily) {
      // Hari menurut jam klien saat ronde dibuat; jam klien boleh meleset sekitar tengah malam.
      if (!Number.isInteger(d.day) || Math.abs((d.day as number) - dayIndex(ctx.issuedAt)) > 1) return null;
      prompts = dailyRound(d.day as number);
    } else {
      if (d.day !== undefined) return null;
      prompts = pickRound(rng(ctx.seed));
    }
    const keys: string[] = [];
    for (let i = 0; i < ROUND_PROMPTS; i++) {
      const a: unknown = d.answers[i];
      if (typeof a !== "string" || a.length > 60) return null;
      if (a === "") {
        keys.push("");
        continue;
      }
      const key = canonical(prompts[i].id, normalize(a));
      if (!validKey(key)) return null;
      keys.push(key);
    }
    const typed = keys.filter(Boolean).length;
    if (ctx.ageMs + 1000 < ROUND_PROMPTS * MIN_MS_PER_PROMPT + typed * MIN_MS_PER_ANSWER) return null;
    const pts = await Promise.all(
      keys.map(async (k, i) => {
        if (!k) return 0;
        const s = await standing(prompts[i].id, k);
        return s.approved ? points(s.count, s.total) : 0;
      }),
    );
    const score = pts.reduce((a, b) => a + b, 0);
    return d.daily ? { score, level: "harian", round: `d${d.day as number}` } : { score, level: "latihan" };
  },
};

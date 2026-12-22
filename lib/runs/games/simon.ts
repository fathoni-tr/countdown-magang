// Verifier papan peringkat untuk "simon". Kontrak: lib/runs/types.ts.
//
// Klien: urutan pad dibuat dari rng(ticket.seed) (extend: satu angka acak per level, isi lama tetap).
// Tiap percobaan pemain direkam: data = { levels: number[][][] }, levels[i] = daftar percobaan di
// level i+1, tiap percobaan = pad yang ditekan (0..3) sampai selesai/salah. Server membuat ulang
// urutan tiap level dari seed yang sama lalu memutar ulang tekanan: percobaan yang lolos harus
// persis urutannya, percobaan yang gagal harus benar sampai satu tekanan salah lalu berhenti (itu
// tekanan terakhirnya). Skor = jumlah level yang lolos = level tertinggi yang jelas.
//
// data.strict = mode ketat (sekali salah selesai): hanya sah kalau tiap level dicoba paling banyak sekali.
//
// Ronde tidak bisa lebih cepat dari total waktu pemutaran urutan tiap percobaan (klien benar-benar
// memutar urutan itu), jadi kiriman "instan" ditolak.
import { rng } from "../../rng";
import { CHANCES, MAX_LEVEL, extend, playbackDuration, type Pad } from "../../simon";
import type { Verifier } from "../types";

/** Kelonggaran untuk timer browser (10%). */
const MIN_MS_PER_LEVEL = 0.9;

/** Daftar pad yang sah: bilangan bulat 0..3. */
function isPadList(v: unknown): v is number[] {
  if (!Array.isArray(v)) return false;
  for (const p of v) if (typeof p !== "number" || !Number.isInteger(p) || p < 0 || p > 3) return false;
  return true;
}

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 200,
  // Ronde panjang (ratusan level) mengirim ratusan ribu pad.
  maxBytes: 512 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const { levels, strict = false } = data as { levels?: unknown; strict?: unknown };
    if (typeof strict !== "boolean") return null;
    const tries = strict ? 1 : CHANCES;
    if (!Array.isArray(levels) || levels.length < 1 || levels.length > MAX_LEVEL) return null;

    // Bentuk dulu (murah) + batas waktu: tiap percobaan butuh satu kali putar urutan.
    let minMs = 0;
    for (let i = 0; i < levels.length; i++) {
      const attempts = levels[i];
      if (!Array.isArray(attempts) || attempts.length > tries) return null;
      if (attempts.length === 0 && i < levels.length - 1) return null;
      for (const a of attempts) if (!isPadList(a) || a.length === 0) return null;
      minMs += Math.max(attempts.length, 1) * playbackDuration(i + 1) * MIN_MS_PER_LEVEL;
    }
    // +1,5 detik: tekanan pertama bisa seketika setelah pemutaran, jam tidak persis sama.
    if (ctx.ageMs + 1500 < minMs) return null;

    // Putar ulang seluruh ronde dari seed tiket.
    const rand = rng(ctx.seed);
    let seq: Pad[] = [];
    let completed = 0;
    for (let i = 0; i < levels.length; i++) {
      seq = extend(seq, rand);
      const attempts = levels[i] as number[][];
      const lastLevel = i === levels.length - 1;
      let done = false;
      for (let j = 0; j < attempts.length; j++) {
        const a = attempts[j]!;
        if (a.length > seq.length) return null; // tekanan berlebih: urutan sudah selesai
        let k = 0;
        while (k < a.length && a[k] === seq[k]) k++;
        if (k === a.length) {
          // Semua tekanan benar.
          if (a.length === seq.length) {
            done = true;
            // Lolos harus percobaan terakhir di level ini (klien langsung lanjut ke level berikutnya).
            if (j !== attempts.length - 1) return null;
          } else if (!lastLevel) {
            // Berhenti di tengah urutan (waktu habis) hanya boleh di level terakhir ronde.
            return null;
          }
        } else if (a.length !== k + 1) {
          // Tekanan salah harus tekanan terakhir percobaan itu.
          return null;
        }
      }
      if (done) completed++;
      else if (!lastLevel) return null; // ronde berakhir di level yang belum lolos
    }
    // Level terakhir yang lolos (dan bukan level maksimum) berarti ronde masih berlanjut.
    if (completed === levels.length && completed !== MAX_LEVEL) return null;
    return { score: completed, level: strict ? "ketat" : "biasa" };
  },
};

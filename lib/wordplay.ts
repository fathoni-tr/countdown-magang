// Sisi klien ronde tersegel untuk game tebak kata (Furdle, Multidle, Numberle, Unwordle, CloseWord,
// Crosswordle). Tiket online tersegel -> tiap langkah dinilai server (stepRun); jawaban TIDAK PERNAH
// diturunkan di klien. Tiket lokal (offline, tidak dikirim ke papan) -> langkah dinilai dengan SealedSpec
// yang sama memakai seed lokal, jadi tampilan selalu digambar dari view + umpan balik.
import { stepRun, type RunTicket, type StepReply } from "./player";
import type { SealedSpec } from "./runs/types";

/** Ronde online tersegel: seed lokal tiket tidak boleh dipakai. */
export const sealedOnline = (t: RunTicket): boolean => !!t.sealed && !!t.token;

/** Data awal yang terlihat: dari server (tersegel) atau dibuat lokal dari seed tiket offline. */
export async function viewOf(t: RunTicket, spec: SealedSpec, opt = ""): Promise<unknown> {
  return sealedOnline(t) ? t.view : spec.view?.(t.seed, opt);
}

/** Satu langkah. `moves` = langkah yang sudah diterima (dipakai penilaian lokal). */
export async function playStep(t: RunTicket, spec: SealedSpec, opt: string, moves: readonly unknown[], move: unknown): Promise<StepReply> {
  if (sealedOnline(t)) return stepRun(t, move);
  const r = await spec.step(t.seed, opt, moves, move);
  return r ? { ok: true, feedback: r.feedback, done: r.done === true } : { ok: false, reason: "bad-move" };
}

/** Pesan untuk langkah yang gagal (state ronde tidak berubah, pemain boleh mencoba lagi). */
export function stepError(reason: string): string {
  if (reason === "expired") return "Ronde kedaluwarsa, mulai ronde baru";
  if (reason === "bad-move" || reason === "over" || reason === "stale") return "Langkah ditolak server, mulai ronde baru";
  return "Koneksi gagal, coba lagi";
}

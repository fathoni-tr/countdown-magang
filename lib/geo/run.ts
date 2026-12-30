// Bantuan ronde TERSEGEL untuk game geografi (Worldle, Globle, Flagle, Townle, Geo Riddle, GeoGuesser).
// Online: jawaban hanya ada di server (seed rahasia di token); tiap langkah dinilai lewat stepRun.
// Offline (tiket lokal, token null): langkah dinilai di klien dengan SealedSpec yang SAMA memakai seed
// lokal, jadi aturan & umpan balik identik (ronde lokal tidak dikirim ke papan).
import { stepRun, type RunTicket, type StepReply } from "../player";
import type { Seed } from "../rng";
import type { GuessFeedback } from "../runs/guess";
import type { SealedSpec, StepResult, Verifier } from "../runs/types";
import { byCode } from "./countries";

/** Tebakan tercepat yang masuk akal untuk manusia (ketik nama + pilih), ms per tebakan (jam server). */
export const MIN_MS_PER_GUESS = 1000;

/** Kode negara yang sah dan belum ditebak (tebakan kanonik untuk sealedGuessVerifier). */
export const freshCode = (m: unknown, prev: readonly unknown[]): m is string => typeof m === "string" && byCode.has(m) && !prev.includes(m);

/**
 * Tiket yang ikut disimpan bersama permainan yang sedang berjalan (localStorage); null bila rusak/tidak ada.
 * Tiket tersegel wajib punya token; `view` dibawa apa adanya (divalidasi game).
 */
export function savedTicket(raw: string | null, game: string): RunTicket | null {
  try {
    const t = (JSON.parse(raw ?? "") as { ticket?: { token?: unknown; seed?: unknown; sealed?: unknown; view?: unknown } } | null)?.ticket;
    if (!t || typeof t.seed !== "number" || !Number.isInteger(t.seed) || t.seed < 0 || t.seed >= 2 ** 32) return null;
    if (t.token !== null && typeof t.token !== "string") return null;
    if (t.sealed !== undefined && (t.sealed !== true || typeof t.token !== "string")) return null;
    return { game, token: t.token, seed: t.seed, ...(t.sealed ? { sealed: true } : {}), ...(t.view !== undefined ? { view: t.view } : {}) };
  } catch {
    return null;
  }
}

/** Satu langkah: tiket tersegel -> server (stepRun); tiket lokal -> `spec` di klien dengan seed lokal. `opt` = pilihan ronde. */
export async function playStep(t: RunTicket, spec: SealedSpec, moves: readonly unknown[], move: unknown, opt = ""): Promise<StepReply> {
  if (t.sealed && t.token) return stepRun(t, move);
  try {
    const r = await spec.step(t.seed, opt, moves, move);
    return r ? { ok: true, feedback: r.feedback, done: !!r.done } : { ok: false, reason: "bad-move" };
  } catch {
    return { ok: false, reason: "local-error" };
  }
}

/** View ronde: dari server (tersegel) atau dihitung sendiri dari seed lokal. */
export async function ticketView(t: RunTicket, spec: SealedSpec, opt = ""): Promise<unknown> {
  return t.sealed ? t.view : await spec.view?.(t.seed, opt);
}

const RETRY = new Set(["network", "unavailable", "slow-down", "too-fast", "500", "502", "503", "504"]);

/** Pesan galat langkah (bahasa Indonesia). `dead` = ronde tidak bisa dilanjutkan, perlu ronde baru. */
export function stepError(reason: string): { msg: string; dead: boolean } {
  if (RETRY.has(reason)) return { msg: "Koneksi gagal, coba lagi.", dead: false };
  if (reason === "bad-move" || reason === "invalid") return { msg: "Tebakan ditolak server, coba yang lain.", dead: false };
  if (reason === "local-error") return { msg: "Gagal menilai tebakan, coba lagi.", dead: false };
  return { msg: "Ronde ini kedaluwarsa atau sudah selesai. Mulai ronde baru.", dead: true };
}

/** Bungkus step verifier tersegel: tambah data ke hasil langkah (petunjuk, ubin bendera, ...). */
export function withStep(
  v: Verifier,
  extra: (seed: Seed, moves: readonly unknown[], r: StepResult) => StepResult | Promise<StepResult>,
): Verifier {
  const sp = v.sealed!;
  return {
    ...v,
    sealed: {
      ...sp,
      async step(seed, opt, moves, move) {
        const r = await sp.step(seed, opt, moves, move);
        return r && extra(seed, moves, r);
      },
    },
  };
}

/** Satu tebakan + umpan baliknya (game tebak satu jawaban). */
export type Turn<F> = { g: string; fb: GuessFeedback<F> };

/** Umpan balik tebakan yang sah (dari server / localStorage). Jawaban hanya ada saat ronde selesai. */
export function isFeedback<F>(x: unknown, isF: (f: unknown) => f is F): x is GuessFeedback<F> {
  const o = x as GuessFeedback<F> | null;
  return (
    typeof o === "object" &&
    o !== null &&
    typeof o.won === "boolean" &&
    typeof o.done === "boolean" &&
    (!o.won || o.done) &&
    isF(o.f) &&
    (o.done ? typeof o.answer === "string" : o.answer === undefined)
  );
}

/** Riwayat ronde yang BELUM selesai dari localStorage ({ moves, fbs }); null bila rusak / tidak konsisten. */
export function readTurns<F>(raw: unknown, isF: (f: unknown) => f is F): Turn<F>[] | null {
  const s = raw as { moves?: unknown; fbs?: unknown } | null;
  if (typeof s !== "object" || s === null || !Array.isArray(s.moves) || !Array.isArray(s.fbs) || s.moves.length !== s.fbs.length) return null;
  const out: Turn<F>[] = [];
  for (let i = 0; i < s.moves.length; i++) {
    const g: unknown = s.moves[i];
    const fb: unknown = s.fbs[i];
    if (typeof g !== "string" || !isFeedback(fb, isF) || fb.done || out.some((t) => t.g === g)) return null;
    out.push({ g, fb });
  }
  return out;
}

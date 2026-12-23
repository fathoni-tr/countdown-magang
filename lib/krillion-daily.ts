// Kemajuan soal harian Krillion di browser ini. Disimpan tiap jawaban supaya refresh MELANJUTKAN ronde yang
// sama, bukan mengulang soal yang sudah terlihat; setelah selesai, hari itu tinggal ronde latihan.
// Ini penjaga di sisi klien (hapus data situs = hilang). Papan peringkat dijaga server: satu skor harian
// per nama per hari (`round` di lib/runs/games/krillion.ts).
import { dailyRound, MAX_POINTS } from "./krillion-round";
import type { RunTicket } from "./player";
import { store } from "./storage";

const KEY = "krillion-daily";

export type DailyAnswer = { id: string; key: string; points: number; skipped: boolean };
export type DailyState = {
  day: number;
  /** Tiket ronde ini, supaya skornya tetap bisa dikirim setelah refresh. null = main offline. */
  ticket: RunTicket | null;
  answers: DailyAnswer[];
  /** Batas waktu (ms epoch) soal ke-`i`, supaya refresh tidak menambah waktu. */
  deadline?: { i: number; at: number };
  /** Skor sudah diputuskan server, tidak perlu dikirim lagi. */
  sent?: boolean;
};

const isAnswer = (a: unknown, id: string | undefined): a is DailyAnswer => {
  const x = a as DailyAnswer | null;
  return (
    typeof x === "object" && x !== null && x.id === id && typeof x.key === "string" && typeof x.skipped === "boolean" &&
    Number.isFinite(x.points) && x.points >= 0 && x.points <= MAX_POINTS
  );
};

/** Kemajuan hari `day`; null = belum main hari itu (atau isinya rusak / dari hari lain). */
export function loadDaily(day: number): DailyState | null {
  let s: DailyState;
  try {
    s = JSON.parse(store.get(KEY) ?? "null") as DailyState;
  } catch {
    return null;
  }
  if (typeof s !== "object" || s === null || s.day !== day || !Array.isArray(s.answers)) return null;
  const round = dailyRound(day);
  // Soal hari ini bisa berubah kalau daftar soal ditambah di tengah hari: mulai ulang daripada salah pasang.
  if (s.answers.length > round.length || !s.answers.every((a, i) => isAnswer(a, round[i]?.id))) return null;
  return s;
}

export const saveDaily = (s: DailyState): void => store.set(KEY, JSON.stringify(s));

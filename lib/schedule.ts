import { CONFIG, END_TARGET } from "./config";
import { isHoliday } from "./holidays";
import { addDays, atTime, startOfDay } from "./time";

export type Status = "IN_SESSION" | "OFF_SESSION" | "FINISHED";

export const isWorkday = (d: Date) =>
  CONFIG.WORK_DAYS.includes(d.getDay()) && !isHoliday(d);

export function nextSessionStart(now: Date): Date {
  const todayStart = atTime(now, CONFIG.WORK_START);
  if (isWorkday(now) && now < todayStart) return todayStart;

  let d = addDays(startOfDay(now), 1);
  while (!isWorkday(d)) d = addDays(d, 1);
  return atTime(d, CONFIG.WORK_START);
}

/**
 * Sisa magang versi "hari kerja saja", dikemas jadi milidetik dengan aturan
 * 1 hari kerja = 24 jam supaya bisa langsung dipakai flip clock (hari/jam/menit/detik).
 * Hari = jumlah sesi kerja yang belum dimulai; jam ke bawah = sisa sesi hari ini.
 * Di luar jam kerja nilainya konstan, jadi countdown otomatis beku sampai sesi berikutnya.
 */
export function workRemainingMs(now: Date): number {
  if (now >= END_TARGET) return 0;

  // Jam istirahat siang tetap dihitung sebagai jam kerja: 07.30 sampai 16.00 utuh.
  // Yang berubah saat istirahat cuma pilihan kalimat (lihat quoteMood di quotes.ts).
  const todayMs =
    getSessionStatus(now) === "IN_SESSION"
      ? Math.min(+atTime(now, CONFIG.WORK_END), +END_TARGET) - +now
      : 0;

  let days = 0;
  const from =
    now < atTime(now, CONFIG.WORK_START) ? startOfDay(now) : addDays(startOfDay(now), 1);
  for (let d = from; atTime(d, CONFIG.WORK_START) < END_TARGET; d = addDays(d, 1))
    if (isWorkday(d)) days++;

  return days * 86_400_000 + Math.max(0, todayMs);
}

/** Tengah malam pergantian tahun (akhir hari FIREWORKS_START). */
export const NEW_YEAR = new Date(CONFIG.FIREWORKS_START.y, CONFIG.FIREWORKS_START.m, CONFIG.FIREWORKS_START.d + 1);

/**
 * Detik menuju NEW_YEAR, dibulatkan ke atas: 0 tepat saat tahun berganti, bertahan 1 detik. Sesudahnya negatif
 * selama ucapan selamat. null = di luar waktunya.
 */
export function newYearSeconds(now: Date): number | null {
  const s = Math.ceil((+NEW_YEAR - +now) / 1000) + 0; // + 0: buang -0
  return s >= -CONFIG.NEW_YEAR_GREETING_SECONDS && s <= CONFIG.NEW_YEAR_COUNTDOWN_MINUTES * 60 ? s : null;
}

/**
 * Kembang api tutup tahun: peluncuran per detik, makin rapat sampai tengah malam lalu mereda.
 * 0 = tidak tampil (sebelum FIREWORKS_START atau sudah lewat FIREWORKS_AFTER_MINUTES).
 */
export function fireworksFrequency(now: Date): number {
  const f = CONFIG.FIREWORKS_START;
  const start = +new Date(f.y, f.m, f.d, f.hour, f.minute);
  const peak = +NEW_YEAR;
  const end = peak + CONFIG.FIREWORKS_AFTER_MINUTES * 60_000;
  const t = +now;
  if (t < start || t >= end) return 0;
  const { from, to } = CONFIG.FIREWORKS_FREQUENCY;
  const p = t < peak ? (t - start) / (peak - start) : (end - t) / (end - peak);
  // Dibulatkan 2 desimal supaya komponennya tidak dirender ulang tiap detik.
  return Math.round((from + (to - from) * p) * 100) / 100;
}

export function getSessionStatus(now: Date): Status {
  if (now >= END_TARGET) return "FINISHED";
  const inRange =
    now >= atTime(now, CONFIG.WORK_START) && now < atTime(now, CONFIG.WORK_END);
  return isWorkday(now) && inRange ? "IN_SESSION" : "OFF_SESSION";
}

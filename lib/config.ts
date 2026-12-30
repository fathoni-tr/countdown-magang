// Satu-satunya sumber kebenaran untuk seluruh angkatan. Ubah nilai = redeploy.
export const CONFIG = {
  // Alamat publik situs. Dipakai untuk link preview (WhatsApp, Telegram, X, dll.),
  // sitemap, dan robots.txt -- semuanya butuh URL lengkap, bukan path relatif.
  SITE_URL: "https://countdown-magang.vercel.app",
  END_TARGET: { y: 2027, m: 0, d: 29, hour: 16, minute: 0 },
  // Kembang api tutup tahun: mulai jam ini (waktu perangkat), puncaknya tengah malam, lalu mereda
  // selama FIREWORKS_AFTER_MINUTES.
  FIREWORKS_START: { y: 2026, m: 11, d: 31, hour: 16, minute: 1 },
  FIREWORKS_AFTER_MINUTES: 15,
  // Hitung mundur besar (menit & detik) menggantikan isi halaman sekian menit sebelum tengah malam itu.
  NEW_YEAR_COUNTDOWN_MINUTES: 5,
  // Lama ucapan selamat tahun baru setelah angka 0.
  NEW_YEAR_GREETING_SECONDS: 10,
  // Peluncuran per detik di awal/akhir (from) dan tepat tengah malam (to); di antaranya berubah rata.
  // Batas atas komponennya 1.5, supaya tidak jadi kilatan beruntun.
  FIREWORKS_FREQUENCY: { from: 0.6, to: 1.5 },
  // ponytail: null = progress bar tidak dirender. Isi { y, m, d } untuk mengaktifkan (PRD §13).
  INTERNSHIP_START: null as { y: number; m: number; d: number } | null,
  WORK_START: { hour: 7, minute: 30 },
  WORK_END: { hour: 16, minute: 0 },
  // Istirahat siang. ponytail: hanya memengaruhi pilihan kalimat, bukan hitungan
  // jam kerja. Kurangi dari workRemainingMs kalau nanti mau dihitung bersih.
  BREAK_START: { hour: 12, minute: 0 },
  BREAK_END: { hour: 13, minute: 0 },
  WORK_DAYS: [1, 2, 3, 4, 5],
  CONFETTI_GRACE_MINUTES: 60,
  SHOW_SECONDARY_BEFORE_WORK_START: true,
  TREAT_CUTI_BERSAMA_AS_HOLIDAY: true,
};

export const END_TARGET = new Date(
  CONFIG.END_TARGET.y, CONFIG.END_TARGET.m, CONFIG.END_TARGET.d,
  CONFIG.END_TARGET.hour, CONFIG.END_TARGET.minute, 0, 0,
);

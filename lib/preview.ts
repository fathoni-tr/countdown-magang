/** Waktu sekarang. Khusus `npm run dev`: ?now=2026-12-31T23:59 memulai jam dari waktu itu, untuk mencoba acara tahun baru. */
export function now(): Date {
  if (process.env.NODE_ENV === "development") {
    const d = new Date(new URLSearchParams(location.search).get("now") ?? "");
    if (!Number.isNaN(+d)) return new Date(+d + performance.now());
  }
  return new Date();
}

// Satu nilai per PROSES, bukan per salinan modul. `next dev` bisa memuat modul yang sama lebih dari sekali
// (tiap route, dan lagi setelah kode berubah); tanpa ini skor yang disimpan /api/run tidak terlihat oleh
// /api/leaderboard dan token ronde yang sedang jalan jadi tidak sah.
const g = globalThis as typeof globalThis & { __magang?: Record<string, unknown> };

export function shared<T>(key: string, init: () => T): T {
  const all = (g.__magang ??= {});
  return (all[key] ??= init()) as T;
}

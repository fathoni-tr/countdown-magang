// Foto latihan (public/latihan) untuk main offline. Disimpan ke cache service worker (public/sw.js) saat
// game dibuka online, sekali per foto, supaya pengunjung yang tidak main game ini tidak ikut mengunduh.
export const practicePhoto = (id: string): string => `/latihan/${id}.jpg`;

export async function cachePractice(ids: readonly string[]): Promise<void> {
  if (!("caches" in window) || !navigator.serviceWorker?.controller) return;
  try {
    for (const url of ids.map(practicePhoto)) if (!(await caches.match(url))) await fetch(url);
  } catch {
    // Offline atau kuota penuh: dicoba lagi saat game dibuka berikutnya.
  }
}

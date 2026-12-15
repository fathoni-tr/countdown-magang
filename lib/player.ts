// Sisi klien: nama pemain disimpan di localStorage browser dan skor dikirim ke
// /api/leaderboard. Semua gagal diam-diam; game tetap jalan tanpa server.
import { store } from "./storage";

const NAME_KEY = "player-name";
export const NAME_EVENT = "player-name-change";
export const SCORE_EVENT = "player-score-reported";

export const getName = (): string | null => store.get(NAME_KEY);

export function setName(n: string): void {
  store.set(NAME_KEY, n);
  window.dispatchEvent(new Event(NAME_EVENT));
}

const ADJ = ["Biru", "Lincah", "Cerdik", "Santai", "Gesit", "Ceria", "Hebat", "Tenang"];
const NOUN = ["Kucing", "Elang", "Harimau", "Kodok", "Panda", "Rusa", "Kancil", "Camar"];

export function randomName(): string {
  const p = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  return `${p(ADJ)}${p(NOUN)}${Math.floor(Math.random() * 90 + 10)}`;
}

/** Kirim skor (dipanggil tiap menang / rekor naik). `best` = ukuran kedua, makin kecil makin baik. */
export function reportScore(game: string, score: number, best?: number): void {
  const name = getName();
  if (!name || !Number.isInteger(score) || score < 1) return;
  void fetch("/api/leaderboard", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ game, name, score, best: Number.isInteger(best) && best! >= 0 ? best : undefined }),
    keepalive: true,
  })
    .then(() => window.dispatchEvent(new Event(SCORE_EVENT)))
    .catch(() => {});
}

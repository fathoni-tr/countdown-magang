// Sisi klien: nama pemain disimpan di localStorage browser dan skor dikirim ke
// /api/run (tiket + verifikasi ronde di server). Semua gagal diam-diam; game tetap jalan tanpa server.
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

/**
 * Tiket ronde dari server. `seed` WAJIB dipakai untuk semua keacakan yang memengaruhi ronde (soal,
 * susunan papan, posisi apel, dst.) karena server membuat ulang ronde dari seed yang sama.
 * Gagal / offline / lebih dari `timeoutMs` -> token null dan seed acak lokal: game tetap jalan,
 * tapi ronde itu tidak dikirim ke papan peringkat.
 */
export type RunTicket = { game: string; token: string | null; seed: number };

export const localTicket = (game: string): RunTicket => ({
  game,
  token: null,
  seed: Math.floor(Math.random() * 2 ** 32) >>> 0,
});

export async function getTicket(game: string, timeoutMs = 4000): Promise<RunTicket> {
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const r = await fetch(`/api/run?game=${encodeURIComponent(game)}`, { cache: "no-store", signal: ac.signal });
    clearTimeout(timer);
    if (!r.ok) return localTicket(game);
    const t = (await r.json()) as { token?: unknown; seed?: unknown };
    if (typeof t.token !== "string" || typeof t.seed !== "number") return localTicket(game);
    return { game, token: t.token, seed: t.seed >>> 0 };
  } catch {
    return localTicket(game);
  }
}

/** Balasan server untuk satu ronde: skor HASIL HITUNGAN SERVER, atau alasan penolakan. */
export type RunReply = { ok: true; score: number; best?: number } | { ok: false; reason: string };

/**
 * Kirim rekaman satu ronde (`data` = format yang diharapkan lib/runs/games/<game>.ts).
 * Tanpa nama pemain atau tanpa token (tiket lokal) -> tidak dikirim, hasil null.
 */
export async function submitRun(t: RunTicket, data: unknown): Promise<RunReply | null> {
  const name = getName();
  if (!name || !t.token) return null;
  const body = JSON.stringify({ token: t.token, name, data });
  try {
    const r = await fetch(`/api/run?game=${encodeURIComponent(t.game)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      // Browser menolak keepalive untuk body > 64 KB; rekaman sepanjang itu dikirim biasa.
      keepalive: body.length < 60_000,
    });
    const reply = (await r.json().catch(() => ({}))) as { score?: number; best?: number; reason?: string };
    window.dispatchEvent(new Event(SCORE_EVENT));
    return r.ok ? { ok: true, score: reply.score ?? 0, best: reply.best } : { ok: false, reason: reply.reason ?? String(r.status) };
  } catch {
    return null;
  }
}

/**
 * @deprecated Server tidak lagi menerima skor mentah. Pakai getTicket + submitRun dengan verifier
 * di lib/runs/games/<game>.ts. Sementara masih dipanggil game yang belum dimigrasi: tidak melakukan apa-apa.
 */
export function reportScore(game: string, score: number, best?: number): void {
  void game;
  void score;
  void best;
}
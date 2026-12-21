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
 *
 * Ronde TERSEGEL (`sealed: true`, lib/runs/sealed.ts): server TIDAK mengirim seed (jawaban tetap
 * rahasia). `seed` di sini hanya seed lokal acak yang tidak boleh dipakai selama `token` ada; klien
 * memakai `view` untuk menggambar soal dan stepRun() untuk menilai tiap langkah.
 */
export type RunTicket = { game: string; token: string | null; seed: number; sealed?: boolean; view?: unknown };

export const localTicket = (game: string): RunTicket => ({
  game,
  token: null,
  seed: Math.floor(Math.random() * 2 ** 32) >>> 0,
});

/** `opt` = pilihan ronde untuk game tersegel (mis. panjang kata / tingkat), dikirim sebagai ?o=. */
export async function getTicket(game: string, timeoutMs = 4000, opt?: string): Promise<RunTicket> {
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const q = `game=${encodeURIComponent(game)}${opt ? `&o=${encodeURIComponent(opt)}` : ""}`;
    const r = await fetch(`/api/run?${q}`, { cache: "no-store", signal: ac.signal });
    clearTimeout(timer);
    if (!r.ok) return localTicket(game);
    const t = (await r.json()) as { token?: unknown; seed?: unknown; sealed?: unknown; view?: unknown };
    if (typeof t.token !== "string") return localTicket(game);
    if (t.sealed === true) return { ...localTicket(game), token: t.token, sealed: true, view: t.view };
    if (typeof t.seed !== "number") return localTicket(game);
    return { game, token: t.token, seed: t.seed >>> 0 };
  } catch {
    return localTicket(game);
  }
}

/** Balasan server untuk satu langkah ronde tersegel. */
export type StepReply = { ok: true; feedback: unknown; done: boolean } | { ok: false; reason: string };

/**
 * Kirim satu langkah ronde tersegel ke server dan simpan token barunya di `t`. Hanya untuk tiket
 * dengan `sealed` + `token`; tiket lokal dinilai klien sendiri. Jaringan putus dicoba ulang (aman:
 * langkah yang sama tidak dihitung dua kali), "terlalu cepat" ditunggu sebentar lalu dicoba lagi.
 */
export async function stepRun(t: RunTicket, move: unknown): Promise<StepReply> {
  if (!t.sealed || !t.token) return { ok: false, reason: "local" };
  let last = "network";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`/api/run/step?game=${encodeURIComponent(t.game)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: t.token, move }),
      });
      const j = (await r.json().catch(() => ({}))) as { token?: unknown; feedback?: unknown; done?: unknown; reason?: string; waitMs?: number };
      if (r.ok && typeof j.token === "string") {
        t.token = j.token;
        return { ok: true, feedback: j.feedback, done: j.done === true };
      }
      last = j.reason ?? String(r.status);
      if (last === "too-fast" && typeof j.waitMs === "number") {
        await new Promise((res) => setTimeout(res, Math.min(5000, j.waitMs! + 50)));
        continue;
      }
      if (r.status !== 503) return { ok: false, reason: last };
    } catch {
      last = "network";
    }
    await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
  }
  return { ok: false, reason: last };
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
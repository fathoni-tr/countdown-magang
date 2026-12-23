// Sisi klien: nama pemain disimpan di localStorage browser dan skor dikirim ke
// /api/run (tiket + verifikasi ronde di server). Semua gagal diam-diam; game tetap jalan tanpa server.
import { store } from "./storage";

const NAME_KEY = "player-name";
export const NAME_EVENT = "player-name-change";
const KEY_KEY = "player-key";
export const SCORE_EVENT = "player-score-reported";

export const getName = (): string | null => store.get(NAME_KEY);

/**
 * Kunci rahasia browser ini: bukti pemilik nama di papan peringkat (server hanya menyimpan sidiknya).
 * Hilang kalau data situs dihapus; nama lama lalu harus dilepas admin (README).
 */
function playerKey(): string {
  const old = store.get(KEY_KEY);
  if (old && /^[0-9a-f]{32}$/.test(old)) return old;
  const k = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  store.set(KEY_KEY, k);
  return k;
}

export const RANK_EVENT = "player-rank-status";
let rank: { game: string; reason: string } | null = null;
/** Nasib ronde terakhir di papan: "ok" / "ok-sum" / "ok-max" = masuk, "sending", atau alasan tidak masuk; null = belum ada kabar. */
export const getRankStatus = () => rank;
function setRankStatus(game: string, reason?: string): void {
  rank = reason ? { game, reason } : null;
  window.dispatchEvent(new Event(RANK_EVENT));
}

/** Tiket ronde baru sudah di tangan: bilang di AWAL kalau ronde ini lokal, atau hapus kabar ronde lama. */
export function announceTicket(t: RunTicket): void {
  if (!t.token) setRankStatus(t.game, "offline");
  else if (rank && ["ok", "ok-sum", "ok-max", "used", "sending", "offline", "failed"].includes(rank.reason)) setRankStatus(t.game);
}

/**
 * Skor terakhir yang diterima server selama halaman ini terbuka. `level` hanya untuk game "skor tertinggi" dan papan waktu:
 * panel peringkat yang dibuka sesudahnya langsung ke papan itu, karena papan Total bisa saja tidak berubah.
 */
let lastScore: { game: string; level?: string; at: number } | null = null;
export const getLastScore = () => lastScore;

export function setName(n: string): void {
  store.set(NAME_KEY, n);
  rank = null;
  window.dispatchEvent(new Event(RANK_EVENT));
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

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

/** `opt` = pilihan ronde untuk game tersegel (mis. panjang kata / tingkat), dikirim sebagai ?o=. */
export async function getTicket(game: string, timeoutMs = 4000, opt?: string): Promise<RunTicket> {
  const t = await fetchTicket(game, timeoutMs, opt);
  announceTicket(t);
  return t;
}

/** getTicket tanpa pemberitahuan, untuk tiket cadangan yang diambil sebelum rondenya dimulai (lib/nextticket.ts). */
export async function fetchTicket(game: string, timeoutMs = 4000, opt?: string): Promise<RunTicket> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const q = `game=${encodeURIComponent(game)}${opt ? `&o=${encodeURIComponent(opt)}` : ""}`;
  try {
    // Gangguan sesaat dicoba sekali lagi, masih di dalam batas waktu yang sama.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await sleep(300);
      try {
        const r = await fetch(`/api/run?${q}`, { cache: "no-store", signal: ac.signal });
        if (r.status >= 500) continue;
        if (!r.ok) break;
        const t = (await r.json()) as { token?: unknown; seed?: unknown; sealed?: unknown; view?: unknown };
        if (typeof t.token !== "string") break;
        if (t.sealed === true) return { ...localTicket(game), token: t.token, sealed: true, view: t.view };
        if (typeof t.seed !== "number") break;
        return { game, token: t.token, seed: t.seed >>> 0 };
      } catch {
        if (ac.signal.aborted) break;
      }
    }
    return localTicket(game);
  } finally {
    clearTimeout(timer);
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
        body: JSON.stringify({ token: t.token, move, name: getName(), key: playerKey() }),
      });
      const j = (await r.json().catch(() => ({}))) as { token?: unknown; feedback?: unknown; done?: unknown; reason?: string; waitMs?: number; unranked?: string };
      if (r.ok && typeof j.token === "string") {
        t.token = j.token;
        if (j.unranked) setRankStatus(t.game, j.unranked);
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

/** Jeda sebelum tiap percobaan kirim (ms). Yang terakhir melewati jendela rate limit 10 detik server. */
const SUBMIT_DELAYS = [0, 1500, 4000, 10_000];

/**
 * Kirim rekaman satu ronde (`data` = format yang diharapkan lib/runs/games/<game>.ts). Jaringan putus /
 * server sibuk dicoba ulang; aman karena server menghitung satu ronde hanya sekali. Hasilnya selalu
 * diberitahukan ke pemain (RankNotice). Tanpa nama atau tanpa token (tiket lokal) -> tidak dikirim, null.
 */
export async function submitRun(t: RunTicket, data: unknown): Promise<RunReply | null> {
  const name = getName();
  if (!name || !t.token) {
    setRankStatus(t.game, t.token ? "noname" : "offline");
    return null;
  }
  // Disusun sekali: token di `t` bisa berganti (langkah berikutnya) selagi percobaan ulang menunggu.
  const body = JSON.stringify({ token: t.token, name, key: playerKey(), data });
  setRankStatus(t.game, "sending");
  let reason = "network";
  for (const [attempt, delay] of SUBMIT_DELAYS.entries()) {
    if (delay) await sleep(delay);
    try {
      const r = await fetch(`/api/run?game=${encodeURIComponent(t.game)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        // Browser menolak keepalive untuk body > 64 KB; rekaman sepanjang itu dikirim biasa.
        keepalive: body.length < 60_000,
      });
      const reply = (await r.json().catch(() => ({}))) as { score?: number; best?: number; keepsBest?: boolean; addsToTotal?: boolean; level?: string; reason?: string };
      if (r.ok) {
        lastScore = { game: t.game, level: reply.level, at: Date.now() };
        window.dispatchEvent(new Event(SCORE_EVENT));
        // Skor 0 = ronde kalah yang tetap dicatat (mis. Connect); tidak ada yang perlu dikabarkan.
        setRankStatus(t.game, reply.score ? (reply.addsToTotal ? "ok-sum" : reply.keepsBest ? "ok-max" : "ok") : undefined);
        return { ok: true, score: reply.score ?? 0, best: reply.best };
      }
      reason = reply.reason ?? String(r.status);
      if (reason === "used") {
        // attempt > 0: percobaan sebelumnya sudah tersimpan, hanya balasannya yang hilang. Percobaan pertama:
        // soal ini memang sudah pernah dihitung (mis. soal harian yang dimainkan lagi).
        lastScore = { game: t.game, at: Date.now() };
        window.dispatchEvent(new Event(SCORE_EVENT));
        setRankStatus(t.game, attempt ? "ok" : "used");
        return { ok: false, reason };
      }
      if (r.status < 500 && reason !== "slow-down") break;
    } catch {
      reason = "network";
    }
  }
  setRankStatus(t.game, ["taken", "capped", "banned", "noname", "expired"].includes(reason) ? reason : "failed");
  return { ok: false, reason };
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

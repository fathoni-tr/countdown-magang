// Ronde TERSEGEL (hanya server). Untuk game yang jawabannya tersembunyi (tebak kata/negara, kartu
// tertutup, ranjau, ...), seed tidak boleh sampai ke klien: dengan seed + kode game yang publik,
// klien bisa menghitung jawabannya sendiri lalu "menang dalam 1 tebakan".
//
// Token tersegel = AES-256-GCM (rahasia + terautentikasi) berisi game, nonce, seed, waktu dibuat,
// pilihan ronde, dan SEMUA langkah yang sudah dinilai server. Klien hanya memegang kotak tertutup.
// Tiap langkah (POST /api/run/step) membuka token, menilai langkah dengan seed, lalu menyegel token
// baru berisi langkah itu. Supaya token lama tidak bisa dipakai bercabang (coba semua tebakan dari
// token yang sama = oracle jawaban), tiap langkah dikunci compare-and-swap di database (advanceRun).
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { runSecret } from "./ticket";

const key = createHmac("sha256", runSecret).update("sealed-run-v1").digest();
const PREFIX = "s1.";
/** Plafon panjang token tersegel (karakter). Langkah ikut di dalam token. */
export const MAX_SEALED_TOKEN = 24 * 1024;

export type SealedState = {
  /** game */ g: string;
  /** nonce (unik per ronde) */ n: string;
  /** seed rahasia 128 bit (hex) */ s: string;
  /** waktu tiket dibuat (ms, jam server) */ t: number;
  /** pilihan ronde (mis. panjang kata / tingkat), "" = tidak ada */ o: string;
  /** soal ronde ini + jawabannya (SealedSpec.draw) */ q?: unknown;
  /** langkah yang sudah diterima server, berurutan */ m: unknown[];
  /** waktu langkah terakhir diterima (ms, jam server); = t kalau belum ada langkah */ l: number;
  /** waktu langkah PERTAMA diterima (ms, jam server); kosong = belum ada langkah */ f?: number;
  /** ronde sudah selesai menurut server (langkah berikutnya ditolak) */ d?: 1;
  /** nama pemain, diikat saat langkah pertama; skor ronde ini hanya bisa masuk ke nama ini */ p?: string;
  /** alasan ronde ini tidak masuk papan (diputuskan saat langkah pertama) */ r?: string;
};

export function seal(st: SealedState): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(st), "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, body, c.getAuthTag()]).toString("base64url");
}

export const isSealedToken = (t: unknown): t is string => typeof t === "string" && t.startsWith(PREFIX);

export type OpenResult =
  | { ok: true; st: SealedState }
  | { ok: false; reason: "bad-token" | "wrong-game" | "expired" };

export function openSealed(token: unknown, game: string, ttlMs: number, now = Date.now()): OpenResult {
  if (!isSealedToken(token) || token.length > MAX_SEALED_TOKEN) return { ok: false, reason: "bad-token" };
  let st: SealedState;
  try {
    const raw = Buffer.from(token.slice(PREFIX.length), "base64url");
    if (raw.length < 12 + 16 + 2) return { ok: false, reason: "bad-token" };
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(raw.length - 16));
    const plain = Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8");
    st = JSON.parse(plain) as SealedState;
  } catch {
    return { ok: false, reason: "bad-token" };
  }
  if (
    typeof st?.g !== "string" || typeof st.n !== "string" || typeof st.s !== "string" || typeof st.t !== "number" ||
    typeof st.o !== "string" || !Array.isArray(st.m) || typeof st.l !== "number"
  )
    return { ok: false, reason: "bad-token" };
  if (st.g !== game) return { ok: false, reason: "wrong-game" };
  const age = now - st.t;
  if (age < 0 || age > ttlMs) return { ok: false, reason: "expired" };
  return { ok: true, st };
}

export function newSealed(game: string, opt: string, now = Date.now()): SealedState {
  return { g: game, n: randomBytes(12).toString("base64url"), s: randomBytes(16).toString("hex"), t: now, o: opt, m: [], l: now };
}

/** Sidik langkah untuk kiriman ulang yang sama (jaringan putus setelah server menerima langkah). */
export const moveHash = (move: unknown): string =>
  createHmac("sha256", key).update(JSON.stringify(move) ?? "null").digest("base64url").slice(0, 22);

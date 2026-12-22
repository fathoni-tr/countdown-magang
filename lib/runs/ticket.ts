// Tiket ronde bertanda tangan HMAC (hanya server). Tiket mengikat: game, nonce unik, seed, waktu dibuat.
//
// Kunci: RUN_SECRET kalau ada, kalau tidak diturunkan dari SUPABASE_SERVICE_ROLE_KEY (sudah rahasia
// dan sama di semua instance). Tanpa keduanya (dev lokal) = kunci acak per proses.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { shared } from "../shared";

export const runSecret: Buffer = (() => {
  const own = process.env.RUN_SECRET;
  if (own) return Buffer.from(own);
  const sk = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (sk) return createHmac("sha256", sk).update("leaderboard-run-v1").digest();
  return shared("run-secret", () => randomBytes(32));
})();

/**
 * Sidik kunci pemain (rahasia acak 128 bit di browser, lib/player.ts) untuk disimpan sebagai pemilik nama.
 * SHA-256 biasa cukup karena kuncinya acak; tidak memakai runSecret supaya ganti RUN_SECRET tidak
 * membuat semua orang kehilangan namanya. null = bentuk salah.
 */
export const playerKeyHash = (k: unknown): string | null =>
  typeof k === "string" && /^[0-9a-f]{32}$/.test(k) ? createHash("sha256").update(k).digest("base64url") : null;

export const DEFAULT_TTL_MS = 4 * 60 * 60 * 1000;

const sign = (body: string) => createHmac("sha256", runSecret).update(body).digest("base64url");

export type Ticket = { token: string; seed: number };

export function issueTicket(game: string, now = Date.now()): Ticket {
  const nonce = randomBytes(12).toString("base64url");
  const seed = randomBytes(4).readUInt32LE(0);
  const body = Buffer.from(JSON.stringify({ g: game, n: nonce, s: seed, t: now })).toString("base64url");
  return { token: `${body}.${sign(body)}`, seed };
}

export type TicketCheck =
  | { ok: true; seed: number; nonce: string; issuedAt: number }
  | { ok: false; reason: "bad-token" | "wrong-game" | "expired" };

export function checkTicket(token: unknown, game: string, ttlMs = DEFAULT_TTL_MS, now = Date.now()): TicketCheck {
  if (typeof token !== "string" || token.length > 300) return { ok: false, reason: "bad-token" };
  const [body, mac, extra] = token.split(".");
  if (!body || !mac || extra !== undefined) return { ok: false, reason: "bad-token" };
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "bad-token" };
  let p: { g?: unknown; n?: unknown; s?: unknown; t?: unknown };
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return { ok: false, reason: "bad-token" };
  }
  if (typeof p.g !== "string" || typeof p.n !== "string" || typeof p.s !== "number" || typeof p.t !== "number")
    return { ok: false, reason: "bad-token" };
  if (p.g !== game) return { ok: false, reason: "wrong-game" };
  const age = now - p.t;
  if (age < 0 || age > ttlMs) return { ok: false, reason: "expired" };
  return { ok: true, seed: p.s, nonce: p.n, issuedAt: p.t };
}

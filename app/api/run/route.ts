// Satu-satunya jalan masuk skor papan peringkat. Lihat lib/runs/types.ts untuk alurnya.
import { clientIp, crossSite } from "@/lib/chat/bus";
import { limiter, readCapped } from "@/lib/http";
import { boardId, cleanName, GAMES, isGame, isLevel, recordRun, topCache } from "@/lib/leaderboard";
import { VERIFIERS } from "@/lib/runs/registry";
import { MAX_SEALED_TOKEN, newSealed, openSealed, seal } from "@/lib/runs/sealed";
import { checkTicket, DEFAULT_TTL_MS, issueTicket } from "@/lib/runs/ticket";
import type { RunResult } from "@/lib/runs/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const DEFAULT_MAX_BYTES = 16 * 1024;
const HARD_MAX_BYTES = 512 * 1024;
const DEFAULT_DAILY_CAP = 200;

// Rate limit sendiri (bukan milik chat): satu kantor sering keluar lewat satu IP publik, jadi
// longgar per IP tapi tetap membatasi banjir. Kiriman: 20 per 10 detik. Tiket: 60 per 10 detik
// (tiket murah -- tanpa database -- tapi tetap dibatasi supaya tidak jadi pembakar CPU).
const allowPost = limiter(10_000, 20);
const allowTicket = limiter(10_000, 60);

/**
 * Tiket ronde baru: GET /api/run?game=<id>[&o=<pilihan>].
 * Game biasa -> { token, seed }. Game tersegel -> { token, sealed: true, view? } TANPA seed
 * (lib/runs/sealed.ts): jawabannya tidak bisa dihitung di klien.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const game = sp.get("game");
  if (!isGame(game)) return json({ reason: "bad-game" }, 400);
  const v = VERIFIERS[game];
  if (!v) return json({ reason: "not-verified" }, 404);
  if (!allowTicket(clientIp(req.headers))) return json({ reason: "slow-down" }, 429);
  if (!v.sealed) return json(issueTicket(game));
  const raw = sp.get("o") ?? "";
  if (raw.length > 32) return json({ reason: "bad-opt" }, 400);
  const opt = v.sealed.opt ? v.sealed.opt(raw) : raw === "" ? "" : null;
  if (opt === null) return json({ reason: "bad-opt" }, 400);
  const st = newSealed(game, opt);
  let view: unknown;
  try {
    view = await v.sealed.view?.(st.s, opt);
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
  return json({ token: seal(st), sealed: true, ...(view !== undefined ? { view } : {}) });
}

/** Akhir ronde: POST { game, token, name, data } -> verifikasi di server -> simpan skor hasil server. */
export async function POST(req: Request) {
  if (crossSite(req.headers)) return json({ reason: "origin" }, 403);
  const game = new URL(req.url).searchParams.get("game");
  if (!isGame(game)) return json({ reason: "bad-game" }, 400);
  const v = VERIFIERS[game];
  if (!v) return json({ reason: "not-verified" }, 404);
  // Ronde tersegel: langkah ada di dalam token, jadi body = token + nama (data dari klien diabaikan).
  const maxBytes = v.sealed ? MAX_SEALED_TOKEN + 1024 : Math.min(v.maxBytes ?? DEFAULT_MAX_BYTES, HARD_MAX_BYTES);
  const text = await readCapped(req, maxBytes);
  if (text === null) return json({ reason: "too-large" }, 413);
  let b: { token?: unknown; name?: unknown; data?: unknown };
  try {
    b = JSON.parse(text);
  } catch {
    return json({ reason: "bad-json" }, 400);
  }
  if (typeof b !== "object" || b === null) return json({ reason: "invalid" }, 400);
  const name = cleanName(b.name);
  if (!name) return json({ reason: "invalid" }, 400);
  const now = Date.now();
  const ttl = v.ttlMs ?? DEFAULT_TTL_MS;

  let seed: number, issuedAt: number, nonce: string, data: unknown;
  if (v.sealed) {
    // Tiket biasa (seed terbuka) TIDAK diterima untuk game tersegel.
    const o = openSealed(b.token, game, ttl, now);
    if (!o.ok) return json({ reason: o.reason }, 400);
    ({ s: seed, t: issuedAt, n: nonce } = o.st);
    data = { opt: o.st.o, moves: o.st.m };
  } else {
    const t = checkTicket(b.token, game, ttl, now);
    if (!t.ok) return json({ reason: t.reason }, 400);
    ({ seed, issuedAt, nonce } = t);
    data = b.data;
  }
  if (!allowPost(clientIp(req.headers), now)) return json({ reason: "slow-down" }, 429);

  let r: RunResult | null;
  try {
    r = await v.verify(data, { seed, issuedAt, now, ageMs: now - issuedAt, nonce });
  } catch {
    r = null;
  }
  if (!r) return json({ reason: "invalid-run" }, 400);
  const spec = GAMES[game];
  const okScore = Number.isInteger(r.score) && r.score >= 0 && r.score <= spec.max;
  const okBest = r.best === undefined || (!!spec.best && Number.isInteger(r.best) && r.best >= 0 && r.best <= spec.best.max);
  const okRound = r.round === undefined || (typeof r.round === "string" && r.round.length > 0 && r.round.length <= 80);
  // Game bertingkat wajib menyebut tingkat yang sah; game lain tidak boleh.
  const okLevel = spec.levels ? isLevel(game, r.level) : r.level === undefined;
  if (!okScore || !okBest || !okRound || !okLevel) return json({ reason: "invalid-run" }, 400);

  try {
    const status = await recordRun({
      game,
      name,
      round: r.round ?? nonce,
      nonce,
      mode: v.mode,
      score: r.score,
      best: r.best,
      cap: v.dailyCap ?? DEFAULT_DAILY_CAP,
      level: r.level,
    });
    if (status === "banned") return json({ reason: status }, 403);
    if (status !== "ok") return json({ reason: status }, 409);
    topCache.delete(game);
    if (r.level) topCache.delete(boardId(game, r.level));
    return json({ ok: true, score: r.score, ...(r.best !== undefined ? { best: r.best } : {}) });
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
}

// Satu-satunya jalan masuk skor papan peringkat. Lihat lib/runs/types.ts untuk alurnya.
import { clientIp, crossSite } from "@/lib/chat/bus";
import { limiter, readCapped } from "@/lib/http";
import { boardId, cleanName, DEFAULT_DAILY_CAP, GAMES, isGame, isLevel, recordRun, topCache } from "@/lib/leaderboard";
import { VERIFIERS } from "@/lib/runs/registry";
import { MAX_SEALED_TOKEN, newSealed, openSealed, seal } from "@/lib/runs/sealed";
import { checkTicket, DEFAULT_TTL_MS, issueTicket, playerKeyHash } from "@/lib/runs/ticket";
import type { RunResult } from "@/lib/runs/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const DEFAULT_MAX_BYTES = 16 * 1024;
const HARD_MAX_BYTES = 512 * 1024;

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
    if (v.sealed.draw) st.q = await v.sealed.draw(st.s, opt);
    view = await v.sealed.view?.(st.s, opt, st.q);
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
  return json({ token: seal(st), sealed: true, ...(view !== undefined ? { view } : {}) });
}

/** Akhir ronde: POST { game, token, name, key, data } -> verifikasi di server -> simpan skor hasil server. */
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
  let b: { token?: unknown; name?: unknown; key?: unknown; data?: unknown };
  try {
    b = JSON.parse(text);
  } catch {
    return json({ reason: "bad-json" }, 400);
  }
  if (typeof b !== "object" || b === null) return json({ reason: "invalid" }, 400);
  let name = cleanName(b.name);
  const key = playerKeyHash(b.key);
  if (!name || !key) return json({ reason: "invalid" }, 400);
  const now = Date.now();
  const ttl = v.ttlMs ?? DEFAULT_TTL_MS;

  let seed: number, issuedAt: number, nonce: string, data: unknown, q: unknown;
  let firstAt: number | undefined, lastAt: number | undefined;
  let unranked: string | null = null;
  if (v.sealed) {
    // Tiket biasa (seed terbuka) TIDAK diterima untuk game tersegel.
    const o = openSealed(b.token, game, ttl, now);
    if (!o.ok) return json({ reason: o.reason }, 400);
    // Token dari sebelum game ini punya bank soal: soalnya tidak ada di dalamnya.
    if (v.sealed.draw && o.st.q === undefined) return json({ reason: "expired" }, 400);
    ({ t: issuedAt, n: nonce, q } = o.st);
    seed = o.st.s as unknown as number; // teks 128 bit, lihat RunCtx.seed
    data = { opt: o.st.o, moves: o.st.m };
    firstAt = o.st.f;
    lastAt = o.st.l;
    // Skor masuk ke nama yang diikat saat langkah pertama, bukan nama di kiriman ini.
    if (o.st.p) name = o.st.p;
    else unranked = o.st.r ?? "invalid-run";
  } else {
    const t = checkTicket(b.token, game, ttl, now);
    if (!t.ok) return json({ reason: t.reason }, 400);
    ({ seed, issuedAt, nonce } = t);
    data = b.data;
  }
  if (!allowPost(clientIp(req.headers), now)) return json({ reason: "slow-down" }, 429);

  let r: RunResult | null;
  try {
    r = await v.verify(data, { seed, issuedAt, now, ageMs: now - issuedAt, nonce, q, firstAt, lastAt });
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

  if (unranked) return json({ reason: unranked }, unranked === "banned" ? 403 : 409);

  try {
    const status = await recordRun({
      game,
      name,
      key,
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
    return json({
      ok: true,
      score: r.score,
      ...(r.best !== undefined ? { best: r.best } : {}),
      // Papan "skor tertinggi": klien perlu tahu bahwa ronde yang diterima belum tentu mengubah papan.
      ...(v.mode === "max" ? { keepsBest: true } : {}),
      // Papan yang berubah: panel peringkat langsung membuka tingkat ini.
      ...((v.mode === "max" || spec.best?.timed) && r.level ? { level: r.level } : {}),
      ...(v.mode === "sum" ? { addsToTotal: true } : {}),
    });
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
}

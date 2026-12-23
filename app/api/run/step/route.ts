// Satu langkah ronde TERSEGEL (lib/runs/sealed.ts): POST /api/run/step?game=<id> { token, move }
// -> { token: token baru, feedback, done?, unranked? }. Server membuka token, menilai langkah dengan seed rahasia,
// mengunci langkah ke-n di database (sekali per nonce: token lama tidak bisa dipakai bercabang untuk
// mencoba jawaban), lalu menyegel token baru berisi langkah itu. Jeda antar-langkah memakai jam server.
import { clientIp, crossSite } from "@/lib/chat/bus";
import { limiter, readCapped } from "@/lib/http";
import { advanceRun, cleanName, DEFAULT_DAILY_CAP, isGame, startRun, type StartStatus } from "@/lib/leaderboard";
import { VERIFIERS } from "@/lib/runs/registry";
import { MAX_SEALED_TOKEN, moveHash, openSealed, seal, type SealedState } from "@/lib/runs/sealed";
import { DEFAULT_TTL_MS, playerKeyHash } from "@/lib/runs/ticket";
import type { StepResult } from "@/lib/runs/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** Satu langkah (tebakan, klik sel, ...) paling besar segini setelah JSON. */
const MAX_MOVE_BYTES = 512;
// Langkah datang sesering ketukan pemain (Memory, Minesweeper): longgar per IP (satu kantor = satu IP).
const allowStep = limiter(10_000, 120);

export async function POST(req: Request) {
  if (crossSite(req.headers)) return json({ reason: "origin" }, 403);
  const game = new URL(req.url).searchParams.get("game");
  if (!isGame(game)) return json({ reason: "bad-game" }, 400);
  const v = VERIFIERS[game];
  if (!v?.sealed) return json({ reason: "not-sealed" }, 404);
  const text = await readCapped(req, MAX_SEALED_TOKEN + MAX_MOVE_BYTES + 512);
  if (text === null) return json({ reason: "too-large" }, 413);
  let b: { token?: unknown; move?: unknown; name?: unknown; key?: unknown };
  try {
    b = JSON.parse(text);
  } catch {
    return json({ reason: "bad-json" }, 400);
  }
  if (typeof b !== "object" || b === null || b.move === undefined) return json({ reason: "invalid" }, 400);
  if ((JSON.stringify(b.move)?.length ?? Infinity) > MAX_MOVE_BYTES) return json({ reason: "invalid" }, 400);
  const now = Date.now();
  const o = openSealed(b.token, game, v.ttlMs ?? DEFAULT_TTL_MS, now);
  if (!o.ok) return json({ reason: o.reason }, 400);
  const st = o.st;
  const sp = v.sealed;
  if (sp.draw && st.q === undefined) return json({ reason: "expired" }, 400);
  if (st.d || st.m.length >= sp.maxMoves) return json({ reason: "over" }, 409);
  // Jam server: bot tidak bisa memadatkan langkah (tiket boleh ditimbun, langkah tidak).
  const wait = sp.stepMs?.(st.o, st.m, b.move) ?? sp.minStepMs;
  if (now - st.l < wait) return json({ reason: "too-fast", waitMs: wait - (now - st.l) }, 429);
  if (!allowStep(clientIp(req.headers), now)) return json({ reason: "slow-down" }, 429);

  let r: StepResult | null;
  try {
    r = await sp.step(st.s, st.o, st.m, b.move, st.q);
  } catch {
    r = null;
  }
  if (!r) return json({ reason: "bad-move" }, 400);
  const nextState: SealedState = { ...st, m: [...st.m, b.move], l: now, f: st.f ?? now, ...(r.done ? { d: 1 as const } : {}) };
  if (seal(nextState).length > MAX_SEALED_TOKEN) return json({ reason: "too-large" }, 413);
  // Umpan balik baru dikirim SETELAH langkah dikunci: token lama tidak bisa menghasilkan umpan balik kedua.
  // Langkah pertama sekaligus mendaftarkan ronde ke nama pemain (dihitung ke plafon harian), SEBELUM umpan
  // baliknya terlihat: ronde gagal tidak bisa dibuang diam-diam, ronde menang tidak bisa dipindah nama.
  // Ronde yang tidak bisa didaftarkan tetap bisa dimainkan, hanya tidak masuk papan (`unranked`).
  let unranked: Exclude<StartStatus, "ok" | "stale"> | undefined;
  try {
    if (st.m.length === 0) {
      const name = cleanName(b.name);
      const s = await startRun({ nonce: st.n, hash: moveHash(b.move), game, name, key: playerKeyHash(b.key), cap: v.dailyCap ?? DEFAULT_DAILY_CAP });
      if (s === "stale") return json({ reason: "stale" }, 409);
      if (s === "ok") nextState.p = name!;
      else nextState.r = unranked = s;
    } else if (!(await advanceRun(st.n, st.m.length, moveHash(b.move)))) return json({ reason: "stale" }, 409);
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
  return json({ token: seal(nextState), feedback: r.feedback, ...(r.done ? { done: true } : {}), ...(unranked ? { unranked } : {}) });
}

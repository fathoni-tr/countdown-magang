import { clientIp, crossSite, MAX_BODY_BYTES } from "@/lib/chat/bus";
import { validate } from "@/lib/chat/moderation";
import { canonical, normalize, PROMPT_BY_ID, points, validKey } from "@/lib/krillion";
import { submit, top, warm } from "@/lib/krillion-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

// Rate limit sendiri: 1 permintaan/detik per IP (rateLimit milik chat 3 detik, terlalu lambat untuk game).
const MAX_IPS = 5000;
const lastHit = new Map<string, number>();
function allow(ip: string, now = Date.now()): boolean {
  const prev = lastHit.get(ip);
  if (prev !== undefined && now - prev < 1000) return false;
  if (lastHit.size >= MAX_IPS) {
    for (const [k, t] of lastHit) if (now - t >= 1000) lastHit.delete(k);
    if (lastHit.size >= MAX_IPS) return false;
  }
  lastHit.set(ip, now);
  return true;
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const warmIds = sp.get("warm");
  if (warmIds) {
    for (const w of warmIds.split(",").slice(0, 10)) if (Object.hasOwn(PROMPT_BY_ID, w)) warm(w);
    return json({ ok: true });
  }
  const id = sp.get("prompt");
  if (!id || !Object.hasOwn(PROMPT_BY_ID, id)) return json({ reason: "bad-prompt" }, 400);
  try {
    return json({ entries: await top(id, 10) });
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
}

export async function POST(req: Request) {
  if (crossSite(req.headers)) return json({ reason: "origin" }, 403);
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ reason: "too-large" }, 413);
  let b: { prompt?: unknown; answer?: unknown };
  try {
    b = JSON.parse(text);
  } catch {
    return json({ reason: "bad-json" }, 400);
  }
  if (typeof b.prompt !== "string" || !Object.hasOwn(PROMPT_BY_ID, b.prompt)) return json({ reason: "bad-prompt" }, 400);
  if (typeof b.answer !== "string" || b.answer.length > 200) return json({ reason: "invalid" }, 400);
  // Varian ejaan/singkatan dipetakan ke jawaban baku, jadi "jogja" dihitung sama dengan "yogyakarta".
  const key = canonical(b.prompt, normalize(b.answer));
  if (!validKey(key)) return json({ reason: "invalid" }, 400);
  if (!validate(key).ok) return json({ reason: "bad-word" }, 400);
  if (!allow(clientIp(req.headers))) return json({ reason: "slow-down" }, 429);
  try {
    const r = await submit(b.prompt, key);
    return json({
      key,
      approved: r.approved,
      points: r.approved ? points(r.count, r.total) : 0,
      count: r.count,
      total: r.total,
      ...(r.offline ? { offline: true } : {}),
    });
  } catch (e) {
    console.error("[krillion] POST:", e);
    return json({ reason: "unavailable" }, 503);
  }
}

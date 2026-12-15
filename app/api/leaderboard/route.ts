import { clientIp, MAX_BODY_BYTES, rateLimit } from "@/lib/chat/bus";
import { cleanName, GAMES, isGame, submit, top } from "@/lib/leaderboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function GET(req: Request) {
  const game = new URL(req.url).searchParams.get("game");
  if (!isGame(game)) return json({ reason: "bad-game" }, 400);
  try {
    return json({ entries: await top(game) });
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
}

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ reason: "too-large" }, 413);
  let b: { game?: unknown; name?: unknown; score?: unknown; best?: unknown };
  try {
    b = JSON.parse(text);
  } catch {
    return json({ reason: "bad-json" }, 400);
  }
  const name = cleanName(b.name);
  const score = b.score;
  if (!isGame(b.game) || !name) return json({ reason: "invalid" }, 400);
  if (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > GAMES[b.game].max)
    return json({ reason: "invalid-score" }, 400);
  // Ukuran kedua opsional; hanya diterima untuk game yang mendefinisikannya.
  let best: number | undefined;
  if (b.best !== undefined && b.best !== null) {
    const spec = GAMES[b.game].best;
    if (!spec || typeof b.best !== "number" || !Number.isInteger(b.best) || b.best < 0 || b.best > spec.max)
      return json({ reason: "invalid-score" }, 400);
    best = b.best;
  }
  // Skor hanya dikirim saat rekor naik, jadi jarang; batas ketat sudah cukup.
  if (!rateLimit(`lb:${clientIp(req.headers)}`)) return json({ reason: "slow-down" }, 429);
  try {
    await submit(b.game, name, score, best);
    return json({ ok: true });
  } catch {
    return json({ reason: "unavailable" }, 503);
  }
}

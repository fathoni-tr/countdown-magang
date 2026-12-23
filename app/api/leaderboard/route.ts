// Hanya baca. Skor masuk lewat /api/run (diverifikasi server); tidak ada POST di sini lagi.
import { clientIp } from "@/lib/chat/bus";
import { limiter } from "@/lib/http";
import { boardId, isGame, isLevel, top, topCache as cache } from "@/lib/leaderboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200, cacheControl = "no-store") =>
  Response.json(body, { status, headers: { "cache-control": cacheControl } });

// Tiga lapis supaya GET yang dibanjiri tidak diteruskan ke Supabase:
// 1. CDN Vercel menyimpan balasan sukses 10 detik (s-maxage) -> kebanyakan GET tidak sampai fungsi. Tanpa
//    stale-while-revalidate: dengan itu papan yang jarang dibuka menampilkan salinan sampai semenit lalu.
// 2. Cache per instance 5 detik per papan, apa pun query string tambahannya. ?fresh= (pemain yang baru
//    mengirim skor) memakai 1 detik dan tidak disimpan CDN: skornya bisa ditulis instance lain.
// 3. Rate limit per IP untuk yang lolos dua lapis di atas (longgar: satu kantor = satu IP).
// Supabase gagal -> sajikan salinan terakhir yang masih ada (stale) daripada 503.
const CACHE_MS = 5000;
const FRESH_MS = 1000;
const CDN = "public, s-maxage=10";
const allow = limiter(10_000, 100);

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const game = sp.get("game");
  if (!isGame(game)) return json({ reason: "bad-game" }, 400);
  const level = sp.get("level");
  if (level !== null && !isLevel(game, level)) return json({ reason: "bad-level" }, 400);
  const board = boardId(game, level);
  const fresh = sp.has("fresh");
  const cc = fresh ? "no-store" : CDN;
  const hit = cache.get(board);
  if (hit && Date.now() - hit.at < (fresh ? FRESH_MS : CACHE_MS)) return json({ entries: hit.entries }, 200, cc);
  if (!allow(clientIp(req.headers))) {
    if (hit) return json({ entries: hit.entries, stale: true });
    return json({ reason: "slow-down" }, 429);
  }
  try {
    const entries = await top(game, level);
    cache.set(board, { at: Date.now(), entries });
    return json({ entries }, 200, cc);
  } catch {
    if (hit) return json({ entries: hit.entries, stale: true });
    return json({ reason: "unavailable" }, 503);
  }
}

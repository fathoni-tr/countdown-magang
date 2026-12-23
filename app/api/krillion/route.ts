import { clientIp, crossSite, MAX_BODY_BYTES } from "@/lib/chat/bus";
import { validate } from "@/lib/chat/moderation";
import { limiter, readCapped } from "@/lib/http";
import { canonical, normalize, PROMPT_BY_ID, points, validKey } from "@/lib/krillion";
import { known, submit, top } from "@/lib/krillion-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200, cacheControl = "no-store") =>
  Response.json(body, { status, headers: { "cache-control": cacheControl } });

// Kiriman jawaban: rata-rata 1 per detik per IP (rateLimit milik chat 3 detik, terlalu lambat untuk game).
// Jendela 3 detik supaya "kirim -> konfirmasi koreksi" yang cepat tidak ditolak.
const allowPost = limiter(3000, 3, 5000);
// Kata yang belum resmi hanya dihitung sekali per IP per hari: tanpa ini satu pemain bisa meresmikan
// katanya sendiri dengan menekan Enter 3x (APPROVE_AT), karena ditolak tidak memakan giliran.
// shortcut: di memori per instance serverless; kalau perlu ketat, simpan pemilih per kata di database.
const allowRecord = limiter(86_400_000, 1, 10_000);
// Baca: CDN 10 detik + cache per instance 5 detik per prompt + rate limit per IP, sama seperti
// /api/leaderboard, supaya GET yang dibanjiri tidak sampai ke Supabase.
const allowGet = limiter(10_000, 100, 5000);
const CDN = "public, s-maxage=10, stale-while-revalidate=50";
const CACHE_MS = 5000;
const cache = new Map<string, { at: number; entries: Awaited<ReturnType<typeof top>> }>();

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  // ?warm= dulu memaksa tulis seed ke database dari GET publik. Seed sekarang hanya dibuat saat
  // jawaban pertama prompt itu dikirim / dibaca, jadi warm cukup dijawab tanpa kerja apa pun.
  if (sp.has("warm")) return json({ ok: true });
  const id = sp.get("prompt");
  if (!id || !Object.hasOwn(PROMPT_BY_ID, id)) return json({ reason: "bad-prompt" }, 400);
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return json({ entries: hit.entries }, 200, CDN);
  if (!allowGet(clientIp(req.headers))) {
    if (hit) return json({ entries: hit.entries, stale: true });
    return json({ reason: "slow-down" }, 429);
  }
  try {
    const entries = await top(id, 10);
    cache.set(id, { at: Date.now(), entries });
    return json({ entries }, 200, CDN);
  } catch {
    if (hit) return json({ entries: hit.entries, stale: true });
    return json({ reason: "unavailable" }, 503);
  }
}

/**
 * Balasan `status`:
 * - "ok": jawaban persis dan resmi, dicatat dan dinilai.
 * - "confirm": ketikan dikoreksi ke `suggestion`; belum dicatat. Klien mengirim ulang `suggestion` kalau setuju,
 *   atau { decline: true } kalau bukan itu maksudnya.
 * - "unknown": belum ada di daftar. Ditolak (tidak berpoin, giliran tidak terpakai) tetapi ketikannya dicatat.
 */
export async function POST(req: Request) {
  if (crossSite(req.headers)) return json({ reason: "origin" }, 403);
  const text = await readCapped(req, MAX_BODY_BYTES);
  if (text === null) return json({ reason: "too-large" }, 413);
  let b: { prompt?: unknown; answer?: unknown; decline?: unknown };
  try {
    b = JSON.parse(text);
  } catch {
    return json({ reason: "bad-json" }, 400);
  }
  if (typeof b.prompt !== "string" || !Object.hasOwn(PROMPT_BY_ID, b.prompt)) return json({ reason: "bad-prompt" }, 400);
  if (typeof b.answer !== "string" || b.answer.length > 200) return json({ reason: "invalid" }, 400);
  // Varian ejaan/singkatan dipetakan ke jawaban baku, jadi "jogja" dihitung sama dengan "yogyakarta".
  const typed = normalize(b.answer);
  const key = canonical(b.prompt, typed);
  if (!validKey(typed) || !validKey(key)) return json({ reason: "invalid" }, 400);
  // Jawaban bawaan selalu boleh: "anjing" makian di chat, tapi jawaban wajar untuk "hewan peliharaan". Ketikan
  // lain (termasuk koreksi yang ditolak, karena ketikan aslinya dicatat) tetap disaring.
  const official = Object.hasOwn(PROMPT_BY_ID[b.prompt].seeds, key) && (key === typed || b.decline !== true);
  if (!official && (!validate(typed).ok || !validate(key).ok)) return json({ reason: "bad-word" }, 400);
  const ip = clientIp(req.headers);
  if (!allowPost(ip)) return json({ reason: "slow-down" }, 429);
  try {
    const k = await known(b.prompt, key);
    let offline = !!k.offline;
    if (!k.known || (b.decline === true && key !== typed)) {
      if (allowRecord(`${ip}|${b.prompt}|${typed}`)) {
        offline = !!(await submit(b.prompt, typed)).offline || offline;
        cache.delete(b.prompt);
      }
      return json({ status: "unknown", key: typed, ...(offline ? { offline } : {}) });
    }
    if (key !== typed) return json({ status: "confirm", suggestion: key, ...(offline ? { offline } : {}) });
    const r = await submit(b.prompt, key);
    cache.delete(b.prompt);
    // Hanya bisa terjadi kalau database putus di antara dua langkah: jangan habiskan giliran pemain.
    if (!r.approved) return json({ reason: "unavailable" }, 503);
    return json({
      status: "ok",
      key,
      points: points(r.count, r.total),
      count: r.count,
      total: r.total,
      ...(r.offline ? { offline: true } : {}),
    });
  } catch (e) {
    console.error("[krillion] POST:", e);
    return json({ reason: "unavailable" }, 503);
  }
}

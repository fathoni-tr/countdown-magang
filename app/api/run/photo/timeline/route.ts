// Foto ronde GeoGuesser Timeline TERSEGEL: GET /api/run/photo/timeline?k=<ronde>&t=<token>. URL Wikimedia
// (nama berkasnya sering memuat tanggalnya) tidak dikirim ke klien; server membuka token, mengambil foto
// ronde k dari seed rahasia, lalu meneruskan isi gambarnya. Hanya ronde k <= langkah di token.
import { clientIp } from "@/lib/chat/bus";
import { ROUNDS, type Shot } from "@/lib/geotimeline";
import { limiter } from "@/lib/http";
import { VERIFIERS } from "@/lib/runs/registry";
import { openSealed } from "@/lib/runs/sealed";
import { DEFAULT_TTL_MS } from "@/lib/runs/ticket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GAME = "geotimeline";
const MAX_BYTES = 3 * 1024 * 1024;
const allow = limiter(10_000, 60);
// Sekali ambil dari Wikimedia per foto per proses (±40 foto, masing-masing ratusan KB).
const cache = new Map<string, Promise<{ body: ArrayBuffer; type: string } | null>>();

const fail = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

async function fetchPhoto(url: string): Promise<{ body: ArrayBuffer; type: string } | null> {
  const r = await fetch(url, { headers: { "user-agent": "intern-countdown/1.0 (GeoGuesser Timeline photo proxy)" }, signal: AbortSignal.timeout(8000) });
  const type = r.headers.get("content-type") ?? "";
  if (!r.ok || !type.startsWith("image/")) return null;
  const body = await r.arrayBuffer();
  return body.byteLength <= MAX_BYTES ? { body, type } : null;
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const k = Number(sp.get("k"));
  if (!Number.isInteger(k) || k < 0 || k >= ROUNDS) return fail(400);
  if (!allow(clientIp(req.headers))) return fail(429);
  const o = openSealed(sp.get("t"), GAME, VERIFIERS[GAME]?.ttlMs ?? DEFAULT_TTL_MS);
  if (!o.ok || !o.st.q || k > o.st.m.length) return fail(400);
  const { photo: url } = (o.st.q as Shot[])[k];
  let p = cache.get(url);
  if (!p) {
    p = fetchPhoto(url).catch(() => null);
    cache.set(url, p);
  }
  const photo = await p;
  if (!photo) {
    cache.delete(url);
    return fail(502);
  }
  return new Response(photo.body, { headers: { "content-type": photo.type, "cache-control": "private, max-age=3600" } });
}

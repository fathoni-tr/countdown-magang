import { allowStreamOpen, clientIp, crossSite, MAX_BODY_BYTES, publish, rateLimit, subscribe } from "@/lib/chat/bus";
import { readCapped } from "@/lib/http";
import { validate } from "@/lib/chat/moderation";
import type { ChatError } from "@/lib/chat/protocol";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Batas durasi fungsi Vercel; 300 detik adalah plafon paket Hobby dengan Fluid
// compute. Koneksi tetap putus di sini, tapi EventSource menyambung ulang
// sendiri dan pesan cuma hidup 5 detik, jadi kerugiannya paling satu gelembung
// tiap 5 menit.
export const maxDuration = 300;

const enc = new TextEncoder();

/** Tolakan kecil seragam. no-store: jangan sampai proxy menyimpan 429/503. */
const reject = (status: number, reason: ChatError, extra?: Record<string, string>) =>
  Response.json({ reason }, { status, headers: { "cache-control": "no-store", ...extra } });

export function GET(req: Request) {
  let off: (() => void) | null = null;
  let ping: ReturnType<typeof setInterval> | undefined;
  let deliver: ((s: string) => void) | null = null;

  function stop() {
    off?.();
    off = null;
    deliver = null;
    clearInterval(ping);
  }

  const ip = clientIp(req.headers);
  if (!allowStreamOpen(ip)) return reject(429, "rate", { "retry-after": "30" });
  // Daftar dulu SEBELUM membuat stream: kalau plafon penuh, tolak dengan 503
  // biasa supaya tidak ada stream setengah jadi yang menahan memori.
  off = subscribe((m) => deliver?.(`data: ${JSON.stringify(m)}\n\n`), ip);
  if (!off) return reject(503, "busy", { "retry-after": "30" });

  const stream = new ReadableStream({
    start(c) {
      deliver = (s: string) => {
        try {
          c.enqueue(enc.encode(s));
        } catch {
          stop(); // stream sudah ditutup klien
        }
      };
      // Komentar berkala menahan proxy memutus koneksi yang diam.
      ping = setInterval(() => deliver?.(": ping\n\n"), 15_000);
      deliver(": ok\n\n");
    },
    cancel: stop,
  });

  // Pengaman kedua: tidak semua runtime memanggil cancel saat klien pergi.
  req.signal.addEventListener("abort", stop, { once: true });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

export async function POST(req: Request) {
  if (crossSite(req.headers)) return reject(403, "origin");

  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return reject(415, "content-type");

  const raw = await readCapped(req, MAX_BODY_BYTES);
  if (raw === null) return reject(413, "too-large");

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reject(400, "bad-json");
  }

  const v = validate((body as { text?: unknown } | null)?.text);
  if (!v.ok) return reject(400, v.reason);

  if (!rateLimit(clientIp(req.headers))) return reject(429, "rate", { "retry-after": "3" });

  publish(v.text);
  return new Response(null, { status: 204 });
}

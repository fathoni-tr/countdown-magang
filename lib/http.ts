// Bantuan kecil untuk route API: baca body berplafon dan rate limit per kunci (biasanya IP).

/** Body dibaca dengan plafon byte. Content-Length bisa dibohongi atau tidak ada
    (chunked), jadi hitungan dilakukan sambil membaca, bukan dari header. null = kebesaran. */
export async function readCapped(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length")) > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Rate limit jendela tetap: maks `max` hit per `windowMs` per kunci. Kalau jumlah kunci melewati
 * `maxKeys` (banjir dari banyak IP), kunci TERTUA dibuang -- bukan semua orang ditolak seperti
 * dulu. Penyerang dengan IP sangat banyak paling mereset jendelanya sendiri, pemain lain tetap jalan.
 *
 * shortcut: per instance serverless (reset saat cold start, tidak dibagi antar instance). Batas
 * yang benar-benar global ada di database (plafon harian submit_run); pindah ke Redis/Upstash
 * kalau situs ini mulai diserang serius.
 */
export function limiter(windowMs: number, max: number, maxKeys = 10_000) {
  const hits = new Map<string, { start: number; n: number }>();
  return (key: string, now = Date.now()): boolean => {
    const h = hits.get(key);
    if (h && now - h.start < windowMs) {
      if (h.n >= max) return false;
      h.n++;
      return true;
    }
    if (h) hits.delete(key); // sisip ulang supaya urutan Map = urutan jendela dimulai
    else if (hits.size >= maxKeys) {
      for (const [k, v] of hits) {
        if (hits.size < maxKeys && now - v.start < windowMs) break;
        hits.delete(k);
      }
    }
    hits.set(key, { start: now, n: 1 });
    return true;
  };
}

// Potongan bendera untuk Flagle tersegel (hanya server). Bendera flagcdn (PNG) dimuat server, diletakkan
// "object-contain" di kanvas 3:2 seperti tampilan klien, lalu dipotong 2x3 ubin dan dikirim sebagai data URL.
// Klien hanya menerima ubin yang sudah terbuka, tanpa kode/URL negara. PNG dibaca/ditulis sendiri (node:zlib)
// supaya tidak butuh pustaka gambar.
import { deflateSync, inflateSync } from "node:zlib";
import { flagUrl } from "./guess";

/** Kanvas ubin: 2 kolom x 3 baris, rasio ~3:2 seperti kotak bendera di klien. */
export const CANVAS_W = 480;
export const CANVAS_H = 321;
const TW = CANVAS_W / 2;
const TH = CANVAS_H / 3;

export type Img = { w: number; h: number; px: Uint8Array };

/** PNG -> RGBA 8-bit. Dukung tipe warna 0/2/3/4/6, kedalaman 8 (dan 1/2/4 untuk abu/palet), tanpa interlace. */
export function decodePng(buf: Uint8Array): Img | null {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) return null;
  let p = 8, w = 0, h = 0, depth = 0, type = 0, inter = 0;
  let pal: Buffer | null = null, trns: Buffer | null = null;
  const idat: Buffer[] = [];
  while (p + 8 <= b.length) {
    const len = b.readUInt32BE(p);
    const kind = b.toString("latin1", p + 4, p + 8);
    const data = b.subarray(p + 8, p + 8 + len);
    if (kind === "IHDR") [w, h, depth, type, inter] = [data.readUInt32BE(0), data.readUInt32BE(4), data[8], data[9], data[12]];
    else if (kind === "PLTE") pal = data;
    else if (kind === "tRNS") trns = data;
    else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    p += 12 + len;
  }
  const ch = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!ch || inter || !w || !h || w > 4096 || h > 4096) return null;
  if (depth !== 8 && !(depth < 8 && (type === 0 || type === 3) && [1, 2, 4].includes(depth))) return null;
  if (type === 3 && !pal) return null;
  const bpp = Math.max(1, (ch * depth) >> 3);
  const stride = Math.ceil((w * ch * depth) / 8);
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length < h * (stride + 1)) return null;
  const px = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  const max = (1 << depth) - 1;
  for (let y = 0; y < h; y++) {
    const at = y * (stride + 1);
    const f = raw[at];
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const up = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = raw[at + 1 + i];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      } else if (f !== 0) return null;
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let r: number, g: number, bl: number, al = 255;
      if (depth < 8) {
        const per = 8 / depth;
        const s = (cur[Math.floor(x / per)] >> (8 - depth * ((x % per) + 1))) & max;
        if (type === 3) [r, g, bl, al] = [pal![s * 3] ?? 0, pal![s * 3 + 1] ?? 0, pal![s * 3 + 2] ?? 0, trns?.[s] ?? 255];
        else r = g = bl = Math.round((s * 255) / max);
      } else if (type === 3) {
        const s = cur[x];
        [r, g, bl, al] = [pal![s * 3] ?? 0, pal![s * 3 + 1] ?? 0, pal![s * 3 + 2] ?? 0, trns?.[s] ?? 255];
      } else if (type === 0) r = g = bl = cur[x];
      else if (type === 4) [r, g, bl, al] = [cur[x * 2], cur[x * 2], cur[x * 2], cur[x * 2 + 1]];
      else if (type === 2) [r, g, bl] = [cur[x * 3], cur[x * 3 + 1], cur[x * 3 + 2]];
      else [r, g, bl, al] = [cur[x * 4], cur[x * 4 + 1], cur[x * 4 + 2], cur[x * 4 + 3]];
      px[o] = r;
      px[o + 1] = g;
      px[o + 2] = bl;
      px[o + 3] = al;
    }
    [prev, cur] = [cur, prev];
  }
  return { w, h, px };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** RGBA 8-bit -> PNG (filter 0, deflate). */
export function encodePng(img: Img): Buffer {
  const { w, h, px } = img;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const chunk = (kind: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(kind, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Letakkan gambar di kanvas CANVAS_W x CANVAS_H (object-contain, tengah, sisa transparan), sampel bilinear. */
export function fitCanvas(src: Img): Img {
  const s = Math.min(CANVAS_W / src.w, CANVAS_H / src.h);
  const dw = Math.max(1, Math.round(src.w * s));
  const dh = Math.max(1, Math.round(src.h * s));
  const ox = Math.floor((CANVAS_W - dw) / 2);
  const oy = Math.floor((CANVAS_H - dh) / 2);
  const px = new Uint8Array(CANVAS_W * CANVAS_H * 4);
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(src.h - 1, Math.max(0, (y + 0.5) / s - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(src.h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(src.w - 1, Math.max(0, (x + 0.5) / s - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(src.w - 1, x0 + 1), tx = fx - x0;
      const o = ((oy + y) * CANVAS_W + ox + x) * 4;
      for (let k = 0; k < 4; k++) {
        const v = (a: number, c: number) => src.px[(a * src.w + c) * 4 + k];
        const top = v(y0, x0) * (1 - tx) + v(y0, x1) * tx;
        const bot = v(y1, x0) * (1 - tx) + v(y1, x1) * tx;
        px[o + k] = Math.round(top * (1 - ty) + bot * ty);
      }
    }
  }
  return { w: CANVAS_W, h: CANVAS_H, px };
}

/** Ubin i (0..5, baris demi baris: 2 kolom x 3 baris) dari kanvas. */
export function cropTile(c: Img, i: number): Img {
  const x0 = (i % 2) * TW;
  const y0 = Math.floor(i / 2) * TH;
  const px = new Uint8Array(TW * TH * 4);
  for (let y = 0; y < TH; y++) px.set(c.px.subarray(((y0 + y) * c.w + x0) * 4, ((y0 + y) * c.w + x0 + TW) * 4), y * TW * 4);
  return { w: TW, h: TH, px };
}

/** Sumber PNG bendera (bisa diganti di tes). */
export const flagSource = {
  async load(code: string): Promise<Uint8Array | null> {
    const r = await fetch(flagUrl(code, 640), { signal: AbortSignal.timeout(5000) });
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  },
};

// PNG sumber disimpan per negara (kecil, ±5-30 KB); gagal tidak disimpan supaya dicoba lagi.
const files = new Map<string, Promise<Uint8Array | null>>();

/** Data URL PNG ubin `i` bendera `code`, atau null bila gambar tidak bisa dimuat/dibaca. */
export async function flagTile(code: string, i: number): Promise<string | null> {
  if (!Number.isInteger(i) || i < 0 || i > 5) return null;
  let f = files.get(code);
  if (!f) {
    f = flagSource.load(code).catch(() => null);
    files.set(code, f);
  }
  const buf = await f;
  if (!buf) {
    files.delete(code);
    return null;
  }
  try {
    const img = decodePng(buf);
    return img ? `data:image/png;base64,${encodePng(cropTile(fitCanvas(img), i)).toString("base64")}` : null;
  } catch {
    return null;
  }
}

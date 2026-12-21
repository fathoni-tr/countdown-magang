import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { COUNTRIES, byCode } from "../lib/geo/countries";
import { FLAGLE, HINT_AFTER, MAX_GUESSES, TILES, flagleFromSeed, isFlagleF, newFlagle, shuffle, type FlagleF } from "../lib/flagle";
import { CANVAS_H, CANVAS_W, cropTile, decodePng, encodePng, fitCanvas, flagSource, type Img } from "../lib/geo/flagtile";
import { verifier } from "../lib/runs/games/flagle";
import type { GuessFeedback } from "../lib/runs/guess";

const mulberry32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

assert.equal(MAX_GUESSES, 6);
assert.equal(TILES, 6);

// Acak tetap permutasi yang sah.
const acak = shuffle([0, 1, 2, 3, 4, 5], mulberry32(3));
assert.deepEqual([...acak].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5]);

// Soal baru: bukan negara sebelumnya, 6 ubin.
for (let i = 0; i < 100; i++) {
  const s = newFlagle("ID", mulberry32(i + 1));
  assert.notEqual(s.code, "ID");
  assert.ok(byCode.has(s.code));
  assert.deepEqual([...s.order].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5]);
}

// ---------- PNG: baca/tulis sendiri ----------
const rgba = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]): Img => {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(f(x, y), (y * w + x) * 4);
  return { w, h, px };
};
const img = rgba(5, 3, (x, y) => [x * 50, y * 80, 7, 255 - x]);
assert.deepEqual(decodePng(encodePng(img)), img, "RGBA bolak-balik");

/** PNG mentah buatan tangan (untuk tipe palet + filter yang tidak dibuat encodePng). */
function rawPng(w: number, h: number, depth: number, type: number, rows: number[][], plte?: number[], trns?: number[]): Uint8Array {
  const chunk = (kind: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(kind, 4, "latin1");
    return Buffer.concat([head, data, Buffer.alloc(4)]); // CRC tidak diperiksa decoder
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([depth, type, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...(plte ? [chunk("PLTE", Buffer.from(plte))] : []),
    ...(trns ? [chunk("tRNS", Buffer.from(trns))] : []),
    chunk("IDAT", deflateSync(Buffer.from(rows.flat()))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
// Palet 2-bit, 4x2: baris 0 filter None [0,1,2,3], baris 1 filter Up (+0 = sama), indeks 3 transparan sebagian.
const PAL = [255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9];
const pal = decodePng(rawPng(4, 2, 2, 3, [[0, 0b00011011], [2, 0]], PAL, [255, 255, 255, 100]))!;
assert.deepEqual([...pal.px.subarray(0, 16)], [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 100]);
assert.deepEqual([...pal.px.subarray(16)], [...pal.px.subarray(0, 16)], "filter Up");
// Palet 8-bit, filter Sub dan Paeth.
const sub = decodePng(rawPng(3, 2, 8, 3, [[1, 1, 1, 0], [4, 1, 0, 0]], PAL))!;
// Sub: [1, 2, 2]; Paeth baris 2: x0 = 1 + up(1) = 2, x1 = 0 + paeth(a=2, b=2, c=1)=2 -> 2, x2 = 0 + paeth(2, 2, 2) = 2.
assert.deepEqual([...sub.px.subarray(0, 12)], [0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255]);
assert.deepEqual([...sub.px.subarray(12)], [0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255]);
assert.equal(decodePng(new Uint8Array([1, 2, 3])), null, "bukan PNG");

// Bendera 640x427 (kiri merah, kanan biru) -> kanvas 3:2 -> 6 ubin 2x3.
const flag = rgba(640, 320, (x) => (x < 320 ? [200, 0, 0, 255] : [0, 0, 200, 255]));
const canvas = fitCanvas(flag);
assert.deepEqual([canvas.w, canvas.h], [CANVAS_W, CANVAS_H]);
const t0 = cropTile(canvas, 0);
const t1 = cropTile(canvas, 1);
const mid = (t: Img) => [...t.px.subarray(((t.h >> 1) * t.w + (t.w >> 1)) * 4, ((t.h >> 1) * t.w + (t.w >> 1)) * 4 + 4)];
assert.deepEqual(mid(t0), [200, 0, 0, 255], "ubin kiri atas merah");
assert.deepEqual(mid(t1), [0, 0, 200, 255], "ubin kanan atas biru");
assert.equal(t0.px[3], 0, "sisa letterbox transparan");

// ---------- ronde (sama untuk server tersegel & klien offline) ----------
async function rounds() {
  const sp = FLAGLE.sealed!;
  assert.ok(sp.minStepMs >= 1000 && sp.maxMoves === MAX_GUESSES && FLAGLE.dailyCap === 60);
  const step = async (v: typeof FLAGLE, seed: number, moves: string[], m: unknown) =>
    (await v.sealed!.step(seed, "", moves, m))?.feedback as GuessFeedback<FlagleF> | undefined;
  const seed = 31337;
  const s = flagleFromSeed(seed);
  const wrong = COUNTRIES.map((c) => c.code).filter((c) => c !== s.code);
  const moves: string[] = [];
  for (let k = 0; k < 5; k++) {
    const fb = (await step(FLAGLE, seed, moves, wrong[k]))!;
    assert.ok(isFlagleF(fb.f) && !fb.done && fb.answer === undefined, "jawaban tidak bocor");
    assert.equal(fb.f.tile, s.order[k], "tebakan salah ke-k membuka ubin order[k]");
    assert.equal(fb.f.hint, k + 1 >= HINT_AFTER ? byCode.get(s.code)!.region : undefined);
    assert.equal(fb.f.src, undefined, "versi bersama tidak memuat gambar");
    moves.push(wrong[k]);
  }
  const lose = (await step(FLAGLE, seed, moves, wrong[5]))!;
  assert.deepEqual([lose.won, lose.done, lose.answer, lose.f.tile], [false, true, s.code, undefined]);
  const win = (await step(FLAGLE, seed, moves.slice(0, 2), s.code))!;
  assert.deepEqual([win.won, win.done, win.answer, win.f.km], [true, true, s.code, 0]);
  assert.equal(await step(FLAGLE, seed, moves, moves[0]), undefined, "tebakan ulang ditolak");
  assert.equal(await step(FLAGLE, seed, [], "ZZ"), undefined);

  // Server: ubin yang terbuka ikut sebagai data URL PNG (tanpa kode/URL negara).
  const loaded: string[] = [];
  flagSource.load = async (code) => (loaded.push(code), encodePng(flag));
  const srv = (await step(verifier!, seed, [], wrong[0]))!;
  assert.deepEqual(loaded, [s.code]);
  assert.ok(srv.f.src?.startsWith("data:image/png;base64,") && isFlagleF(srv.f));
  const tile = decodePng(Buffer.from(srv.f.src!.split(",")[1], "base64"))!;
  assert.deepEqual([tile.w, tile.h], [CANVAS_W / 2, CANVAS_H / 3]);
  assert.ok(!JSON.stringify(srv).includes(`/${s.code.toLowerCase()}.png`) && !JSON.stringify(srv).includes(`"${s.code}"`));
  // Gambar gagal dimuat: ronde tetap jalan tanpa src.
  const seed2 = [...Array(500).keys()].find((x) => flagleFromSeed(x).code !== s.code)!;
  flagSource.load = async () => null;
  const nosrc = (await step(verifier!, seed2, [], flagleFromSeed(seed2).code === "ID" ? "FR" : "ID"))!;
  assert.ok(nosrc.f.tile !== undefined && nosrc.f.src === undefined);
  console.log("semua tes Flagle lulus");
}
void rounds();

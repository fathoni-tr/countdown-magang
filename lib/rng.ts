// PRNG kecil ber-seed (mulberry32). Dipakai game yang butuh susunan acak tapi
// harus bisa diulang: pelat Ishihara dan jalan Flappy Rupiah.
//
// Seed teks (ronde tersegel, lib/runs/sealed.ts) = 128 bit: papan yang terlihat tidak bisa dipakai
// menebak seed-nya dengan mencoba semua kemungkinan (32 bit = hitungan menit).

/** Angka 32 bit (tiket terbuka, main offline) atau teks 128 bit (ronde tersegel). */
export type Seed = number | string;

/** Seed turunan (per level, per petunjuk, ...) yang tetap menyimpan semua bit seed asal. */
export const subSeed = (seed: Seed, salt: number): Seed =>
  typeof seed === "number" ? (seed ^ salt) >>> 0 : `${seed}:${salt >>> 0}`;

/** Teks -> keadaan 128 bit (cyrb128) -> sfc32. */
function textRng(s: string): () => number {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (((c << 21) | (c >>> 11)) + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 16; i++) next();
  return next;
}

export function rng(seed: Seed): () => number {
  if (typeof seed === "string") return textRng(seed);
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

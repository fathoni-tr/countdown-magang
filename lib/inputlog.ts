// Rekaman input per langkah tetap untuk game real-time yang diputar ulang server
// (pacman, blockbreaker, spaceinvaders). Satu "langkah" = satu panggilan fungsi step murni.
//
// Input satu langkah = beberapa bilangan bulat kecil (mis. tombol yang ditahan, posisi papan).
// Yang dicatat hanya PERUBAHAN: tiap catatan = selisih langkah sejak catatan sebelumnya + medan
// mana yang berubah + selisih nilainya. Semuanya ditulis sebagai varint dalam huruf base64url,
// jadi satu perubahan biasanya cuma 2-3 karakter.
//
// Format satu catatan:
//   varint(selisihLangkah * 2^F + mask)   F = jumlah medan, bit i mask = medan i berubah
//   untuk tiap bit mask (dari kecil): varint(zigzag(nilaiBaru - nilaiLama))
// Varint: 5 bit data per karakter, bit 32 = masih ada lanjutan (little-endian).

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VAL = new Int8Array(128).fill(-1);
for (let i = 0; i < ABC.length; i++) VAL[ABC.charCodeAt(i)] = i;
/** Varint paling panjang yang diterima (7 x 5 bit = 35 bit). */
const MAX_VARINT = 7;

function writeVarint(out: string[], v: number) {
  do {
    const low = v % 32;
    v = Math.floor(v / 32);
    out.push(ABC[v > 0 ? low + 32 : low]!);
  } while (v > 0);
}

const zig = (n: number) => (n >= 0 ? n * 2 : -n * 2 - 1);
const unzig = (z: number) => (z % 2 === 1 ? -(z + 1) / 2 : z / 2);

/** Perekam di klien: panggil push() sekali per langkah, berurutan, dengan input langkah itu. */
export class InputLog {
  private readonly parts: string[] = [];
  private readonly prev: number[];
  private last = -1;

  constructor(
    private readonly fields: number,
    init: readonly number[] = Array(fields).fill(0),
  ) {
    this.prev = init.slice();
  }

  /** Catat input yang dipakai langkah `step` (0, 1, 2, ...). Tidak berubah = tidak ditulis. */
  push(step: number, vals: readonly number[]) {
    let mask = 0;
    for (let i = 0; i < this.fields; i++) if (vals[i] !== this.prev[i]) mask |= 1 << i;
    if (!mask) return;
    writeVarint(this.parts, (step - this.last) * 2 ** this.fields + mask);
    for (let i = 0; i < this.fields; i++) {
      if (!(mask & (1 << i))) continue;
      writeVarint(this.parts, zig(vals[i]! - this.prev[i]!));
      this.prev[i] = vals[i]!;
    }
    this.last = step;
  }

  toString(): string {
    return this.parts.join("");
  }
}

export type LogSpec = {
  fields: number;
  /** Nilai awal tiap medan (default semua 0). */
  init?: readonly number[];
  /** Rentang sah tiap medan (inklusif). Nilai di luar rentang = rekaman ditolak. */
  min: readonly number[];
  max: readonly number[];
};

/**
 * Baca rekaman dari klien (TIDAK tepercaya). Hasil: daftar perubahan { step, vals } dengan step
 * naik tegas dan semuanya < `steps`; null kalau rusak, kepanjangan, atau nilainya di luar rentang.
 */
export function readLog(
  log: unknown,
  spec: LogSpec,
  steps: number,
  maxChars: number,
): { step: number; vals: number[] }[] | null {
  if (typeof log !== "string" || log.length > maxChars) return null;
  const F = spec.fields;
  const span = 2 ** F;
  const cur = spec.init ? spec.init.slice() : Array<number>(F).fill(0);
  const out: { step: number; vals: number[] }[] = [];
  let pos = 0;
  const varint = (): number => {
    let v = 0;
    let mul = 1;
    for (let k = 0; k < MAX_VARINT; k++) {
      if (pos >= log.length) return -1;
      const c = log.charCodeAt(pos++);
      const d = c < 128 ? VAL[c]! : -1;
      if (d < 0) return -1;
      v += (d & 31) * mul;
      if (d < 32) return v;
      mul *= 32;
    }
    return -1;
  };
  let at = -1;
  while (pos < log.length) {
    const head = varint();
    if (head < 0) return null;
    const mask = head % span;
    const delta = (head - mask) / span;
    if (mask === 0 || delta < 1) return null;
    at += delta;
    if (at >= steps) return null;
    for (let i = 0; i < F; i++) {
      if (!(mask & (1 << i))) continue;
      const z = varint();
      if (z < 0) return null;
      const v = cur[i]! + unzig(z);
      if (!(v >= spec.min[i]! && v <= spec.max[i]!)) return null;
      cur[i] = v;
    }
    out.push({ step: at, vals: cur.slice() });
  }
  return out;
}

/** Bentuk kiriman ronde real-time: jumlah langkah + rekaman input. */
export type StepRun = { steps: number; log: string };

/**
 * Pemeriksaan murah sebelum memutar ulang: jumlah langkah bulat 1..maxSteps dan tidak lebih cepat
 * dari waktu nyata sejak tiket dibuat (+10% untuk jam/timer browser, +1 detik untuk jeda jaringan).
 */
export function plausibleSteps(steps: unknown, stepMs: number, maxSteps: number, ageMs: number): steps is number {
  if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > maxSteps) return false;
  return steps * stepMs <= ageMs * 1.1 + 1000;
}

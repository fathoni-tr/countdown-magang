// Logika Simon murni: urutan, pemeriksaan input, tempo, dan pemetaan tombol.
// Tata letak klasik: hijau kiri atas, merah kanan atas, kuning kiri bawah,
// biru kanan bawah.

export type Pad = 0 | 1 | 2 | 3;
export const GREEN: Pad = 0;
export const RED: Pad = 1;
export const YELLOW: Pad = 2;
export const BLUE: Pad = 3;

export const PADS = [
  { name: "Hijau", note: "E4", freq: 329.63 },
  { name: "Merah", note: "C♯4", freq: 277.18 },
  { name: "Kuning", note: "A3", freq: 220.0 },
  { name: "Biru", note: "E3", freq: 164.81 },
] as const;

/** Nada salah: dengung rendah, seperti mesin aslinya. */
export const BUZZ_FREQ = 42;

/** Batas waktu menunggu tekanan berikutnya (ms). */
export const INPUT_TIMEOUT = 5000;
/** Kesempatan per permainan di mode biasa; mode ketat = 1. */
export const CHANCES = 3;
export const MAX_LEVEL = 500;

/**
 * Tempo pemutaran: nada makin pendek seiring panjang urutan
 * (klasik: 1–5 lambat, 6–13 sedang, 14+ cepat).
 */
export function timing(length: number): { on: number; gap: number } {
  if (length <= 5) return { on: 420, gap: 80 };
  if (length <= 13) return { on: 320, gap: 60 };
  if (length <= 31) return { on: 220, gap: 50 };
  return { on: 170, gap: 40 };
}

/** Lama satu kali putar urutan (ms), untuk uji dan penjadwalan. */
export function playbackDuration(length: number): number {
  const { on, gap } = timing(length);
  return length * (on + gap);
}

export function extend(seq: readonly Pad[], rand: () => number = Math.random): Pad[] {
  return [...seq, Math.min(3, Math.floor(rand() * 4)) as Pad];
}

export type Verdict = "ok" | "done" | "wrong";
/** Periksa tekanan ke-`pos` (0-based). "done" = seluruh urutan selesai. */
export function check(seq: readonly Pad[], pos: number, pad: Pad): Verdict {
  if (seq[pos] !== pad) return "wrong";
  return pos === seq.length - 1 ? "done" : "ok";
}

/**
 * Tombol keyboard -> pad. Q W / A S dan 1 2 / 3 4 meniru letak pad.
 * Panah berputar searah jarum jam dari kiri atas: ↑ hijau, → merah, ↓ biru, ← kuning.
 */
export function keyToPad(key: string): Pad | null {
  switch (key.toLowerCase()) {
    case "q":
    case "1":
    case "arrowup":
      return GREEN;
    case "w":
    case "2":
    case "arrowright":
      return RED;
    case "a":
    case "3":
    case "arrowleft":
      return YELLOW;
    case "s":
    case "4":
    case "arrowdown":
      return BLUE;
    default:
      return null;
  }
}

// Minesweeper gaya Google: tiga tingkat, klik pertama selalu aman dan membuka
// area, chord di angka yang benderanya pas. Aturan buka/tandai/chord memakai
// fungsi generik di lib/games.ts (ukuran dibaca dari grid); berkas ini
// menambah tingkat baru, generator ber-seed, dan urutan animasi ranjau.
import { msChord, msEmpty, msFlag, msReveal, msWon, type MineCell } from "./games";
import { rng } from "./rng";

export { msChord, msEmpty, msFlag, msReveal, msWon, rng, type MineCell };

export type Level = { id: "mudah" | "sedang" | "sulit"; name: string; w: number; h: number; mines: number };

export const LEVELS: readonly Level[] = [
  { id: "mudah", name: "Mudah", w: 10, h: 8, mines: 10 },
  { id: "sedang", name: "Sedang", w: 18, h: 14, mines: 40 },
  { id: "sulit", name: "Sulit", w: 24, h: 20, mines: 99 },
];

/** Id tersimpan -> level; id lama (pemula/menengah/ahli) ikut dipetakan. */
export function levelOf(id: string | null): Level {
  const legacy: Record<string, Level["id"]> = { pemula: "mudah", menengah: "sedang", ahli: "sulit" };
  const key = id && (legacy[id] ?? id);
  return LEVELS.find((l) => l.id === key) ?? LEVELS[0];
}

/**
 * Pasang ranjau menjauhi sel pertama DAN 8 tetangganya, jadi klik pertama
 * selalu angka 0 dan langsung membuka area. Pengacakan Fisher-Yates atas sel
 * yang boleh, bukan coba-ulang, jadi waktunya tetap walau papan padat.
 */
export function generate(lv: { w: number; h: number; mines: number }, safeR: number, safeC: number, rand: () => number = Math.random): MineCell[][] {
  const g = msEmpty({ id: "", name: "", ...lv });
  const pool: number[] = [];
  for (let r = 0; r < lv.h; r++)
    for (let c = 0; c < lv.w; c++) if (Math.abs(r - safeR) > 1 || Math.abs(c - safeC) > 1) pool.push(r * lv.w + c);
  const n = Math.min(lv.mines, pool.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rand() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    const p = pool[i];
    g[Math.floor(p / lv.w)][p % lv.w].mine = true;
  }
  for (let r = 0; r < lv.h; r++)
    for (let c = 0; c < lv.w; c++) {
      let k = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) if (g[r + dr]?.[c + dc]?.mine) k++;
      g[r][c].adjacent = g[r][c].mine ? 0 : k;
    }
  return g;
}

export const flagCount = (g: MineCell[][]) => g.reduce((s, row) => s + row.filter((c) => c.flagged).length, 0);

/**
 * Urutan ranjau saat kalah: yang terinjak dulu, sisanya acak (seperti Google,
 * satu per satu). Bendera yang benar tidak ikut dibuka.
 */
export function mineOrder(g: MineCell[][], hitR: number, hitC: number, rand: () => number = Math.random): [number, number][] {
  const rest: [number, number][] = [];
  g.forEach((row, r) =>
    row.forEach((c, cc) => {
      if (c.mine && !c.flagged && !(r === hitR && cc === hitC)) rest.push([r, cc]);
    }),
  );
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return g[hitR]?.[hitC]?.mine ? [[hitR, hitC], ...rest] : rest;
}

/** Sel ranjau yang terinjak terakhir (setelah klik / chord). */
export function hitMine(g: MineCell[][]): [number, number] | null {
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c].mine && g[r][c].revealed) return [r, c];
  return null;
}

/** Menang: semua ranjau sisanya otomatis diberi bendera, seperti Google. */
export const flagAll = (g: MineCell[][]): MineCell[][] =>
  g.map((row) => row.map((c) => (c.mine ? { ...c, flagged: true } : c)));

/** Warna ranjau Google: tiap ranjau dapat satu warna dari palet ini. */
export const MINE_COLORS = ["#db3236", "#f4840d", "#f4c20d", "#008744", "#48e6f1", "#4885ed", "#b648f2", "#ed44b5"] as const;

/** Warna angka 1..8. */
export const NUM_COLORS = ["", "#1976d2", "#388e3c", "#d32f2f", "#7b1fa2", "#ff8f00", "#0097a7", "#424242", "#9e9e9e"] as const;

/** Rekor per level: angka detik, 0 = belum ada. */
export const bestKey = (id: Level["id"]) => `mines-best-${id}`;

/** Rekor baru kalau belum ada atau lebih cepat. */
export const isBetter = (prev: number, t: number) => prev <= 0 || t < prev;

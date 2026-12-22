// Verifier papan peringkat untuk "colortiles". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: papan dibuat dengan generate(w, h, rng(ticket.seed)). Tiap klik yang tidak
// diabaikan direkam (indeks sel, berurutan); di akhir ronde klien mengirim
// { size, taps, ms } -- ms = waktu main yang dipakai timer klien (durasi dikurangi sisa
// waktu dan penalti). Server membuat ulang papan dari seed, memutar ulang klik (skor =
// petak terhapus, sama dengan klien), dan hanya untuk papan bersih menambah bonus waktu
// dari ms yang dibatasi kecepatan manusia.
import { clearBonus, click, DURATION_MS, generate, isCleared, PENALTY_MS, SIZES, type Board } from "../../colortiles";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Klik tercepat yang masih masuk akal (baca papan + arahkan + klik). */
const MIN_MS_PER_TAP = 80;
/** Klik paling banyak: ~115 klik menghabiskan papan + maksimal 12 kali meleset. */
const MAX_TAPS = 400;

function sizeOfId(v: unknown): { w: number; h: number } | null {
  if (typeof v !== "string") return null;
  const s = SIZES.find((x) => x.id === v);
  return s ? { w: s.w, h: s.h } : null;
}

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 60,
  maxBytes: 8 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { size?: unknown; taps?: unknown; ms?: unknown };
    const size = sizeOfId(d.size);
    if (!size) return null;
    const taps = d.taps;
    if (!Array.isArray(taps) || taps.length < 1 || taps.length > MAX_TAPS) return null;
    const cells = size.w * size.h;
    for (const t of taps) if (!Number.isInteger(t) || t < 0 || t >= cells) return null;
    const ms = d.ms;
    if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0 || ms > DURATION_MS) return null;

    let board: Board = generate(size.w, size.h, rng(ctx.seed));
    let score = 0;
    let misses = 0;
    let cleared = false;
    for (let k = 0; k < taps.length; k++) {
      const r = click(board, taps[k]!);
      // Klien tidak pernah merekam klik pada petak berwarna, jadi itu bukan rekaman sah.
      if (r.kind === "ignored") return null;
      if (r.kind === "miss") {
        misses++;
        continue;
      }
      score += r.points;
      board = r.board;
      if (isCleared(board)) {
        // Papan bersih mengakhiri ronde; klik setelahnya tidak mungkin terjadi.
        if (k !== taps.length - 1) return null;
        cleared = true;
        break;
      }
    }
    if (cleared) {
      // Hanya bonus waktu yang bergantung pada waktu; skor petak sudah pasti dari rekaman.
      if (ms < taps.length * MIN_MS_PER_TAP) return null;
      score += clearBonus(DURATION_MS - ms - PENALTY_MS * misses);
    }
    return { score, level: d.size as string };
  },
};

// Verifier papan peringkat untuk "spaceinvaders". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
import type { Verifier } from "../types";

/** null = belum diverifikasi: /api/run menolak semua skor game ini (gagal tertutup). */
export const verifier: Verifier | null = null;

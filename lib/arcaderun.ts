// Tiket ronde untuk game arcade (pacman, blockbreaker, spaceinvaders, tetris, blockblast).
// Tiket diambil lebih dulu (saat layar judul / saat ronde dimulai untuk ronde berikutnya) supaya
// tombol "Mulai" tidak perlu menunggu jaringan. Seed tiket wajib dipakai untuk ronde itu.
import { getTicket, type RunTicket } from "./player";

/** Tiket cadangan lebih tua dari ini diganti baru (umur tiket default server 4 jam). */
const FRESH_MS = 30 * 60_000;

export function ticketPool(game: string) {
  let spare: { at: number; p: Promise<RunTicket> } | null = null;
  const fetchOne = () => ({ at: Date.now(), p: getTicket(game, 2500) });
  return {
    /** Mulai mengambil tiket di latar belakang kalau belum ada. */
    warm() {
      if (!spare || Date.now() - spare.at > FRESH_MS) spare = fetchOne();
    },
    /** Tiket untuk ronde yang dimulai sekarang; cadangan berikutnya langsung diambil. */
    async take(): Promise<RunTicket> {
      const cur = spare && Date.now() - spare.at <= FRESH_MS ? spare : fetchOne();
      spare = fetchOne();
      return cur.p;
    },
  };
}

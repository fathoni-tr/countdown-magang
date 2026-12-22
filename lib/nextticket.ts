// Tiket ronde yang diambil lebih awal (saat game dibuka dan saat ronde dimulai), supaya ronde
// berikutnya bisa langsung mulai dari seed server tanpa menunggu jaringan. Dipakai game real-time
// (dinorun, flappyrupiah, snowrider, driftboss, gardengnomes, pacman, blockbreaker, spaceinvaders,
// tetris, blockblast, colortiles, simon). Seed tiket wajib dipakai untuk ronde itu.
import { announceTicket, fetchTicket, type RunTicket } from "./player";

/** Tiket yang lebih tua dari ini diganti baru (TTL server 4 jam). */
const STALE_MS = 60 * 60 * 1000;

export class NextTicket {
  private p: Promise<RunTicket> | null = null;
  private at = 0;

  constructor(private readonly game: string) {}

  /** Mulai mengambil tiket kalau belum ada atau sudah basi. */
  warm(): void {
    if (this.p && Date.now() - this.at < STALE_MS) return;
    this.at = Date.now();
    this.p = fetchTicket(this.game);
  }

  /** Tiket untuk ronde baru (sekali pakai); tiket ronde berikutnya langsung disiapkan. */
  async take(): Promise<RunTicket> {
    this.warm();
    const p = this.p!;
    this.p = null;
    this.warm();
    let t = await p;
    // Cadangan yang gagal diambil (jaringan putus waktu itu) jangan menggugurkan ronde ini: minta lagi sekarang.
    if (!t.token) t = await fetchTicket(this.game);
    announceTicket(t);
    return t;
  }
}

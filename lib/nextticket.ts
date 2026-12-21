// Tiket ronde yang diambil lebih awal (saat game dibuka dan saat ronde dimulai), supaya ronde
// berikutnya bisa langsung mulai dari seed server tanpa menunggu jaringan. Dipakai game real-time
// grup dinorun, flappyrupiah, snowrider, driftboss, gardengnomes.
import { getTicket, type RunTicket } from "./player";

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
    this.p = getTicket(this.game);
  }

  /** Tiket untuk ronde baru (sekali pakai); tiket ronde berikutnya langsung disiapkan. */
  take(): Promise<RunTicket> {
    this.warm();
    const p = this.p!;
    this.p = null;
    this.warm();
    return p;
  }
}

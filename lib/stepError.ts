// Pesan (Indonesia) untuk stepRun() yang gagal di ronde tersegel. Langkah TIDAK dicatat; ronde tetap.
const MSG: Record<string, string> = {
  network: "Gagal menghubungi server. Coba lagi.",
  "503": "Server sedang sibuk. Coba lagi.",
  unavailable: "Server sedang sibuk. Coba lagi.",
  "too-fast": "Terlalu cepat, tunggu sebentar lalu coba lagi.",
  "slow-down": "Terlalu banyak permintaan, tunggu sebentar.",
  stale: "Ronde ini sudah berlanjut di tab lain. Mulai ronde baru.",
  expired: "Ronde kedaluwarsa. Mulai ronde baru.",
  "bad-token": "Ronde tidak dikenali server. Mulai ronde baru.",
  over: "Ronde sudah selesai.",
  "bad-move": "Langkah ditolak server.",
};

export const stepError = (reason: string): string => MSG[reason] ?? `Langkah gagal (${reason}). Coba lagi.`;

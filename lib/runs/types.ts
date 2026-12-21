// Kontrak verifier papan peringkat. Satu file per game di lib/runs/games/<id>.ts.
//
// Alur: klien meminta tiket (GET /api/run?game=<id>) -> dapat `seed` acak dari server ->
// membuat soal/ronde dari seed itu -> merekam aksi pemain -> di akhir ronde mengirim
// { token, name, data } (POST /api/run). Server memanggil verify(data, ctx) yang memutar
// ulang / memeriksa ronde memakai logika murni yang sama dengan klien, lalu menyimpan skor
// HASIL HITUNGAN SERVER. Angka skor dari klien tidak pernah dipercaya.

export type RunCtx = {
  /** Seed 32-bit dari tiket (server yang memilih). */
  seed: number;
  /** Waktu server saat tiket dibuat (ms epoch). */
  issuedAt: number;
  /** Waktu server sekarang (ms epoch). */
  now: number;
  /** now - issuedAt: durasi nyata maksimum ronde ini. Pakai untuk batas "terlalu cepat" dan skor waktu. */
  ageMs: number;
};

export type RunResult = {
  /**
   * mode "max": skor ronde ini (papan menyimpan yang tertinggi).
   * mode "add": tambahan untuk total pemain (biasanya 1 = menang, 0 = kalah/tidak dihitung).
   */
  score: number;
  /** Ukuran kedua, makin kecil makin baik (papan menyimpan yang terkecil). Hanya untuk game dengan GAMES[id].best. */
  best?: number;
  /**
   * Kunci ronde untuk mencegah satu ronde dihitung dua kali per pemain. Default = nonce tiket
   * (satu tiket = satu kiriman). Game harian: pakai mis. `d${hari}` supaya soal hari yang sama
   * hanya dihitung sekali per pemain. Kiriman berulang yang sah (mis. beruntun yang terus
   * bertambah dengan tiket yang sama) bisa memakai `${nonce}:${panjang}`.
   */
  round?: string;
  /**
   * Tingkat ronde (kunci GAMES[id].levels), WAJIB untuk game bertingkat dan diambil dari data yang
   * sudah diperiksa server (mis. tingkat yang dipakai membuat ulang soal). Skor masuk ke papan
   * total DAN papan tingkat itu.
   */
  level?: string;
};

export type Verifier = {
  /** "max" = game poin/level (simpan tertinggi). "add" = game menang-kalah (jumlahkan kemenangan). */
  mode: "max" | "add";
  /**
   * Plafon kiriman terverifikasi per pemain per 24 jam untuk game ini (default 200). Membatasi
   * "pertanian" kemenangan oleh bot walaupun tiap rondenya sah.
   */
  dailyCap?: number;
  /** Batas byte body POST (default 16 KB, plafon 512 KB). */
  maxBytes?: number;
  /** Umur tiket maksimum (default 4 jam). Ronde lebih lama dari ini tidak bisa dikirim. */
  ttlMs?: number;
  /**
   * Periksa ronde. `data` = apa pun yang dikirim klien (TIDAK tepercaya: validasi tipe, panjang,
   * rentang, dan batasi kerja CPU). Kembalikan null kalau ronde mustahil/tidak sah.
   * Boleh async (mis. butuh data dari store server).
   */
  verify(data: unknown, ctx: RunCtx): RunResult | null | Promise<RunResult | null>;
};

// Kontrak verifier papan peringkat. Satu file per game di lib/runs/games/<id>.ts.
//
// Alur: klien meminta tiket (GET /api/run?game=<id>) -> dapat `seed` acak dari server ->
// membuat soal/ronde dari seed itu -> merekam aksi pemain -> di akhir ronde mengirim
// { token, name, data } (POST /api/run). Server memanggil verify(data, ctx) yang memutar
// ulang / memeriksa ronde memakai logika murni yang sama dengan klien, lalu menyimpan skor
// HASIL HITUNGAN SERVER. Angka skor dari klien tidak pernah dipercaya.
//
// Game yang jawabannya TERSEMBUNYI memakai ronde tersegel (v.sealed, lib/runs/sealed.ts): seed tidak
// dikirim, klien hanya dapat `view`, tiap langkah dinilai server lewat POST /api/run/step, dan
// verify() menerima { opt, moves } dari token -- bukan dari klien.

import type { Seed } from "../rng";

export type RunCtx = {
  /**
   * Seed pilihan server. Tiket terbuka: angka 32 bit. Ronde tersegel: sebenarnya teks 128 bit (Seed), jadi
   * verifier tersegel hanya boleh meneruskannya ke fungsi yang menerima Seed, bukan menghitung dengannya.
   */
  seed: number;
  /** Soal ronde ini dari token (hanya game dengan SealedSpec.draw). */
  q?: unknown;
  /** Nonce ronde (unik; untuk kunci ronde tanpa membocorkan seed ke database). */
  nonce?: string;
  /** Waktu server saat tiket dibuat (ms epoch). */
  issuedAt: number;
  /** Waktu server sekarang (ms epoch). */
  now: number;
  /** now - issuedAt: durasi nyata maksimum ronde ini. Pakai untuk batas "terlalu cepat" dan skor waktu. */
  ageMs: number;
  /** Ronde tersegel: waktu server saat langkah pertama / terakhir diterima (ms epoch). */
  firstAt?: number;
  lastAt?: number;
};

export type RunMode = "max" | "add" | "sum";

export type RunResult = {
  /**
   * mode "max" / "sum": skor ronde ini (papan "max" menyimpan yang tertinggi).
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

/** Hasil satu langkah ronde tersegel. */
export type StepResult = {
  /** Umpan balik untuk klien (warna huruf, jarak, isi kartu, ...). JANGAN bocorkan jawaban sebelum selesai. */
  feedback: unknown;
  /** true = ronde selesai (menang/kalah); langkah berikutnya ditolak. Jawaban boleh ikut di feedback. */
  done?: boolean;
};

/**
 * Ronde TERSEGEL: untuk game yang jawabannya tersembunyi dari pemain. Seed tidak pernah dikirim ke
 * klien (lib/runs/sealed.ts); klien menerima `view` lalu mengirim tiap langkah ke POST /api/run/step
 * dan server yang menilai. Di akhir, verify() menerima data = { opt, moves } DARI TOKEN (langkah yang
 * sudah dinilai server), bukan dari klien. Fungsi di sini murni (boleh dipakai klien untuk main offline
 * dengan seed lokal), asalkan jawaban hanya diturunkan dari seed.
 */
export type SealedSpec = {
  /** Validasi pilihan ronde dari ?o= (mis. panjang kata, tingkat). Kembalikan null = tidak sah. Default: harus kosong. */
  opt?(raw: string): string | null;
  /**
   * Ambil soal dari bank server (lib/runs/bank.ts) saat tiket dibuat. Hasilnya (JSON, termasuk jawabannya)
   * disegel di dalam token lalu diteruskan sebagai `q` ke view/step dan ctx.q ke verify. Tanpa ini, soal
   * harus bisa dibuat ulang dari seed saja.
   */
  draw?(seed: Seed, opt: string): unknown | Promise<unknown>;
  /** Data awal yang boleh dilihat pemain (tanpa jawaban). Default: tidak ada. */
  view?(seed: Seed, opt: string, q?: unknown): unknown | Promise<unknown>;
  /**
   * Nilai satu langkah. `moves` = langkah yang sudah diterima sebelumnya (sudah sah). Kembalikan null =
   * langkah ditolak (tidak dicatat, ronde tetap). TIDAK tepercaya: validasi bentuk `move`.
   */
  step(seed: Seed, opt: string, moves: readonly unknown[], move: unknown, q?: unknown): StepResult | null | Promise<StepResult | null>;
  /** Jumlah langkah maksimum satu ronde. */
  maxMoves: number;
  /**
   * Jeda minimum antar-langkah menurut JAM SERVER (ms). Bot tidak bisa memadatkan ronde.
   */
  minStepMs: number;
  /**
   * Jeda sesudah langkah ini kalau biayanya bergantung pada isi langkah (mis. level Blue Puzzle =
   * jumlah klik). Kalau ada, nilainya menggantikan minStepMs untuk langkah itu.
   */
  stepMs?(opt: string, moves: readonly unknown[], move: unknown): number;
};

export type Verifier = {
  /** Ada = ronde tersegel (lihat SealedSpec). */
  sealed?: SealedSpec;
  /**
   * "max" = game poin/level (simpan tertinggi). "add" = game menang-kalah (jumlahkan kemenangan).
   * "sum" = papan Total menjumlahkan poin semua ronde, papan tingkat menyimpan ronde terbaik.
   */
  mode: RunMode;
  /**
   * Plafon per pemain per 24 jam untuk game ini (default 200): kiriman terverifikasi, dan untuk ronde
   * tersegel juga ronde yang DIMULAI (ronde gagal yang tidak dikirim tetap dihitung). Membatasi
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

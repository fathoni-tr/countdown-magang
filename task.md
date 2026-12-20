# Task — Intern Countdown

> **Catatan struktur terbaru:** seluruh self-check sudah dipindahkan ke satu folder,
> `tests/` (`tests/test-*.ts` dan `tests/test-render.tsx`, total 31 berkas).
> `npm test` menjalankan semuanya dari root repo; nama berkas di catatan tahap
> bawah sudah disesuaikan dengan lokasi baru. Impor di dalam tes memakai `../lib/`
> atau `../app/`, dan beberapa tes membaca berkas proyek (`next.config.ts`,
> `app/globals.css`, `lib/quotes.ts`) sehingga harus dijalankan dari root.

## Tahap 1 — Yang sudah dikerjakan

Next.js 16 (App Router) + React 19 + Tailwind 4, halaman tunggal `force-static`,
deploy di Vercel.

### Countdown
- `lib/config.ts` — satu sumber kebenaran: target selesai magang **29 Jan 2027, 16.00**,
  jam kerja 07.30–16.00, istirahat 12.00–13.00, hari kerja Sen–Jum.
- `lib/schedule.ts` — dua mode hitungan:
  - **semua hari** (kalender polos sampai target), dan
  - **hari kerja saja** (`workRemainingMs`, 1 hari kerja dipadatkan jadi 24 jam
    supaya tetap muat di flip clock). Di luar jam kerja countdown beku sendiri.
  - `getSessionStatus()` → `IN_SESSION` / `OFF_SESSION` / `FINISHED`.
- `components/Countdown.tsx` — flip clock (`@leenguyen/react-flip-clock-countdown`),
  toggle mode countdown, preferensi disimpan per perangkat lewat `lib/storage.ts`
  (localStorage yang gagal diam-diam kalau diblokir).
- `lib/holidays.ts` + `public/data/` — libur nasional & cuti bersama ikut dipotong
  dari hitungan hari kerja.
- `lib/confetti.ts` — confetti saat sesi kerja selesai, idempoten per hari.

### Kalimat motivasi
- `lib/quotes.ts` (~29 KB) — sistem **slot** = suasana × hari.
  Suasana: pagi (sebelum kerja), kerja, istirahat siang, setelah kerja, libur.
  Kalimat berbeda tiap hari dalam seminggu, bukan cuma tiap jam.
- `components/QuoteTicker.tsx` — rotasi acak per perangkat, slot dicek ulang tiap
  putaran jadi pergantian jam/hari menyusul otomatis. Animasi `blurInUp` per karakter.

### Tampilan & lain-lain
- `components/Globe.tsx` — globe `cobe` sebagai dekorasi latar (`pointer-events-none`).
- `components/magicui/animated-theme-toggler.tsx` — toggle terang/gelap.
- `components/InfoBar.tsx` — zona waktu perangkat, jam berjalan, info libur berikutnya.
- PWA: `app/manifest.ts` (→ `/manifest.webmanifest`), ikon 192/512.
- `public/sw.js` — service worker **network-first**, `skipWaiting` + `claim`,
  reload sekali otomatis untuk pengunjung lama supaya tidak kena versi basi.
- `@vercel/analytics` terpasang di `app/layout.tsx`.
- `tests/test-schedule.ts` (`npm test`, via tsx) — cek hitungan jadwal, libur, dan pemilihan slot.

---

## Tahap 2 — Chat gelembung anonim (ephemeral) — SELESAI

### Yang mau dicapai
Pengunjung klik ikon pensil di kanan bawah → tulis pesan → Enter/kirim → pesan
tampil sebagai gelembung yang naik dari bawah layar ke tengah sambil bergoyang,
lalu hilang setelah **5 detik**. Pesan terlihat oleh **semua pengunjung yang sedang
online saat itu**. Tanpa database, tanpa akun, tanpa nama pengirim, tanpa riwayat.

### Keputusan arsitektur
**SSE in-memory** — nol dependency baru, nol akun pihak ketiga, nol database.

```
POST /api/chat   → validasi → broadcast ke semua stream yang terbuka → 204
GET  /api/chat   → text/event-stream, tetap terbuka, kirim tiap pesan masuk
```

Pesan tidak pernah disimpan. Ia hanya lewat dari satu request ke sekumpulan
`ReadableStream` yang sedang hidup di memori proses. Kalau tidak ada yang
mendengarkan, pesan hilang begitu saja — itu memang perilaku yang diinginkan.

**Konsekuensi Vercel yang harus diterima (sudah dikonfirmasi):**
- Vercel serverless bisa menjalankan lebih dari satu instance. Pengunjung yang
  kebetulan mendarat di instance berbeda tidak akan saling melihat pesan.
  Untuk trafik satu angkatan magang, praktis selalu satu instance.
- Fungsi Vercel punya batas durasi (Hobby ±60 detik), jadi koneksi SSE akan putus
  berkala. `EventSource` menyambung ulang sendiri; karena pesan cuma hidup 5 detik,
  paling buruk kehilangan satu-dua gelembung saat reconnect. Bisa diterima.
- Kalau nanti terbukti pecah antar-instance, jalur upgrade-nya: ganti broadcast
  in-memory dengan Pusher/Ably free tier — hanya file `lib/chat/bus.ts` yang berubah,
  UI tidak tersentuh.

### File
| File | Aksi | Isi |
|---|---|---|
| `app/api/chat/route.ts` | baru | `GET` (SSE) + `POST` (kirim). `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 60`. |
| `lib/chat-bus.ts` | baru | `Set<(msg) => void>` di scope modul + `subscribe()` / `publish()`. Satu-satunya titik yang perlu diganti kalau pindah ke pub/sub eksternal. |
| `components/ChatBubbles.tsx` | baru | Tombol pensil, input, `EventSource`, render gelembung. |
| `app/globals.css` | ubah | Keyframes `bubble-rise` + `bubble-wiggle`. |
| `app/page.tsx` | ubah | Pasang `<ChatBubbles />`. Halaman tetap `force-static`; komponennya client-side. |
| `public/sw.js` | ubah | Lewatkan `/api/`. Service worker lama meng-clone tiap respons GET untuk cache — pada stream SSE yang tidak pernah selesai itu menahan buffer selamanya, dan fallback offline-nya mengirim HTML ke `EventSource`. Cache dinaikkan ke `v3`. |
| `tests/test-chat.ts` | baru | Self-check: batas panjang, filter kata (termasuk `4nj1ng` / `anjjjiiing`), positif palsu (`cokelat`, `asuransi`), jendela rate limit, pub/sub + unsubscribe. |

### Animasi gelembung
CSS murni, tanpa library animasi. Dua lapis elemen supaya transform-nya tidak
berebut: pembungkus mengurus naik + pudar, isinya mengurus goyang. Pemusatan
horizontal pakai properti `translate` yang terpisah dari `transform`, jadi tidak
ditimpa animasi.

- **Naik**: `translateY` dari `100vh` (bawah layar) ke `45vh` (sekitar tengah),
  `ease-out` supaya melambat menjelang tengah — seperti gelembung udara yang
  kehilangan dorongan.
- **Goyang**: `translateX` bolak-balik ±10–14 px, durasi ~1,3 detik, diulang.
  Amplitudo dan fase diacak sedikit per gelembung (CSS custom property dari JS)
  supaya dua gelembung tidak bergerak identik.
- **Hilang**: `opacity` 0 → 1 di 8% pertama, 1 → 0 di 25% terakhir, plus `scale`
  turun tipis. Elemen dihapus dari state setelah 5 detik lewat `setTimeout`.
- Posisi horizontal awal diacak, tapi dijepit di 10%–90% lebar layar.
- Hormati `prefers-reduced-motion`: hilangkan goyang, sisakan fade naik pelan.

### Ponsel
- Kolom tulis **menumpuk ke atas** tombol pensil (`flex-col`), bukan ke samping.
  Satu baris (input + penghitung + Kirim + pensil) tidak muat di layar 375 px
  dan terpotong di tepi kiri.
- Input `text-base` (16 px). Di bawah 16 px, Safari iOS otomatis memperbesar
  halaman begitu kolom disentuh dan tidak mengembalikannya.
- Dibungkus `<form>` + `enterKeyHint="send"`, jadi tombol kirim papan ketik
  ponsel berfungsi dan berlabel benar.
- `interactiveWidget: "resizes-content"` di `app/layout.tsx` — papan ketik
  memperkecil viewport, bukan menutupi kolom yang `position: fixed`.
- `inset-x-4` + `env(safe-area-inset-bottom)` — aman dari gesture bar iPhone.

### Validasi & batas (semua di server, client cuma cermin)
- Maksimal **120 karakter**. Dipotong di input, ditolak di server kalau lebih.
- **Rate limit per IP**: 1 pesan / 3 detik. `Map<ip, timestamp>` di memori,
  dibersihkan berkala. Lebih cepat dari itu → `429`.
- **Filter kata kasar**: 304 kata (ID + EN) di `lib/chat/moderation.ts`, dikelompokkan:
  makian inti, hewan-untuk-menghina, setan/laknat, kecerdasan, status/penampilan,
  seksual, pelacuran, slur identitas, kotoran, singkatan/sensor, Inggris.
  Pesan yang
  kena ditolak `400`. Sebelum dicocokkan, teks dinormalkan: huruf dikecilkan,
  angka samaran diganti (`4nj1ng`), huruf ganda dipadatkan (`anjjjiiing`), dan
  karakter sensor dibuang (`k*ntol`, `a.n.j.i.n.g`). Daftarnya ikut dinormalkan
  supaya kedua sisi cocok. Pencocokan pakai batas kata, jadi `cokelat`,
  `asuransi`, `perekat`, `mekanik` aman.
  Yang sengaja **tidak** diblokir, dengan alasannya:
  - `tll`, `ppk`, `mmk`, `ntt`, `oon` — huruf gandanya dipadatkan jadi
    `tl`/`pk`/`mk`/`nt`/`on`, menyaring singkatan wajar (**TL = team leader**, NTT, "on").
  - `bodoh` — masih dipakai dalam kalimat wajar; salah satu quote proyek sendiri
    berbunyi *"Diam bukan berarti bodoh…"*.
  - `matamu`, `raimu` — bentuk milik biasa (*"Matamu sudah kerja dari tadi"*).
  - `sapi`, `kebo`, `tikus`, `ular`, `kera`, `susu` — kata benda wajar.
  - `cium`, `dewasa`, `mati`, `bunuh`, `gila`, `haram`, `paksa`, `stres`,
    `tewas`, `telanjang`, `silet`, `urin` — kata sehari-hari. "lampu mati",
    "cium tangan", "mata telanjang", "stres deadline" adalah pesan wajar.
  - `yatim`, `piatu` — bukan hinaan sama sekali.
  - `xxx` — huruf gandanya dipadatkan jadi `x`, akan menyaring tiap pesan yang
    memuat huruf x sendirian ("ukuran 10 x 5").
  - `gay`, `lesbi`, `waria` — istilah identitas netral, bukan hinaan.

  Alasan tiap penolakan ditulis ulang sebagai komentar di `lib/chat/moderation.ts`
  supaya tidak ada yang menambahkannya kembali tanpa sadar.

  Uji jaring pengaman di `tests/test-chat.ts`: kata & singkatan wajar → 0 tersaring
  keliru; seluruh hinaan yang terdaftar → 0 lolos; 424 kalimat asli dari
  `lib/quotes.ts` → 0 positif palsu. Korpus itu dibaca ulang tiap `npm test`,
  jadi menambah kata ke daftar langsung ketahuan kalau menabrak kalimat wajar.
  Tetap bukan moderasi sempurna.
- Body harus JSON `{ text: string }`; selain itu `400`. Teks di-render sebagai
  teks biasa di React (tidak ada `dangerouslySetInnerHTML`), jadi tidak ada jalur XSS.
- **Maksimal ~15 gelembung** di layar bersamaan. Kalau ramai, yang paling lama
  dibuang duluan supaya layar tidak penuh dan animasi tidak berat.

### Hasil verifikasi
- `npm test` lolos (jadwal + chat), `tsc --noEmit` bersih, `next build` sukses.
  Rute akhir: `/` tetap **Static**, `/api/chat` **Dynamic**.
- API diuji ujung ke ujung di dev: SSE `200 text/event-stream`; POST valid `204`,
  banjir `429 {"reason":"rate"}`, kata kasar `400 {"reason":"bad-word"}`,
  lebih dari 120 karakter `400 {"reason":"too-long"}`, bukan JSON `400`.
  Hanya pesan yang lolos validasi yang muncul di stream.
- Animasi diukur di browser (tinggi viewport 803 px, waktu animasi dikunci manual):

  | detik | posisi atas | opacity |
  |---|---|---|
  | 0,00 | 815 px (di bawah layar) | 0 |
  | 0,25 | 792 px | 0,63 |
  | 1,00 | 721 px | 1 |
  | 3,00 | 535 px | 1 |
  | 4,00 | 446 px | 0,80 |
  | 4,90 | 383 px (≈ tengah layar) | 0,08 |

  Goyang: `--drift` diacak per gelembung (contoh 13,99 px), `translateX` berayun
  `-13,99 → -11,28 → -3,14 …`. Chrome penguji menyalakan `prefers-reduced-motion`
  dan goyangnya memang otomatis mati di sana — sesuai rencana.

### Catatan saat `npm run dev`
Service worker menyajikan `/_next/static/` **cache-first**. Di produksi nama
berkasnya ber-hash jadi aman, tapi di dev nama itu dipakai ulang, sehingga
perubahan CSS bisa tidak terlihat sampai service worker di-unregister. Kalau
sering mengganggu, tambahkan `if (location.hostname === "localhost") return;`
sebelum `navigator.serviceWorker.register` di `components/InfoBar.tsx`.

### Sengaja tidak dibuat
- **Riwayat / persistensi** — bertentangan dengan konsepnya. Tidak akan ditambah.
- **Nama, avatar, "siapa yang online"** — pengunjung anonim, tidak perlu identitas.
- **Reply, reaksi, room** — tambahkan hanya kalau memang diminta nanti.
- **WebSocket** — SSE sudah cukup karena arahnya satu jalur (server → client);
  pengiriman pakai POST biasa.
- **Panel moderasi** — filter kata + rate limit dulu. Naikkan hanya kalau kena spam nyata.

---

## Tahap 3 — Tiga game bertema rupiah — SELESAI

### Yang diminta
"buat game test buta warna, cryptharim, flappi biard tapi dengan nilai rupiah" — tiga
mini game baru di `/games`, semuanya memakai bahasa visual rupiah.

### File
| File | Aksi | Isi |
|---|---|---|
| `lib/money.ts` | baru | `formatRupiah` / `formatRupiahShort` dengan `Intl` `id-ID` (Rp 1.250.000). |
| `lib/rng.ts` | baru | `mulberry32` — PRNG ber-seed supaya pelat dan gerbang bisa diuji. |
| `lib/ishihara.ts` | baru | Generator pelat: angka digambar dari 10×14 polyline, ±700 titik di grid berjitter, 4 palet dua warna, `makePlate` / `makeRound` / `figureRatio`. |
| `lib/cryptarithm.ts` | baru | Solver DFS per kolom, `checkAssignment` (`ok`/`missing`/`repeat`/`leading-zero`/`wrong`), 9 soal dengan solusi tunggal. |
| `lib/flappy.ts` | baru | Fisika dan dunia Flappy (gravitasi, kepakan, celah, kecepatan, hadiah) — murni, tanpa React. |
| `components/games/Ishihara.tsx` | baru | 10 pelat per ronde, 4 pilihan, umpan balik, total perangkat, layar hasil. |
| `components/games/Cryptarithm.tsx` | baru | Persamaan bersusun, papan angka, papan tik, 2 petunjuk, validasi, layar menang. |
| `components/games/FlappyRupiah.tsx` | baru | Kanvas `requestAnimationFrame`, tumpukan uang sebagai gerbang, lembaran rupiah, HUD saldo. |
| `tests/test-rupiah.ts` | baru | 18 pemeriksaan: format rupiah, pelat, solver, fisika, hadiah, autopilot. |
| `lib/game-list.ts`, `lib/leaderboard.ts`, `components/games/GameDock.tsx`, `components/games/GameArt.tsx`, `components/games/Leaderboard.tsx`, `tests/test-render.tsx`, `package.json`, `README.md`, `app/games/page.tsx`, `lib/seo.ts` | ubah | Daftar game, peta komponen, ilustrasi SVG, satuan skor, tes render, dokumentasi. |

### Tes Buta Warna
- Sepuluh pelat per ronde; tiap pelat menyembunyikan satu angka dari dua warna yang
  terangnya mirip. Angka dibentuk dari titik yang warnanya berbeda dari latar.
- Empat pilihan jawaban, satu benar, panjang digit sama. Salah tetap dibuka jawabannya
  supaya bisa belajar; tidak ada hukuman.
- Total benar disimpan per perangkat (`ishihara-total`) dan dilaporkan ke papan
  peringkat dengan satuan "benar". Ada catatan tegas: **bukan diagnosis medis**.

### Cryptarithm
- Sembilan soal (UANG+UANG=HARGA, NASI+NASI=MAKAN, SEND+MORE=MONEY, dst.), semuanya
  diverifikasi punya tepat satu solusi.
- Klik huruf di persamaan, tekan angka; angka yang dipakai huruf lain otomatis pindah.
  Papan tik 0–9, Enter untuk periksa, Backspace untuk hapus.
- Dua petunjuk per soal memakai solver. Validasi membedakan kosong, kembar, nol di
  depan, dan penjumlahan salah. Jumlah terpecahkan disimpan di `cryptarithm-solved`.

### Flappy Rupiah
- Tiap gerbang yang lolos bernilai **Rp 10.000**; lembaran uang di celah bernilai
  Rp 1.000–50.000. Kecepatan naik perlahan lalu berhenti di batas.
- Rekor terbaik per perangkat (`flappyrupiah-best`), skor dilaporkan ke papan peringkat
  dengan satuan rupiah; papan peringkat memformat angkanya jadi "Rp …".

### Hasil verifikasi
- `npm test` lolos: 18 pemeriksaan rupiah + seluruh game lain ter-render (37 kartu) +
  tes CSP.
- `npx tsc --noEmit` bersih; `npm run build` sukses (rute statis tetap statis,
  `/api/*` dinamis).
- `eslint` untuk semua file baru bersih. Lint seluruh repo masih menandai pola
  `setState` di dalam effect yang sudah ada sebelum tahap ini (Countdown, Globe,
  beberapa game lama) — bukan dari tiga game baru.
- Diuji di browser lewat CDP dengan membaca DOM/JS, tanpa screenshot: kartu dan
  ilustrasi tampil; Ishihara menyelesaikan ronde penuh 10 pelat lalu kembali ke pelat 1;
  Cryptarithm menyelesaikan SATU+JASA=LUNAS, skor 0→1 dan tersimpan; Flappy bisa mulai,
  bermain, menampilkan layar hasil rupiah, dan main lagi. Tidak ada error konsol.

> Catatan: ekonomi Flappy Rupiah (Rp 10.000/gerbang dan saldo) diganti mekanik
> nilai tukar USD/IDR di Tahap 4.

---

## Tahap 4 — Flappy jadi chart trading + Warna Beda — SELESAI

### Yang diminta
- Flappy Rupiah dibuat "kayak grafik trading", dengan referensi grafik USD/IDR
  Google Finance berjendela 5 hari.
- Game tambahan untuk tes buta warna: sembilan kotak warna, pilih satu yang warnanya
  berbeda; tiap level bedanya makin sedikit sampai semua warna hampir sama.

### Flappy Rupiah — tampilan chart
- Nilai tukar jadi nyawa permainan (`lib/flappy.ts`):
  - mulai dari **Rp 18.400 per 1 dolar AS** (kurs acuan);
  - burung naik = kurs naik `RATE_UP` (26 rupiah per satuan dunia), burung turun
    = kurs turun `RATE_DOWN` (20) — kenaikan sengaja lebih besar, jadi flapping
    yang rapi menaikkan kurs;
  - waktu mendorong kurs naik `RATE_DRIFT` (6 rupiah/detik), jadi makin lama
    bertahan makin tinggi nilainya;
  - gerbang menambah bonus Rp 100, lembaran rupiah Rp 25–1.000;
  - `peak` menyimpan nilai tukar tertinggi, dan **skor = peak** yang masuk papan
    peringkat ("Flappy Rupiah (USD/IDR)").
- Kanvas digambar ulang jadi chart USD/IDR:
  - grid harga yang ikut bergeser mengikuti kurs (label 250 rupiah di sekitar
    kurs sekarang, jadi sumbu ikut naik saat kurs naik) dan grid tanggal 5 hari
    (15–19 Des);
  - candle hiasan hijau/merah di latar;
  - rintangan berupa candle besar: merah "JUAL" di atas celah dan hijau "BELI" di
    bawah celah, lengkap dengan wick dan bibir celah yang tebal;
  - posisi burung jadi penanda harga: garis harga biru di belakangnya (jejak 64
    sampel), koin Rp, dan label harga berjalan;
  - label "USD/IDR", kurs terkini, keterangan "Rupiah per dolar AS", dan badge "5D".
- HUD menampilkan **Kurs** berjalan dan jumlah gerbang; layar hasil menampilkan
  nilai tukar tertinggi, kurs terakhir, gerbang, lembaran, dan rekor.

### Warna Beda — sembilan kotak
| File | Aksi | Isi |
|---|---|---|
| `lib/kotakwarna.ts` | baru | Papan 3×3, satu kotak beda, selisih hue/lightness menyusut per level, deterministik per seed. |
| `components/games/WarnaBeda.tsx` | baru | Papan kotak, level naik tiap jawaban benar, salah = sesi selesai, best disimpan, skor dilaporkan. |
| `tests/test-kotakwarna.ts` | baru | 8 pemeriksaan: jumlah kotak, satu beda, selisih menurun, batas minimum, determinisme, format warna, posisi acak. |
- Level 1 selisihnya 30° hue dan 10 poin lightness; tiap level dikali 0,94, lalu
  mentok di 2° hue dan 0,7 lightness (level 99). Posisi kotak beda diacak.
- Skor = level yang dicapai, disimpan di `warnabeda-best`, masuk papan peringkat
  dengan satuan "level".

### Integrasi & verifikasi
- `lib/game-list.ts` (38 kartu; Flappy Rupiah dan Warna Beda di tab "Lainnya"),
  `lib/leaderboard.ts`, `GameDock`, `GameArt` (ilustrasi 3×3 + kaca pembesar),
  `test-render`, `package.json`, README, `app/games/page.tsx`, dan `lib/seo.ts`.
- `npm test` lolos (22 pemeriksaan rupiah + 8 pemeriksaan Warna Beda + seluruh game
  ter-render), `npx tsc --noEmit` bersih, `npm run build` sukses.
- Diuji lewat CDP DOM/JS tanpa screenshot: chart punya grid, candle hijau/merah, dan
  garis harga biru; Flappy mulai dari kurs ±Rp 18.400, kurs naik ke Rp 19.100+ saat
  burung terbang, hasil menyimpan nilai tukar tertinggi, dan main lagi mengulang
  dari kurs awal. Warna Beda: level 1→4 lewat tiga jawaban benar, klik salah mengakhiri sesi,
  `warnabeda-best` menyimpan level 4, dan main lagi kembali ke level 1. Tanpa error
  konsol.

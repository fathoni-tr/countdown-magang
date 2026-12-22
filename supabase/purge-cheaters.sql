-- Blokir + hapus skor pemain curang. Jalankan di Supabase SQL Editor SETELAH verified-runs.sql.
-- Ganti / tambah nama di daftar `cheaters` (huruf kecil, sama dengan kolom name_key).
--
-- Efek:
--   1. Nama masuk banned_names -> kiriman berikutnya ditolak submit_run ('banned').
--   2. Semua skornya di papan (scores, termasuk papan tingkat) dihapus.
--   3. Riwayat rondenya (score_runs) dihapus.
-- Aman dijalankan ulang.

with cheaters(name_key, reason) as (
  values
    ('lab ap', 'skor dihitung dari seed tiket (menang 1 tebakan di banyak game dalam hitungan detik)')
)
insert into public.banned_names (name_key, reason)
select name_key, reason from cheaters
on conflict (name_key) do update set reason = excluded.reason;

delete from public.scores     where name_key in (select name_key from public.banned_names);
delete from public.score_runs where name_key in (select name_key from public.banned_names);

-- Cek: harus 0 baris.
select game, name_key, score from public.scores where name_key in (select name_key from public.banned_names);

-- Membuka blokir satu nama:
--   delete from public.banned_names where name_key = 'nama';

-- Impor papan peringkat lama ke papan terverifikasi. Tidak ada data yang dihapus:
-- tabel public.leaderboard tetap utuh sebagai arsip, dan semua skor lama disalin ke public.scores.
--
-- Urutan: jalankan supabase/verified-runs.sql dulu, deploy kode baru (kode lama masih menulis ke
-- tabel lama lewat submit_score), lalu jalankan file ini. Aman dijalankan berulang: baris yang
-- sudah ada tidak ditimpa, jadi skor terverifikasi baru tidak bisa dikalahkan oleh impor susulan.

-- Salin seluruh skor lama. Satu-satunya yang dilewati adalah nama "Lab AP": itu skor palsu dari
-- percobaan celah keamanan lama (nilai maksimum di semua game). Barisnya tetap tersimpan di
-- arsip, hanya tidak masuk papan baru.
-- Kolom best hanya ada kalau supabase/leaderboard-best.sql pernah dijalankan, jadi dicek dulu.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'leaderboard' and column_name = 'best') then
    insert into public.scores (game, name_key, name, score, best, updated_at)
    select game, name_key, name, score, best, updated_at
    from public.leaderboard
    where name_key <> 'lab ap'
    on conflict (game, name_key) do nothing;
  else
    insert into public.scores (game, name_key, name, score, updated_at)
    select game, name_key, name, score, updated_at
    from public.leaderboard
    where name_key <> 'lab ap'
    on conflict (game, name_key) do nothing;
  end if;
end $$;

-- Dua game berganti ukuran: Furdle dulu "beruntun" (maks 500), sekarang jumlah menang; Mothshot
-- dulu total poin kumulatif, sekarang poin satu ronde terbaik (maks 1000). Nilai lama Mothshot
-- yang melebihi plafon baru dipotong supaya papan tetap sebanding. Furdle tidak perlu dipotong
-- (500 masih di bawah plafon 5000), tapi angkanya berasal dari ukuran lama.
update public.scores set score = 1000 where game = 'mothshot' and score > 1000;

-- Matikan jalan masuk lama: fungsi yang menerima angka skor mentah dari klien. Ini fungsi, bukan
-- data -- tidak ada skor yang hilang karenanya.
drop function if exists public.submit_score(text, text, integer, integer);
drop function if exists public.submit_score(text, text, integer);
-- submit_run versi lama (tanpa bukti pemilik nama).
drop function if exists public.submit_run(text, text, text, text, text, integer, integer, integer);
drop function if exists public.submit_run(text, text, text, text, text, integer, integer, integer, text);

-- Periksa hasilnya: jumlah baris arsip vs papan baru (selisihnya 1, yaitu "Lab AP").
--   select (select count(*) from public.leaderboard) as arsip,
--          (select count(*) from public.scores)      as papan_baru;

-- Bersih-bersih setelah papan peringkat terverifikasi (supabase/verified-runs.sql) aktif.
-- Jalankan SETELAH deploy kode baru (yang lama masih menulis ke public.leaderboard lewat submit_score).

-- 1. Skor palsu "Lab AP" (nilai maksimum di semua game, dikirim langsung ke POST /api/leaderboard lama).
delete from public.leaderboard where name_key = 'lab ap';
delete from public.scores where name_key = 'lab ap';

-- 2. Matikan jalan masuk lama: fungsi yang menerima angka skor mentah dari klien.
drop function if exists public.submit_score(text, text, integer, integer);
drop function if exists public.submit_score(text, text, integer);

-- 3. OPSIONAL: bawa skor lama ke papan baru. Skor lama TIDAK terverifikasi (siapa pun bisa
--    mengirim angka apa pun), jadi defaultnya papan baru mulai dari nol. Kalau tetap ingin
--    mempertahankannya, hapus tanda komentar di bawah. Skor yang sama dengan plafon game
--    hampir pasti palsu; periksa dulu hasil query ini sebelum impor:
--      select game, name, score from public.leaderboard order by game, score desc;
--
-- insert into public.scores (game, name_key, name, score, best, updated_at)
-- select game, name_key, name, score, best, updated_at from public.leaderboard
-- where name_key <> 'lab ap'
-- on conflict (game, name_key) do nothing;

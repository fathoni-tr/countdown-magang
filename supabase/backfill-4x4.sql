-- Isi papan 4x4 Memory dan Puzzle 15 dari papan totalnya. Sebelum tiap ukuran punya papan sendiri, kedua
-- game ini hanya menerima papan 4x4, jadi semua skor lamanya pasti skor 4x4. Tidak ada data yang dihapus.
--
-- Jalankan SEKALI, tepat sebelum deploy versi yang punya papan per ukuran. Aman dijalankan ulang: baris
-- yang sudah ada tidak ditimpa. (Game lain tidak bisa diisi begini: jenis ronde lamanya tidak tercatat.)
insert into public.scores (game, name_key, name, score, best, updated_at)
select game || '-4x4', name_key, name, score, best, updated_at
from public.scores
where game in ('memory', 'puzzle15')
on conflict (game, name_key) do nothing;

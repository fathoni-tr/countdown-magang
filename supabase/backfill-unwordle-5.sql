-- Isi papan "5 huruf" Unwordle dari papan totalnya. Sebelum ada kata 7 huruf, semua skor Unwordle pasti
-- 5 huruf, jadi waktunya boleh disalin apa adanya. Tidak ada data yang dihapus.
--
-- Jalankan SEKALI, tepat sebelum deploy versi yang punya papan 7 huruf. Aman dijalankan ulang: baris yang
-- sudah ada tidak ditimpa. (Connect dan Memory tidak diisi begini: `best` lamanya bukan waktu.)
insert into public.scores (game, name_key, name, score, best, updated_at)
select 'unwordle-5', name_key, name, score, best, updated_at
from public.scores
where game = 'unwordle'
on conflict (game, name_key) do nothing;

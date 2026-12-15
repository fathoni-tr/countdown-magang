-- Jalankan sekali di Supabase (SQL Editor) untuk papan peringkat dengan ukuran kedua:
-- seri skor diputus oleh best (tebakan paling sedikit, waktu tercepat, dst.). Aman dijalankan ulang.
alter table public.leaderboard add column if not exists best integer check (best >= 0);

create index if not exists leaderboard_rank on public.leaderboard (game, score desc, best asc nulls last);

-- Buang fungsi 3 argumen lama supaya pemanggilan tanpa p_best tidak ambigu.
drop function if exists public.submit_score(text, text, integer);

create or replace function public.submit_score(p_game text, p_name text, p_score integer, p_best integer default null)
returns void language sql security invoker as $$
  insert into public.leaderboard (game, name_key, name, score, best)
  values (p_game, lower(p_name), p_name, p_score, p_best)
  on conflict (game, name_key) do update
    set score = greatest(public.leaderboard.score, excluded.score),
        -- LEAST mengabaikan NULL: best hanya turun, dan terisi pertama kali kalau masih kosong.
        best = least(public.leaderboard.best, excluded.best),
        name = excluded.name,
        updated_at = case when excluded.score > public.leaderboard.score
                            or excluded.best < public.leaderboard.best
                            or (public.leaderboard.best is null and excluded.best is not null)
                          then now() else public.leaderboard.updated_at end;
$$;

revoke all on function public.submit_score(text, text, integer, integer) from public, anon, authenticated;

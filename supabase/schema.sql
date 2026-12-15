-- Jalankan sekali di Supabase: SQL Editor -> New query -> Run.
create table if not exists public.leaderboard (
  game       text        not null,
  name_key   text        not null,           -- nama huruf kecil: "Budi" == "budi"
  name       text        not null,           -- nama tampilan
  score      integer     not null check (score > 0),
  best       integer     check (best >= 0),  -- ukuran kedua (makin kecil makin baik); boleh kosong
  updated_at timestamptz not null default now(),
  primary key (game, name_key)
);

create index if not exists leaderboard_top on public.leaderboard (game, score desc);

-- RLS aktif tanpa policy = anon key tidak bisa baca/tulis apa pun.
-- Server memakai service role key yang melewati RLS.
alter table public.leaderboard enable row level security;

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

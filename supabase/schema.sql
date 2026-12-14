-- Jalankan sekali di Supabase: SQL Editor -> New query -> Run.
create table if not exists public.leaderboard (
  game       text        not null,
  name_key   text        not null,           -- nama huruf kecil: "Budi" == "budi"
  name       text        not null,           -- nama tampilan
  score      integer     not null check (score > 0),
  updated_at timestamptz not null default now(),
  primary key (game, name_key)
);

create index if not exists leaderboard_top on public.leaderboard (game, score desc);

-- RLS aktif tanpa policy = anon key tidak bisa baca/tulis apa pun.
-- Server memakai service role key yang melewati RLS.
alter table public.leaderboard enable row level security;

create or replace function public.submit_score(p_game text, p_name text, p_score integer)
returns void language sql security invoker as $$
  insert into public.leaderboard (game, name_key, name, score)
  values (p_game, lower(p_name), p_name, p_score)
  on conflict (game, name_key) do update
    set score = greatest(public.leaderboard.score, excluded.score),
        name = excluded.name,
        updated_at = case when excluded.score > public.leaderboard.score then now()
                          else public.leaderboard.updated_at end;
$$;

revoke all on function public.submit_score(text, text, integer) from public, anon, authenticated;

-- Papan peringkat terverifikasi. Jalankan sekali di Supabase (SQL Editor). Aman dijalankan ulang.
--
-- Skor hanya masuk lewat submit_run, yang dipanggil server SETELAH ronde diperiksa / diputar ulang
-- (app/api/run). Tabel lama public.leaderboard dibiarkan sebagai arsip: isinya dikirim lewat
-- endpoint yang mempercayai angka dari klien, jadi tidak ada yang bisa dibuktikan dan tidak dipakai lagi.

create table if not exists public.scores (
  game       text        not null,
  name_key   text        not null,             -- nama huruf kecil: "Budi" == "budi"
  name       text        not null,             -- nama tampilan
  score      integer     not null check (score > 0),
  best       integer     check (best >= 0),    -- ukuran kedua (makin kecil makin baik); boleh kosong
  updated_at timestamptz not null default now(),
  primary key (game, name_key)
);
create index if not exists scores_rank on public.scores (game, score desc, best asc nulls last, updated_at asc);

-- Satu baris per ronde yang sudah dihitung: mencegah tiket/ronde dipakai dua kali dan
-- menjadi dasar plafon harian per pemain.
create table if not exists public.score_runs (
  game       text        not null,
  name_key   text        not null,
  round      text        not null,             -- nonce tiket, atau kunci soal harian, dst.
  nonce      text        not null,
  created_at timestamptz not null default now(),
  primary key (game, name_key, round),
  unique (nonce, round)                         -- satu ronde tidak bisa diklaim beberapa nama
);
create index if not exists score_runs_recent on public.score_runs (game, name_key, created_at);
create index if not exists score_runs_age on public.score_runs (created_at);

-- RLS aktif tanpa policy = anon key tidak bisa baca/tulis apa pun; server memakai service role key.
alter table public.scores enable row level security;
alter table public.score_runs enable row level security;

-- Nama yang diblokir admin (curang). submit_run menolak kirimannya ('banned'). Lihat purge-cheaters.sql.
create table if not exists public.banned_names (
  name_key   text        primary key,         -- nama huruf kecil
  reason     text,
  created_at timestamptz not null default now()
);
alter table public.banned_names enable row level security;

-- Ronde tersegel (lib/runs/sealed.ts): satu baris per ronde yang sudah punya langkah. n = jumlah
-- langkah yang diterima server; h = sidik langkah terakhir (kiriman ulang langkah yang sama = sukses).
create table if not exists public.run_steps (
  nonce      text        primary key,
  n          integer     not null,
  h          text        not null,
  updated_at timestamptz not null default now()
);
create index if not exists run_steps_age on public.run_steps (updated_at);
alter table public.run_steps enable row level security;

-- Compare-and-swap: langkah ke-p_from diterima SEKALI per nonce. true = boleh lanjut.
create or replace function public.advance_run(p_nonce text, p_from integer, p_hash text)
returns boolean language plpgsql security invoker as $$
declare
  cur public.run_steps%rowtype;
begin
  if p_from < 0 or p_nonce is null or p_hash is null then
    return false;
  end if;
  if p_from = 0 then
    insert into public.run_steps (nonce, n, h) values (p_nonce, 1, p_hash) on conflict do nothing;
    if found then
      if random() < 0.01 then
        delete from public.run_steps where updated_at < now() - interval '1 day';
      end if;
      return true;
    end if;
  else
    update public.run_steps set n = p_from + 1, h = p_hash, updated_at = now()
    where nonce = p_nonce and n = p_from;
    if found then
      return true;
    end if;
  end if;
  -- Kiriman ulang langkah yang sama setelah diterima (jaringan putus): tetap sukses.
  select * into cur from public.run_steps where nonce = p_nonce;
  return found and cur.n = p_from + 1 and cur.h = p_hash;
end;
$$;
revoke all on function public.advance_run(text, integer, text) from public, anon, authenticated;

-- Hasil: 'ok' | 'used' (ronde/tiket sudah dihitung) | 'capped' (plafon harian pemain penuh) | 'banned'.
-- p_level (boleh null): skor juga masuk papan tingkat `<game>-<level>` (ronde & plafon tetap per game).
drop function if exists public.submit_run(text, text, text, text, text, integer, integer, integer);
create or replace function public.submit_run(
  p_game text, p_name text, p_round text, p_nonce text,
  p_mode text, p_score integer, p_best integer, p_cap integer, p_level text default null
) returns text language plpgsql security invoker as $$
declare
  k text := lower(p_name);
  b text;
  boards text[];
begin
  if p_mode not in ('max', 'add') or p_score < 0 or p_cap < 1 then
    raise exception 'submit_run: argumen tidak sah';
  end if;
  if exists (select 1 from public.banned_names where name_key = k) then
    return 'banned';
  end if;

  -- Papan yang menerima skor: total, dan papan tingkat kalau ada.
  boards := array[p_game];
  if p_level is not null then
    boards := array[p_game, p_game || '-' || p_level];
  end if;
  -- Kunci per (game, pemain) supaya cek plafon dan sisip tidak balapan.
  perform pg_advisory_xact_lock(hashtext(p_game || ':' || k));

  if (select count(*) from public.score_runs
      where game = p_game and name_key = k and created_at > now() - interval '1 day') >= p_cap then
    return 'capped';
  end if;

  -- Satu ronde tidak boleh diklaim dua nama: cek dulu supaya balasannya 'used', bukan error
  -- unique_violation (unique (nonce, round)).
  if exists (select 1 from public.score_runs where nonce = p_nonce and round = p_round) then
    return 'used';
  end if;

  insert into public.score_runs (game, name_key, round, nonce)
  values (p_game, k, p_round, p_nonce)
  on conflict do nothing;
  if not found then
    return 'used';
  end if;

  if p_score > 0 then
  foreach b in array boards loop
    insert into public.scores (game, name_key, name, score, best)
    values (b, k, p_name, p_score, p_best)
    on conflict (game, name_key) do update
      set score = case when p_mode = 'add' then public.scores.score + excluded.score
                       else greatest(public.scores.score, excluded.score) end,
          -- LEAST mengabaikan NULL: best hanya turun, dan terisi pertama kali kalau masih kosong.
          best = least(public.scores.best, excluded.best),
          name = excluded.name,
          updated_at = case when p_mode = 'add'
                              or excluded.score > public.scores.score
                              or excluded.best < public.scores.best
                              or (public.scores.best is null and excluded.best is not null)
                            then now() else public.scores.updated_at end;
  end loop;
  end if;

  -- Bersih-bersih sesekali: tiket kedaluwarsa setelah beberapa jam dan kunci harian setelah
  -- sehari, jadi baris lebih dari 3 hari tidak lagi dibutuhkan untuk mencegah dobel hitung.
  if random() < 0.01 then
    delete from public.score_runs where created_at < now() - interval '3 days';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.submit_run(text, text, text, text, text, integer, integer, integer, text)
  from public, anon, authenticated;

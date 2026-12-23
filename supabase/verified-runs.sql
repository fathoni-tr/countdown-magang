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

-- Pemilik nama: sidik kunci acak browser yang pertama memakai nama itu. Kunci lain -> 'taken'.
-- Pemain kehilangan data browser? Hapus barisnya, nama bisa diklaim lagi oleh pengirim berikutnya:
--   delete from public.player_names where name_key = 'nama';
create table if not exists public.player_names (
  name_key   text        primary key,         -- nama huruf kecil
  key_hash   text        not null,
  created_at timestamptz not null default now()
);
alter table public.player_names enable row level security;

create or replace function public.claim_name(p_name_key text, p_key text)
returns boolean language plpgsql security invoker as $$
begin
  if p_name_key is null or p_key is null then
    return false;
  end if;
  insert into public.player_names (name_key, key_hash) values (p_name_key, p_key) on conflict do nothing;
  return exists (select 1 from public.player_names where name_key = p_name_key and key_hash = p_key);
end;
$$;
revoke all on function public.claim_name(text, text) from public, anon, authenticated;

-- Ronde tersegel (lib/runs/sealed.ts): satu baris per ronde yang sudah punya langkah. n = jumlah
-- langkah yang diterima server; h = sidik langkah terakhir (kiriman ulang langkah yang sama = sukses).
create table if not exists public.run_steps (
  nonce      text        primary key,
  n          integer     not null,
  h          text        not null,
  updated_at timestamptz not null default now()
);
-- Pemilik ronde, diputuskan start_run di langkah pertama; name_key hanya terisi kalau status = 'ok'.
alter table public.run_steps add column if not exists game       text;
alter table public.run_steps add column if not exists name_key   text;
alter table public.run_steps add column if not exists status     text;
alter table public.run_steps add column if not exists created_at timestamptz not null default now();
create index if not exists run_steps_starts on public.run_steps (game, name_key, created_at);
create index if not exists run_steps_age on public.run_steps (updated_at);
alter table public.run_steps enable row level security;

-- Langkah PERTAMA ronde tersegel: kunci langkahnya dan ikat ronde ke nama, sebelum umpan baliknya
-- dikirim. Ronde 'ok' dihitung ke plafon harian walaupun tidak pernah dikirim, jadi ronde gagal tidak
-- bisa dibuang diam-diam. Hasil: 'ok' | 'stale' (tiket sudah dipakai untuk langkah lain) | 'noname' |
-- 'banned' | 'taken' | 'capped' (empat terakhir: ronde boleh dimainkan, tapi tidak masuk papan).
create or replace function public.start_run(
  p_nonce text, p_hash text, p_game text, p_name text, p_key text, p_cap integer
) returns text language plpgsql security invoker as $$
declare
  k text := lower(p_name);
  s text := 'ok';
  cur public.run_steps%rowtype;
begin
  if p_nonce is null or p_hash is null or p_game is null or p_cap is null or p_cap < 1 then
    raise exception 'start_run: argumen tidak sah';
  end if;
  if k is null or p_key is null then
    s := 'noname';
  elsif exists (select 1 from public.banned_names where name_key = k) then
    s := 'banned';
  else
    -- Kunci yang sama dengan submit_run: dua ronde serentak tidak bisa sama-sama lolos plafon.
    perform pg_advisory_xact_lock(hashtext(p_game || ':' || k));
    if not public.claim_name(k, p_key) then
      s := 'taken';
    elsif (select count(*) from public.run_steps
           where game = p_game and name_key = k and created_at > now() - interval '1 day') >= p_cap then
      s := 'capped';
    end if;
  end if;

  insert into public.run_steps (nonce, n, h, game, name_key, status)
  values (p_nonce, 1, p_hash, p_game, case when s = 'ok' then k end, s)
  on conflict do nothing;
  if found then
    if random() < 0.01 then
      delete from public.run_steps where updated_at < now() - interval '1 day';
    end if;
    return s;
  end if;

  -- Kiriman ulang langkah pertama yang sama (jaringan putus): hasil pertama yang berlaku, dan ronde
  -- tidak bisa pindah ke nama lain setelah hasilnya terlihat.
  select * into cur from public.run_steps where nonce = p_nonce;
  if not found or cur.n <> 1 or cur.h <> p_hash then
    return 'stale';
  end if;
  if cur.status = 'ok' and cur.name_key is distinct from k then
    return 'taken';
  end if;
  return cur.status;
end;
$$;
revoke all on function public.start_run(text, text, text, text, text, integer) from public, anon, authenticated;

-- Langkah berikutnya, compare-and-swap: langkah ke-p_from diterima SEKALI per nonce. true = boleh lanjut.
create or replace function public.advance_run(p_nonce text, p_from integer, p_hash text)
returns boolean language plpgsql security invoker as $$
declare
  cur public.run_steps%rowtype;
begin
  if p_from is null or p_from < 1 or p_nonce is null or p_hash is null then
    return false;
  end if;
  update public.run_steps set n = p_from + 1, h = p_hash, updated_at = now()
  where nonce = p_nonce and n = p_from;
  if found then
    return true;
  end if;
  -- Kiriman ulang langkah yang sama setelah diterima (jaringan putus): tetap sukses.
  select * into cur from public.run_steps where nonce = p_nonce;
  return found and cur.n = p_from + 1 and cur.h = p_hash;
end;
$$;
revoke all on function public.advance_run(text, integer, text) from public, anon, authenticated;

-- Hasil: 'ok' | 'used' (ronde/tiket sudah dihitung) | 'capped' (plafon harian pemain penuh) | 'banned'
-- | 'taken' (nama milik kunci lain).
-- p_level (boleh null): skor juga masuk papan tingkat `<game>-<level>` (ronde & plafon tetap per game).
-- Versi lama tanpa p_key sengaja dibiarkan supaya situs yang masih berjalan tidak putus selama deploy;
-- import-old-scores.sql menghapusnya setelah deploy.
-- p_mode: 'max' = skor tertinggi, 'add' = jumlahkan, 'sum' = papan total dijumlahkan sedangkan papan tingkat
-- menyimpan ronde terbaik (Krillion). Skor total yang sudah ada menjadi titik awal penjumlahan.
create or replace function public.submit_run(
  p_game text, p_name text, p_round text, p_nonce text,
  p_mode text, p_score integer, p_best integer, p_cap integer, p_key text, p_level text default null
) returns text language plpgsql security invoker as $$
declare
  k text := lower(p_name);
  b text;
  boards text[];
  adding boolean;
begin
  if p_mode not in ('max', 'add', 'sum') or p_score < 0 or p_cap < 1 then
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
  if not public.claim_name(k, p_key) then
    return 'taken';
  end if;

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
    adding := p_mode = 'add' or (p_mode = 'sum' and b = p_game);
    insert into public.scores (game, name_key, name, score, best)
    values (b, k, p_name, p_score, p_best)
    on conflict (game, name_key) do update
      set score = case when adding then public.scores.score + excluded.score
                       else greatest(public.scores.score, excluded.score) end,
          -- LEAST mengabaikan NULL: best hanya turun, dan terisi pertama kali kalau masih kosong.
          best = least(public.scores.best, excluded.best),
          name = excluded.name,
          updated_at = case when adding
                              or excluded.score > public.scores.score
                              or excluded.best < public.scores.best
                              or (public.scores.best is null and excluded.best is not null)
                            then now() else public.scores.updated_at end;
  end loop;
  end if;

  -- Bersih-bersih sesekali: tiket kedaluwarsa setelah beberapa jam dan kunci harian setelah
  -- sehari, jadi baris lebih dari 3 hari tidak lagi dibutuhkan untuk mencegah dobel hitung.
  -- KECUALI kunci per soal (Connect 's12', Cryptarithm 'p12'): soal yang sama dihitung sekali
  -- SELAMANYA per pemain, jadi barisnya tidak boleh hilang.
  if random() < 0.01 then
    delete from public.score_runs where created_at < now() - interval '3 days' and round !~ '^[ps][0-9]+$';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.submit_run(text, text, text, text, text, integer, integer, integer, text, text)
  from public, anon, authenticated;

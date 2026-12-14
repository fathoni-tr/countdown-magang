-- Krillion. Jalankan sekali di Supabase: SQL Editor -> New query -> Run.
--
-- Seed: TIDAK perlu SQL. Server (lib/krillion-store.ts) memasukkan jawaban bawaan dari
-- lib/krillion.ts secara malas -- insert-if-missing (on_conflict ignore-duplicates), sekali per prompt
-- per proses -- jadi daftar prompt cukup diubah di kode. Baris yang sudah ada tidak ditimpa.
--
-- Aturan: jawaban baru masuk sebagai belum disetujui (count 1); otomatis disetujui saat count >= 3.
create table if not exists public.krillion_answers (
  prompt_id  text    not null,
  answer_key text    not null,               -- bentuk baku (huruf kecil, spasi tunggal)
  display    text    not null,
  count      integer not null default 1 check (count > 0),
  approved   boolean not null default false,
  primary key (prompt_id, answer_key)
);

create index if not exists krillion_answers_top on public.krillion_answers (prompt_id, approved, count desc);

-- RLS aktif tanpa policy = anon key tidak bisa baca/tulis apa pun.
-- Server memakai service role key yang melewati RLS.
alter table public.krillion_answers enable row level security;

-- Atomik: upsert + tambah 1 + setujui otomatis. total_approved_count = jumlah count semua jawaban
-- yang disetujui untuk prompt itu, termasuk kiriman ini.
create or replace function public.krillion_submit(p_prompt text, p_answer text)
returns table (count integer, approved boolean, total_approved_count integer)
language sql security invoker as $$
  with up as (
    insert into public.krillion_answers as k (prompt_id, answer_key, display, count, approved)
    values (p_prompt, p_answer, p_answer, 1, false)
    on conflict (prompt_id, answer_key) do update
      set count = k.count + 1,
          approved = k.approved or k.count + 1 >= 3
    returning k.count as c, k.approved as a
  )
  select up.c, up.a,
         (coalesce((select sum(x.count) from public.krillion_answers x
                    where x.prompt_id = p_prompt and x.approved and x.answer_key <> p_answer), 0)
          + case when up.a then up.c else 0 end)::integer
  from up;
$$;

revoke all on function public.krillion_submit(text, text) from public, anon, authenticated;

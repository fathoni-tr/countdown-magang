// Penyimpanan jawaban Krillion (server only). Supabase Postgres lewat PostgREST kalau env ada;
// kalau tidak, Map di memori supaya dev lokal tetap jalan (gaya sama dengan lib/leaderboard.ts).
//
// Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Skema + RPC: supabase/krillion.sql.
// Seed: server memasukkan jawaban bawaan (lib/krillion.ts) secara malas, sekali per prompt per proses,
// dengan insert-if-missing (ignore-duplicates), jadi tidak ada langkah seed manual.

import { PROMPT_BY_ID } from "./krillion";

/** Jawaban baru disetujui (masuk hitungan resmi) saat sudah dikirim sebanyak ini. */
export const APPROVE_AT = 3;

/** offline = database gagal, hasil dihitung dari memori (data bawaan) supaya game tetap jalan. */
export type Submitted = { count: number; approved: boolean; total: number; offline?: boolean };
export type TopEntry = { display: string; count: number };

const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
const token = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const persistent = !!(base && token);

async function sb(path: string, init?: RequestInit, prefer?: string): Promise<Response> {
  const res = await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: token!,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(prefer ? { prefer } : {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    // Isi body Supabase memuat alasan sebenarnya (mis. "relation krillion_answers does not exist"
    // kalau supabase/krillion.sql belum dijalankan). Tampil di log Vercel.
    const body = await res.text().catch(() => "");
    throw new Error(`supabase ${res.status} ${path.split("?")[0]}: ${body.slice(0, 300)}`);
  }
  return res;
}

/* ---------------------------------------------------------------- seed (Supabase) */

const seeded = new Map<string, Promise<void>>();

function seedRemote(promptId: string): Promise<void> {
  let p = seeded.get(promptId);
  if (!p) {
    const rows = Object.entries(PROMPT_BY_ID[promptId].seeds).map(([k, n]) => ({
      prompt_id: promptId,
      answer_key: k,
      display: k,
      count: n,
      approved: true,
    }));
    p = sb("krillion_answers?on_conflict=prompt_id,answer_key", {
      method: "POST",
      body: JSON.stringify(rows),
    }, "resolution=ignore-duplicates,return=minimal").then(() => promoteSeeds(promptId, rows));
    // Gagal -> boleh dicoba lagi di permintaan berikutnya.
    p.catch(() => seeded.delete(promptId));
    seeded.set(promptId, p);
  }
  return p;
}

/**
 * Jawaban yang dulu dikirim pemain sebelum masuk data bawaan masih tersimpan "belum resmi".
 * ignore-duplicates tidak menyentuh baris itu, jadi resmikan di sini dan tambahkan jumlah
 * bawaannya supaya poinnya tidak terlalu tinggi. Biasanya cuma beberapa baris per prompt.
 */
async function promoteSeeds(promptId: string, rows: { answer_key: string; count: number }[]): Promise<void> {
  const seedCount = new Map(rows.map((r) => [r.answer_key, r.count]));
  const promoted: { answer_key: string; count: number }[] = [];
  // Dipecah per 50 kunci supaya URL filter in.(...) tidak terlalu panjang.
  for (let i = 0; i < rows.length; i += 50) {
    const list = rows.slice(i, i + 50).map((r) => `"${r.answer_key}"`).join(",");
    const res = await sb(
      `krillion_answers?prompt_id=eq.${encodeURIComponent(promptId)}&approved=eq.false&answer_key=in.(${encodeURIComponent(list)})&select=answer_key,count`,
      { method: "PATCH", body: JSON.stringify({ approved: true }) },
      "return=representation",
    );
    promoted.push(...((await res.json()) as { answer_key: string; count: number }[]));
  }
  for (const r of promoted) {
    await sb(
      `krillion_answers?prompt_id=eq.${encodeURIComponent(promptId)}&answer_key=eq.${encodeURIComponent(r.answer_key)}`,
      { method: "PATCH", body: JSON.stringify({ count: r.count + (seedCount.get(r.answer_key) ?? 0) }) },
      "return=minimal",
    );
  }
}

/* ---------------------------------------------------------------- memori */

type Row = { display: string; count: number; approved: boolean };
const mem = new Map<string, Map<string, Row>>();

function memPrompt(promptId: string): Map<string, Row> {
  let m = mem.get(promptId);
  if (!m) {
    m = new Map();
    for (const [k, n] of Object.entries(PROMPT_BY_ID[promptId].seeds)) m.set(k, { display: k, count: n, approved: true });
    mem.set(promptId, m);
  }
  return m;
}

const memTotal = (m: Map<string, Row>) => {
  let t = 0;
  for (const r of m.values()) if (r.approved) t += r.count;
  return t;
};

/** Hanya untuk test: kosongkan memori. */
export const _resetMemory = () => mem.clear();

/* ---------------------------------------------------------------- API */

/** Catat satu jawaban (sudah dinormalkan & divalidasi). prompt harus id yang dikenal. */
export async function submit(promptId: string, key: string): Promise<Submitted> {
  if (persistent) {
    try {
      // Seed jalan di latar belakang (jangan menahan jawaban pemain); promoteSeeds membereskan sisanya.
      void seedRemote(promptId).catch(() => {});
      const res = await sb("rpc/krillion_submit", {
        method: "POST",
        body: JSON.stringify({ p_prompt: promptId, p_answer: key }),
      });
      const r = ((await res.json()) as { count: number; approved: boolean; total_approved_count: number }[])[0];
      // Database baru: jawaban bawaan bisa sampai duluan sebelum seed. Tunggu seed, lalu baca ulang.
      if (!r.approved && Object.hasOwn(PROMPT_BY_ID[promptId].seeds, key)) return await standing(promptId, key);
      return { count: r.count, approved: r.approved, total: r.total_approved_count };
    } catch (e) {
      console.error("[krillion] submit gagal, pakai memori:", e);
      return { ...memSubmit(promptId, key), offline: true };
    }
  }
  return memSubmit(promptId, key);
}

function memSubmit(promptId: string, key: string): Submitted {
  const m = memPrompt(promptId);
  const row = m.get(key) ?? { display: key, count: 0, approved: false };
  row.count++;
  if (row.count >= APPROVE_AT) row.approved = true;
  m.set(key, row);
  return { count: row.count, approved: row.approved, total: memTotal(m) };
}

/**
 * Apakah jawaban sudah resmi (boleh dipakai pemain)? Tidak mencatat apa pun. Jawaban bawaan tidak perlu
 * database; selain itu cukup baca satu baris. Database gagal -> pakai memori (offline), sama seperti submit.
 */
export async function known(promptId: string, key: string): Promise<{ known: boolean; offline?: boolean }> {
  if (Object.hasOwn(PROMPT_BY_ID[promptId].seeds, key)) return { known: true };
  const inMemory = () => !!memPrompt(promptId).get(key)?.approved;
  if (!persistent) return { known: inMemory() };
  try {
    const res = await sb(
      `krillion_answers?prompt_id=eq.${encodeURIComponent(promptId)}&answer_key=eq.${encodeURIComponent(key)}&approved=eq.true&select=answer_key`,
    );
    return { known: ((await res.json()) as unknown[]).length > 0 };
  } catch (e) {
    console.error("[krillion] known gagal, pakai memori:", e);
    return { known: inMemory(), offline: true };
  }
}

/** 10 jawaban resmi terpopuler. */
export async function top(promptId: string, limit = 10): Promise<TopEntry[]> {
  if (persistent) {
    try {
      await seedRemote(promptId);
      const res = await sb(
        `krillion_answers?prompt_id=eq.${encodeURIComponent(promptId)}&approved=eq.true&select=display,count&order=count.desc,answer_key.asc&limit=${limit}`,
      );
      return (await res.json()) as TopEntry[];
    } catch (e) {
      console.error("[krillion] top gagal, pakai memori:", e);
    }
  }
  return [...memPrompt(promptId).values()]
    .filter((r) => r.approved)
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, limit)
    .map((r) => ({ display: r.display, count: r.count }));
}

/** Posisi satu jawaban di hitungan resmi: count jawaban itu, sudah resmi atau belum, total count resmi prompt. */
export type Standing = { count: number; approved: boolean; total: number };

/** Batas halaman saat membaca semua jawaban resmi satu prompt (PostgREST memotong hasil di max-rows). */
const PAGE = 1000;

/**
 * Posisi jawaban SAAT INI tanpa mencatatnya. Dipakai verifier papan peringkat (lib/runs/games/krillion.ts)
 * untuk menilai ulang ronde dari data server, jadi poin tidak pernah diambil dari klien. Database gagal ->
 * lempar (verifier gagal tertutup; tidak jatuh ke memori seperti submit/top).
 */
export async function standing(promptId: string, key: string): Promise<Standing> {
  if (persistent) {
    await seedRemote(promptId);
    let total = 0;
    let count = 0;
    let approved = false;
    // Baca per halaman sampai kosong (tidak bergantung pada nilai max-rows server). Sekitar 600 baris per prompt.
    for (let from = 0, pages = 0; pages < 50; pages++) {
      const res = await sb(
        `krillion_answers?prompt_id=eq.${encodeURIComponent(promptId)}&approved=eq.true&select=answer_key,count&order=answer_key.asc&offset=${from}&limit=${PAGE}`,
      );
      const rows = (await res.json()) as { answer_key: string; count: number }[];
      if (!rows.length) break;
      for (const r of rows) {
        total += r.count;
        if (r.answer_key === key) {
          count = r.count;
          approved = true;
        }
      }
      from += rows.length;
    }
    return { count, approved, total };
  }
  const m = memPrompt(promptId);
  const row = m.get(key);
  return { count: row?.count ?? 0, approved: !!row?.approved, total: memTotal(m) };
}

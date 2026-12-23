// Jalankan: npx tsx tests/test-krillion.ts
import assert from "node:assert/strict";
import {
  DEPTH_FACTS,
  depthOf,
  MAX_ANSWERS,
  MAX_DEPTH,
  MAX_DIVE,
  MAX_ROUND_SCORE,
  normalize,
  pickRound,
  points,
  pressureAt,
  PROMPTS,
  ROUND_PROMPTS,
  SEED_DUPES,
  ALIAS_ERRORS,
  canonical,
  dailyRound,
  dayIndex,
  TIERS,
  tierOf,
  validKey,
} from "../lib/krillion";
import { loadDaily, saveDaily } from "../lib/krillion-daily";
import { QUESTIONS } from "../lib/krillion-round";
import { _resetMemory, known, standing, submit, top } from "../lib/krillion-store";
import { POST } from "../app/api/krillion/route";

// normalisasi
assert.equal(normalize("  Kucing  "), "kucing");
assert.equal(normalize("Macan   Tutul!!"), "macan tutul");
assert.equal(normalize("abc123def"), "abc def");
assert.equal(normalize("a".repeat(50)).length, 30);
assert.equal(validKey("ab"), true);
assert.equal(validKey("a"), false);
assert.equal(validKey(""), false);

// poin
assert.equal(points(125, 1000), 5);
assert.equal(points(400, 1000), 5);
assert.equal(points(1, 6000), 100);
// Jawaban agak langka dapat nilai menengah, bukan langsung maksimal.
assert.ok(points(45, 8388) > 30 && points(45, 8388) < 60, `menengah: ${points(45, 8388)}`);
assert.ok(points(12, 5784) < points(1, 5784));
assert.equal(points(1, 1_000_000), 100);
let prev = Infinity;
for (let c = 1; c <= 1000; c++) {
  const p = points(c, 1000);
  assert.ok(p <= prev, `monoton gagal di ${c}`);
  assert.ok(p >= 5 && p <= 100);
  prev = p;
}
assert.equal(MAX_ANSWERS, 10);
assert.equal(ROUND_PROMPTS, 7);
assert.equal(MAX_ROUND_SCORE, 700);

// kedalaman
assert.equal(depthOf(5), 50);
assert.equal(depthOf(100), 1000);
assert.equal(depthOf(0), 0);
assert.equal(depthOf(150), MAX_DEPTH);
assert.equal(depthOf(-3), 0);
assert.equal(depthOf(NaN), 0);
for (let p = 1; p <= 100; p++) assert.ok(depthOf(p) > depthOf(p - 1), `depthOf monoton gagal di ${p}`);
assert.equal(pressureAt(0), 1);
assert.equal(pressureAt(500), 51);
assert.equal(pressureAt(1000), 101);

// tingkatan
assert.equal(tierOf(0).name, "PERMUKAAN");
assert.equal(tierOf(99).name, "PERMUKAAN");
assert.equal(tierOf(100).name, "PERENANG");
assert.equal(tierOf(249).name, "PERENANG");
assert.equal(tierOf(250).name, "PENYELAM");
assert.equal(tierOf(500).name, "PEMBURU DALAM");
assert.equal(tierOf(750).name, "LEGENDA PALUNG");
assert.equal(tierOf(1000).name, "LEGENDA PALUNG");
for (let i = 1; i < TIERS.length; i++) assert.ok(TIERS[i].from > TIERS[i - 1].from);
for (let i = 0; i < DEPTH_FACTS.length; i++) {
  const f = DEPTH_FACTS[i];
  assert.ok(f.m > 0 && f.m <= MAX_DIVE, `fakta ${f.m}`);
  if (i) assert.ok(f.m > DEPTH_FACTS[i - 1].m, "fakta harus urut");
}

// ronde: 7 prompt berbeda, deterministik dengan rand tetap
for (let s = 0; s < 50; s++) {
  const r = pickRound();
  assert.equal(r.length, ROUND_PROMPTS);
  assert.equal(new Set(r.map((p) => p.id)).size, ROUND_PROMPTS);
}
assert.deepEqual(
  pickRound(() => 0).map((p) => p.id),
  PROMPTS.slice(0, ROUND_PROMPTS).map((p) => p.id),
);
assert.equal(pickRound(() => 0.9999).length, ROUND_PROMPTS);

// ronde harian: 7 prompt berbeda, deterministik, ganti tiap hari, dan merata (tiap prompt keluar bergantian)
for (let d = 0; d < 200; d++) {
  const a = dailyRound(d);
  assert.equal(a.length, ROUND_PROMPTS);
  assert.equal(new Set(a.map((p) => p.id)).size, ROUND_PROMPTS, `hari ${d} ada dobel`);
  assert.deepEqual(a.map((p) => p.id), dailyRound(d).map((p) => p.id));
}
assert.notDeepEqual(dailyRound(5).map((p) => p.id), dailyRound(6).map((p) => p.id));
{
  // Dalam satu putaran penuh daftar, tiap prompt keluar sekitar sama sering (tidak ada yang absen).
  const seen = new Map<string, number>();
  const days = Math.ceil(PROMPTS.length / ROUND_PROMPTS) * 4;
  for (let d = 0; d < days; d++) for (const p of dailyRound(d)) seen.set(p.id, (seen.get(p.id) ?? 0) + 1);
  assert.equal(seen.size, PROMPTS.length, "ada prompt yang tidak pernah keluar");
}
assert.equal(dayIndex(Date.UTC(2025, 0, 1, 0, 0)), 0);
assert.equal(dayIndex(Date.UTC(2025, 0, 1, 16, 59)), 0);
assert.equal(dayIndex(Date.UTC(2025, 0, 1, 17, 0)), 1); // 00:00 WIB

// daftar soal untuk klien = daftar lengkap di server, urutan sama (soal harian bergantung padanya)
assert.deepEqual(QUESTIONS, PROMPTS.map(({ id, text }) => ({ id, text })));

// soal harian sekali sehari: kemajuan tersimpan per hari dan hanya diterima kalau cocok dengan soal hari itu
{
  const mem = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const day = 700;
  const answers = dailyRound(day).map((p) => ({ id: p.id, key: "x", points: 50, skipped: false }));
  const s = { day, ticket: null, answers: answers.slice(0, 3) };
  assert.equal(loadDaily(day), null, "belum main");
  saveDaily(s);
  assert.deepEqual(loadDaily(day), s, "refresh melanjutkan");
  assert.equal(loadDaily(day + 1), null, "besok soal baru");
  saveDaily({ ...s, answers });
  assert.equal(loadDaily(day)!.answers.length, ROUND_PROMPTS, "selesai tetap selesai");
  for (const bad of [[...answers].reverse(), [...answers, answers[0]], [{ ...answers[0], points: 999 }], [null]]) {
    saveDaily({ ...s, answers: bad as typeof answers });
    assert.equal(loadDaily(day), null, "isi tidak cocok");
  }
  for (const raw of ["{", "null", "5"]) {
    mem.set("krillion-daily", raw);
    assert.equal(loadDaily(day), null);
  }
  delete (globalThis as { localStorage?: unknown }).localStorage;
}

// integritas seed
assert.deepEqual(SEED_DUPES, []);
assert.deepEqual(ALIAS_ERRORS, []);
// "kupu2" ditulis ulang jadi "kupu kupu"; varian berawalan kategori jatuh ke jawaban baku.
assert.equal(normalize("Kupu2"), "kupu kupu");
assert.equal(normalize("kupu-kupu"), "kupu kupu");
assert.equal(canonical("hewan-terbang", normalize("kupu2")), "kupu kupu");
assert.equal(canonical("buah", "buah apel"), "apel");
assert.equal(canonical("buah", "tidak ada"), "tidak ada");
// pencocokan longgar: kata pengantar, spasi, dan salah ketik satu huruf
assert.equal(canonical("olahraga", "bulutangkis"), "bulu tangkis");
assert.equal(canonical("buah", "buah semangka"), "semangka");
assert.equal(canonical("buah", "semangkaa"), "semangka");
assert.equal(canonical("gunung", "gunung kerinci"), "kerinci");
assert.equal(canonical("merek-kendaraan", "mobil avanza"), "avanza");
assert.equal(canonical("benda-merah", "mobil avanza"), "mobil avanza"); // hanya di soal yang cocok
assert.equal(canonical("buah", "mang"), "mang"); // terlalu pendek untuk ditebak
assert.ok(PROMPTS.length >= 25, `prompt: ${PROMPTS.length}`);
assert.equal(new Set(PROMPTS.map((p) => p.id)).size, PROMPTS.length);
for (const p of PROMPTS) {
  const keys = Object.keys(p.seeds);
  // Data inti + lib/krillion-data: cukup lengkap supaya jawaban wajar langsung dikenal.
  assert.ok(keys.length >= 120 && keys.length <= 1000, `${p.id}: ${keys.length}`);
  for (const k of keys) {
    assert.equal(normalize(k), k, `${p.id}/${k} tidak baku`);
    assert.ok(validKey(k), `${p.id}/${k} tidak sah`);
    assert.ok(Number.isInteger(p.seeds[k]) && p.seeds[k] > 0, `${p.id}/${k} count`);
  }
}

// alur store memori
async function main() {
  _resetMemory();
  const id = PROMPTS[0].id;
  const r1 = await submit(id, "kucing");
  assert.equal(r1.approved, true);
  assert.equal(r1.count, PROMPTS[0].seeds["kucing"] + 1);

  const a = await submit(id, "hewanfiktif");
  assert.deepEqual([a.count, a.approved], [1, false]);
  const b = await submit(id, "hewanfiktif");
  assert.deepEqual([b.count, b.approved], [2, false]);
  assert.equal(b.total, a.total);
  const c = await submit(id, "hewanfiktif");
  assert.deepEqual([c.count, c.approved], [3, true]);
  assert.equal(c.total, b.total + 3);

  const t = await top(id, 10);
  assert.equal(t.length, 10);
  assert.equal(t[0].display, "kucing");
  await route();
  console.log("krillion ok");
}

// POST /api/krillion: hanya jawaban persis + resmi yang diterima; sisanya ditahan di server.
async function route() {
  _resetMemory();
  let n = 0;
  const post = async (answer: string, extra: { decline?: boolean; ip?: string } = {}, prompt = "buah") => {
    const res = await POST(
      new Request("http://countdown.test/api/krillion", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": extra.ip ?? `10.0.0.${++n}` },
        body: JSON.stringify({ prompt, answer, decline: extra.decline }),
      }),
    );
    return { code: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const count = async (key: string) => (await standing("buah", key)).count;
  const seed = PROMPTS.find((p) => p.id === "buah")!.seeds;

  // persis -> langsung diterima
  const ok = await post("Apel");
  assert.deepEqual([ok.body.status, ok.body.key, ok.body.count], ["ok", "apel", seed.apel + 1]);
  assert.ok((ok.body.points as number) >= 5);

  // koreksi -> ditawarkan dulu, tidak dicatat, tanpa poin; setelah disetujui baru dihitung
  const fix = await post("semangkaa");
  assert.deepEqual(fix.body, { status: "confirm", suggestion: "semangka" });
  assert.equal(await count("semangka"), seed.semangka);
  assert.equal(await count("semangkaa"), 0);
  assert.equal((await post("semangka")).body.status, "ok");
  assert.equal(await count("semangka"), seed.semangka + 1);

  // koreksi ditolak -> ketikan asli dicatat, tidak diterima
  assert.deepEqual((await post("semangkaa", { decline: true })).body, { status: "unknown", key: "semangkaa" });
  assert.equal((await known("buah", "semangkaa")).known, false);
  assert.equal(await count("semangka"), seed.semangka + 1);

  // belum ada -> ditolak tapi dicatat; pemain yang sama tidak bisa meresmikannya sendiri
  const me = { ip: "10.9.9.9" };
  for (let i = 0; i < 3; i++) assert.deepEqual((await post("buahkhayal", me)).body, { status: "unknown", key: "buahkhayal" });
  assert.deepEqual(await standing("buah", "buahkhayal").then((s) => [s.count, s.approved]), [1, false]);
  assert.ok(!(await top("buah", 999)).some((e) => e.display === "buahkhayal"));
  // batas laju: tembakan ke-4 dalam 3 detik ditolak
  assert.equal((await post("apel", me)).code, 429);

  // resmi setelah 3 orang berbeda (desain lama); yang ke-3 masih diperingatkan, sesudahnya diterima
  assert.equal((await post("buahkhayal")).body.status, "unknown");
  assert.equal((await post("buahkhayal")).body.status, "unknown");
  assert.equal((await known("buah", "buahkhayal")).known, true);
  assert.equal((await post("buahkhayal")).body.status, "ok");

  // jawaban resmi tidak kena filter kata kasar: "anjing" memang hewan (di soal lain tetap ditolak)
  for (const [prompt, a] of [["hewan-peliharaan", "anjing"], ["hewan-kaki-empat", "Monyet"], ["serangga", "jangkrik"]] as const)
    assert.equal((await post(a, {}, prompt)).body.status, "ok", a);

  // kata kasar / tidak sah tidak disimpan
  assert.equal((await post("anjing")).body.reason, "bad-word");
  assert.equal(await count("anjing"), 0);
  assert.equal((await post("x")).body.reason, "invalid");
}
main();

// Bank soal server (lib/runs/bank.ts): pemeriksaan isi, pengambilan dari branch `soal`, soal di dalam token,
// dan kunci jawaban tidak terjangkau dari kode browser. Jalankan: npx tsx tests/test-bank.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { GET as timelinePhoto } from "../app/api/run/photo/timeline/route";
import { GET as guesserPhoto } from "../app/api/run/photo/route";
import { PRACTICE as PLACES } from "../lib/geoguesser";
import { PRACTICE as SHOTS } from "../lib/geotimeline";
import { PRACTICE as FACTS, type Fact } from "../lib/mothshot";
import { BUNDLED, PARSERS, bank, parseConnect, parseGeoguesser, parseGeotimeline, parseMothshot, parsePhrazle, type BankId } from "../lib/runs/bank";
import { VERIFIERS } from "../lib/runs/registry";
import { newSealed, openSealed, seal } from "../lib/runs/sealed";

const IDS = Object.keys(PARSERS) as BankId[];

/* ---------------------------------------------------------------- isi berkas yang salah ditolak */
const good = BUNDLED.geoguesser.slice(0, 5);
const withPhoto = (photo: string) => [{ ...good[0], photo }, ...good.slice(1)];
assert.equal(parseGeoguesser(good).length, 5);
for (const photo of [
  "http://169.254.169.254/latest/meta-data.jpg",
  "http://upload.wikimedia.org/wikipedia/commons/a.jpg",
  "https://upload.wikimedia.org.evil.test/wikipedia/commons/a.jpg",
  "https://evil.test/https://upload.wikimedia.org/wikipedia/commons/a.jpg",
  "https://upload.wikimedia.org@evil.test/wikipedia/commons/a.jpg",
  "https://upload.wikimedia.org/wikipedia/commons/a.svg",
])
  assert.throws(() => parseGeoguesser(withPhoto(photo)), /photo harus/, `server tidak boleh mengunduh ${photo}`);
assert.throws(() => parseGeoguesser([{ ...good[0], country: "XX" }, ...good.slice(1)]), /country/);
assert.throws(() => parseGeoguesser([...good, good[0]]), /ganda/);
assert.throws(() => parseGeotimeline([{ ...BUNDLED.geotimeline[0], date: [2001, 2, 30] }, ...BUNDLED.geotimeline.slice(1, 5)]), /date/);
assert.throws(() => parseMothshot([{ ...BUNDLED.mothshot[0], a: "132" }, ...BUNDLED.mothshot.slice(1, 5)]), /soal 1 .*angka/);
assert.throws(() => parseMothshot([]), /minimal/);
const group = { kuning: ["A", "SATU DUA TIGA EMPAT"], hijau: ["B", "LIMA ENAM TUJUH DELAPAN"], biru: ["C", "MERAH PUTIH HIJAU BIRU"], ungu: ["D", "KUDA SAPI AYAM IKAN"] };
assert.equal(parseConnect([group])[0]!.length, 4);
assert.throws(() => parseConnect([{ ...group, ungu: ["D", "KUDA SAPI AYAM SATU"] }]), /ganda: SATU/);
assert.throws(() => parseConnect([{ ...group, ungu: ["D", "KUDA SAPI AYAM"] }]), /soal 1 ungu/);
assert.throws(() => parsePhrazle({ Peribahasa: ["ada gula ada semut"] }), /huruf besar/);
assert.throws(() => parsePhrazle([]), /objek/);

/* ---------------------------------------------------------------- latihan tidak beririsan dengan bank server */
const ids = new Set([...BUNDLED.geoguesser, ...BUNDLED.geotimeline].map((p) => p.photo));
assert.ok([...PLACES, ...SHOTS].every((p) => !ids.has(p.photo)));
assert.ok(FACTS.every((f) => !BUNDLED.mothshot.some((b) => b.q === f.q)));

/* ---------------------------------------------------------------- kunci jawaban tidak terjangkau dari browser */
{
  const root = process.cwd();
  const seen = new Set<string>();
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? join(root, spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
    return base && ([base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((f) => /\.\w+$/.test(f) && existsSync(f)) ?? null);
  };
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
      const next = resolve(file, (m[1] ?? m[2])!);
      if (next && /\.tsx?$/.test(next)) walk(next);
      else if (next) seen.add(next);
    }
  };
  for (const f of readdirSync("components", { recursive: true, encoding: "utf8" })) if (/\.tsx?$/.test(f)) walk(join(root, "components", f));
  assert.ok(seen.has(join(root, "lib", "mothshot.ts")), "penelusuran impor berjalan");
  for (const f of seen) assert.ok(!/^lib[\\/]runs[\\/](bank|data|registry|sealed|ticket)/.test(relative(root, f)), `${relative(root, f)} terjangkau dari browser`);
}

/* ---------------------------------------------------------------- pengambilan & token */
async function main() {
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  const realError = console.error;
  let calls = 0;
  let reply: () => Response = () => new Response("", { status: 500 });
  globalThis.fetch = (async (u: string | URL | Request) => {
    calls++;
    assert.match(String(u), /^https:\/\/raw\.githubusercontent\.com\/fathoni-tr\/countdown-magang\/soal\/[a-z]+\.json$/);
    return reply();
  }) as typeof fetch;
  console.error = () => {};
  try {
    assert.equal(await bank("connect", false), BUNDLED.connect, "dev/tes: tanpa jaringan");
    assert.equal(calls, 0);
    // GitHub gagal -> salinan deploy; tidak dicoba di tiap permintaan.
    assert.equal(await bank("connect", true), BUNDLED.connect);
    assert.equal(await bank("connect", true), BUNDLED.connect);
    assert.equal(calls, 1);
    // Pulih -> isi baru, sekali ambil walau diminta bersamaan, lalu di-cache.
    let t = realNow() + 60_000;
    Date.now = () => t;
    reply = () => new Response(JSON.stringify([group]));
    const [a, b] = await Promise.all([bank("connect", true), bank("connect", true)]);
    assert.ok(a === b && a.length === 1);
    assert.equal(calls, 2);
    await bank("connect", true);
    assert.equal(calls, 2, "cache 5 menit");
    // Salah ketik di GitHub -> isi sah terakhir tetap dipakai.
    t += 6 * 60_000;
    reply = () => new Response("[{ rusak");
    assert.equal(await bank("connect", true), a);
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
    console.error = realError;
  }

  /* Tiket: jawaban hanya di dalam token tersegel, tidak pernah di balasan. */
  const H = { host: "countdown.test", origin: "http://countdown.test" };
  const url = (p: string, g: string) => `http://countdown.test/api/run${p}?game=${g}`;
  for (const g of IDS) {
    const t = (await (await runGET(new Request(url("", g)))).json()) as { token: string; view?: unknown };
    const o = openSealed(t.token, g, 1e9);
    assert.ok(o.ok && o.st.q, `${g}: soal di dalam token`);
    if (g === "mothshot") {
      const q = o.st.q as Fact[];
      assert.deepEqual(t.view, q.map((f) => ({ q: f.q, unit: f.unit, cat: f.cat })));
    }
    if (g.startsWith("geo")) assert.equal(t.view, undefined);
    // Token lama tanpa soal (dibuat sebelum deploy) ditolak rapi, tidak jatuh ke soal latihan yang publik.
    const old = seal(newSealed(g, "", Date.now() - 60_000));
    const s = await stepPOST(new Request(url("/step", g), { method: "POST", headers: H, body: JSON.stringify({ token: old, move: 1 }) }));
    assert.deepEqual([s.status, await s.json()], [400, { reason: "expired" }], g);
    const e = await runPOST(new Request(url("", g), { method: "POST", headers: H, body: JSON.stringify({ token: old, name: "Lama", key: "0".repeat(32) }) }));
    assert.deepEqual([e.status, await e.json()], [400, { reason: "expired" }], g);
    if (g === "geoguesser") assert.equal((await guesserPhoto(new Request(`http://countdown.test/x?k=0&t=${old}`))).status, 400);
    if (g === "geotimeline") assert.equal((await timelinePhoto(new Request(`http://countdown.test/x?k=0&t=${old}`))).status, 400);
  }

  /* Mothshot lewat HTTP: jawaban baru keluar sesudah menebak, token lama tidak bisa mencoba lagi. */
  const sp = VERIFIERS.mothshot!.sealed!;
  const min = sp.minStepMs;
  assert.ok(min >= 1000);
  sp.minStepMs = 0;
  const post = async (p: string, body: object) => {
    const r = await (p ? stepPOST : runPOST)(new Request(url(p, "mothshot"), { method: "POST", headers: H, body: JSON.stringify({ name: "Bank", key: "0".repeat(32), ...body }) }));
    return { status: r.status, body: (await r.json()) as { token: string; feedback: { a: number; points: number }; done?: boolean; score?: number } };
  };
  const first = ((await (await runGET(new Request(url("", "mothshot")))).json()) as { token: string }).token;
  const o = openSealed(first, "mothshot", 1e9);
  assert.ok(o.ok);
  const q = o.st.q as Fact[];
  assert.equal((await post("", { token: first, data: { moves: q.map((f) => f.a) } })).status, 400, "tebakan dari klien diabaikan");
  let token = first;
  let total = 0;
  for (const [k, f] of q.entries()) {
    const r = await post("/step", { token, move: f.a * (k + 1) });
    assert.equal(r.status, 200);
    assert.equal(r.body.feedback.a, f.a);
    assert.equal(!!r.body.done, k === q.length - 1);
    if (k === 0) assert.equal((await post("/step", { token: first, move: 1 })).status, 409, "tidak bisa mengulang setelah melihat jawaban");
    total += r.body.feedback.points;
    token = r.body.token;
  }
  assert.deepEqual((await post("", { token })).body, { ok: true, score: total, keepsBest: true });
  sp.minStepMs = min;
  console.log("test-bank OK", IDS.map((g) => `${g} ${BUNDLED[g].length}`).join(", "));
}
void main();

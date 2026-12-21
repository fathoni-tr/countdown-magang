// Ronde tersegel: seed tidak bocor, langkah dinilai server, token tidak bisa bercabang, skor dari token.
// Jalankan: npx tsx tests/test-runs-sealed.ts
import assert from "node:assert/strict";
import { GET as runGET, POST as runPOST } from "../app/api/run/route";
import { POST as stepPOST } from "../app/api/run/step/route";
import { memBanned, top } from "../lib/leaderboard";
import { sealedGuessVerifier } from "../lib/runs/guess";
import { VERIFIERS } from "../lib/runs/registry";
import { isSealedToken, newSealed, openSealed, seal } from "../lib/runs/sealed";
import { issueTicket } from "../lib/runs/ticket";

const GAME = "globle"; // slot game sungguhan, verifier diganti versi uji di bawah
const prev = VERIFIERS[GAME];
const digit = (seed: number) => String(seed % 10);
VERIFIERS[GAME] = sealedGuessVerifier<string, string, "up" | "down" | "hit">({
  answer: (seed) => digit(seed),
  valid: (m, _o, p): m is string => typeof m === "string" && /^[0-9]$/.test(m) && !p.includes(m),
  feedback: (a, g) => (g === a ? "hit" : g < a ? "up" : "down"),
  solved: (a, g) => a === g,
  max: () => 6,
  maxMoves: 6,
  minStepMs: 0,
});

let ip = 0;
const H = (origin = "http://countdown.test") => ({ host: "countdown.test", origin, "x-real-ip": `70.0.0.${++ip}` });
const ticket = async () =>
  (await (await runGET(new Request(`http://countdown.test/api/run?game=${GAME}`))).json()) as Record<string, unknown> & { token: string };
const step = (token: string, move: unknown, origin?: string) =>
  stepPOST(new Request(`http://countdown.test/api/run/step?game=${GAME}`, { method: "POST", body: JSON.stringify({ token, move }), headers: H(origin) }));
const submit = (token: string, name: string, data?: unknown) =>
  runPOST(new Request(`http://countdown.test/api/run?game=${GAME}`, { method: "POST", body: JSON.stringify({ token, name, data }), headers: H() }));
type StepJson = { token: string; feedback: { f: string; won: boolean; done: boolean; answer?: string }; done?: boolean; reason?: string };

/** Main jujur: cari biner dengan umpan balik server. */
async function playHonest(): Promise<{ token: string; guesses: number }> {
  let { token } = await ticket();
  let lo = 0, hi = 9, n = 0;
  for (;;) {
    const g = Math.floor((lo + hi) / 2);
    const r = (await (await step(token, String(g))).json()) as StepJson;
    n++;
    token = r.token;
    if (r.feedback.won) return { token, guesses: n };
    if (r.feedback.f === "up") lo = g + 1;
    else hi = g - 1;
  }
}

async function main() {
  // Tiket tersegel: tanpa seed, token terenkripsi, isi tidak terbaca.
  const t = await ticket();
  assert.equal(t.sealed, true);
  assert.ok(!("seed" in t), "seed tidak dikirim");
  assert.ok(isSealedToken(t.token));
  assert.ok(!Buffer.from(t.token.slice(3), "base64url").toString("latin1").includes(`"s":`), "isi token terenkripsi");

  // Langkah dinilai server; token lama tidak bisa dipakai untuk langkah lain (oracle).
  const a = (await (await step(t.token, "5")).json()) as StepJson;
  assert.ok(a.token && a.token !== t.token && typeof a.feedback.f === "string");
  if (!a.feedback.won) {
    const fork = await step(t.token, "4");
    assert.equal(fork.status, 409, "token lama tidak bisa bercabang");
    assert.equal(((await fork.json()) as StepJson).reason, "stale");
  }
  // Kiriman ulang langkah yang SAMA dengan token lama (jaringan putus) tetap sukses & umpan baliknya sama.
  const again = (await (await step(t.token, "5")).json()) as StepJson;
  assert.deepEqual(again.feedback, a.feedback, "kiriman ulang idempoten");

  assert.equal((await step(t.token, "5", "https://evil.example")).status, 403, "lintas situs");
  assert.equal((await step(t.token, "x")).status, 400, "langkah tidak sah");
  assert.equal((await step(t.token, { $: 1 })).status, 400);
  assert.equal((await step("s1.AAAA", "5")).status, 400, "token palsu");
  assert.equal((await step(issueTicket(GAME).token, "5")).status, 400, "tiket biasa tidak diterima");

  // Tiket biasa (seed terbuka) tidak bisa dipakai untuk mengirim skor game tersegel.
  const plain = issueTicket(GAME);
  assert.equal((await submit(plain.token, "curang", { guesses: [digit(plain.seed)] })).status, 400, "tiket biasa ditolak");

  // Token buatan sendiri dengan langkah palsu: tidak bisa (AES-GCM).
  const forged = t.token.slice(0, -4) + (t.token.endsWith("AAAA") ? "BBBB" : "AAAA");
  assert.equal((await submit(forged, "curang")).status, 400, "token diubah ditolak");

  // Skor = hasil dari langkah di token; data klien diabaikan.
  const h = await playHonest();
  const r = await submit(h.token, "Jujur", { guesses: ["1"], score: 999 });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, score: 1, best: h.guesses });
  assert.equal((await submit(h.token, "Jujur")).status, 409, "token sekali pakai");
  assert.equal((await submit(h.token, "Lain")).status, 409, "tidak bisa diklaim nama lain");
  assert.equal((await step(h.token, "0")).status, 409, "ronde selesai: langkah ditolak");

  // Ronde belum selesai tidak bisa dikirim.
  const half = await ticket();
  const s1 = (await (await step(half.token, "0")).json()) as StepJson;
  if (!s1.feedback.won) assert.equal((await submit(s1.token, "Setengah")).status, 400, "ronde belum selesai");

  // Jeda minimum menurut jam server.
  VERIFIERS[GAME]!.sealed!.minStepMs = 60_000;
  const slow = await ticket();
  const fast = await step(slow.token, "1");
  assert.equal(fast.status, 429, "terlalu cepat");
  assert.equal(((await fast.json()) as { reason: string }).reason, "too-fast");
  VERIFIERS[GAME]!.sealed!.minStepMs = 0;
  delete VERIFIERS[GAME]!.sealed!.stepMs;

  // Jeda boleh bergantung pada isi langkah (mis. biaya level = jumlah klik).
  VERIFIERS[GAME]!.sealed!.stepMs = (_o, moves) => 1000 * moves.length;
  const paced = await ticket();
  const p0 = (await (await step(paced.token, "1")).json()) as StepJson;
  if (!p0.feedback.won) {
    const p1 = await step(p0.token, "2");
    assert.equal(p1.status, 429, "jeda per langkah mengikuti isi langkah");
    const w = ((await p1.json()) as { waitMs: number }).waitMs;
    assert.ok(w > 0 && w <= 1000, `jeda per langkah ${w} ms`);
  }
  VERIFIERS[GAME]!.sealed!.minStepMs = 0;
  delete VERIFIERS[GAME]!.sealed!.stepMs;

  // Token kedaluwarsa / game lain.
  const old = seal({ ...newSealed(GAME, "", Date.now() - 5 * 3600_000) });
  assert.equal((await step(old, "1")).status, 400, "kedaluwarsa");
  assert.deepEqual(openSealed(seal(newSealed("snake", "")), GAME, 1e9), { ok: false, reason: "wrong-game" });

  // Pilihan ronde asing ditolak (spec tanpa opt = harus kosong).
  assert.equal((await runGET(new Request(`http://countdown.test/api/run?game=${GAME}&o=x`))).status, 400);

  // Nama diblokir.
  memBanned.add("lab ap");
  const b = await playHonest();
  assert.equal((await submit(b.token, "Lab AP")).status, 403, "nama diblokir");
  assert.deepEqual((await top(GAME)).map((e) => e.name), ["Jujur"]);

  VERIFIERS[GAME] = prev;
  console.log("test-runs-sealed: semua lolos");
}

void main();

// Jalankan: npx tsx test-krillion.ts
import assert from "node:assert/strict";
import { MAX_ANSWERS, MAX_ROUND_SCORE, normalize, points, PROMPTS, SEED_DUPES, validKey } from "./lib/krillion";
import { _resetMemory, submit, top } from "./lib/krillion-store";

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
assert.equal(points(3, 2000), 100);
assert.equal(points(1, 1_000_000), 100);
let prev = Infinity;
for (let c = 1; c <= 1000; c++) {
  const p = points(c, 1000);
  assert.ok(p <= prev, `monoton gagal di ${c}`);
  assert.ok(p >= 5 && p <= 100);
  prev = p;
}
assert.equal(MAX_ANSWERS, 10);
assert.equal(MAX_ROUND_SCORE, 1000);

// integritas seed
assert.deepEqual(SEED_DUPES, []);
assert.ok(PROMPTS.length >= 25, `prompt: ${PROMPTS.length}`);
assert.equal(new Set(PROMPTS.map((p) => p.id)).size, PROMPTS.length);
for (const p of PROMPTS) {
  const keys = Object.keys(p.seeds);
  assert.ok(keys.length >= 25 && keys.length <= 40, `${p.id}: ${keys.length}`);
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

  const a = await submit(id, "capybara");
  assert.deepEqual([a.count, a.approved], [1, false]);
  const b = await submit(id, "capybara");
  assert.deepEqual([b.count, b.approved], [2, false]);
  assert.equal(b.total, a.total);
  const c = await submit(id, "capybara");
  assert.deepEqual([c.count, c.approved], [3, true]);
  assert.equal(c.total, b.total + 3);

  const t = await top(id, 10);
  assert.equal(t.length, 10);
  assert.equal(t[0].display, "kucing");
  console.log("krillion ok");
}
main();

// Self-check Weaver. Jalankan: npx tsx tests/test-weaver.ts
import assert from "node:assert/strict";
import { rng } from "../lib/rng";
import { MIN_FIRST, bfs, checkStep, commonGraph, guidePath, makePair, shortestPath, weaverGraph, isStep } from "../lib/weaver";
import { ANSWERS, WORDS } from "../lib/words";

const g = weaverGraph();
assert.equal(g.words.size, new Set(WORDS[4]).size);
for (let i = 0; i < 200; i++) {
  const p = makePair(g);
  assert.ok(p.par >= 3 && p.par <= 6, "par 3-6");
  assert.equal(bfs(g, p.start).get(p.target), p.par);
  const path = shortestPath(g, p.start, p.target)!;
  assert.equal(path.length, p.par + 1);
  for (let k = 1; k < path.length; k++) {
    assert.ok(g.words.has(path[k]));
    assert.ok(isStep(path[k - 1], path[k]));
  }
}
const [a] = [...g.words];
// Regresi "kata pertama tidak bisa dimasukkan": banyak seed, soal selalu bisa ditempuh kata UMUM.
const common = new Set(ANSWERS[4]);
const c = commonGraph();
for (let s = 0; s < 1000; s++) {
  const p = makePair(g, rng(s % 2 ? s : `ronde-${s}`));
  assert.ok(common.has(p.start) && common.has(p.target), `seed ${s}: ${p.start}->${p.target} kata tidak umum`);
  assert.ok(c.adj.get(p.start)!.length >= MIN_FIRST, `seed ${s}: ${p.start} kurang pilihan langkah pertama`);
  assert.equal(bfs(c, p.start).get(p.target), p.par, `seed ${s}: jalur kata umum = optimal`);
  const path = guidePath(p.start, p.target)!;
  assert.equal(path.length, p.par + 1);
  assert.ok(path.every((w) => common.has(w)), `seed ${s}: petunjuk pakai kata umum`);
}
const n = g.adj.get(a)![0];
assert.equal(checkStep(g, a, n), "ok");
assert.equal(checkStep(g, a, a), "same");
assert.equal(checkStep(g, a, "zz"), "short");
assert.equal(checkStep(g, a, "qqqq"), "unknown");
console.log("test-weaver OK");

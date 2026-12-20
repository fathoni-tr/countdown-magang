// Self-check Weaver. Jalankan: npx tsx tests/test-weaver.ts
import assert from "node:assert/strict";
import { bfs, checkStep, makePair, shortestPath, weaverGraph, isStep } from "../lib/weaver";
import { WORDS } from "../lib/words";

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
const n = g.adj.get(a)![0];
assert.equal(checkStep(g, a, n), "ok");
assert.equal(checkStep(g, a, a), "same");
assert.equal(checkStep(g, a, "zz"), "short");
assert.equal(checkStep(g, a, "qqqq"), "unknown");
console.log("test-weaver OK");

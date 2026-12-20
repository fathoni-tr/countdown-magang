import assert from "node:assert/strict";
import { THEMES, combosFor, fallbackPuzzle, generatePuzzle, validatePuzzle } from "../lib/strands";

assert.ok(THEMES.length >= 8, "minimal 8 tema");

for (const t of THEMES) {
  assert.ok(combosFor(t).length > 0, `${t.id}: tidak ada kombinasi total 48`);
  for (const w of [...t.words, ...t.spans]) assert.match(w, /^[a-z]+$/, `${t.id}: ${w}`);
  for (const w of t.words) assert.ok(w.length >= 4 && w.length <= 8, `${t.id}: panjang ${w}`);
  for (const w of t.spans) assert.ok(w.length >= 6 && w.length <= 10, `${t.id}: spangram ${w}`);

  let fb = 0;
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) {
    const p = generatePuzzle(t);
    assert.deepEqual(validatePuzzle(p), [], `${t.id} #${i}`);
    if (p.fallback) fb++;
  }
  // Tata letak cadangan juga harus sah.
  const f = fallbackPuzzle(t);
  assert.ok(f, `${t.id}: cadangan tidak ada`);
  assert.deepEqual(validatePuzzle(f), [], `${t.id} cadangan`);
  console.log(`${t.id}: ok (cadangan ${fb}/5, ${Date.now() - t0}ms)`);
  assert.ok(fb <= 1, `${t.id}: terlalu sering jatuh ke cadangan`);
}
console.log("semua tes Strands lulus");

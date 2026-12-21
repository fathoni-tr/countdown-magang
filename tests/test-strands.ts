import assert from "node:assert/strict";
import { inDict } from "../lib/runs/games/strands";
import { rng } from "../lib/rng";
import { CELLS, HINT, HINT_EVERY, THEMES, combosFor, fallbackPuzzle, generatePuzzle, isPath, neighbors, randomPuzzle, strandsReplay, strandsStep, validatePuzzle, type Puzzle } from "../lib/strands";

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

const step = (p: Puzzle, moves: readonly unknown[], move: unknown) => strandsStep(p, moves, move, inDict);
const replay = (p: Puzzle, moves: readonly unknown[]) => strandsReplay(p, moves, inDict);

/** Jalur kata kamus (bukan tema) di papan, untuk menguji kemajuan petunjuk. */
function extras(p: Puzzle, want: number): number[][] {
  const theme = new Set(p.words.map((w) => w.word));
  const out: number[][] = [];
  const got = new Set<string>();
  const walk = (path: number[]) => {
    if (out.length >= want) return;
    const w = path.map((i) => p.grid[i]).join("");
    if (path.length >= 4 && inDict(w) && !theme.has(w) && !got.has(w)) {
      got.add(w);
      out.push([...path]);
    }
    if (path.length === 6) return;
    for (const nb of neighbors(path[path.length - 1]!)) if (!path.includes(nb)) walk([...path, nb]);
  };
  for (let c = 0; c < CELLS && out.length < want; c++) walk([c]);
  return out;
}

// Langkah ronde (dipakai server & klien offline).
let hinted = 0;
for (let seed = 1; seed <= 40 && hinted < 2; seed++) {
  const p = randomPuzzle(rng(seed));
  const paths = p.words.map((w) => w.cells);
  assert.deepEqual(validatePuzzle(p), []);
  const first = step(p, [], paths[0]);
  assert.deepEqual(first, { k: "theme", word: p.words[0]!.word, cells: paths[0], span: p.words[0]!.spangram, done: false });
  assert.equal(step(p, [paths[0]], paths[0]), null, "kata sudah ketemu");
  assert.equal(step(p, [], HINT), null, "petunjuk belum ada");
  assert.equal(step(p, paths.slice(0, -1), paths.at(-1))?.k === "theme" && (step(p, paths.slice(0, -1), paths.at(-1)) as { done: boolean }).done, true, "kata terakhir = selesai");
  assert.equal(step(p, paths, paths[0]), null, "langkah setelah selesai");
  assert.equal(replay(p, paths)?.done, true);
  const ex = extras(p, HINT_EVERY);
  if (ex.length < HINT_EVERY) continue;
  const fx = step(p, [], ex[0]);
  assert.equal(fx?.k, "extra", "kata kamus bukan tema");
  assert.equal(step(p, [ex[0]], ex[0]), null, "kata lain sudah dihitung");
  const h = step(p, ex, HINT);
  assert.ok(h?.k === "hint" && p.words.some((w) => !w.spangram && w.cells === h.cells), "petunjuk = sel satu kata tema (bukan spangram dulu)");
  assert.equal(step(p, [...ex, HINT], HINT), null, "satu petunjuk per 3 kata lain");
  const st = replay(p, [...ex, HINT, ...paths]);
  assert.deepEqual(st && { done: st.done, hinted: st.hinted.length, extra: st.extra.length }, { done: true, hinted: 1, extra: HINT_EVERY });
  hinted++;
}
assert.equal(hinted, 2, "ada papan dengan cukup kata lain untuk diuji");
const pz = randomPuzzle(rng(3));
assert.equal(step(pz, [], [0, 2, 3, 4]), null, "tidak bertetangga");
assert.equal(step(pz, [], [0, 1, 0, 1]), null, "sel dipakai ulang");
assert.equal(step(pz, [], [0, 1, 2, 99]), null, "di luar papan");
assert.equal(step(pz, [], [0, 1, 2]), null, "terlalu pendek");
assert.ok(!isPath([0, 1, 2, 3, 4, 5, 11, 10, 9, 8, 7]), "terlalu panjang");
assert.equal(step(pz, [], "x"), null);
console.log("semua tes Strands lulus");

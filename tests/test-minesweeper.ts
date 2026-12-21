// Self-check Minesweeper. Jalankan: npx tsx tests/test-minesweeper.ts
// Tanpa framework. Gagal = throw.
import assert from "node:assert/strict";
import {
  LEVELS,
  flagAll,
  flagCount,
  generate,
  hitMine,
  isBetter,
  levelOf,
  mineOrder,
  msChord,
  msFlag,
  msReveal,
  msWon,
  rng,
} from "../lib/minesweeper";

let n = 0;
function check(name: string, fn: () => void) {
  fn();
  n++;
  console.log("  ok  " + name);
}

console.log("Minesweeper");

check("tingkat sesuai Google: 10×8/10, 18×14/40, 24×20/99", () => {
  assert.deepEqual(
    LEVELS.map((l) => [l.w, l.h, l.mines]),
    [[10, 8, 10], [18, 14, 40], [24, 20, 99]],
  );
  assert.equal(levelOf("ahli").id, "sulit");
  assert.equal(levelOf("pemula").id, "mudah");
  assert.equal(levelOf(null).id, "mudah");
  assert.equal(levelOf("sedang").id, "sedang");
});

check("jumlah ranjau tepat dan angka tetangga benar", () => {
  for (const lv of LEVELS) {
    const g = generate(lv, 3, 3, rng(lv.mines));
    assert.equal(g.length, lv.h);
    assert.equal(g[0].length, lv.w);
    assert.equal(g.flat().filter((c) => c.mine).length, lv.mines);
    for (let r = 0; r < lv.h; r++)
      for (let c = 0; c < lv.w; c++) {
        if (g[r][c].mine) continue;
        let k = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (g[r + dr]?.[c + dc]?.mine) k++;
        assert.equal(g[r][c].adjacent, k);
      }
  }
});

check("klik pertama selalu aman dan membuka area (di pojok maupun tengah)", () => {
  for (let s = 0; s < 300; s++) {
    const lv = LEVELS[s % 3];
    const r = s % lv.h, c = (s * 7) % lv.w;
    const g = generate(lv, r, c, rng(s));
    assert.equal(g[r][c].mine, false);
    assert.equal(g[r][c].adjacent, 0);
    const res = msReveal(g, r, c);
    assert.equal(res.dead, false);
    assert.ok(res.grid.flat().filter((x) => x.revealed).length >= 4, "area tidak terbuka");
  }
});

check("generator ber-seed deterministik", () => {
  assert.deepEqual(generate(LEVELS[2], 5, 5, rng(9)), generate(LEVELS[2], 5, 5, rng(9)));
});

check("chord: angka dengan bendera pas membuka tetangga; bendera salah = kalah", () => {
  let found = false;
  for (let s = 0; s < 200 && !found; s++) {
    const g = generate(LEVELS[0], 0, 0, rng(s));
    // Cari angka 1 yang terbuka setelah klik pertama.
    const open = msReveal(g, 0, 0).grid;
    for (let r = 0; r < 8 && !found; r++)
      for (let c = 0; c < 10 && !found; c++) {
        const x = open[r][c];
        if (!x.revealed || x.adjacent !== 1) continue;
        const nb: [number, number][] = [];
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) if (open[r + dr]?.[c + dc] && !open[r + dr][c + dc].revealed) nb.push([r + dr, c + dc]);
        const mine = nb.find(([a, b]) => open[a][b].mine);
        const safe = nb.find(([a, b]) => !open[a][b].mine);
        if (!mine || !safe) continue;
        found = true;
        // Belum ada bendera: chord tidak melakukan apa-apa.
        assert.equal(msChord(open, r, c).grid, open);
        const ok = msChord(msFlag(open, mine[0], mine[1]), r, c);
        assert.equal(ok.dead, false);
        assert.equal(ok.grid[safe[0]][safe[1]].revealed, true);
        const bad = msChord(msFlag(open, safe[0], safe[1]), r, c);
        assert.equal(bad.dead, true);
        assert.deepEqual(hitMine(bad.grid), mine);
      }
  }
  assert.ok(found, "tidak menemukan posisi uji chord");
});

check("urutan ledakan: ranjau terinjak dulu, semua ranjau tanpa bendera sekali saja", () => {
  const g = generate(LEVELS[1], 7, 9, rng(4));
  const mines = g.flatMap((row, r) => row.map((c, cc) => (c.mine ? [r, cc] : null)).filter(Boolean)) as [number, number][];
  const flagged = msFlag(g, mines[3][0], mines[3][1]);
  const hit = mines[0];
  flagged[hit[0]][hit[1]] = { ...flagged[hit[0]][hit[1]], revealed: true };
  const ord = mineOrder(flagged, hit[0], hit[1], rng(1));
  assert.deepEqual(ord[0], hit);
  assert.equal(ord.length, mines.length - 1);
  assert.equal(new Set(ord.map(([r, c]) => r * 100 + c)).size, ord.length);
});

check("menang: semua sel aman terbuka; ranjau sisanya otomatis berbendera", () => {
  const g = generate(LEVELS[0], 4, 4, rng(2));
  const all = g.map((row) => row.map((c) => ({ ...c, revealed: !c.mine })));
  assert.equal(msWon(all), true);
  assert.equal(flagCount(flagAll(all)), 10);
});

check("rekor: hanya waktu lebih cepat yang menggantikan", () => {
  assert.equal(isBetter(0, 50), true);
  assert.equal(isBetter(40, 50), false);
  assert.equal(isBetter(60, 50), true);
});

console.log(`\n${n} pemeriksaan lolos.`);

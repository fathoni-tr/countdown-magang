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
  NEIGHBOURS,
  applyFeedback,
  chordMask,
  msEmpty,
  rng,
  sealedMove,
  sealedStep,
  type MineCell,
  type SealedFeedback,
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

check("ronde tersegel: langkah server = aturan msReveal/msChord, papan klien dari umpan balik saja", () => {
  let chords = 0, deaths = 0, wins = 0;
  for (let s = 0; s < 120; s++) {
    const lv = LEVELS[s % 2];
    const pick = rng(s * 7919 + 1);
    const r0 = Math.floor(pick() * lv.h), c0 = Math.floor(pick() * lv.w);
    let ref = msReveal(generate(lv, r0, c0, rng(s)), r0, c0).grid;
    const moves: number[] = [sealedMove(lv, r0, c0)];
    const first = sealedStep(lv, s, [], moves[0]);
    assert.ok(first && first.feedback.m === undefined === !first.done);
    let client: MineCell[][] = applyFeedback(msEmpty({ ...lv }), first.feedback).grid;
    let over = first.done;
    for (let k = 0; k < 400 && !over; k++) {
      const closed: [number, number][] = [], nums: [number, number][] = [];
      ref.forEach((row, r) => row.forEach((x, c) => (x.revealed ? x.adjacent && nums.push([r, c]) : closed.push([r, c]))));
      let mv: number, next: { grid: MineCell[][]; dead: boolean };
      if (nums.length && pick() < 0.4) {
        // Chord dengan bendera acak di tetangga tertutup (kadang pas, kadang salah, kadang kurang).
        const [r, c] = nums[Math.floor(pick() * nums.length)];
        let mask = 0, flagged = ref;
        NEIGHBOURS.forEach(([dr, dc], b) => {
          const y = ref[r + dr]?.[c + dc];
          if (y && !y.revealed && (y.mine ? pick() < 0.85 : pick() < 0.1)) {
            mask |= 1 << b;
            flagged = msFlag(flagged, r + dr, c + dc);
          }
        });
        mv = sealedMove(lv, r, c, mask);
        const res = msChord(flagged, r, c);
        if (res.grid === flagged) {
          assert.equal(sealedStep(lv, s, moves, mv), null, "chord tanpa efek ditolak");
          continue;
        }
        // chordMask di papan klien (bendera sama) setuju chord ini berlaku.
        let cf = client;
        NEIGHBOURS.forEach(([dr, dc], b) => mask & (1 << b) && (cf = msFlag(cf, r + dr, c + dc)));
        assert.equal(chordMask(cf, r, c), mask);
        next = { grid: res.grid.map((row) => row.map((x) => ({ ...x, flagged: false }))), dead: res.dead };
        chords++;
      } else {
        // Kebanyakan sel aman (seperti pemain yang berpikir), sesekali asal pilih.
        const safe = closed.filter(([r, c]) => !ref[r][c].mine);
        const from = safe.length && pick() < 0.97 ? safe : closed;
        const [r, c] = from[Math.floor(pick() * from.length)];
        mv = sealedMove(lv, r, c);
        next = msReveal(ref, r, c);
      }
      const got = sealedStep(lv, s, moves, mv);
      assert.ok(got, "aksi sah diterima");
      moves.push(mv);
      ref = next.grid;
      over = next.dead || msWon(ref);
      assert.equal(got.done, over);
      const a = applyFeedback(client, got.feedback as SealedFeedback);
      client = a.grid;
      assert.equal(a.dead, next.dead);
      assert.equal(a.won, !next.dead && msWon(ref));
      if (a.dead) deaths++;
      if (a.won) wins++;
      // Papan klien = papan server (sel terbuka + angka); ranjau baru diketahui setelah selesai.
      ref.forEach((row, r) =>
        row.forEach((x, c) => {
          const y = client[r][c];
          assert.equal(y.revealed, x.revealed, `sel ${r},${c} terbuka`);
          if (x.revealed && !x.mine) assert.equal(y.adjacent, x.adjacent);
          assert.equal(y.mine, over && x.mine);
        }),
      );
    }
  }
  assert.ok(chords > 50 && deaths > 10 && wins > 0, `cakupan: chord ${chords}, kalah ${deaths}, menang ${wins}`);
});

check("ronde tersegel: aksi rusak ditolak", () => {
  const lv = LEVELS[0];
  assert.equal(sealedStep(lv, 1, [], sealedMove(lv, 3, 3, 1)), null, "aksi pertama harus gali");
  assert.equal(sealedStep(lv, 1, [], 80 * 256), null, "di luar papan");
  assert.equal(sealedStep(lv, 1, [], 1.5), null);
  assert.equal(sealedStep(lv, 1, [], "0"), null);
  assert.equal(sealedStep(lv, 1, [9999999], 0), null, "riwayat rusak");
  const ok = sealedStep(lv, 1, [], sealedMove(lv, 3, 3))!;
  assert.ok(ok.feedback.o.length >= 9, "klik pertama membuka area");
  assert.equal(sealedStep(lv, 1, [sealedMove(lv, 3, 3)], sealedMove(lv, 3, 3)), null, "gali sel terbuka (angka 0) tanpa efek");
});

console.log(`\n${n} pemeriksaan lolos.`);

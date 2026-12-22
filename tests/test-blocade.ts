import assert from "node:assert/strict";
import {
  apply,
  bestMove,
  canWall,
  cpuRand,
  distance,
  isLegal,
  legalMoves,
  newState,
  opp,
  pawnMoves,
  wallMove,
  winner,
  WALLS,
  type BlocadeLevel,
  type Player,
  type State,
} from "../lib/blocade";
import { MAX_MOVES, verifier } from "../lib/runs/games/blocade";
import { rng } from "../lib/rng";

const at = (r: number, c: number) => r * 9 + c;
const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
const set = (s: State, p1: number, p2: number): State => ({ ...s, pos: [p1, p2] });

/* ---------- Gerak dasar & tembok ---------- */

let s = newState();
assert.deepEqual(s.pos, [at(8, 4), at(0, 4)]);
assert.deepEqual(sorted(pawnMoves(s)), [at(7, 4), at(8, 3), at(8, 5)]);
assert.equal(distance(s, 1), 8);
assert.equal(distance(s, 2), 8);
assert.equal(legalMoves(s).length, 3 + 128);
s = apply(s, wallMove("h", 7, 4));
assert.equal(s.left[0], WALLS - 1);
assert.equal(s.turn, 2);
assert.equal(s.h[7 * 8 + 4], 1, "pemilik tembok");
assert.deepEqual(sorted(pawnMoves(s, 1)), [at(8, 3), at(8, 5)], "tembok menghalangi naik");
assert.equal(distance(s, 1), 9);
// Tidak boleh menimpa, bertumpang sebagian, atau menyilang.
assert.equal(canWall(s, "h", 7, 4), false);
assert.equal(canWall(s, "h", 7, 3), false);
assert.equal(canWall(s, "h", 7, 5), false);
assert.equal(canWall(s, "v", 7, 4), false, "menyilang");
assert.equal(canWall(s, "h", 7, 6), true);
assert.equal(canWall(s, "v", 6, 4), true);
assert.equal(canWall(s, "h", 8, 0), false, "di luar papan");
assert.throws(() => apply(s, wallMove("v", 7, 4)));
// Tembok habis.
assert.equal(canWall({ ...s, left: [10, 0] }, "h", 0, 0), false);

/* ---------- Jalur tidak boleh tertutup ---------- */

// Pion 1 di pojok kiri bawah: h(7,0) menutup atas kolom 0-1, v(7,1) menutup kanan kolom 1.
s = set(newState(), at(8, 0), at(0, 4));
s = apply(s, wallMove("h", 7, 0));
assert.equal(canWall(s, "v", 7, 1), false, "mengurung pion lawan");
s.turn = 1;
assert.equal(canWall(s, "v", 7, 1), false, "mengurung diri sendiri");
assert.equal(isLegal(s, wallMove("v", 7, 1)), false);

/* ---------- Lompatan ---------- */

s = set(newState(), at(5, 4), at(4, 4));
assert.ok(pawnMoves(s).includes(at(3, 4)), "lompat lurus");
assert.ok(!pawnMoves(s).includes(at(4, 4)), "tidak menempati lawan");
assert.ok(!pawnMoves(s).includes(at(4, 3)), "diagonal hanya kalau lurus terhalang");
s.h[3 * 8 + 4] = 2; // tembok di belakang lawan
assert.deepEqual(sorted(pawnMoves(s)), sorted([at(4, 3), at(4, 5), at(5, 3), at(5, 5), at(6, 4)]), "lompat menyamping");
s.v[4 * 8 + 4] = 2; // menutup sisi kanan lawan
assert.ok(!pawnMoves(s).includes(at(4, 5)));
assert.ok(pawnMoves(s).includes(at(4, 3)));
s = set(newState(), at(5, 4), at(4, 4));
s.h[4 * 8 + 4] = 2; // tembok di antara kedua pion
assert.ok(!pawnMoves(s).some((m) => m === at(3, 4) || m === at(4, 4) || m === at(4, 3)));
// Lawan di tepi papan: lompatan menyamping.
s = set(newState(2), at(1, 4), at(0, 4));
assert.deepEqual(sorted(pawnMoves(s, 1)), sorted([at(0, 3), at(0, 5), at(1, 3), at(1, 5), at(2, 4)]));

/* ---------- AI ---------- */

const LEVELS: BlocadeLevel[] = ["mudah", "sedang", "sulit"];
for (const level of LEVELS) {
  s = set(newState(2), at(5, 0), at(7, 4));
  assert.equal(Math.floor(bestMove(s, level, rng(1))! / 9), 8, `${level}: ambil kemenangan`);
}
for (const level of ["sedang", "sulit"] as const) {
  // Pemain tinggal selangkah: komputer harus memasang tembok di depannya.
  s = set(newState(2), at(1, 2), at(3, 6));
  const next = apply(s, bestMove(s, level, rng(2))!);
  assert.ok(distance(next, 1) > 1, `${level}: blok`);
}

/** Main penuh; kembalikan daftar langkah. */
function play(levels: [BlocadeLevel, BlocadeLevel], seed: number, first: Player) {
  let st = newState(first);
  const moves: number[] = [];
  let worst = 0;
  let cpuMs = 0;
  while (!winner(st) && moves.length < MAX_MOVES) {
    const t0 = performance.now();
    const m = bestMove(st, levels[st.turn - 1]!, cpuRand(seed, moves.length))!;
    const ms = performance.now() - t0;
    if (st.turn === 2) cpuMs += ms;
    worst = Math.max(worst, ms);
    assert.ok(isLegal(st, m), "AI hanya memilih langkah sah");
    st = apply(st, m);
    assert.ok(distance(st, 1) >= 0 && distance(st, 2) >= 0, "jalur selalu ada");
    moves.push(m);
  }
  return { moves, winner: winner(st), worst, cpuMs };
}

// Deterministik.
for (const level of LEVELS) assert.deepEqual(play([level, level], 77, 1).moves, play([level, level], 77, 1).moves, `${level}: deterministik`);

let worst = 0;
let heaviest = 0;
let longest = 0;
function series(strong: BlocadeLevel, weak: BlocadeLevel, games: number) {
  let won = 0;
  for (let g = 0; g < games; g++) {
    const swap = g % 2 === 1;
    const r = play(swap ? [strong, weak] : [weak, strong], 1000 + g, ((g >> 1) % 2 ? 2 : 1) as Player);
    assert.ok(r.winner, `${strong} vs ${weak} #${g}: selesai`);
    if (r.winner === (swap ? 1 : 2)) won++;
    worst = Math.max(worst, r.worst);
    heaviest = Math.max(heaviest, r.cpuMs);
    longest = Math.max(longest, r.moves.length);
  }
  return won;
}
const sedang = series("sedang", "mudah", 20);
const sulit = series("sulit", "sedang", 20);
assert.ok(sedang >= 17, `sedang mengalahkan mudah (${sedang}/20)`);
assert.ok(sulit >= 13, `sulit mengalahkan sedang (${sulit}/20)`);
assert.ok(worst < 500, `satu langkah cepat (${worst.toFixed(0)} ms)`);

/* ---------- Verifier ---------- */

const ctx = { seed: 0, issuedAt: 0, now: 600_000, ageMs: 600_000 };
// "Pemain" = AI dengan seed sendiri; komputer = seed tiket.
function round(level: BlocadeLevel, me: BlocadeLevel, seed: number) {
  let st = newState(1);
  const moves: number[] = [];
  while (!winner(st)) {
    const m = bestMove(st, st.turn === 2 ? level : me, cpuRand(st.turn === 2 ? seed : seed + 999, moves.length))!;
    st = apply(st, m);
    moves.push(m);
  }
  return { moves, winner: winner(st)! };
}
let seed = 1;
let r = round("mudah", "sulit", seed);
while (r.winner !== 1) r = round("mudah", "sulit", ++seed);
const data = { level: "mudah", first: 1, moves: r.moves };
const v = verifier!.verify;
assert.deepEqual(v(data, { ...ctx, seed }), { score: 1, level: "mudah" });
assert.equal(v(data, { ...ctx, seed: seed + 1 }), null, "seed lain = komputer lain");
assert.equal(v(data, { ...ctx, seed, ageMs: 100 }), null, "terlalu cepat");
assert.equal(v({ ...data, level: "sulit" }, { ...ctx, seed }), null);
assert.equal(v({ ...data, moves: r.moves.slice(0, -1) }, { ...ctx, seed }), null, "belum selesai");
assert.equal(v({ ...data, moves: [...r.moves, 0] }, { ...ctx, seed }), null, "lewat akhir");
assert.equal(v({ ...data, moves: r.moves.map(String) }, { ...ctx, seed }), null);
assert.equal(v({ ...data, first: 3 }, { ...ctx, seed }), null);
assert.equal(v(null, ctx), null);
assert.equal(opp(1), 2);

console.log(
  `blocade ok (sedang>mudah ${sedang}/20, sulit>sedang ${sulit}/20, langkah terlama ${worst.toFixed(0)} ms, ` +
    `ronde terberat ${heaviest.toFixed(0)} ms, terpanjang ${longest} langkah)`,
);

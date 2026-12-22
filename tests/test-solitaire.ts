import assert from "node:assert/strict";
import { rng } from "../lib/rng";
import {
  allFaceUp,
  autoFinish,
  autoMoveTarget,
  canMove,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  color,
  deal,
  drawScore,
  drawStock,
  findHint,
  foundationPile,
  getRun,
  isWon,
  moveCard,
  moveScore,
  timePenalty,
  top,
  winBonus,
  type Card,
  type Game,
  type Loc,
  type Suit,
} from "../lib/solitaire";

let seq = 1000;
const card = (suit: Suit, rank: number, up = true): Card => ({ id: ++seq, suit, rank, up });

function blank(): Game {
  return { stock: [], waste: [], foundations: [[], [], [], []], tableau: [[], [], [], [], [], [], []], draw: 1, moves: 0 };
}

/* ---------- Pembagian ---------- */

const g = deal(7, 1);
const all = [...g.stock, ...g.waste, ...g.foundations.flat(), ...g.tableau.flat()];
assert.equal(all.length, 52, "satu dek penuh");
assert.equal(new Set(all.map((c) => c.id)).size, 52, "id kartu unik");
assert.deepEqual(g.tableau.map((p) => p.length), [1, 2, 3, 4, 5, 6, 7]);
assert.equal(g.stock.length, 24);
assert.equal(g.waste.length, 0);
assert.ok(g.stock.every((c) => !c.up), "stock tertutup semua");
for (const pile of g.tableau) {
  assert.ok(top(pile)!.up, "kartu teratas tableau terbuka");
  assert.ok(pile.slice(0, -1).every((c) => !c.up), "sisanya tertutup");
}
// Seed sama = pembagian sama; seed lain = berbeda.
assert.deepEqual(deal(7, 1), deal(7, 1));
assert.notDeepEqual(deal(7, 1), deal(8, 1));
assert.equal(deal(7, 3).draw, 3);
// Tanpa seed tetap sah.
assert.equal([...deal().stock, ...deal().tableau.flat()].length, 52);

const rnd = rng(123);
for (let i = 0; i < 100; i++) {
  const v = rnd();
  assert.ok(v >= 0 && v < 1, `nilai rnd ${v}`);
}

/* ---------- Aturan tumpukan ---------- */

assert.ok(canPlaceOnTableau(card("S", 4), [card("H", 5)]), "4 hitam di atas 5 merah");
assert.ok(!canPlaceOnTableau(card("D", 4), [card("H", 5)]), "warna sama tidak boleh");
assert.ok(!canPlaceOnTableau(card("S", 6), [card("H", 5)]), "angka harus turun satu");
assert.ok(!canPlaceOnTableau(card("S", 4), [card("H", 5, false)]), "kartu bawah tertutup");
assert.ok(canPlaceOnTableau(card("S", 13), []), "Raja boleh ke tumpukan kosong");
assert.ok(!canPlaceOnTableau(card("S", 12), []), "hanya Raja untuk tumpukan kosong");

assert.ok(canPlaceOnFoundation(card("H", 1), []), "As memulai fondasi");
assert.ok(!canPlaceOnFoundation(card("H", 2), []), "fondasi kosong hanya As");
assert.ok(canPlaceOnFoundation(card("H", 2), [card("H", 1)]), "naik satu angka");
assert.ok(!canPlaceOnFoundation(card("H", 3), [card("H", 1)]), "tidak boleh melompat");
assert.ok(!canPlaceOnFoundation(card("D", 2), [card("H", 1)]), "jenis harus sama");
assert.equal(foundationPile(card("S", 1)), 0);
assert.equal(foundationPile(card("H", 1)), 1);
assert.equal(foundationPile(card("D", 1)), 2);
assert.equal(foundationPile(card("C", 1)), 3);
assert.equal(color(card("H", 9)), "red");
assert.equal(color(card("C", 9)), "black");

/* ---------- getRun ---------- */

const runGame = blank();
runGame.tableau[0] = [card("S", 8, false), card("S", 13), card("H", 12), card("C", 11)];
assert.deepEqual(getRun(runGame, { zone: "tableau", pile: 0, index: 1 })!.map((c) => c.rank), [13, 12, 11]);
assert.equal(getRun(runGame, { zone: "tableau", pile: 0, index: 0 }), null, "kartu tertutup bukan deretan");
// Hati & wajik sama-sama merah: urutan turun tapi warnanya tidak berselang-seling.
runGame.tableau[1] = [card("H", 12), card("D", 11)];
assert.equal(getRun(runGame, { zone: "tableau", pile: 1, index: 0 }), null, "deretan salah warna");
assert.equal(getRun(runGame, { zone: "tableau", pile: 2, index: 0 }), null, "tumpukan kosong");
assert.equal(getRun(runGame, { zone: "waste" }), null, "waste kosong");

/* ---------- moveCard ---------- */

// Pindah satu kartu ke fondasi dari waste.
const g1 = blank();
g1.waste = [card("S", 1)];
const won1 = moveCard(g1, { zone: "waste" }, { zone: "foundation", pile: 0 })!;
assert.ok(won1, "As sekop naik ke fondasi");
assert.equal(won1.foundations[0].length, 1);
assert.equal(won1.waste.length, 0);
assert.equal(won1.moves, 1);
assert.equal(g1.waste.length, 1, "papan lama tidak berubah");
assert.equal(g1.moves, 0);
// Fondasi yang salah ditolak.
assert.equal(moveCard(g1, { zone: "waste" }, { zone: "foundation", pile: 1 }), null);
assert.equal(canMove(g1, { zone: "waste" }, { zone: "foundation", pile: 1 }), false);

// Pindah deretan ke tableau dan buka kartu di bawahnya.
const g2 = blank();
g2.tableau[0] = [card("H", 9, false), card("S", 12), card("H", 11)];
g2.tableau[1] = [card("D", 13)];
const moved2 = moveCard(g2, { zone: "tableau", pile: 0, index: 1 }, { zone: "tableau", pile: 1 })!;
assert.ok(moved2, "Ratu sekop + jack hati pindah ke raja wajik");
assert.deepEqual(moved2.tableau[0].map((c) => c.rank), [9]);
assert.ok(moved2.tableau[0][0].up, "kartu yang terbuka ikut dibalik");
assert.deepEqual(moved2.tableau[1].map((c) => c.rank), [13, 12, 11]);
assert.equal(moved2.moves, 1);

// Satu tumpukan tidak boleh jadi tujuan dirinya sendiri.
assert.equal(moveCard(g2, { zone: "tableau", pile: 0, index: 1 }, { zone: "tableau", pile: 0 }), null);
// Deretan tidak boleh naik ke fondasi.
assert.equal(moveCard(g2, { zone: "tableau", pile: 0, index: 1 }, { zone: "foundation", pile: 0 }), null);
// Deretan ke tumpukan kosong boleh selama bukan dasar yang sudah kosong.
const g3 = blank();
g3.tableau[0] = [card("S", 10), card("H", 13), card("S", 12)];
assert.ok(moveCard(g3, { zone: "tableau", pile: 0, index: 1 }, { zone: "tableau", pile: 3 }), "Raja + ratu ke kolom kosong");
g3.tableau[1] = [card("S", 13)];
assert.equal(moveCard(g3, { zone: "tableau", pile: 1, index: 0 }, { zone: "tableau", pile: 4 }), null, "Raja yang sudah di dasar tidak dipindah ke kosong");

// Fondasi tidak bisa menerima deretan.
const g4 = blank();
g4.waste = [card("H", 1), card("H", 2)];
assert.equal(moveCard(g4, { zone: "waste" }, { zone: "foundation", pile: 1 }), null);
assert.ok(moveCard(g4, { zone: "waste" }, { zone: "foundation", pile: 1 }) === null);

/* ---------- drawStock ---------- */

const g5 = blank();
g5.stock = [card("S", 1, false), card("H", 2, false), card("D", 3, false), card("C", 4, false)];
g5.draw = 1;
const d1 = drawStock(g5);
assert.equal(d1.waste.length, 1);
assert.equal(top(d1.waste)!.rank, 4, "kartu teratas stock yang ditarik");
assert.ok(top(d1.waste)!.up);
assert.equal(d1.stock.length, 3);

const g6 = { ...blank(), draw: 3 as const };
g6.stock = [1, 2, 3, 4, 5].map((r) => card("S", r, false));
const d3 = drawStock(g6);
assert.equal(d3.draw, 3);
assert.equal(d3.stock.length, 2);
// Tiga kartu ditarik berurutan dari atas stock 5,4,3; yang terakhir ditarik
// (3) jadi kartu teratas waste dan satu-satunya yang bisa dimainkan.
assert.deepEqual(d3.waste.map((c) => c.rank), [5, 4, 3]);
assert.equal(top(d3.waste)!.rank, 3);

// Daur ulang: stock habis -> waste dibalik, kartu yang paling awal ditarik keluar dulu.
const g7 = blank();
g7.waste = [card("S", 1), card("H", 2)];
const d7 = drawStock(g7);
assert.equal(d7.waste.length, 1);
assert.equal(top(d7.waste)!.suit, "S", "kartu paling bawah waste jadi berikutnya");
assert.equal(d7.stock.length, 1);
assert.ok(d7.stock.every((c) => !c.up));

// Benar-benar kosong: objek yang sama.
const g8 = blank();
assert.equal(drawStock(g8), g8);

/* ---------- autoMoveTarget ---------- */

// Fondasi diutamakan meski tableau juga menerima.
const g9 = blank();
g9.foundations[0] = [card("S", 4)];
g9.waste = [card("S", 5)];
g9.tableau[0] = [card("H", 6)];
assert.deepEqual(autoMoveTarget(g9, { zone: "waste" }), { zone: "foundation", pile: 0 });

// Tanpa fondasi: cari tableau, tumpukan berisi lebih dulu daripada kosong.
const g10 = blank();
g10.tableau[0] = [card("S", 9)];
g10.tableau[1] = [card("H", 10)];
assert.deepEqual(autoMoveTarget(g10, { zone: "tableau", pile: 0, index: 0 }), { zone: "tableau", pile: 1 });
// Hanya ada tumpukan kosong: Raja boleh pindah kalau bukan dari dasar.
const g11 = blank();
g11.tableau[0] = [card("S", 9)];
g11.tableau[1] = [card("S", 9, false), card("H", 13), card("S", 12)];
assert.deepEqual(autoMoveTarget(g11, { zone: "tableau", pile: 1, index: 1 }), { zone: "tableau", pile: 2 });
// Raja yang sudah di dasar tidak punya tujuan.
const g12 = blank();
g12.tableau[0] = [card("H", 13)];
assert.equal(autoMoveTarget(g12, { zone: "tableau", pile: 0, index: 0 }), null);
// Kartu yang tidak bisa ke mana-mana.
assert.equal(autoMoveTarget(blank(), { zone: "waste" }), null);

/* ---------- menang & autoFinish ---------- */

const full = blank();
for (let s = 0; s < 4; s++) full.foundations[s] = Array.from({ length: 13 }, (_, i) => card((["S", "H", "D", "C"] as Suit[])[s], i + 1, true));
assert.ok(isWon(full));
assert.ok(allFaceUp(full));
assert.equal(autoFinish(full), full, "papan yang sudah menang tidak diubah");

// Hampir menang: A..Q di fondasi, empat Raja di atas tableau.
const near = blank();
for (let s = 0; s < 4; s++) near.foundations[s] = Array.from({ length: 12 }, (_, i) => card((["S", "H", "D", "C"] as Suit[])[s], i + 1, true));
for (let s = 0; s < 4; s++) near.tableau[s] = [card((["S", "H", "D", "C"] as Suit[])[s], 13, true)];
assert.ok(!isWon(near));
assert.ok(allFaceUp(near));
const finished = autoFinish(near);
assert.ok(isWon(finished), "autoFinish menuntaskan semua kartu");
assert.equal(finished.foundations.map((p) => p.length).join(","), "13,13,13,13");
assert.equal(autoFinish(finished), finished);

// Raja masih di stock: autoFinish menarik sendiri.
const viaStock = blank();
for (let s = 0; s < 4; s++) viaStock.foundations[s] = Array.from({ length: 12 }, (_, i) => card((["S", "H", "D", "C"] as Suit[])[s], i + 1, true));
viaStock.stock = [card("S", 13, false), card("H", 13, false), card("D", 13, false), card("C", 13, false)].reverse();
assert.ok(allFaceUp(viaStock), "stock tidak dihitung sebagai tableau tertutup");
assert.ok(isWon(autoFinish(viaStock)), "autoFinish ikut menarik stock");

// Buntu: tidak ada yang bisa naik, papan harus dikembalikan apa adanya.
const stuck = blank();
stuck.waste = [card("H", 5)];
stuck.stock = [card("S", 2, false)];
assert.equal(autoFinish(stuck), stuck, "gagal total -> objek asli");

// allFaceUp: satu kartu tertutup di tableau membatalkan.
const hidden = blank();
hidden.tableau[0] = [card("S", 9, false), card("H", 8)];
assert.ok(!allFaceUp(hidden));

/* ---------- Solitaire ber-seed yang bisa dimainkan sampai menang ---------- */

type Move = { from: Loc; to: { zone: "foundation"; pile: number } | { zone: "tableau"; pile: number } } | { draw: true };

const stateKey = (s: Game): string =>
  [
    s.stock.map((c) => c.id).join("."),
    s.waste.map((c) => c.id).join("."),
    s.foundations.map((p) => (p.length ? p[p.length - 1].id + ":" + p.length : "-")).join("|"),
    s.tableau.map((p) => p.map((c) => (c.up ? "u" : "d") + c.id).join(".")).join("|"),
  ].join("/");

/** Semua langkah legal; moveCard sendiri yang menyaring yang tidak sah. */
function legalMoves(s: Game): Move[] {
  const out: Move[] = [];
  const consider = (from: Loc) => {
    const run = getRun(s, from);
    if (!run) return;
    if (run.length === 1) out.push({ from, to: { zone: "foundation", pile: foundationPile(run[0]) } });
    for (let i = 0; i < s.tableau.length; i++) out.push({ from, to: { zone: "tableau", pile: i } });
  };
  consider({ zone: "waste" });
  for (let i = 0; i < s.tableau.length; i++)
    for (let j = 0; j < s.tableau[i].length; j++) if (s.tableau[i][j].up) consider({ zone: "tableau", pile: i, index: j });
  if (s.stock.length || s.waste.length) out.push({ draw: true });
  return out;
}

/**
 * Pencarian berprioritas (fondasi -> buka kartu -> tableau -> tarik stock)
 * dengan memo. Seed 2 selesai dalam ratusan simpul, jadi tesnya cepat dan
 * deterministik -- tidak ada Math.random di jalur ini.
 */
function solve(seed: number, cap: number): Move[] | null {
  const seen = new Set<string>();
  const path: Move[] = [];
  let nodes = 0;

  const dfs = (s: Game): boolean => {
    if (isWon(s)) return true;
    if (++nodes > cap) return false;
    const k = stateKey(s);
    if (seen.has(k)) return false;
    seen.add(k);

    const moves = legalMoves(s);
    const prio = (m: Move): number => {
      if ("draw" in m) return 6;
      if (m.to.zone === "foundation") return 0;
      if (m.from.zone === "waste") return 1;
      if (m.from.zone === "tableau" && m.from.index > 0 && !s.tableau[m.from.pile][m.from.index - 1].up) return 2;
      return 3;
    };
    moves.sort((a, b) => prio(a) - prio(b));

    for (const m of moves) {
      const next = "draw" in m ? drawStock(s) : moveCard(s, m.from, m.to);
      if (!next || next === s) continue;
      path.push(m);
      if (dfs(next)) return true;
      path.pop();
    }
    return false;
  };

  return dfs(deal(seed, 1)) ? path : null;
}

const solution = solve(2, 50_000);
assert.ok(solution, "deal seed 2 harus bisa diselesaikan");
assert.ok(solution.length > 50, `langkah solusi terlalu pendek: ${solution.length}`);

// Mainkan ulang solusinya dari awal: setiap langkah harus sah dan berakhir menang.
let replay = deal(2, 1);
for (const m of solution) {
  const next = "draw" in m ? drawStock(replay) : moveCard(replay, m.from, m.to);
  assert.ok(next, `langkah ${JSON.stringify(m)} ditolak`);
  replay = next;
}
assert.ok(isWon(replay), "replay solusi berakhir menang");
assert.equal(replay.moves, solution.filter((m) => !("draw" in m)).length, "penghitung langkah hanya menghitung perpindahan");

// Gabungan semua fondasi memang 52 kartu.
assert.equal(replay.foundations.reduce((n, p) => n + p.length, 0), 52);

/* ---------- Skor standar Windows ---------- */

const s1 = blank();
s1.waste = [card("S", 1)];
assert.equal(moveScore(s1, { zone: "waste" }, { zone: "foundation", pile: 0 }), 10, "waste -> fondasi +10");
const s2 = blank();
s2.waste = [card("S", 12)];
s2.tableau[0] = [card("H", 13)];
assert.equal(moveScore(s2, { zone: "waste" }, { zone: "tableau", pile: 0 }), 5, "waste -> tableau +5");
const s3 = blank();
s3.tableau[0] = [card("D", 9, false), card("H", 1)];
assert.equal(moveScore(s3, { zone: "tableau", pile: 0, index: 1 }, { zone: "foundation", pile: 1 }), 15, "tableau -> fondasi +10, buka kartu +5");
const s4 = blank();
s4.tableau[0] = [card("S", 9), card("H", 8)];
s4.tableau[1] = [card("C", 9)];
assert.equal(moveScore(s4, { zone: "tableau", pile: 0, index: 1 }, { zone: "tableau", pile: 1 }), 0, "antar tableau tanpa membuka = 0");
const s5 = blank();
s5.foundations[1] = [card("H", 1), card("H", 2)];
assert.equal(moveScore(s5, { zone: "foundation", pile: 1 }, { zone: "tableau", pile: 0 }), -15, "fondasi -> tableau -15");
const s6 = blank();
s6.waste = [card("S", 4)];
assert.equal(drawScore(s6), -100, "daur ulang ambil-1");
assert.equal(drawScore({ ...s6, draw: 3 }), -20, "daur ulang ambil-3");
s6.stock = [card("S", 5, false)];
assert.equal(drawScore(s6), 0, "menarik biasa gratis");
assert.equal(timePenalty(9), 0);
assert.equal(timePenalty(25), 4);
assert.equal(winBonus(20), 0, "terlalu cepat: tanpa bonus");
assert.equal(winBonus(100), 7000);

/* ---------- Petunjuk ---------- */

assert.equal(findHint(blank()), null, "papan kosong: tidak ada langkah");
assert.deepEqual(findHint(s1), { from: { zone: "waste" }, to: { zone: "foundation", pile: 0 } }, "fondasi diutamakan");
const h1 = blank();
h1.tableau[0] = [card("D", 2, false), card("S", 9), card("H", 8)];
h1.tableau[1] = [card("H", 10)];
assert.deepEqual(findHint(h1), { from: { zone: "tableau", pile: 0, index: 1 }, to: { zone: "tableau", pile: 1 } }, "deretan yang membuka kartu");
const h2 = blank();
h2.tableau[0] = [card("S", 13)];
h2.stock = [card("D", 4, false)];
assert.deepEqual(findHint(h2), { draw: true }, "Raja di dasar tidak dipindah; tarik stok");
// Setiap petunjuk pada deal acak harus berupa langkah yang sah.
for (let sd = 1; sd <= 40; sd++) {
  const dg = deal(sd, sd % 2 ? 1 : 3);
  const h = findHint(dg);
  assert.ok(h, "deal baru selalu punya langkah");
  if (!("draw" in h)) assert.ok(moveCard(dg, h.from, h.to), `petunjuk seed ${sd} sah`);
}

console.log(`solusi seed 2: ${solution.length} langkah`);
console.log("semua tes Solitaire lulus");

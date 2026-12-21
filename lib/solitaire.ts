// Logika murni Klondike Solitaire (tanpa React) supaya bisa diuji di
// tests/test-solitaire.ts. Papan selalu diganti utuh (immutable): undo cukup
// menyimpan Game lama, dan React tinggal membandingkan referensi.
//
// Aturan yang dipakai:
//   - 7 tumpukan tableau, 4 fondasi (satu per jenis), stock + waste.
//   - Fondasi menerima As lalu naik sampai Raja dengan jenis yang sama.
//   - Tableau menerima kartu turun satu angka dengan warna berlawanan; tumpukan
//     kosong hanya boleh diisi Raja.
//   - Satu "langkah" = satu perpindahan kartu. Menarik kartu dari stock tidak
//     dihitung (kebiasaan Klondike), jadi penghitung langkah tidak menghukum
//     pemain yang menelusuri stock.

export const SUITS = ["S", "H", "D", "C"] as const;
export type Suit = (typeof SUITS)[number];
export const RANK_LABEL = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const SUIT_GLYPH: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };

export type Card = {
  /** Unik sepanjang 52 kartu; dipakai React sebagai key dan penanda posisi. */
  id: number;
  suit: Suit;
  rank: number;
  up: boolean;
};

export type Pile = Card[];

export type Game = {
  stock: Pile;
  waste: Pile;
  /** Indeks mengikuti SUITS: 0 sekop, 1 hati, 2 wajik, 3 keriting. */
  foundations: Pile[];
  tableau: Pile[];
  draw: 1 | 3;
  moves: number;
};

/** Lokasi sumber/destinasi. Stock tidak pernah jadi tujuan. */
export type Loc =
  | { zone: "waste" }
  | { zone: "foundation"; pile: number }
  | { zone: "tableau"; pile: number; index: number };

export type Dst = { zone: "foundation"; pile: number } | { zone: "tableau"; pile: number };

export const color = (c: Card): "red" | "black" => (c.suit === "H" || c.suit === "D" ? "red" : "black");

/** Fondasi milik kartu ini (As sekop selalu ke fondasi 0, dst). */
export const foundationPile = (c: Card): number => SUITS.indexOf(c.suit);

export const top = (p: Pile): Card | undefined => p[p.length - 1];

/** PRNG deterministik: seed yang sama selalu membagi kartu yang sama. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deck(): Card[] {
  const out: Card[] = [];
  for (const suit of SUITS)
    for (let rank = 1; rank <= 13; rank++) out.push({ id: out.length, suit, rank, up: false });
  return out;
}

/**
 * Bagikan 28 kartu ke tableau (kolom i dapat i+1 kartu, kartu teratas terbuka),
 * sisanya jadi stock tertutup. `seed` kosong = Math.random.
 */
export function deal(seed?: number, draw: 1 | 3 = 1): Game {
  const rnd = seed === undefined ? Math.random : mulberry32(seed);
  const cards = deck();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }

  const tableau: Pile[] = Array.from({ length: 7 }, () => []);
  let k = 0;
  for (let col = 0; col < 7; col++)
    for (let row = col; row < 7; row++) tableau[row].push(cards[k++]);
  for (const pile of tableau) pile[pile.length - 1].up = true;

  const stock = cards.slice(k).reverse();
  return { stock, waste: [], foundations: [[], [], [], []], tableau, draw, moves: 0 };
}

export function canPlaceOnTableau(card: Card, pile: Pile): boolean {
  if (pile.length === 0) return card.rank === 13;
  const t = pile[pile.length - 1];
  return t.up && t.rank === card.rank + 1 && color(t) !== color(card);
}

export function canPlaceOnFoundation(card: Card, pile: Pile): boolean {
  if (pile.length === 0) return card.rank === 1;
  const t = pile[pile.length - 1];
  return t.suit === card.suit && t.rank + 1 === card.rank;
}

/**
 * Kartu yang akan ikut pindah. null kalau lokasinya tidak valid, kartunya
 * tertutup, atau deretannya bukan turun-berwarna-selang-seling.
 */
export function getRun(game: Game, from: Loc): Card[] | null {
  if (from.zone === "waste") {
    const c = top(game.waste);
    return c ? [c] : null;
  }
  if (from.zone === "foundation") {
    const c = top(game.foundations[from.pile] ?? []);
    return c ? [c] : null;
  }
  const pile = game.tableau[from.pile];
  if (!pile || from.index < 0 || from.index >= pile.length) return null;
  const run = pile.slice(from.index);
  if (run.some((c) => !c.up)) return null;
  for (let i = 1; i < run.length; i++)
    if (run[i - 1].rank !== run[i].rank + 1 || color(run[i - 1]) === color(run[i])) return null;
  return run;
}

const clone = (g: Game): Game => ({
  stock: g.stock.slice(),
  waste: g.waste.slice(),
  foundations: g.foundations.map((p) => p.slice()),
  tableau: g.tableau.map((p) => p.slice()),
  draw: g.draw,
  moves: g.moves,
});

export function canMove(game: Game, from: Loc, to: Dst): boolean {
  const run = getRun(game, from);
  if (!run) return false;
  const card = run[0];
  if (to.zone === "foundation") {
    if (run.length !== 1) return false;
    if (to.pile !== foundationPile(card)) return false;
    if (from.zone === "foundation" && from.pile === to.pile) return false;
    return canPlaceOnFoundation(card, game.foundations[to.pile] ?? []);
  }
  if (from.zone === "tableau" && from.pile === to.pile) return false;
  // Memindahkan deretan ke tumpukan kosong padahal sudah jadi dasar = langkah sia-sia.
  if (from.zone === "tableau" && from.index === 0 && game.tableau[to.pile].length === 0) return false;
  return canPlaceOnTableau(card, game.tableau[to.pile] ?? []);
}

/** Pindahkan kartu/deretan. null kalau langkahnya tidak legal. */
export function moveCard(game: Game, from: Loc, to: Dst): Game | null {
  if (!canMove(game, from, to)) return null;
  const run = getRun(game, from)!;
  const g = clone(game);

  if (from.zone === "waste") g.waste.pop();
  else if (from.zone === "foundation") g.foundations[from.pile].pop();
  else {
    const pile = g.tableau[from.pile];
    pile.splice(from.index, run.length);
    const exposed = top(pile);
    // Membuka kartu tertutup di bawah deretan yang pergi. Salinan, bukan mutasi: papan lama (undo) tetap tertutup.
    if (exposed && !exposed.up) pile[pile.length - 1] = { ...exposed, up: true };
  }

  if (to.zone === "foundation") g.foundations[to.pile].push(...run);
  else g.tableau[to.pile].push(...run);

  g.moves += 1;
  return g;
}

/**
 * Tarik 1 atau 3 kartu dari stock ke waste. Stock kosong -> waste dibalik jadi
 * stock baru (boleh berulang, seperti Klondike). Mengembalikan objek yang sama
 * kalau tidak ada kartu sama sekali.
 */
export function drawStock(game: Game): Game {
  if (game.stock.length === 0 && game.waste.length === 0) return game;
  const g = clone(game);
  if (g.stock.length === 0) {
    g.stock = g.waste.reverse().map((c) => ({ ...c, up: false }));
    g.waste = [];
  }
  const n = Math.min(g.draw, g.stock.length);
  for (let i = 0; i < n; i++) g.waste.push({ ...g.stock.pop()!, up: true });
  return g;
}

/**
 * Tujuan terbaik untuk satu kartu/deretan: fondasi dulu, lalu tableau.
 * Tumpukan tableau yang sudah berisi diutamakan daripada yang kosong supaya
 * Raja tidak berpindah-pindah tanpa guna.
 */
export function autoMoveTarget(game: Game, from: Loc): Dst | null {
  const run = getRun(game, from);
  if (!run) return null;
  const card = run[0];

  if (run.length === 1) {
    const pile = foundationPile(card);
    if (!(from.zone === "foundation" && from.pile === pile) && canPlaceOnFoundation(card, game.foundations[pile])) return { zone: "foundation", pile };
  }

  let empty: Dst | null = null;
  for (let i = 0; i < game.tableau.length; i++) {
    if (from.zone === "tableau" && from.pile === i) continue;
    const pile = game.tableau[i];
    if (!canPlaceOnTableau(card, pile)) continue;
    if (from.zone === "tableau" && from.index === 0 && pile.length === 0) continue;
    if (pile.length > 0) return { zone: "tableau", pile: i };
    // Tumpukan kosong pertama (paling kiri) supaya tujuan otomatis tidak lompat-lompat.
    if (!empty) empty = { zone: "tableau", pile: i };
  }
  return empty;
}

export const isWon = (game: Game): boolean => game.foundations.every((p) => p.length === 13);

/** Semua kartu tableau sudah terbuka. */
export const allFaceUp = (game: Game): boolean => game.tableau.every((pile) => pile.every((c) => c.up));

/**
 * Satu kartu tableau/waste paling atas yang bisa langsung naik ke fondasi.
 * Hanya kartu teratas, karena itu satu-satunya yang boleh pindah ke fondasi.
 */
export function firstFoundationMove(game: Game): { from: Loc; to: Dst } | null {
  const froms: Loc[] = [{ zone: "waste" }];
  for (let i = 0; i < game.tableau.length; i++) if (game.tableau[i].length) froms.push({ zone: "tableau", pile: i, index: game.tableau[i].length - 1 });

  for (const from of froms) {
    const run = getRun(game, from);
    if (!run || run.length !== 1) continue;
    const card = run[0];
    const pile = foundationPile(card);
    if (canPlaceOnFoundation(card, game.foundations[pile])) return { from, to: { zone: "foundation", pile } };
  }
  return null;
}

/**
 * Habiskan sisa permainan: naikkan semua kartu ke fondasi, menarik stock
 * sekaligus kalau perlu. Kalau ternyata buntu (masih butuh menyusun ulang
 * tableau), papan asli dikembalikan utuh -- auto-finish tidak boleh membuat
 * papan pemain berantakan.
 */
export function autoFinish(game: Game): Game {
  let g = game;
  for (let guard = 0; guard < 400; guard++) {
    const mv = firstFoundationMove(g);
    if (mv) {
      const next = moveCard(g, mv.from, mv.to);
      if (!next) break;
      g = next;
      continue;
    }
    // Tidak ada yang bisa naik: telusuri seluruh stock/waste untuk putaran ini.
    let found = false;
    let draws = g.stock.length + g.waste.length + 1;
    while (draws-- > 0) {
      const d = drawStock(g);
      if (d === g) break;
      g = d;
      if (firstFoundationMove(g)) {
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  return isWon(g) ? g : game;
}

/* ---------- Skor standar Windows ---------- */

/**
 * Poin untuk satu perpindahan (dihitung SEBELUM langkahnya dijalankan):
 * waste->tableau +5, waste->fondasi +10, tableau->fondasi +10,
 * membuka kartu tertutup +5, fondasi->tableau -15.
 */
export function moveScore(game: Game, from: Loc, to: Dst): number {
  let s = 0;
  if (from.zone === "waste") s += to.zone === "tableau" ? 5 : 10;
  else if (from.zone === "foundation") {
    if (to.zone === "tableau") s -= 15;
  } else {
    if (to.zone === "foundation") s += 10;
    const below = game.tableau[from.pile]?.[from.index - 1];
    if (below && !below.up) s += 5;
  }
  return s;
}

/** Penalti membalik waste jadi stock lagi: -100 (ambil 1) atau -20 (ambil 3). */
export function drawScore(game: Game): number {
  if (game.stock.length > 0 || game.waste.length === 0) return 0;
  return game.draw === 1 ? -100 : -20;
}

/** -2 tiap 10 detik bermain. */
export const timePenalty = (seconds: number): number => 2 * Math.floor(Math.max(0, seconds) / 10);

/** Bonus menang ala Windows: 700000 / detik, hanya untuk permainan >= 30 detik. */
export const winBonus = (seconds: number): number => (seconds >= 30 ? Math.round(700000 / seconds) : 0);

/* ---------- Petunjuk ---------- */

export type Hint = { from: Loc; to: Dst } | { draw: true };

/**
 * Satu langkah yang benar-benar memajukan permainan, berurutan:
 * naik ke fondasi -> deretan yang membuka kartu tertutup / mengosongkan kolom
 * -> kartu waste ke tableau -> tarik stock. null = tidak ada langkah sama sekali.
 * Memindah deretan antar tableau tanpa membuka apa pun tidak pernah disarankan.
 */
export function findHint(game: Game): Hint | null {
  const fm = firstFoundationMove(game);
  if (fm) return fm;

  for (let i = 0; i < game.tableau.length; i++) {
    const pile = game.tableau[i];
    const index = pile.findIndex((c) => c.up);
    if (index < 0) continue;
    const from: Loc = { zone: "tableau", pile: i, index };
    if (index === 0 && pile[0].rank === 13) continue; // Raja di dasar sudah di tempat terbaik
    const to = autoMoveTarget(game, from);
    if (to && to.zone === "tableau") return { from, to };
  }

  if (game.waste.length) {
    const to = autoMoveTarget(game, { zone: "waste" });
    if (to) return { from: { zone: "waste" }, to };
  }

  if (game.stock.length || game.waste.length) return { draw: true };
  return null;
}

/* ---------- ronde tersegel (papan peringkat, lib/runs/sealed.ts) ---------- */

// Satu langkah pemain = satu bilangan: 0 = tarik stock, 1 + asal * 11 + tujuan = pindah kartu,
//   asal:   0 waste, 1..4 fondasi 0..3, 5 + tumpukan * 20 + index (tableau)
//   tujuan: 0..3 fondasi, 4..10 tableau 0..6
// atau kode negatif UNDO / AUTO / RESET di bawah. Server menilai tiap langkah dengan seed rahasia.
//
// Kartu tertutup (tableau + stock) hanya ada di server. Kartu terbuka dikirim sebagai id 0..51 (jenis
// SUITS[id / 13], angka id % 13 + 1); kartu tertutup diganti "pegangan" HANDLE + urutan posisinya di
// pembagian (tableau kiri ke kanan, bawah ke atas, lalu stock). Pegangan hanya posisi, bukan isi kartu.
// Umpan balik tiap langkah = pasangan [pegangan, id] kartu yang baru terbuka (kartu tableau yang terbalik,
// kartu yang ditarik dari stock). Yang sudah pernah terlihat boleh terlihat lagi (undo).

/** Batalkan langkah terakhir: server memutar ulang dengan tumpukan papan. */
export const UNDO = -1;
/** Selesai otomatis: semua kartu tableau terbuka dan sisanya pasti tuntas (autoFinish). Ronde selesai. */
export const AUTO = -2;
/** Ulang dari pembagian yang sama (undo semua). */
export const RESET = -3;
/** Plafon langkah satu ronde tersegel (tarik + undo ikut). 2000 kode <= 5 karakter: token < 24 KB. */
export const MAX_SEALED_MOVES = 2000;
/** Kartu dengan id >= HANDLE = kartu tertutup yang isinya belum dikirim server. */
export const HANDLE = 52;

/** Tiket: tableau (id kartu terbuka / pegangan) + stock (pegangan, urut bawah ke atas). */
export type SolView = { t: number[][]; s: number[] };
/** Umpan balik: [pegangan, id] kartu yang baru terbuka. */
export type SolFeedback = { r: [number, number][] };

/** Kartu dari id (0..51) atau pegangan (tanpa jenis/angka: rank 0, tidak cocok ke mana pun). */
export const cardOf = (n: number, up: boolean): Card =>
  n < HANDLE ? { id: n, suit: SUITS[Math.floor(n / 13)], rank: (n % 13) + 1, up } : { id: n, suit: "S", rank: 0, up };

/** Kartu yang isinya belum diketahui klien. */
export const isHidden = (c: Card): boolean => c.id >= HANDLE;

function handles(g0: Game): Map<number, number> {
  const h = new Map<number, number>();
  for (const pile of g0.tableau) for (const c of pile) h.set(c.id, HANDLE + h.size);
  for (const c of g0.stock) h.set(c.id, HANDLE + h.size);
  return h;
}

/** Server: data tiket ronde tersegel, tanpa isi kartu tertutup. */
export function sealedView(seed: number, draw: 1 | 3): SolView {
  const g = deal(seed, draw);
  const h = handles(g);
  return { t: g.tableau.map((p) => p.map((c) => (c.up ? c.id : h.get(c.id)!))), s: g.stock.map((c) => h.get(c.id)!) };
}

const isCode = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < HANDLE * 2;

/** Klien: papan dari tiket tersegel. null = bentuk salah. */
export function viewGame(v: unknown, draw: 1 | 3): Game | null {
  const x = v as Partial<SolView> | null;
  if (!x || !Array.isArray(x.t) || x.t.length !== 7 || !Array.isArray(x.s)) return null;
  if (!x.t.every((p) => Array.isArray(p) && p.length > 0 && p.every(isCode)) || !x.s.every(isCode)) return null;
  return {
    stock: x.s.map((n) => cardOf(n, false)),
    waste: [],
    foundations: [[], [], [], []],
    tableau: x.t.map((p) => p.map((n) => cardOf(n, n < HANDLE))),
    draw,
    moves: 0,
  };
}

/** Klien: ganti pegangan dengan kartu asli (`known`: pegangan -> id). Papan sama kalau tidak ada yang berubah. */
export function revealCards(g: Game, known: ReadonlyMap<number, number>): Game {
  let changed = false;
  const fix = (p: Pile): Pile => {
    if (!p.some((c) => known.has(c.id))) return p;
    changed = true;
    return p.map((c) => (known.has(c.id) ? cardOf(known.get(c.id)!, c.up) : c));
  };
  const next = { ...g, stock: fix(g.stock), waste: fix(g.waste), foundations: g.foundations.map(fix), tableau: g.tableau.map(fix) };
  return changed ? next : g;
}

type SealedRun = { base: Game; stack: Game[]; cardMoves: number; won: boolean };

/** Terapkan satu langkah ke tumpukan papan. false = tidak sah / tanpa efek / setelah selesai. */
function applySealed(r: SealedRun, m: unknown): boolean {
  if (r.won || typeof m !== "number" || !Number.isInteger(m)) return false;
  const g = r.stack[r.stack.length - 1];
  if (m === UNDO || m === RESET) {
    if (r.stack.length < 2) return false;
    if (m === UNDO) r.stack.pop();
    else r.stack = [r.base];
    return true;
  }
  let next: Game | null;
  if (m === AUTO) {
    next = allFaceUp(g) ? autoFinish(g) : null;
    if (!next || !isWon(next)) return false;
  } else if (m === 0) {
    next = drawStock(g);
    if (next === g) return false;
  } else {
    const mv = decodeMove(m);
    next = mv && moveCard(g, mv.from, mv.to);
    if (!next) return false;
    r.cardMoves++;
  }
  r.stack.push(next);
  r.won = isWon(next);
  return true;
}

/** Putar ulang langkah yang sudah diterima server. null = ada langkah tidak sah. */
export function sealedReplay(seed: number, draw: 1 | 3, moves: readonly unknown[]): SealedRun | null {
  if (moves.length > MAX_SEALED_MOVES) return null;
  const base = deal(seed, draw);
  const r: SealedRun = { base, stack: [base], cardMoves: 0, won: false };
  for (const m of moves) if (!applySealed(r, m)) return null;
  return r;
}

const faceUp = (g: Game): Card[] => [...g.waste, ...g.foundations.flat(), ...g.tableau.flat()].filter((c) => c.up);

/** Server: nilai satu langkah. Umpan balik = kartu yang baru terbuka; AUTO membuka semuanya (ronde selesai). */
export function sealedStep(seed: number, draw: 1 | 3, moves: readonly unknown[], move: unknown): { feedback: SolFeedback; done: boolean } | null {
  if (moves.length >= MAX_SEALED_MOVES) return null;
  const r = sealedReplay(seed, draw, moves);
  if (!r || r.won) return null;
  const prev = r.stack[r.stack.length - 1];
  if (!applySealed(r, move)) return null;
  const next = r.stack[r.stack.length - 1];
  const h = handles(r.base);
  const seen = new Set(faceUp(prev).map((c) => c.id));
  const shown = move === AUTO ? r.base.tableau.flat().concat(r.base.stock) : faceUp(next).filter((c) => !seen.has(c.id));
  return { feedback: { r: shown.map((c) => [h.get(c.id)!, c.id]) }, done: r.won };
}

const MAX_CODE = 1 + (5 + 6 * 20 + 19) * 11 + 10;

export function encodeMove(from: Loc, to: Dst): number {
  const f = from.zone === "waste" ? 0 : from.zone === "foundation" ? 1 + from.pile : 5 + from.pile * 20 + from.index;
  return 1 + f * 11 + (to.zone === "foundation" ? to.pile : 4 + to.pile);
}

export function decodeMove(code: number): { from: Loc; to: Dst } | null {
  if (!Number.isInteger(code) || code < 1 || code > MAX_CODE) return null;
  const t = (code - 1) % 11;
  const f = (code - 1 - t) / 11;
  const to: Dst = t < 4 ? { zone: "foundation", pile: t } : { zone: "tableau", pile: t - 4 };
  if (f === 0) return { from: { zone: "waste" }, to };
  if (f <= 4) return { from: { zone: "foundation", pile: f - 1 }, to };
  const p = Math.floor((f - 5) / 20);
  return { from: { zone: "tableau", pile: p, index: (f - 5) % 20 }, to };
}


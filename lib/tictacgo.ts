// Tic-Tac-Go: tic-tac-toe dengan tiga bidak per pemain. Bidak keempat membuat
// bidak tertua pemain itu hilang, jadi permainan bisa berputar tanpa akhir --
// karena itu ada deteksi posisi berulang (tiga kali sama = seri) dan batas
// kedalaman di minimax.

export type Mark = "X" | "O";
export type TtgLevel = "mudah" | "sedang" | "sulit";

/** Posisi bidak per pemain, urut dari yang tertua (indeks 0 = hilang duluan). */
export type TtgState = { X: number[]; O: number[]; turn: Mark };

export const MAX_MARKS = 3;
export const LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const other = (m: Mark): Mark => (m === "X" ? "O" : "X");

export const newGame = (first: Mark = "X"): TtgState => ({ X: [], O: [], turn: first });

export function cellAt(s: TtgState, i: number): Mark | null {
  if (s.X.includes(i)) return "X";
  if (s.O.includes(i)) return "O";
  return null;
}

/** Kotak kosong. Kotak berisi bidak tertua tetap terisi sampai bidak baru ditaruh. */
export function emptyCells(s: TtgState): number[] {
  const out: number[] = [];
  for (let i = 0; i < 9; i++) if (cellAt(s, i) === null) out.push(i);
  return out;
}

/** Bidak yang akan hilang kalau `m` menaruh bidak berikutnya, atau null. */
export function nextToVanish(s: TtgState, m: Mark): number | null {
  return s[m].length >= MAX_MARKS ? s[m][0] : null;
}

/** Garis tiga milik `m`, atau null. */
export function winLine(s: TtgState, m: Mark): readonly [number, number, number] | null {
  const own = s[m];
  if (own.length < 3) return null;
  return LINES.find((l) => l.every((i) => own.includes(i))) ?? null;
}

export function winner(s: TtgState): Mark | null {
  if (winLine(s, "X")) return "X";
  if (winLine(s, "O")) return "O";
  return null;
}

/** Taruh bidak giliran sekarang. Melempar kalau kotak terisi atau game selesai. */
export function place(s: TtgState, cell: number): TtgState {
  if (cell < 0 || cell > 8 || cellAt(s, cell) !== null) throw new Error("kotak terisi");
  if (winner(s)) throw new Error("permainan sudah selesai");
  const m = s.turn;
  const own = s[m].length >= MAX_MARKS ? s[m].slice(1) : s[m].slice();
  own.push(cell);
  return { ...s, [m]: own, turn: other(m) } as TtgState;
}

/** Kunci posisi: urutan bidak ikut dihitung karena menentukan yang hilang. */
export const keyOf = (s: TtgState): string => `${s.X.join("")}|${s.O.join("")}|${s.turn}`;

/** Posisi yang sama muncul sebanyak ini = seri (permainan berputar). */
export const REPEAT_DRAW = 3;

const WIN = 1000;

/**
 * Negamax dari sudut pandang s.turn. Posisi yang terulang di jalur pencarian
 * dinilai seri (0) supaya pencarian tidak berputar dan AI tidak mengira
 * putaran sebagai kemenangan.
 */
function search(s: TtgState, depth: number, ply: number, alpha: number, beta: number, path: Set<string>): number {
  const moves = emptyCells(s);
  if (depth === 0) return heuristic(s);
  let best = -Infinity;
  for (const mv of orderMoves(moves)) {
    const n = place(s, mv);
    let v: number;
    if (winLine(n, s.turn)) v = WIN - ply;
    else {
      const k = keyOf(n);
      if (path.has(k)) v = 0;
      else {
        path.add(k);
        v = -search(n, depth - 1, ply + 1, -beta, -alpha, path);
        path.delete(k);
      }
    }
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best === -Infinity ? 0 : best;
}

/** Pusat dulu, lalu sudut, lalu sisi: memangkas lebih cepat. */
const ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];
const orderMoves = (moves: number[]) => ORDER.filter((i) => moves.includes(i));

/**
 * Nilai kasar di ujung kedalaman: garis berisi dua bidak sendiri + kotak
 * kosong = ancaman, tapi tidak dihitung kalau salah satunya bidak tertua yang
 * akan hilang saat ancaman itu dijalankan.
 */
function heuristic(s: TtgState): number {
  const threats = (m: Mark) => {
    const own = s[m];
    const vanish = own.length >= MAX_MARKS ? own[0] : -1;
    let t = 0;
    for (const l of LINES) {
      const mine = l.filter((i) => own.includes(i) && i !== vanish).length;
      const free = l.filter((i) => cellAt(s, i) === null).length;
      if (mine === 2 && free === 1) t++;
    }
    return t;
  };
  return (threats(s.turn) - threats(other(s.turn))) * 3;
}

/** Langkah yang langsung menang untuk s.turn. */
export function winningMoves(s: TtgState): number[] {
  return emptyCells(s).filter((mv) => winLine(place(s, mv), s.turn));
}

/** Langkah yang membiarkan lawan menang di langkah berikutnya. */
export function losingMoves(s: TtgState): number[] {
  return emptyCells(s).filter((mv) => {
    const n = place(s, mv);
    return !winLine(n, s.turn) && winningMoves(n).length > 0;
  });
}

const DEPTH: Record<TtgLevel, number> = { mudah: 2, sedang: 4, sulit: 9 };

/**
 * Langkah komputer. Semua level selalu mengambil kemenangan langsung dan
 * menutup ancaman langsung (kalau bisa); bedanya di kedalaman dan seberapa
 * sering memilih acak di antara langkah yang aman.
 * `seen` = hitungan posisi di permainan ini, untuk menghindari putaran.
 */
export function bestMove(
  s: TtgState,
  level: TtgLevel,
  rand: () => number = Math.random,
  seen?: ReadonlyMap<string, number>,
): number {
  const moves = emptyCells(s);
  if (moves.length === 0) throw new Error("tidak ada langkah");
  const wins = winningMoves(s);
  if (wins.length) return wins[Math.floor(rand() * wins.length)];
  const bad = new Set(losingMoves(s));
  const safe = moves.filter((m) => !bad.has(m));
  const pool = safe.length ? safe : moves;
  if (level === "mudah" && rand() < 0.65) return pool[Math.floor(rand() * pool.length)];

  const path = new Set<string>([keyOf(s)]);
  let bestV = -Infinity;
  let picks: number[] = [];
  for (const mv of pool) {
    const n = place(s, mv);
    const k = keyOf(n);
    let v: number;
    if (path.has(k)) v = 0;
    else {
      path.add(k);
      v = -search(n, DEPTH[level] - 1, 1, -Infinity, Infinity, path);
      path.delete(k);
    }
    // Posisi yang sudah sering muncul di permainan ini sedikit dihindari
    // supaya komputer mencoba jalan lain daripada berputar.
    v -= (seen?.get(k) ?? 0) * 0.5;
    if (v > bestV + 1e-9) {
      bestV = v;
      picks = [mv];
    } else if (Math.abs(v - bestV) <= 1e-9) picks.push(mv);
  }
  return picks[Math.floor(rand() * picks.length)];
}

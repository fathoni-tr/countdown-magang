// Verifier papan peringkat untuk "blockblast". Kontrak: lib/runs/types.ts; contoh lengkap: lib/runs/games/snake.ts.
//
// Klien: keping dibuat dengan bbPiece(rng(ticket.seed)) -- 3 keping awal, lalu slot yang
// terpakai langsung diisi keping berikutnya. Tiap peletakan direkam { i, r, c, rot } (slot,
// baris, kolom, jumlah putaran sebelum diletakkan). Saat tidak ada keping yang muat klien
// mengirim { moves }. Server: tolak kalau jumlah langkah mustahil dalam waktu nyata sejak
// tiket dibuat, lalu putar ulang dengan bbPlace/bbPiece yang sama -> skor = hasil server.
import { bbCanPlace, bbEmpty, bbPiece, bbPlace, bbRotate, type Piece } from "../../games";
import { rng } from "../../rng";
import type { Verifier } from "../types";

/** Batas aman: satu ronde panjang tetap jauh di bawah ini, dan pemutaran ulangnya murah. */
const MAX_MOVES = 1200;
/** Satu peletakan = seret + lepas; 100 ms adalah batas cepat yang masih masuk akal. */
const MIN_MS_PER_MOVE = 100;

type Move = { i: number; r: number; c: number; rot: number };

function isMove(v: unknown): v is Move {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const m = v as Record<string, unknown>;
  if (Object.keys(m).length !== 4) return false;
  const { i, r, c, rot } = m;
  return (
    Number.isInteger(i) && (i as number) >= 0 && (i as number) <= 2 &&
    Number.isInteger(r) && (r as number) >= 0 && (r as number) < 8 &&
    Number.isInteger(c) && (c as number) >= 0 && (c as number) < 8 &&
    Number.isInteger(rot) && (rot as number) >= 0 && (rot as number) <= 3
  );
}

/** Putar ulang ronde; null kalau ada langkah yang mustahil dengan urutan keping dari seed. */
function replay(seed: number, moves: Move[]): number | null {
  const rand = rng(seed);
  let board = bbEmpty();
  let hand: (Piece | null)[] = [bbPiece(rand), bbPiece(rand), bbPiece(rand)];
  let score = 0;
  for (const m of moves) {
    const p = hand[m.i];
    if (!p) return null;
    let cells = p.cells;
    for (let k = 0; k < m.rot; k++) cells = bbRotate(cells);
    const res = bbPlace(board, cells, m.r, m.c, p.color);
    if (!res) return null;
    board = res.board;
    score += res.gained;
    hand[m.i] = null;
    if (hand.some((q) => q === null)) hand = hand.map((q) => q ?? bbPiece(rand));
  }
  // Ronde hanya dikirim saat benar-benar buntu; kalau masih ada langkah, rekaman tidak lengkap.
  if (hand.some((q) => q && bbCanPlace(board, q.cells))) return null;
  return score;
}

export const verifier: Verifier | null = {
  mode: "max",
  dailyCap: 50,
  maxBytes: 48 * 1024,
  verify(data, ctx) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const d = data as { moves?: unknown };
    if (!Array.isArray(d.moves) || d.moves.length < 1 || d.moves.length > MAX_MOVES) return null;
    if (ctx.ageMs + 1000 < d.moves.length * MIN_MS_PER_MOVE) return null;
    for (const m of d.moves) if (!isMove(m)) return null;
    const score = replay(ctx.seed, d.moves as Move[]);
    return score === null ? null : { score };
  },
};

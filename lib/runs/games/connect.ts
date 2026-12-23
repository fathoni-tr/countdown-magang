// Verifier papan peringkat untuk "connect" (mode add: 1 = menang, best = waktu dalam detik). TERSEGEL.
//
// Soal dipilih server dari seed rahasia + bank khusus server (lib/runs/bank.ts), disegel di token. Klien hanya
// menerima view { no, total, words } (nomor soal + 16 kata teracak). Tiap kiriman 4 kata / HINT ("?")
// dinilai server lewat /api/run/step (connectStep): benar -> warna + nama + kata grup, salah ->
// "tinggal satu"/salah, kalah -> semua grup. verify() memutar ulang langkah DARI TOKEN.
//
// Pilihan ronde ?o= = daftar soal yang sudah dimainkan pemain (encodeUsed): server memilih soal yang
// belum dipakai (semua terpakai -> putaran baru). round = `s${indeks}` (bank server; hanya boleh
// DITAMBAH di belakang, jangan diurut ulang; awalan beda dari `p` lama milik bank publik): tiap soal dihitung SEKALI per
// pemain (percobaan pertama, termasuk kalah -- setelah kalah jawabannya ditampilkan), jadi menghafal
// bank tidak menambah skor melebihi jumlah soal.
//
// Waktu = jam server sejak tiket dibuat (16 kata langsung terlihat) sampai langkah terakhir diterima,
// ditambah HINT_PENALTY per petunjuk.
import { bank } from "../bank";
import { HINT_PENALTY, MAX_MISTAKES, MAX_USED_CHARS, allWords, connectReplay, connectStep, decodeUsed, encodeUsed, pickPuzzle, shuffle, type Puzzle } from "../../connect";
import { rng, subSeed, type Seed } from "../../rng";
import type { Verifier } from "../types";

/** Jeda minimum antar-langkah (pilih 4 ubin + Kirim), ms jam server. */
export const MIN_MS_PER_MOVE = 1000;
/** 4 grup + MAX_MISTAKES - 1 salah (menang) atau MAX_MISTAKES salah + 3 grup (kalah), + 4 petunjuk. */
const MAX_MOVES = 4 + MAX_MISTAKES - 1 + 4;
const OPT = new RegExp(`^[0-9a-f]{0,${MAX_USED_CHARS}}$`);

/** Soal ronde ini (di dalam token): indeks di bank, ukuran bank, isi soal. */
export type Drawn = { i: number; total: number; p: Puzzle };
export const drawFrom = (list: readonly Puzzle[], seed: Seed, opt: string): Drawn => {
  const i = pickPuzzle(decodeUsed(opt), list.length, rng(seed)).index;
  return { i, total: list.length, p: list[i]! };
};

export const verifier: Verifier | null = {
  mode: "add",
  dailyCap: 40,
  sealed: {
    opt(raw) {
      return OPT.test(raw) ? encodeUsed(decodeUsed(raw)) : null;
    },
    draw: async (seed, opt) => drawFrom(await bank("connect"), seed, opt),
    view(seed, _opt, q) {
      const { i, total, p } = q as Drawn;
      // Urutan ubin dari aliran acak terpisah (bukan urutan grup).
      return { no: i + 1, total, words: shuffle(allWords(p), rng(subSeed(seed, 0x5bd1e995))) };
    },
    step(_seed, _opt, moves, move, q) {
      const fb = connectStep((q as Drawn).p, moves, move);
      if (!fb) return null;
      return { feedback: fb, ...(fb.k !== "hint" && fb.done ? { done: true } : {}) };
    },
    maxMoves: MAX_MOVES,
    minStepMs: MIN_MS_PER_MOVE,
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien.
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const { moves } = data as { moves?: unknown };
    if (!Array.isArray(moves) || moves.length > MAX_MOVES) return null;
    const { i, p } = ctx.q as Drawn;
    const st = connectReplay(p, moves);
    if (!st?.done) return null;
    const base = { round: `s${i}`, level: "waktu" };
    if (st.solved.length !== 4) return { score: 0, ...base };
    const secs = Math.max(1, Math.floor(((ctx.lastAt ?? ctx.now) - ctx.issuedAt) / 1000));
    return { score: 1, best: secs + st.hints.length * HINT_PENALTY, ...base };
  },
};

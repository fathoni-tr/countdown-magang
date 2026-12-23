"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  conflicts,
  isSolved,
  MAX_HINTS,
  seededPuzzle,
  type Board,
  type Difficulty,
} from "@/lib/sudoku";

const LEVELS: Difficulty[] = ["mudah", "sedang", "sulit"];
const LEVEL_KEY = "sudoku-level";
const wonKey = (d: Difficulty) => `sudoku-won-${d}`;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Sudoku() {
  const [level, setLevel] = useState<Difficulty>("mudah");
  // null sampai efek pertama jalan: membuat soal itu berat dan memakai Math.random,
  // jadi tidak boleh dilakukan saat render.
  const [game, setGame] = useState<{ puzzle: Board; solution: Board } | null>(null);
  const [board, setBoard] = useState<Board>(Array(81).fill(0));
  const [notes, setNotes] = useState<number[]>(Array(81).fill(0)); // bitmask catatan
  const [sel, setSel] = useState<number | null>(null);
  const [pencil, setPencil] = useState(false);
  const [wins, setWins] = useState(0);
  const [hints, setHints] = useState(0);
  const [secs, setSecs] = useState(0);
  // Tiket ronde: soal dibuat dari seed-nya supaya server bisa membuat ulang soal yang sama.
  const ticket = useRef<RunTicket | null>(null);
  // Nomor ronde: tiket yang datang terlambat untuk ronde lama diabaikan.
  const round = useRef(0);

  const start = useCallback((d: Difficulty) => {
    const my = ++round.current;
    setLevel(d);
    setGame(null);
    setBoard(Array(81).fill(0));
    setNotes(Array(81).fill(0));
    setSel(null);
    setHints(0);
    setSecs(0);
    ticket.current = null;
    store.set(LEVEL_KEY, d);
    setWins(Number(store.get(wonKey(d))) || 0);
    void getTicket("sudoku").then((t) => {
      if (round.current !== my) return;
      const g = seededPuzzle(d, t.seed);
      ticket.current = t;
      setGame(g);
      setBoard([...g.puzzle]);
    });
  }, []);

  useEffect(() => {
    const saved = store.get(LEVEL_KEY) as Difficulty | null;
    start(saved && LEVELS.includes(saved) ? saved : "mudah");
  }, [start]);

  const bad = useMemo(() => conflicts(board), [board]);
  const won = !!game && isSolved(board);

  // Jam berjalan sejak soal tampil; papan peringkat memakai jam server sejak tiket dibuat.
  useEffect(() => {
    if (!game || won) return;
    const from = Date.now();
    const id = setInterval(() => setSecs(Math.floor((Date.now() - from) / 1000)), 500);
    return () => clearInterval(id);
  }, [game, won]);

  useEffect(() => {
    if (!won) return;
    void fire(false, () => {});
    const w = (Number(store.get(wonKey(level))) || 0) + 1;
    store.set(wonKey(level), String(w));
    // Server membuat ulang soal dari seed tiket dan mencocokkan papan akhir; waktu
    // dihitung server sejak tiket dibuat.
    if (ticket.current) void submitRun(ticket.current, { level, board });
    ticket.current = null;
    setWins(w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, level]);

  const given = (i: number) => !!game && game.puzzle[i] !== 0;

  const put = useCallback(
    (n: number) => {
      if (sel === null || !game || won || given(sel)) return;
      if (pencil && n !== 0) {
        if (board[sel]) return;
        setNotes((a) => a.map((v, i) => (i === sel ? v ^ (1 << n) : v)));
        return;
      }
      setBoard((b) => b.map((v, i) => (i === sel ? n : v)));
      setNotes((a) => a.map((v, i) => (i === sel ? 0 : v)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sel, game, won, pencil, board],
  );

  const hint = () => {
    if (!game || won || hints >= MAX_HINTS) return;
    // Isi sel kosong atau salah pertama (yang bukan petunjuk bawaan).
    const targets = board.map((v, i) => i).filter((i) => !given(i) && board[i] !== game.solution[i]);
    if (!targets.length) return;
    const i = sel !== null && targets.includes(sel) ? sel : targets[Math.floor(Math.random() * targets.length)];
    setBoard((b) => b.map((v, k) => (k === i ? game.solution[i] : v)));
    setNotes((a) => a.map((v, k) => (k === i ? 0 : v)));
    setSel(i);
    setHints((h) => h + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (/^[1-9]$/.test(e.key)) return put(Number(e.key));
      if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") return put(0);
      if (sel === null) return;
      const d: Record<string, number> = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
      if (e.key in d) {
        e.preventDefault();
        const r = Math.floor(sel / 9), c = sel % 9;
        if (e.key === "ArrowLeft" && c === 0) return;
        if (e.key === "ArrowRight" && c === 8) return;
        const n = sel + d[e.key];
        if (n >= 0 && n < 81) setSel(n);
        void r;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [put, sel]);

  const selVal = sel !== null ? board[sel] : 0;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Sudoku</div>
          <div className="text-xs text-[var(--dim)]">Isi angka 1–9 tanpa bentrok</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Waktu" value={fmt(secs)} />
          <Stat label="Menang" value={wins} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex overflow-hidden rounded-lg border border-[var(--line)]">
          {LEVELS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => start(d)}
              aria-pressed={d === level}
              className={
                "px-3 py-1 text-xs capitalize transition-colors " +
                (d === level ? "bg-[var(--accent)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
              }
            >
              {d}
            </button>
          ))}
        </div>
        <div className="flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setPencil((p) => !p)}
            aria-pressed={pencil}
            className={
              "rounded-lg border px-3 py-1 transition-colors " +
              (pencil ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--line)] text-[var(--fg)]")
            }
          >
            Catatan
          </button>
          <button
            type="button"
            onClick={hint}
            disabled={!game || won || hints >= MAX_HINTS}
            className="rounded-lg border border-[var(--line)] px-3 py-1 text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
          >
            Bantuan · {MAX_HINTS - hints}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-9 overflow-hidden rounded-lg border-2 border-[var(--fg)]">
        {board.map((v, i) => {
          const r = Math.floor(i / 9), c = i % 9;
          const same = selVal !== 0 && v === selVal;
          const peer =
            sel !== null &&
            (Math.floor(sel / 9) === r ||
              sel % 9 === c ||
              (Math.floor(sel / 27) === Math.floor(r / 3) && Math.floor((sel % 9) / 3) === Math.floor(c / 3)));
          return (
            <button
              key={i}
              type="button"
              onClick={() => setSel(i)}
              aria-label={`Baris ${r + 1} kolom ${c + 1}${v ? `, ${v}` : ", kosong"}`}
              className={
                "relative grid aspect-square place-content-center border-[var(--line)] text-[clamp(14px,4.6vw,20px)] tabular-nums " +
                (c % 3 === 2 && c !== 8 ? "border-r-2 border-r-[var(--fg)] " : c !== 8 ? "border-r " : "") +
                (r % 3 === 2 && r !== 8 ? "border-b-2 border-b-[var(--fg)] " : r !== 8 ? "border-b " : "") +
                (i === sel
                  ? "bg-[var(--accent)]/40 "
                  : same
                    ? "bg-[var(--accent)]/25 "
                    : peer
                      ? "bg-[var(--card)] "
                      : "") +
                (bad.has(i) ? "text-red-500 " : given(i) ? "font-bold text-[var(--fg)] " : "text-[var(--accent)] ")
              }
            >
              {v ? (
                v
              ) : notes[i] ? (
                <span className="grid grid-cols-3 text-[clamp(6px,1.8vw,9px)] leading-none text-[var(--dim)]">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <span key={n} className="w-[1.2em] text-center">
                      {notes[i] & (1 << n) ? n : ""}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-10 gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => put(n)}
            className="aspect-[3/4] rounded-md border border-[var(--line)] bg-[var(--card)] text-sm font-medium text-[var(--fg)] active:bg-[var(--line)]"
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          onClick={() => put(0)}
          aria-label="Hapus"
          className="aspect-[3/4] rounded-md border border-[var(--line)] bg-[var(--card)] text-sm text-[var(--fg)] active:bg-[var(--line)]"
        >
          ⌫
        </button>
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {won ? (
          <>
            Selesai dalam {fmt(secs)}!{" "}
            <button onClick={() => start(level)} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : !game ? (
          "Menyiapkan soal…"
        ) : bad.size ? (
          "Ada angka yang bentrok (merah)"
        ) : (
          <button onClick={() => start(level)} className="underline underline-offset-4 hover:text-[var(--fg)]">
            Soal baru
          </button>
        )}
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

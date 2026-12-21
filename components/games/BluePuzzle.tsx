"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clampLevel, flip, gridSize, MAX_LEVEL, scramble, solved } from "@/lib/bluepuzzle";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

const LEVEL_KEY = "bluepuzzle-level";
const BEST_KEY = "bluepuzzle-best";

/** Papan oranye polos: tampil sebentar selagi tiket (seed papan) diambil. */
const blank = (n: number) => Array.from({ length: n }, () => Array<boolean>(n).fill(false));

export default function BluePuzzle() {
  const [level, setLevel] = useState(1);
  // Papan awal = kotak kosong yang pasti (tanpa acak), supaya HTML server sama
  // dengan klien; scramble-nya baru dijalankan setelah mount di efek bawah.
  const [grid, setGrid] = useState<boolean[][]>(() => blank(gridSize(1)));
  const [ready, setReady] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [best, setBest] = useState(0);
  const cheered = useRef(false);
  // Tiket papan peringkat untuk papan yang sedang dimainkan + rekaman klik (indeks sel).
  const ticket = useRef<RunTicket | null>(null);
  const log = useRef<number[]>([]);
  const gen = useRef(0);

  /** Papan baru untuk level lv, diacak dari seed tiket begitu tiket tiba. */
  const newBoard = useCallback((lv: number) => {
    const my = ++gen.current;
    const n = gridSize(lv);
    setReady(false);
    setGrid(blank(n));
    setClicks(0);
    cheered.current = false;
    ticket.current = null;
    log.current = [];
    void getTicket("bluepuzzle").then((t) => {
      if (gen.current !== my) return;
      ticket.current = t;
      setGrid(scramble(n, lv, rng(t.seed)));
      setReady(true);
    });
  }, []);

  useEffect(() => {
    const bst = Math.min(MAX_LEVEL, Math.max(0, Math.floor(Number(store.get(BEST_KEY))) || 0));
    // Level tersimpan tidak boleh melompati level yang belum dibuka.
    const lv = Math.min(clampLevel(store.get(LEVEL_KEY)), bst + 1);
    setBest(bst);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLevel(lv);
    newBoard(lv);
  }, [newBoard]);

  const won = useMemo(() => ready && solved(grid), [ready, grid]);

  useEffect(() => {
    if (!won || cheered.current) return;
    cheered.current = true;
    void fire(false, () => {});
    if (ticket.current) void submitRun(ticket.current, { level, clicks: log.current.slice() });
    if (level > best) { setBest(level); store.set(BEST_KEY, String(level)); }
  }, [won, level, best]);

  const handleClick = useCallback((r: number, c: number) => {
    if (won || !ready) return;
    log.current.push(r * grid.length + c);
    setGrid((g) => flip(g, r, c));
    setClicks((k) => k + 1);
  }, [won, ready, grid.length]);

  const restart = () => newBoard(level);

  // Level yang boleh dimainkan: semua yang sudah selesai + satu level berikutnya.
  const maxLevel = Math.min(MAX_LEVEL, Math.max(best + 1, level));

  const goTo = (lv: number) => {
    if (lv < 1 || lv > maxLevel) return;
    setLevel(lv);
    newBoard(lv);
    store.set(LEVEL_KEY, String(lv));
  };

  const n = gridSize(level);

  return (
    <div className="bluepuzzle flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Blue Puzzle</div>
          <div className="text-xs text-[var(--dim)]">Jadikan semua kotak biru</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(level - 1)}
            disabled={level <= 1}
            aria-label="Level sebelumnya"
            className="px-1 text-[var(--dim)] hover:text-[var(--fg)] disabled:opacity-30"
          >
            ‹
          </button>
          <Stat label="Level" value={level} />
          <button
            type="button"
            onClick={() => goTo(level + 1)}
            disabled={level >= maxLevel}
            aria-label="Level berikutnya"
            className="px-1 text-[var(--dim)] hover:text-[var(--fg)] disabled:opacity-30"
          >
            ›
          </button>
          <Stat label="Langkah" value={clicks} />
          <Stat label="Terbaik" value={best} />
        </div>
      </div>

      <div
        className="bluepuzzle-board"
        style={{ "--bp-n": n } as React.CSSProperties}
      >
        {grid.map((row, r) =>
          row.map((blue, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              onClick={() => handleClick(r, c)}
              aria-label={`Baris ${r + 1} kolom ${c + 1}`}
              className={"bluepuzzle-cell " + (blue ? "bluepuzzle-cell-blue" : "bluepuzzle-cell-orange")}
            />
          ))
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--dim)]">
        <span>{won ? "Level selesai!" : "Klik kotak untuk membalik warnanya"}</span>
        <div className="flex gap-3">
          <button onClick={restart} className="underline underline-offset-4 hover:text-[var(--fg)]">
            Ulang
          </button>
          {won && (
            <button onClick={() => goTo(level + 1)} className="underline underline-offset-4 text-[var(--accent)] hover:text-[var(--fg)]">
              Level berikutnya
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

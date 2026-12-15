"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import { isHole, isSolved, makePuzzle, marks, MAX_SWAPS, swap, type Grid, type Mark } from "@/lib/waffle";

const WINS_KEY = "waffle-wins";

const MARK_CLASS: Record<Mark, string> = {
  hit: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  near: "border-transparent bg-amber-400 text-[#11161c]",
  miss: "border-transparent bg-[var(--dim)] text-[var(--bg)]",
};

type Puzzle = { solution: Grid; grid: Grid };

export default function Waffle() {
  // Puzzle dibuat setelah mount agar hasil acak tidak beda dengan server.
  const [pz, setPz] = useState<Puzzle | null>(null);
  const [grid, setGrid] = useState<Grid>([]);
  const [left, setLeft] = useState(MAX_SWAPS);
  const [sel, setSel] = useState<number | null>(null);
  const [wins, setWins] = useState(0);

  const start = useCallback(() => {
    const p = makePuzzle();
    setPz(p);
    setGrid(p.grid);
    setLeft(MAX_SWAPS);
    setSel(null);
  }, []);

  useEffect(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    start();
  }, [start]);

  const won = !!pz && isSolved(grid, pz.solution);
  const lost = !!pz && !won && left <= 0;
  const done = won || lost;

  const press = (i: number) => {
    if (!pz || done || isHole(i)) return;
    if (sel === null) return setSel(i);
    if (sel === i) return setSel(null);
    const next = swap(grid, sel, i);
    setGrid(next);
    setSel(null);
    setLeft((l) => l - 1);
    if (isSolved(next, pz.solution)) {
      void fire(false, () => {});
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      reportScore("waffle", w, MAX_SWAPS - left + 1);
    }
  };

  if (!pz) return <div className="w-[min(94vw,460px)] py-10 text-center text-xs text-[var(--dim)]">Memuat…</div>;

  const m = marks(grid, pz.solution);

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Waffle</div>
          <div className="text-xs text-[var(--dim)]">Tukar huruf sampai 6 kata tersusun</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Sisa tukar" value={left} />
          <Stat label="Menang" value={wins} />
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {grid.map((ch, i) =>
          isHole(i) ? (
            <span key={i} className="aspect-square" aria-hidden />
          ) : (
            <button
              key={i}
              type="button"
              disabled={done || m[i] === "hit"}
              onClick={() => press(i)}
              aria-pressed={sel === i}
              className={
                "grid aspect-square place-content-center rounded-md border-2 text-2xl font-semibold uppercase transition-transform sm:text-3xl " +
                (m[i] ? MARK_CLASS[m[i]!] : "") +
                (sel === i ? " scale-90 !border-[var(--fg)] ring-2 ring-[var(--fg)]" : "")
              }
            >
              {ch}
            </button>
          ),
        )}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {done ? (
          <>
            {won ? `Beres! Sisa ${left} tukar. ` : "Kehabisan tukar. "}
            <button onClick={start} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : sel === null ? (
          "Pilih dua huruf untuk ditukar. Hijau = tepat, kuning = ada di baris/kolom itu."
        ) : (
          "Pilih huruf kedua"
        )}
      </p>

      {!done && (
        <button type="button" onClick={start} className="self-center rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] hover:border-[var(--accent)]">
          Ganti soal
        </button>
      )}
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


"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { isHole, isSolved, makePuzzle, marks, MAX_SWAPS, swap, type Grid, type Mark } from "@/lib/waffle";

const WINS_KEY = "waffle-wins";

// Tepi bawah gelap = efek ubin timbul; berlaku untuk warna apa pun.
const RAISED = "shadow-[inset_0_-5px_0_rgb(0_0_0/0.2)]";

const MARK_CLASS: Record<Mark, string> = {
  hit: "bg-emerald-500 text-white",
  near: "bg-amber-500 text-white",
  miss: "bg-[color-mix(in_oklab,var(--dim)_70%,var(--card))] text-[var(--card)]",
};

type Puzzle = { solution: Grid; grid: Grid };

export default function Waffle() {
  // Puzzle dibuat setelah mount agar hasil acak tidak beda dengan server.
  const [pz, setPz] = useState<Puzzle | null>(null);
  const [grid, setGrid] = useState<Grid>([]);
  const [left, setLeft] = useState(MAX_SWAPS);
  const [sel, setSel] = useState<number | null>(null);
  const [wins, setWins] = useState(0);
  const [help, setHelp] = useState(false);

  // Tiket soal ini + rekaman tukar [a, b]; dikirim saat menang supaya server bisa memutar ulang.
  const ticket = useRef<RunTicket | null>(null);
  const swaps = useRef<[number, number][]>([]);
  const gen = useRef(0);

  const start = useCallback(async () => {
    const g = ++gen.current;
    setPz(null);
    const t = await getTicket("waffle");
    if (g !== gen.current) return;
    const p = makePuzzle(rng(t.seed));
    ticket.current = t;
    swaps.current = [];
    setPz(p);
    setGrid(p.grid);
    setLeft(MAX_SWAPS);
    setSel(null);
  }, []);

  useEffect(() => {
    // Baca localStorage & acak soal setelah mount agar tidak beda dengan render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWins(Number(store.get(WINS_KEY)) || 0);
    void start();
  }, [start]);

  const won = !!pz && isSolved(grid, pz.solution);
  const lost = !!pz && !won && left <= 0;
  const done = won || lost;

  const press = (i: number) => {
    if (!pz || done || isHole(i)) return;
    if (sel === null) return setSel(i);
    if (sel === i) return setSel(null);
    const next = swap(grid, sel, i);
    swaps.current.push([sel, i]);
    setGrid(next);
    setSel(null);
    setLeft((l) => l - 1);
    if (isSolved(next, pz.solution)) {
      void fire(false, () => {});
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      if (ticket.current) void submitRun(ticket.current, { swaps: swaps.current });
      ticket.current = null;
    }
  };

  if (!pz) return <div className="w-[min(94vw,480px)] py-10 text-center text-xs text-[var(--dim)]">Memuat…</div>;

  const m = marks(grid, pz.solution);

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Waffle</div>
          <div className="text-xs text-[var(--dim)]">Tukar huruf sampai 6 kata tersusun</div>
        </div>
        <div className="flex gap-1.5">
          <IconBtn label="Ganti soal" onClick={() => void start()}>
            <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />
          </IconBtn>
          <IconBtn label="Cara main" onClick={() => setHelp((h) => !h)} pressed={help}>
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01" />
          </IconBtn>
        </div>
      </div>

      {help && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <div className="mb-1 font-display text-sm uppercase tracking-wider text-[var(--fg)]">Cara main</div>
          Pilih dua huruf untuk menukarnya. Susun 3 kata mendatar dan 3 kata menurun dalam {MAX_SWAPS} tukar.{" "}
          <b className="text-emerald-500">Hijau</b> = posisi tepat, <b className="text-amber-500">kuning</b> = huruf ada di
          baris/kolom itu tapi posisinya salah, abu-abu = tidak ada di situ.
        </div>
      )}

      <div className="text-center text-xs font-bold text-[var(--fg)]">
        Menang <span className="tabular-nums">{wins}</span> kali
      </div>

      <div className="rounded-3xl border border-[var(--line)] bg-[var(--card)] p-2.5 shadow-sm sm:p-4">
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
          {grid.map((ch, i) =>
            isHole(i) ? (
              <span
                key={i}
                aria-hidden
                className="aspect-square rounded-xl bg-[color-mix(in_oklab,var(--fg)_6%,var(--bg))] shadow-[inset_-4px_4px_0_rgb(0_0_0/0.07)]"
              />
            ) : (
              <button
                key={i}
                type="button"
                disabled={done || m[i] === "hit"}
                onClick={() => press(i)}
                aria-pressed={sel === i}
                aria-label={`Huruf ${ch.toUpperCase()}`}
                className={
                  "grid aspect-square place-content-center rounded-xl pb-1 text-3xl font-bold uppercase transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:text-4xl " +
                  RAISED +
                  " " +
                  (m[i] ? MARK_CLASS[m[i]!] : "") +
                  (sel === i ? " -translate-y-1 scale-95 ring-4 ring-[var(--accent)]" : "")
                }
              >
                {ch}
              </button>
            ),
          )}
        </div>
      </div>

      <div className="text-center font-display text-2xl uppercase tracking-wide text-[var(--dim)]" aria-live="polite">
        <span className={"tabular-nums " + (left > 0 ? "text-[var(--accent)]" : "text-red-500")}>{left}</span> tukar lagi
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {done ? (
          <>
            {won ? `Beres! Sisa ${left} tukar. ` : "Kehabisan tukar. "}
            <button onClick={() => void start()} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : sel === null ? (
          "Pilih dua huruf untuk ditukar."
        ) : (
          "Pilih huruf kedua"
        )}
      </p>
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={
        "grid size-9 place-content-center rounded-lg border text-[var(--fg)] transition-colors hover:border-[var(--accent)] " +
        (pressed ? "border-[var(--accent)]" : "border-[var(--line)]")
      }
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

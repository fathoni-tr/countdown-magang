"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { RANKED_SIZE, SIZES, isSolved, shuffle, slideAt, solved, tileForDir, type Board, type Dir } from "@/lib/puzzle15";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

type Size = (typeof SIZES)[number];
type Best = { moves: number | null; ms: number | null };

const bestKey = (n: number) => `puzzle15-best-${n}`;
const WINS_KEY = "puzzle15-wins";
const SIZE_KEY = "puzzle15-size";

function readBest(n: number): Best {
  try {
    const v = JSON.parse(store.get(bestKey(n)) ?? "null") as Partial<Best> | null;
    return { moves: typeof v?.moves === "number" ? v.moves : null, ms: typeof v?.ms === "number" ? v.ms : null };
  } catch {
    return { moves: null, ms: null };
  }
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export default function Puzzle15() {
  const [n, setN] = useState<Size>(4);
  const [board, setBoard] = useState<Board>(() => solved(4));
  const [moves, setMoves] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [won, setWon] = useState(false);
  const [best, setBest] = useState<Best>({ moves: null, ms: null });
  const [record, setRecord] = useState<{ moves: boolean; ms: boolean }>({ moves: false, ms: false });
  const [ready, setReady] = useState(false);

  // Waktu: acc = ms terkumpul, since = kapan mulai berjalan lagi (null = berhenti).
  const timer = useRef<{ acc: number; since: number | null }>({ acc: 0, since: null });
  const swiped = useRef(false);
  const tray = useRef<HTMLDivElement>(null);
  // Rekaman ronde 4x4 untuk papan peringkat: tiket (papan diacak dari seed-nya) + index ubin yang
  // digeser. `round` naik tiap papan baru supaya tiket yang terlambat untuk papan lama diabaikan.
  const run = useRef<{ round: number; ticket: RunTicket | null; taps: number[] }>({ round: 0, ticket: null, taps: [] });

  const now = () => timer.current.acc + (timer.current.since === null ? 0 : performance.now() - timer.current.since);

  const newGame = useCallback((size: Size) => {
    const my = run.current.round + 1;
    run.current = { round: my, ticket: null, taps: [] };
    setN(size);
    setMoves(0);
    setElapsed(0);
    setWon(false);
    setRecord({ moves: false, ms: false });
    setBest(readBest(size));
    timer.current = { acc: 0, since: null };
    if (size !== RANKED_SIZE) {
      setBoard(shuffle(size));
      setReady(true);
      return;
    }
    // 4x4 masuk papan peringkat: tunggu tiket sebentar, papan diacak dari seed-nya.
    setReady(false);
    setBoard(solved(size));
    void getTicket("puzzle15").then((t) => {
      if (run.current.round !== my) return;
      run.current.ticket = t;
      setBoard(shuffle(size, rng(t.seed)));
      setReady(true);
    });
  }, []);

  // Acak di klien saja supaya render server tetap deterministik.
  useEffect(() => {
    const saved = Number(store.get(SIZE_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    newGame((SIZES as readonly number[]).includes(saved) ? (saved as Size) : 4);
  }, [newGame]);

  // Jam: berdetak hanya saat berjalan.
  const running = moves > 0 && !won;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed(now()), 250);
    return () => clearInterval(id);
  }, [running]);

  // Tab disembunyikan: hentikan jam; lanjut lagi di langkah berikutnya.
  useEffect(() => {
    const stop = () => {
      const t = timer.current;
      if (t.since !== null) {
        t.acc += performance.now() - t.since;
        t.since = null;
        setElapsed(t.acc);
      }
    };
    const onVis = () => document.hidden && stop();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", stop);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", stop);
    };
  }, []);

  const win = useCallback(
    (totalMoves: number) => {
      const t = timer.current;
      if (t.since !== null) t.acc += performance.now() - t.since;
      t.since = null;
      const ms = t.acc;
      setElapsed(ms);
      setWon(true);
      const prev = readBest(n);
      const next: Best = {
        moves: prev.moves === null ? totalMoves : Math.min(prev.moves, totalMoves),
        ms: prev.ms === null ? ms : Math.min(prev.ms, ms),
      };
      setRecord({
        moves: prev.moves !== null && totalMoves < prev.moves,
        ms: prev.ms !== null && ms < prev.ms,
      });
      setBest(next);
      store.set(bestKey(n), JSON.stringify(next));
      if (n === RANKED_SIZE) {
        const wins = (Number(store.get(WINS_KEY)) || 0) + 1;
        store.set(WINS_KEY, String(wins));
        // Server memutar ulang ketukan dari papan seed tiket dan menghitung langkahnya sendiri.
        if (run.current.ticket) void submitRun(run.current.ticket, { taps: run.current.taps });
        run.current.ticket = null;
      }
      void fire(false, () => {});
    },
    [n],
  );

  const slide = useCallback(
    (index: number) => {
      if (won || index < 0 || !ready) return;
      const r = slideAt(board, n, index);
      if (!r) return;
      if (timer.current.since === null) timer.current.since = performance.now();
      run.current.taps.push(index);
      const total = moves + r.moved;
      setBoard(r.board);
      setMoves(total);
      if (isSolved(r.board)) win(total);
    },
    [board, n, moves, won, win, ready],
  );

  // Panah memindah ubin ke lubang searah panah.
  useEffect(() => {
    const KEYS: Record<string, Dir> = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
      w: "up",
      s: "down",
      a: "left",
      d: "right",
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)) return;
      const dir = KEYS[e.key] ?? KEYS[e.key.toLowerCase()];
      if (!dir || won) return;
      e.preventDefault();
      slide(tileForDir(board, n, dir));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [board, n, slide, won]);

  // Usap: arah usapan = arah ubin bergerak.
  useEffect(() => {
    const el = tray.current;
    if (!el) return;
    let sx = 0;
    let sy = 0;
    let id = -1;
    const down = (e: PointerEvent) => {
      id = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      swiped.current = true;
      setTimeout(() => (swiped.current = false), 0);
      const dir: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
      slide(tileForDir(board, n, dir));
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
    };
  }, [board, n, slide]);

  const pickSize = (s: Size) => {
    store.set(SIZE_KEY, String(s));
    newGame(s);
  };

  const hole = board.indexOf(0);
  const gap = n === 5 ? 5 : 6;
  const trayStyle = { "--g": `${gap}px`, "--n": n } as CSSProperties;

  return (
    <div className="flex w-[min(94vw,440px)] select-none flex-col gap-3">
      <style>{P15_CSS}</style>

      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Puzzle 15</div>
          <div className="text-left text-xs text-[var(--dim)]">Urutkan dari 1, lubang di pojok kanan bawah</div>
        </div>
        <div role="radiogroup" aria-label="Ukuran papan" className="flex rounded-full border border-[var(--line)] p-0.5">
          {SIZES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={n === s}
              onClick={() => pickSize(s)}
              className={`rounded-full px-2.5 py-1 font-display text-[0.7rem] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                n === s ? "bg-[var(--accent)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]"
              }`}
            >
              {s}×{s}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Langkah" value={String(moves)} />
        <Stat label="Waktu" value={clock(elapsed)} />
        <Stat
          label={`Rekor ${n}×${n}`}
          value={best.moves === null ? "–" : `${best.moves}`}
          sub={best.ms === null ? undefined : clock(best.ms)}
        />
      </div>

      <div
        ref={tray}
        style={trayStyle}
        className="p15-tray relative aspect-square w-full touch-none rounded-[16px]"
        aria-label={`Papan ${n}×${n}`}
      >
        {ready &&
          Array.from({ length: n * n - 1 }, (_, k) => {
            const v = k + 1;
            const i = board.indexOf(v);
            const r = Math.floor(i / n);
            const c = i % n;
            const home = v - 1;
            const light = (Math.floor(home / n) + (home % n)) % 2 === 1;
            const movable = !won && (r === Math.floor(hole / n) || c === hole % n);
            return (
              <button
                key={`${n}-${v}`}
                type="button"
                aria-label={`Ubin ${v}`}
                tabIndex={movable ? 0 : -1}
                onClick={() => {
                  if (!swiped.current) slide(i);
                }}
                className={`p15-tile font-display ${light ? "p15-light" : "p15-dark"} ${i === home ? "p15-home" : ""}`}
                style={{ translate: `calc(${c} * (100% + var(--g))) calc(${r} * (100% + var(--g)))` }}
              >
                <span>{v}</span>
              </button>
            );
          })}

        {won && (
          <div className="p15-win absolute inset-0 z-10 grid place-content-center gap-3 rounded-[16px] text-center" aria-live="polite">
            <p className="font-display text-2xl uppercase tracking-[0.16em] text-[var(--fg)]">Beres!</p>
            <p className="text-sm text-[var(--fg)]">
              <span className="font-display tabular-nums">{moves}</span> langkah ·{" "}
              <span className="font-display tabular-nums">{clock(elapsed)}</span>
            </p>
            {(record.moves || record.ms) && (
              <p className="text-xs text-[var(--accent)]">
                Rekor baru {record.moves && record.ms ? "langkah & waktu" : record.moves ? "langkah" : "waktu"}
              </p>
            )}
            <button
              type="button"
              onClick={() => newGame(n)}
              className="mx-auto rounded-full bg-[var(--accent)] px-6 py-2 font-display text-xs uppercase tracking-[0.18em] text-[var(--bg)] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              Main lagi
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--dim)]">
        <span className="pointer-coarse:hidden">Klik ubin atau tekan panah</span>
        <span className="hidden pointer-coarse:inline">Ketuk atau usap ubin</span>
        <button
          onClick={() => newGame(n)}
          className="rounded underline underline-offset-4 hover:text-[var(--fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          Acak ulang
        </button>
      </div>
    </div>
  );
}

const P15_CSS = `
.p15-tray {
  background: color-mix(in oklab, var(--fg) 16%, var(--card));
  border: 2px solid color-mix(in oklab, var(--fg) 34%, var(--card));
  box-shadow: inset 0 3px 6px rgb(0 0 0 / 0.28), inset 0 -1px 0 rgb(255 255 255 / 0.12);
}
.p15-tile {
  position: absolute;
  left: var(--g);
  top: var(--g);
  width: calc((100% - (var(--n) + 1) * var(--g)) / var(--n));
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border-radius: 14%;
  font-size: calc(min(94vw, 440px) / var(--n) * 0.4);
  line-height: 1;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: translate 120ms cubic-bezier(0.25, 0.8, 0.25, 1), filter 120ms;
  /* Plastik cetak: tepi atas memantul, tepi bawah tebal, bayangan jatuh ke baki. */
  box-shadow:
    inset 0 2px 0 rgb(255 255 255 / 0.32),
    inset 2px 0 0 rgb(255 255 255 / 0.12),
    inset 0 -4px 0 rgb(0 0 0 / 0.2),
    inset -2px 0 0 rgb(0 0 0 / 0.08),
    0 2px 0 rgb(0 0 0 / 0.28),
    0 4px 8px rgb(0 0 0 / 0.14);
}
.p15-tile > span { translate: 0 -1px; }
.p15-tile:hover { filter: brightness(1.05); }
.p15-tile:active { filter: brightness(0.96); }
.p15-tile:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; z-index: 2; }
.p15-dark { background: var(--accent); color: var(--bg); text-shadow: 0 -1px 0 rgb(0 0 0 / 0.25); }
.p15-light {
  background: color-mix(in oklab, var(--card) 84%, var(--bb-1));
  color: var(--fg);
  text-shadow: 0 1px 0 rgb(255 255 255 / 0.35);
}
:root[data-theme="dark"] .p15-light { background: color-mix(in oklab, var(--card) 70%, var(--fg)); text-shadow: none; }
.p15-win { background: color-mix(in oklab, var(--card) 86%, transparent); animation: p15-in 260ms ease-out both; }
@keyframes p15-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .p15-tile { transition: none; }
  .p15-win { animation: none; }
}
`;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] px-2 py-1.5 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">
        {value}
        {sub && <span className="ml-1.5 text-[0.7rem] text-[var(--dim)]">{sub}</span>}
      </div>
    </div>
  );
}

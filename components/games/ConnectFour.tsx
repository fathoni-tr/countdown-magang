"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import {
  AI_DELAY,
  canDrop,
  COLS,
  cpuRand,
  drop,
  emptyBoard,
  isFull,
  ROWS,
  searchMove,
  winCells,
  type Board,
  type C4Level,
  type Player,
} from "@/lib/connectfour";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const MODE_KEY = "connectfour-mode";
const LEVEL_KEY = "connectfour-level";
const WINS_KEY = "connectfour-wins";
const ME: Player = 1;
const CPU: Player = 2;

const LEVELS: { id: C4Level; label: string }[] = [
  { id: "mudah", label: "Mudah" },
  { id: "sedang", label: "Sedang" },
  { id: "sulit", label: "Sulit" },
];
const CHIP: Record<Player, string> = { 1: "var(--bb-1)", 2: "var(--bb-4)" };

type Move = { col: number; p: Player };
type Result = { kind: "win"; player: Player; cells: number[] } | { kind: "draw" } | null;
type Game = { board: Board; turn: Player; history: Move[]; result: Result };
type Mode = "cpu" | "duo";
type Table = { roundNo: number; game: Game; tally: { me: number; cpu: number; draw: number } };

const fresh = (first: Player): Game => ({ board: emptyBoard(), turn: first, history: [], result: null });
// Giliran pertama bergantian tiap ronde.
const firstOf = (roundNo: number): Player => (roundNo % 2 === 0 ? ME : CPU);
const newTable = (): Table => ({ roundNo: 0, game: fresh(ME), tally: { me: 0, cpu: 0, draw: 0 } });

function replay(history: Move[], first: Player): Game {
  let g = fresh(first);
  for (const m of history) g = { ...g, board: drop(g.board, m.col, m.p).board, turn: m.p === ME ? CPU : ME, history: [...g.history, m] };
  return g;
}

export default function ConnectFour() {
  const [level, setLevel] = useState<C4Level>(() => {
    const v = store.get(LEVEL_KEY);
    return v === "mudah" || v === "sulit" ? v : "sedang";
  });
  const [mode, setMode] = useState<Mode>(() => (store.get(MODE_KEY) === "duo" ? "duo" : "cpu"));
  // Tiap mode punya mejanya sendiri: main 2 pemain tidak mengubah ronde terverifikasi lawan komputer.
  const [tables, setTables] = useState<Record<Mode, Table>>(() => ({ cpu: newTable(), duo: newTable() }));
  const [wins, setWins] = useState(() => Number(store.get(WINS_KEY)) || 0);
  const [sel, setSel] = useState(3);
  const [hover, setHover] = useState<number | null>(null);
  // Tiket papan peringkat per ronde; seed-nya menentukan acak langkah komputer (lihat cpuRand).
  const [roundKey, setRoundKey] = useState(0);
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const cols = useRef<(HTMLButtonElement | null)[]>([]);

  const { roundNo, game, tally } = tables[mode];
  const { board, turn, result, history } = game;
  const duo = mode === "duo";
  const first = firstOf(roundNo);
  const cpuTurn = !duo && turn === CPU && !result;
  const patch = (p: (t: Table) => Partial<Table>) => setTables((all) => ({ ...all, [mode]: { ...all[mode], ...p(all[mode]) } }));
  const setGame = (g: Game) => patch(() => ({ game: g }));
  const count = (k: keyof Table["tally"]) => patch((t) => ({ tally: { ...t.tally, [k]: t.tally[k] + 1 } }));
  const lastIdx = (() => {
    const m = history.at(-1);
    if (!m) return -1;
    for (let r = 0; r < ROWS; r++) if (board[r * COLS + m.col] !== 0) return r * COLS + m.col;
    return -1;
  })();

  const play = (g: Game, col: number) => {
    if (!canDrop(g.board, col) || g.result) return;
    const p = g.turn;
    const nb = drop(g.board, col, p).board;
    const w = winCells(nb);
    const res: Result = w ? { kind: "win", player: w.player, cells: w.cells } : isFull(nb) ? { kind: "draw" } : null;
    const history = [...g.history, { col, p }];
    setGame({ board: nb, turn: p === ME ? CPU : ME, history, result: res });
    if (!res) return;
    if (res.kind === "draw") return count("draw");
    count(res.player === ME ? "me" : "cpu");
    if (!duo && res.player === CPU) return;
    // Confetti menunggu keping terakhir mendarat.
    setTimeout(() => void fire(false, () => {}), 420);
    // 2 pemain tidak pernah dihitung atau dikirim ke papan peringkat.
    if (duo) return;
    const n = wins + 1;
    setWins(n);
    store.set(WINS_KEY, String(n));
    if (ticket) void submitRun(ticket, { level, first, moves: history.map((m) => m.col).join("") });
  };

  // Tiket diambil tiap ronde baru lawan komputer (gagal/offline = tiket lokal, ronde tidak dikirim).
  // Tiket yang sudah ada dipertahankan saat pindah mode, karena langkah komputer bergantung padanya.
  const needTicket = !duo && !ticket;
  useEffect(() => {
    if (!needTicket) return;
    let live = true;
    void getTicket("connectfour").then((t) => live && setTicket(t));
    return () => {
      live = false;
    };
  }, [needTicket, roundKey]);

  // Giliran komputer: pencarian dicicil satu kolom akar per tik supaya UI
  // tetap responsif di level sulit. Menunggu tiket karena acaknya berasal dari seed tiket.
  useEffect(() => {
    if (!cpuTurn || !ticket) return;
    let t: ReturnType<typeof setTimeout>;
    const it = searchMove(game.board, CPU, level, cpuRand(ticket.seed, game.history.length));
    const step = () => {
      const r = it.next();
      if (r.done) play(game, r.value);
      else t = setTimeout(step, 0);
    };
    t = setTimeout(step, AI_DELAY);
    return () => clearTimeout(t);
    // play hanya membaca game/level/wins/ticket yang sudah jadi dependensi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpuTurn, game, level, ticket]);

  const tap = (col: number) => {
    if (cpuTurn || result) return;
    play(game, col);
  };

  const undo = () => {
    if (cpuTurn || result) return;
    const h = history.slice();
    // 2 pemain: satu langkah. Lawan komputer: buang sampai satu langkah pemain ikut terbuang.
    while (h.length) {
      if (h.pop()!.p === ME || duo) break;
    }
    setGame(replay(h, first));
  };
  const canUndo = !cpuTurn && !result && history.some((m) => duo || m.p === ME);

  // Ronde baru lawan komputer selalu memakai tiket baru.
  const dropTicket = () => {
    setTicket(null);
    setRoundKey((k) => k + 1);
  };
  const restart = (no: number) => {
    patch(() => ({ roundNo: no, game: fresh(firstOf(no)) }));
    if (!duo) dropTicket();
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    setHover(null);
    store.set(MODE_KEY, m);
  };

  const switchLevel = (l: C4Level) => {
    if (l === level) return;
    setLevel(l);
    store.set(LEVEL_KEY, l);
    setTables((all) => ({ ...all, cpu: newTable() }));
    dropTicket();
  };

  const onKey = (e: KeyboardEvent) => {
    let n = sel;
    if (e.key === "ArrowLeft") n = (sel + COLS - 1) % COLS;
    else if (e.key === "ArrowRight") n = (sel + 1) % COLS;
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      return tap(sel);
    } else if (/^[1-7]$/.test(e.key)) {
      e.preventDefault();
      n = Number(e.key) - 1;
      setSel(n);
      cols.current[n]?.focus();
      return tap(n);
    } else return;
    e.preventDefault();
    setSel(n);
    cols.current[n]?.focus();
  };

  const preview = !result && !cpuTurn ? (hover ?? sel) : null;
  const name = (p: Player) => (duo ? `Pemain ${p}` : p === ME ? "Kamu" : "Komputer");
  const status =
    result?.kind === "win"
      ? duo
        ? `${name(result.player)} menang!`
        : result.player === ME
          ? "Kamu menang!"
          : "Komputer menang."
      : result
        ? "Seri. Papan penuh."
        : cpuTurn
          ? "Komputer berpikir…"
          : duo
            ? `Giliran ${name(turn)}`
            : history.length === 0
              ? "Kamu duluan. Pilih kolom."
              : "Giliranmu";

  return (
    <div className="flex w-[min(94vw,520px)] flex-col gap-3">
      <style>{CSS}</style>
      <div className="text-left">
        <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Connect Four</div>
        <div className="text-left text-xs text-[var(--dim)]">Susun empat keping sejajar: mendatar, tegak, atau miring.</div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="Mode"
          value={mode}
          options={[
            { id: "cpu", label: "Lawan komputer" },
            { id: "duo", label: "2 pemain" },
          ]}
          onChange={switchMode}
        />
        {!duo && <Segmented label="Tingkat" value={level} options={LEVELS} onChange={switchLevel} />}
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          className="rounded-full border border-[var(--line)] px-3 py-1 text-xs text-[var(--dim)] outline-none hover:text-[var(--fg)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40 disabled:hover:text-[var(--dim)]"
        >
          ↶ Batalkan
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Score label={name(ME)} chip={ME} value={tally.me} active={!result && turn === ME} />
        <Score label="Seri" value={tally.draw} active={false} />
        <Score label={name(CPU)} chip={CPU} value={tally.cpu} active={!result && turn === CPU} />
      </div>

      <div className="relative mx-auto w-full max-w-[460px] select-none" onMouseLeave={() => setHover(null)}>
        {/* Lajur pratinjau di atas papan. */}
        <div className="relative aspect-[7/1]">
          {preview !== null && canDrop(board, preview) && (
            <div
              className="c4-ghost absolute bottom-0 top-0"
              style={{ left: `${(preview * 100) / COLS}%`, width: `${100 / COLS}%` }}
              aria-hidden
            >
              <ChipSvg p={turn} />
            </div>
          )}
        </div>
        <div className="relative aspect-[7/6]">
          {/* Latar lubang. */}
          <div className="absolute inset-[1%] rounded-[4%] bg-[color-mix(in_srgb,var(--fg)_6%,var(--card))]" />
          {/* Keping: di belakang pelat papan supaya terlihat masuk lubang. */}
          <div className="absolute inset-0">
            {board.map((v, i) => {
              if (v === 0) return null;
              const r = Math.floor(i / COLS);
              const c = i % COLS;
              const won = result?.kind === "win" && result.cells.includes(i);
              const faded = result?.kind === "win" && !won;
              return (
                <div
                  key={i}
                  className={"c4-chip absolute" + (won ? " c4-won" : "")}
                  style={
                    {
                      left: `${(c * 100) / COLS}%`,
                      top: `${(r * 100) / ROWS}%`,
                      width: `${100 / COLS}%`,
                      height: `${100 / ROWS}%`,
                      "--c4-from": `${-(r + 1) * 100 - 20}%`,
                      "--c4-ms": `${300 + r * 55}ms`,
                      opacity: faded ? 0.45 : 1,
                    } as CSSProperties
                  }
                >
                  <ChipSvg p={v} ring={won} last={i === lastIdx && !result} />
                </div>
              );
            })}
          </div>
          <svg viewBox="0 0 700 600" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            <defs>
              <mask id="c4-holes">
                <rect width="700" height="600" fill="#fff" />
                {Array.from({ length: COLS * ROWS }, (_, i) => (
                  <circle key={i} cx={50 + (i % COLS) * 100} cy={50 + Math.floor(i / COLS) * 100} r="37" fill="#000" />
                ))}
              </mask>
            </defs>
            <rect width="700" height="600" rx="26" fill="var(--accent)" mask="url(#c4-holes)" />
            {Array.from({ length: COLS * ROWS }, (_, i) => (
              <circle
                key={i}
                cx={50 + (i % COLS) * 100}
                cy={50 + Math.floor(i / COLS) * 100}
                r="38.5"
                fill="none"
                stroke="#000"
                strokeOpacity="0.18"
                strokeWidth="3"
              />
            ))}
          </svg>
        </div>
        {/* Kolom yang bisa diklik: menutupi lajur pratinjau + papan. */}
        <div className="absolute inset-0 grid grid-cols-7" onKeyDown={onKey}>
          {Array.from({ length: COLS }, (_, c) => (
            <button
              key={c}
              ref={(el) => {
                cols.current[c] = el;
              }}
              type="button"
              tabIndex={c === sel ? 0 : -1}
              aria-label={`Kolom ${c + 1}${canDrop(board, c) ? "" : ", penuh"}`}
              aria-disabled={cpuTurn || !!result || !canDrop(board, c)}
              onFocus={() => setSel(c)}
              onMouseEnter={() => setHover(c)}
              onClick={() => {
                setSel(c);
                tap(c);
              }}
              className={
                "c4-col rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--fg)] " +
                (cpuTurn || result || !canDrop(board, c) ? "cursor-default" : "cursor-pointer")
              }
            />
          ))}
        </div>
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
        <span role="status" aria-live="polite" className="text-[var(--fg)]">
          {status}
        </span>
        {result ? (
          <button
            type="button"
            onClick={() => restart(roundNo + 1)}
            className="rounded-full bg-[var(--fg)] px-4 py-1.5 text-sm text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
          >
            Main lagi
          </button>
        ) : (
          <button
            type="button"
            onClick={() => restart(roundNo)}
            className="text-xs text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]"
          >
            Ulang
          </button>
        )}
      </div>
      <p className="text-left text-[0.7rem] text-[var(--dim)]">
        Tombol 1–7 atau ← → lalu Enter.{" "}
        {duo ? (
          "Bergantian di satu perangkat, tidak masuk papan peringkat."
        ) : (
          <>
            Menang: <span className="font-display tabular-nums text-[var(--fg)]">{wins}</span>.
          </>
        )}{" "}
        Giliran pertama bergantian.
      </p>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full border border-[var(--line)] p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={
            "rounded-full px-3 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent)] " +
            (value === o.id ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ChipSvg({ p, ring = false, last = false }: { p: Player; ring?: boolean; last?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
      <circle cx="50" cy="50" r="41" fill={CHIP[p]} />
      <circle cx="50" cy="50" r="28" fill="none" stroke="#000" strokeOpacity="0.16" strokeWidth="4" />
      <circle cx="50" cy="50" r="38" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="2.5" />
      {ring && <circle cx="50" cy="50" r="15" fill="var(--card)" stroke="var(--fg)" strokeWidth="5" />}
      {last && <circle cx="50" cy="50" r="6" fill="#000" fillOpacity="0.22" />}
    </svg>
  );
}

function Score({ label, value, chip, active }: { label: string; value: number; chip?: Player; active: boolean }) {
  return (
    <div
      className="rounded-xl border px-2 py-1.5 text-center transition-colors"
      style={{ borderColor: active && chip ? CHIP[chip] : "var(--line)" }}
    >
      <div className="flex items-center justify-center gap-1.5 text-[0.65rem] uppercase tracking-wider text-[var(--dim)]">
        {chip && <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CHIP[chip] }} />}
        {label}
      </div>
      <div className="font-display text-xl tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

const CSS = `
.c4-chip { animation: c4-drop var(--c4-ms) linear both; transition: opacity 300ms ease; }
@keyframes c4-drop {
  0% { transform: translateY(var(--c4-from)); animation-timing-function: cubic-bezier(.55,0,1,.45); }
  72% { transform: translateY(0); animation-timing-function: cubic-bezier(0,.55,.45,1); }
  86% { transform: translateY(-9%); animation-timing-function: cubic-bezier(.55,0,1,.45); }
  100% { transform: translateY(0); }
}
.c4-won svg { animation: c4-pulse 900ms ease-in-out 450ms 2; }
@keyframes c4-pulse { 50% { transform: scale(1.08); } }
.c4-won svg { transform-origin: 50% 50%; }
.c4-ghost { opacity: .55; transition: left 90ms ease-out; }
@media (hover: hover) {
  .c4-col[aria-disabled="false"]:hover { background: color-mix(in srgb, var(--fg) 5%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .c4-chip { animation-duration: 1ms; }
  .c4-won svg { animation: none; }
  .c4-ghost { transition: none; }
}
`;

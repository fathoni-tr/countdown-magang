"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  AI_DELAY,
  bestMove,
  cellAt,
  cpuRand,
  keyOf,
  MAX_RUN_PLIES,
  newGame,
  nextToVanish,
  place,
  REPEAT_DRAW,
  winLine,
  type Mark,
  type TtgLevel,
  type TtgState,
} from "@/lib/tictacgo";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const MODE_KEY = "tictacgo-mode";
const LEVEL_KEY = "tictacgo-level";
const WINS_KEY = "tictacgo-wins";

type Mode = "cpu" | "duo";
type Result = { kind: "win"; mark: Mark; line: readonly number[] } | { kind: "draw"; loop: boolean } | null;
/** moves = kotak semua langkah ronde (untuk diputar ulang server, lihat lib/runs/games/tictacgo.ts). */
type Round = { s: TtgState; seen: Record<string, number>; result: Result; first: Mark; moves: number[] };
type Tally = { X: number; O: number; draw: number };

const LEVELS: { id: TtgLevel; label: string }[] = [
  { id: "mudah", label: "Mudah" },
  { id: "sedang", label: "Sedang" },
  { id: "sulit", label: "Sulit" },
];

const COLOR: Record<Mark, string> = { X: "var(--accent)", O: "var(--bb-4)" };

const startRound = (first: Mark): Round => {
  const s = newGame(first);
  return { s, seen: { [keyOf(s)]: 1 }, result: null, first, moves: [] };
};

/** Pusat kotak i di viewBox 300x300. */
const center = (i: number) => [50 + (i % 3) * 100, 50 + Math.floor(i / 3) * 100] as const;

export default function TicTacGo() {
  const [mode, setMode] = useState<Mode>(() => (store.get(MODE_KEY) === "duo" ? "duo" : "cpu"));
  const [level, setLevel] = useState<TtgLevel>(() => {
    const v = store.get(LEVEL_KEY);
    return v === "mudah" || v === "sulit" ? v : "sedang";
  });
  // Ronde genap dimulai X, ganjil dimulai O: giliran pertama bergantian.
  const [roundNo, setRoundNo] = useState(0);
  const [round, setRound] = useState<Round>(() => startRound("X"));
  const [tally, setTally] = useState<Tally>({ X: 0, O: 0, draw: 0 });
  const [wins, setWins] = useState(() => Number(store.get(WINS_KEY)) || 0);
  const [focus, setFocus] = useState(4);
  // Tiket papan peringkat per ronde lawan komputer; seed-nya menentukan acak langkah komputer.
  const [roundKey, setRoundKey] = useState(0);
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);

  const { s, result } = round;
  const cpuTurn = mode === "cpu" && s.turn === "O" && !result;

  const commit = (r: Round, cell: number) => {
    const n = place(r.s, cell);
    const k = keyOf(n);
    const seen = { ...r.seen, [k]: (r.seen[k] ?? 0) + 1 };
    const line = winLine(n, r.s.turn);
    let res: Result = null;
    if (line) res = { kind: "win", mark: r.s.turn, line };
    else if (seen[k] >= REPEAT_DRAW) res = { kind: "draw", loop: true };
    const moves = [...r.moves, cell];
    setRound({ s: n, seen, result: res, first: r.first, moves });
    if (!res) return;
    if (res.kind === "draw") return setTally((t) => ({ ...t, draw: t.draw + 1 }));
    const winMark = res.mark;
    setTally((t) => ({ ...t, [winMark]: t[winMark] + 1 }));
    // Pemain manusia menang (X lawan komputer, atau siapa pun di mode 2 pemain).
    if (mode === "duo" || winMark === "X") void fire(false, () => {});
    if (mode === "cpu" && winMark === "X") {
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      if (ticket && moves.length <= MAX_RUN_PLIES) void submitRun(ticket, { level, first: r.first, moves: moves.join("") });
    }
  };

  // Tiket diambil tiap ronde baru lawan komputer (gagal/offline = tiket lokal, ronde tidak dikirim).
  useEffect(() => {
    if (mode !== "cpu") return;
    let live = true;
    void getTicket("tictacgo").then((t) => live && setTicket(t));
    return () => {
      live = false;
    };
  }, [mode, roundKey]);

  // Giliran komputer: jeda sebentar supaya terasa "berpikir" dan animasi
  // bidak pemain selesai dulu. Menunggu tiket karena acaknya berasal dari seed tiket.
  useEffect(() => {
    if (!cpuTurn || !ticket) return;
    const t = setTimeout(() => {
      const seen = new Map(Object.entries(round.seen));
      commit(round, bestMove(round.s, level, cpuRand(ticket.seed, round.moves.length), seen));
    }, AI_DELAY);
    return () => clearTimeout(t);
    // commit hanya membaca state yang sudah tercakup oleh `round`/`level`/`mode`/`ticket`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpuTurn, round, level, ticket]);

  const tap = (i: number) => {
    if (result || cpuTurn || cellAt(s, i) !== null) return;
    commit(round, i);
  };

  const restart = (nextNo = roundNo + 1) => {
    setRoundNo(nextNo);
    setRound(startRound(nextNo % 2 === 0 ? "X" : "O"));
    setTicket(null);
    setRoundKey((k) => k + 1);
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    store.set(MODE_KEY, m);
    setTally({ X: 0, O: 0, draw: 0 });
    restart(0);
  };

  const switchLevel = (l: TtgLevel) => {
    if (l === level) return;
    setLevel(l);
    store.set(LEVEL_KEY, l);
    setTally({ X: 0, O: 0, draw: 0 });
    restart(0);
  };

  const onKey = (e: KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
    let n = focus;
    if (d !== undefined) {
      e.preventDefault();
      const r = Math.floor(focus / 3);
      const c = focus % 3;
      if (d === -1) n = r * 3 + ((c + 2) % 3);
      else if (d === 1) n = r * 3 + ((c + 1) % 3);
      else n = (focus + d + 9) % 9;
    } else if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      n = Number(e.key) - 1;
      tap(n);
    } else return;
    setFocus(n);
    cells.current[n]?.focus();
  };

  const name = (m: Mark) => (mode === "cpu" ? (m === "X" ? "Kamu" : "Komputer") : `Pemain ${m}`);
  const fading = result ? null : nextToVanish(s, s.turn);

  let status: string;
  if (result?.kind === "win") status = mode === "cpu" ? (result.mark === "X" ? "Kamu menang!" : "Komputer menang.") : `${result.mark} menang!`;
  else if (result) status = "Seri: posisi terulang tiga kali.";
  else if (cpuTurn) status = "Komputer berpikir…";
  else if (fading !== null) status = `${mode === "cpu" ? "Giliranmu" : `Giliran ${s.turn}`} · bidak pudar akan hilang`;
  else status = mode === "cpu" ? "Giliranmu" : `Giliran ${s.turn}`;

  return (
    <div className="flex w-[min(94vw,440px)] flex-col gap-3">
      <style>{CSS}</style>
      <div className="flex items-end justify-between gap-3">
        <div className="text-left">
          <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Tic-Tac-Go</div>
          <div className="text-left text-xs text-[var(--dim)]">Cuma tiga bidak. Bidak keempat menghapus yang tertua.</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="Mode"
          value={mode}
          options={[
            { id: "cpu", label: "Lawan komputer" },
            { id: "duo", label: "2 pemain" },
          ]}
          onChange={(v) => switchMode(v as Mode)}
        />
        {mode === "cpu" && (
          <Segmented label="Tingkat" value={level} options={LEVELS} onChange={(v) => switchLevel(v as TtgLevel)} />
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Score label={name("X")} mark="X" value={tally.X} active={!result && s.turn === "X"} />
        <Score label="Seri" value={tally.draw} active={false} />
        <Score label={name("O")} mark="O" value={tally.O} active={!result && s.turn === "O"} />
      </div>

      <div
        className="relative mx-auto aspect-square w-full max-w-[380px] select-none rounded-2xl border border-[var(--line)] bg-[var(--card)]"
        role="grid"
        aria-label="Papan Tic-Tac-Go"
        onKeyDown={onKey}
      >
        <svg viewBox="0 0 300 300" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          {[100, 200].map((p) => (
            <g key={p} stroke="var(--fg)" strokeOpacity="0.8" strokeWidth="4" strokeLinecap="round">
              <line x1={p} y1="22" x2={p} y2="278" />
              <line x1="22" y1={p} x2="278" y2={p} />
            </g>
          ))}
          {Array.from({ length: 9 }, (_, i) => {
            const m = cellAt(s, i);
            if (!m) return null;
            const [cx, cy] = center(i);
            const dim = i === fading;
            const out = result?.kind === "win" && !result.line.includes(i);
            return (
              <g
                key={`${m}${i}`}
                className="ttg-mark"
                style={{ opacity: dim ? 0.28 : out ? 0.35 : 1 }}
              >
                <MarkGlyph m={m} cx={cx} cy={cy} />
                {dim && <circle cx={cx} cy={cy} r="44" fill="none" stroke="var(--dim)" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" />}
              </g>
            );
          })}
          {result?.kind === "win" && (() => {
            const [a, , c] = result.line;
            const [x1, y1] = center(a);
            const [x2, y2] = center(c);
            const dx = (x2 - x1) * 0.18;
            const dy = (y2 - y1) * 0.18;
            return (
              <line
                x1={x1 - dx} y1={y1 - dy} x2={x2 + dx} y2={y2 + dy}
                stroke="var(--fg)" strokeWidth="7" strokeLinecap="round"
                pathLength={1} className="ttg-stroke" style={{ animationDelay: "120ms" }}
              />
            );
          })()}
        </svg>
        <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
          {Array.from({ length: 9 }, (_, i) => {
            const m = cellAt(s, i);
            return (
              <button
                key={i}
                ref={(el) => { cells.current[i] = el; }}
                type="button"
                role="gridcell"
                tabIndex={i === focus ? 0 : -1}
                onFocus={() => setFocus(i)}
                onClick={() => tap(i)}
                aria-label={`Kotak ${i + 1}${m ? `, ${m}${i === fading ? ", akan hilang" : ""}` : ", kosong"}`}
                aria-disabled={!!result || cpuTurn || !!m}
                className={
                  "ttg-cell m-1.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] " +
                  (!m && !result && !cpuTurn ? "cursor-pointer" : "cursor-default")
                }
                data-turn={s.turn}
              />
            );
          })}
        </div>
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
        <span role="status" aria-live="polite" className="text-[var(--fg)]">{status}</span>
        {result ? (
          <button
            type="button"
            onClick={() => restart()}
            className="rounded-full bg-[var(--fg)] px-4 py-1.5 text-sm text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
          >
            Ronde berikutnya
          </button>
        ) : (
          <button
            type="button"
            onClick={() => restart(roundNo)}
            className="text-xs text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]"
          >
            Ulang ronde
          </button>
        )}
      </div>
      {mode === "cpu" && (
        <p className="text-left text-[0.7rem] text-[var(--dim)]">
          Menang lawan komputer: <span className="font-display tabular-nums text-[var(--fg)]">{wins}</span> kali. Giliran pertama bergantian tiap ronde.
        </p>
      )}
    </div>
  );
}

function MarkGlyph({ m, cx, cy }: { m: Mark; cx: number; cy: number }) {
  if (m === "X") {
    const r = 27;
    return (
      <g stroke={COLOR.X} strokeWidth="11" strokeLinecap="round" fill="none">
        <line x1={cx - r} y1={cy - r} x2={cx + r} y2={cy + r} pathLength={1} className="ttg-stroke" />
        <line x1={cx + r} y1={cy - r} x2={cx - r} y2={cy + r} pathLength={1} className="ttg-stroke" style={{ animationDelay: "110ms" }} />
      </g>
    );
  }
  return (
    <circle
      cx={cx} cy={cy} r="29" fill="none" stroke={COLOR.O} strokeWidth="11" strokeLinecap="round"
      pathLength={1} className="ttg-stroke" transform={`rotate(-90 ${cx} ${cy})`}
    />
  );
}

function Score({ label, value, mark, active }: { label: string; value: number; mark?: Mark; active: boolean }) {
  return (
    <div
      className="rounded-xl border px-2 py-1.5 text-center transition-colors"
      style={{ borderColor: active && mark ? COLOR[mark] : "var(--line)" }}
    >
      <div className="flex items-center justify-center gap-1.5 text-[0.65rem] uppercase tracking-wider text-[var(--dim)]">
        {mark && (
          <svg viewBox="0 0 20 20" className="h-3 w-3" aria-hidden>
            {mark === "X" ? (
              <path d="M4 4 16 16M16 4 4 16" stroke={COLOR.X} strokeWidth="3.4" strokeLinecap="round" />
            ) : (
              <circle cx="10" cy="10" r="6.5" fill="none" stroke={COLOR.O} strokeWidth="3.4" />
            )}
          </svg>
        )}
        <span className="truncate">{label}</span>
      </div>
      <div className="font-display text-xl tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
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

const CSS = `
.ttg-stroke { stroke-dasharray: 1; stroke-dashoffset: 1; animation: ttg-draw 260ms cubic-bezier(.3,.7,.4,1) forwards; }
@keyframes ttg-draw { to { stroke-dashoffset: 0; } }
.ttg-mark { transition: opacity 220ms ease; }
.ttg-cell { transition: background-color 120ms ease; }
@media (hover: hover) {
  .ttg-cell[aria-disabled="false"]:hover { background: color-mix(in srgb, var(--fg) 5%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .ttg-stroke { animation: none; stroke-dashoffset: 0; }
}
`;

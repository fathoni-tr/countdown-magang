"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import {
  AI_DELAY,
  apply,
  canWall,
  cpuRand,
  isWallMove,
  newState,
  pawnMoves,
  searchMove,
  SLOTS,
  wallMove,
  wallOf,
  WALLS,
  winner,
  N,
  type BlocadeLevel,
  type Orient,
  type Player,
  type State,
} from "@/lib/blocade";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const LEVEL_KEY = "blocade-level";
const MODE_KEY = "blocade-mode";
const WINS_KEY = "blocade-wins";
const ME: Player = 1;
const CPU: Player = 2;

type Mode = "cpu" | "2p";
const MODES: { id: Mode; label: string }[] = [
  { id: "cpu", label: "Lawan komputer" },
  { id: "2p", label: "2 pemain" },
];
const LEVELS: { id: BlocadeLevel; label: string }[] = [
  { id: "mudah", label: "Mudah" },
  { id: "sedang", label: "Sedang" },
  { id: "sulit", label: "Sulit" },
];

// Papan selalu gelap (bukan ikut tema), jadi warnanya dipaku.
const COLOR: Record<Player, string> = { 1: "#22c55e", 2: "#ef4444" };

// Ukuran dalam satuan viewBox SVG.
const CELL = 10;
const GAP = 2.6;
const STEP = CELL + GAP;
const PAD = 2.6;
const SIZE = N * CELL + (N - 1) * GAP + 2 * PAD;
const pct = (v: number) => `${(v / SIZE) * 100}%`;

const wallRect = (o: Orient, r: number, c: number) =>
  o === "h"
    ? { x: PAD + c * STEP, y: PAD + r * STEP + CELL, width: CELL * 2 + GAP, height: GAP }
    : { x: PAD + c * STEP + CELL, y: PAD + r * STEP, width: GAP, height: CELL * 2 + GAP };

type Slot = { o: Orient; r: number; c: number };
type Game = { state: State; moves: number[] };

const fresh = (first: Player): Game => ({ state: newState(first), moves: [] });
const where = (i: number) => `baris ${Math.floor(i / N) + 1} kolom ${(i % N) + 1}`;

export default function Blocade() {
  const [mode, setMode] = useState<Mode>(() => (store.get(MODE_KEY) === "2p" ? "2p" : "cpu"));
  const [level, setLevel] = useState<BlocadeLevel>(() => {
    const v = store.get(LEVEL_KEY);
    return v === "mudah" || v === "sulit" ? v : "sedang";
  });
  const [roundNo, setRoundNo] = useState(0);
  const [game, setGame] = useState<Game>(() => fresh(ME));
  const [tally, setTally] = useState<[number, number]>([0, 0]);
  const [wins, setWins] = useState(() => Number(store.get(WINS_KEY)) || 0);
  const [walling, setWalling] = useState(false);
  const [slot, setSlot] = useState<Slot>({ o: "h", r: 3, c: 3 });
  // false = belum ada pratinjau (baru masuk mode tembok dengan sentuhan).
  const [shown, setShown] = useState(false);
  // Tiket papan peringkat per ronde; seed-nya menentukan acak langkah komputer (lihat cpuRand).
  const [roundKey, setRoundKey] = useState(0);
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const wallPad = useRef<HTMLButtonElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const { state, moves } = game;
  const first: Player = roundNo % 2 === 0 ? 1 : 2;
  const won = winner(state);
  const turn = state.turn;
  const cpuTurn = mode === "cpu" && turn === CPU && !won;
  const human = !won && !cpuTurn;
  const targets = human && !walling ? pawnMoves(state) : [];
  const wallsLeft = state.left[turn - 1]!;
  const placing = human && walling && wallsLeft > 0;
  const valid = placing && canWall(state, slot.o, slot.r, slot.c);
  const stuck = human && !wallsLeft && pawnMoves(state).length === 0;

  const name = (p: Player) => (mode === "2p" ? (p === 1 ? "Hijau" : "Merah") : p === ME ? "Kamu" : "Komputer");

  const play = (g: Game, m: number) => {
    const next = apply(g.state, m);
    const history = [...g.moves, m];
    setGame({ state: next, moves: history });
    setWalling(false);
    setShown(false);
    const w = winner(next);
    if (!w) return;
    setTally((t) => (w === 1 ? [t[0] + 1, t[1]] : [t[0], t[1] + 1]));
    if (mode === "cpu" && w !== ME) return;
    void fire(false, () => {});
    if (mode !== "cpu") return;
    const n = wins + 1;
    setWins(n);
    store.set(WINS_KEY, String(n));
    if (ticket) void submitRun(ticket, { level, first, moves: history });
  };

  // Tiket hanya untuk lawan komputer (2 pemain tidak masuk papan peringkat).
  useEffect(() => {
    if (mode !== "cpu") return;
    let live = true;
    void getTicket("blocade").then((t) => live && setTicket(t));
    return () => {
      live = false;
    };
  }, [roundKey, mode]);

  // Giliran komputer: pencarian dicicil satu kandidat per tik supaya UI tetap responsif.
  useEffect(() => {
    if (!cpuTurn || !ticket) return;
    let t: ReturnType<typeof setTimeout>;
    const it = searchMove(game.state, level, cpuRand(ticket.seed, game.moves.length));
    const step = () => {
      const until = performance.now() + 12;
      let r = it.next();
      while (!r.done && performance.now() < until) r = it.next();
      if (!r.done) t = setTimeout(step, 0);
      else if (r.value !== null) play(game, r.value);
    };
    t = setTimeout(step, AI_DELAY);
    return () => clearTimeout(t);
    // play hanya membaca game/level/wins/ticket/mode yang sudah jadi dependensi (atau stabil per ronde).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpuTurn, game, level, ticket]);

  const restart = (no: number) => {
    setRoundNo(no);
    setGame(fresh(no % 2 === 0 ? 1 : 2));
    setWalling(false);
    setShown(false);
    setTicket(null);
    setRoundKey((k) => k + 1);
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    store.set(MODE_KEY, m);
    setTally([0, 0]);
    restart(0);
  };

  const switchLevel = (l: BlocadeLevel) => {
    if (l === level) return;
    setLevel(l);
    store.set(LEVEL_KEY, l);
    setTally([0, 0]);
    restart(0);
  };

  // Batalkan: lawan komputer = buang sampai satu langkah pemain ikut terbuang; 2 pemain = satu langkah.
  const moverOf = (i: number): Player => ((i % 2 === 0) === (first === 1) ? 1 : 2);
  const canUndo = human && (mode === "2p" ? moves.length > 0 : moves.some((_, i) => moverOf(i) === ME));
  const undo = () => {
    if (!canUndo) return;
    let keep = moves.length - 1;
    if (mode === "cpu") while (keep > 0 && moverOf(keep) !== ME) keep--;
    setGame(moves.slice(0, keep).reduce((g, m) => ({ state: apply(g.state, m), moves: [...g.moves, m] }), fresh(first)));
    setShown(false);
  };

  const toggleWall = (on: boolean, focus = false) => {
    if (on && (!human || !wallsLeft)) return;
    setWalling(on);
    setShown(on && focus);
    // Fokus dipindah setelah tombol papan tembok dirender.
    if (focus) setTimeout(() => (on ? wallPad.current : boardRef.current)?.focus(), 0);
  };

  const rotate = () => {
    setSlot((s) => ({ ...s, o: s.o === "h" ? "v" : "h" }));
    setShown(true);
  };

  const confirm = () => {
    if (!placing || !shown || !valid) return;
    play(game, wallMove(slot.o, slot.r, slot.c));
    boardRef.current?.focus();
  };

  /** Ketuk papan di mode tembok: titik temu terdekat; arah mengikuti celah yang diketuk. */
  const tapWall = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) return confirm(); // Enter / spasi
    const box = e.currentTarget.getBoundingClientRect();
    const unit = (v: number) => (v * SIZE - PAD - CELL - GAP / 2) / STEP;
    const x = unit((e.clientX - box.left) / box.width);
    const y = unit((e.clientY - box.top) / box.height);
    const clamp = (v: number) => Math.min(SLOTS - 1, Math.max(0, Math.round(v)));
    const r = clamp(y);
    const c = clamp(x);
    const dx = Math.abs(x - c);
    const dy = Math.abs(y - r);
    // Dekat titik tengah: arah tetap.
    const o: Orient = Math.max(dx, dy) < 0.18 ? slot.o : dx > dy ? "h" : "v";
    if (shown && r === slot.r && c === slot.c && o === slot.o) return confirm();
    setSlot({ o, r, c });
    setShown(true);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!human || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const dir = ({ arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1] } as Record<string, number[]>)[k];
    if (k === "t") toggleWall(!walling, true);
    else if (placing && k === "escape") toggleWall(false, true);
    else if (placing && k === "r") rotate();
    else if (placing && dir) {
      const step = (v: number, d: number) => Math.min(SLOTS - 1, Math.max(0, v + d));
      setSlot((s) => (shown ? { ...s, r: step(s.r, dir[0]!), c: step(s.c, dir[1]!) } : s));
      setShown(true);
    } else if (!walling && dir) {
      // Panah = melangkah (atau lompat lurus); lompat menyamping lewat Tab ke petaknya.
      const d = dir[0]! * N + dir[1]!;
      const from = state.pos[turn - 1]!;
      const to = targets.find((t) => t === from + d || t === from + 2 * d);
      if (to === undefined || (dir[1] && Math.floor(to / N) !== Math.floor(from / N))) return;
      play(game, to);
      boardRef.current?.focus();
    } else return;
    e.preventDefault();
  };

  const status = won
    ? mode === "2p"
      ? `${name(won)} menang!`
      : won === ME
        ? "Kamu menang!"
        : "Komputer menang."
    : cpuTurn
      ? "Komputer berpikir…"
      : stuck
        ? "Tidak ada langkah yang bisa diambil. Batalkan atau ulang."
        : placing
          ? !shown
            ? "Ketuk celah di antara petak."
            : valid
              ? "Ketuk lagi atau tekan Pasang."
              : "Tembok tidak boleh di situ."
          : mode === "2p"
            ? `Giliran ${name(turn)}`
            : "Giliranmu";

  const lastMove = moves.at(-1);
  const lastWall = lastMove !== undefined && isWallMove(lastMove) ? wallOf(lastMove) : null;

  const walls: (Slot & { p: Player })[] = [];
  (["h", "v"] as const).forEach((o) =>
    state[o].forEach((p, i) => p && walls.push({ o, r: Math.floor(i / SLOTS), c: i % SLOTS, p: p as Player })),
  );

  const chip =
    "rounded-full px-3 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent)] ";
  const action =
    "min-h-10 rounded-full border border-[var(--line)] px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40 ";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-3">
      <style>{CSS}</style>
      <div className="text-left">
        <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Blocade</div>
        <div className="text-left text-xs text-[var(--dim)]">
          Capai baris seberang lebih dulu. Tiap giliran: melangkah satu petak atau pasang tembok.
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Choice label="Mode" options={MODES} value={mode} onPick={switchMode} chip={chip} />
        {mode === "cpu" && <Choice label="Tingkat" options={LEVELS} value={level} onPick={switchLevel} chip={chip} />}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {([1, 2] as const).map((p) => (
          <div
            key={p}
            className="rounded-xl border-2 px-2.5 py-1.5 transition-colors"
            style={{ borderColor: !won && turn === p ? COLOR[p] : "var(--line)" }}
            aria-current={!won && turn === p ? "true" : undefined}
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--fg)]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-3 rounded-full" style={{ background: COLOR[p] }} />
                {name(p)}
              </span>
              <span className="font-display tabular-nums" title="Ronde dimenangkan">
                {tally[p - 1]}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-[3px]" aria-label={`Sisa tembok ${state.left[p - 1]}`} role="img">
              {Array.from({ length: WALLS }, (_, i) => (
                <span
                  key={i}
                  className="h-3 w-1 rounded-sm"
                  style={{ background: i < state.left[p - 1]! ? COLOR[p] : "var(--line)" }}
                />
              ))}
              <span className="ml-auto text-[0.65rem] tabular-nums text-[var(--dim)]">{state.left[p - 1]} tembok</span>
            </div>
          </div>
        ))}
      </div>

      <div
        ref={boardRef}
        tabIndex={0}
        role="group"
        aria-label="Papan Blocade. Panah untuk melangkah, T untuk mode tembok."
        onKeyDown={onKey}
        className="relative aspect-square w-full touch-manipulation select-none overflow-hidden rounded-2xl bg-[#0f1216] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" aria-hidden>
          {Array.from({ length: N * N }, (_, i) => {
            const r = Math.floor(i / N);
            return (
              <rect
                key={i}
                x={PAD + (i % N) * STEP}
                y={PAD + r * STEP}
                width={CELL}
                height={CELL}
                rx="1.8"
                fill={r === 0 ? "#1d4d31" : r === N - 1 ? "#4d1f23" : "#262c35"}
              />
            );
          })}
          {walls.map((w) => (
            <rect
              key={`${w.o}${w.r}-${w.c}`}
              {...wallRect(w.o, w.r, w.c)}
              rx="1.2"
              fill={COLOR[w.p]}
              className={lastWall && lastWall.o === w.o && lastWall.r === w.r && lastWall.c === w.c ? "bc-new" : ""}
            />
          ))}
          {placing && shown && (
            <rect
              {...wallRect(slot.o, slot.r, slot.c)}
              rx="1.2"
              fill={valid ? COLOR[turn] : "#9ca3af"}
              fillOpacity="0.6"
              stroke="#fff"
              strokeWidth="0.6"
              strokeDasharray={valid ? undefined : "1.6 1.2"}
            />
          )}
          {([1, 2] as const).map((p) => {
            const i = state.pos[p - 1]!;
            return (
              <g
                key={p}
                className="bc-pawn"
                style={{ transform: `translate(${PAD + (i % N) * STEP + CELL / 2}px, ${PAD + Math.floor(i / N) * STEP + CELL / 2}px)` }}
              >
                <circle r="3.8" fill={COLOR[p]} stroke="#fff" strokeOpacity={!won && turn === p ? 0.95 : 0.25} strokeWidth="0.7" />
                <circle cx="-1.2" cy="-1.3" r="1" fill="#fff" fillOpacity="0.4" />
              </g>
            );
          })}
        </svg>

        {targets.map((t) => (
          <button
            key={t}
            type="button"
            aria-label={`Pindah ke ${where(t)}`}
            onClick={() => {
              play(game, t);
              boardRef.current?.focus();
            }}
            className="absolute flex items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-white"
            style={{
              left: pct(PAD + (t % N) * STEP),
              top: pct(PAD + Math.floor(t / N) * STEP),
              width: pct(CELL),
              height: pct(CELL),
            }}
          >
            <span className="size-[34%] rounded-full opacity-60" style={{ background: COLOR[turn] }} />
          </button>
        ))}

        {placing && (
          <button
            ref={wallPad}
            type="button"
            onClick={tapWall}
            aria-label={`Tembok ${slot.o === "h" ? "mendatar" : "tegak"} di baris ${slot.r + 1}, kolom ${slot.c + 1}${valid ? "" : ", tidak boleh"}. Panah untuk menggeser, R memutar, Enter memasang, Esc batal.`}
            className="absolute inset-0 cursor-crosshair rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2" onKeyDown={(e) => e.key === "Escape" && toggleWall(false, true)}>
        <button
          type="button"
          aria-pressed={walling}
          disabled={!human || !wallsLeft}
          onClick={(e) => toggleWall(!walling, e.detail === 0)}
          className={action + (walling ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--fg)]")}
        >
          {walling ? "Batal tembok" : "Pasang tembok"}
        </button>
        {placing && (
          <>
            <button type="button" onClick={rotate} className={action + "text-[var(--fg)]"}>
              ⟳ Putar
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={!shown || !valid}
              className={action + "bg-[var(--fg)] text-[var(--bg)]"}
            >
              Pasang
            </button>
          </>
        )}
        <button type="button" onClick={undo} disabled={!canUndo} className={action + "ml-auto text-[var(--dim)]"}>
          ↶ Batalkan
        </button>
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
        <span role="status" aria-live="polite" className="text-[var(--fg)]">
          {status}
        </span>
        {won ? (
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
        Keyboard: panah melangkah, T mode tembok, R putar, Enter pasang. Giliran pertama bergantian.
        {mode === "cpu" && (
          <>
            {" "}
            Menang: <span className="font-display tabular-nums text-[var(--fg)]">{wins}</span>.
          </>
        )}
      </p>
    </div>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onPick,
  chip,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onPick: (v: T) => void;
  chip: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full border border-[var(--line)] p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onPick(o.id)}
          className={chip + (value === o.id ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const CSS = `
.bc-pawn { transition: transform 220ms ease-out; }
.bc-new { animation: bc-in 260ms ease-out both; }
@keyframes bc-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .bc-pawn { transition: none; }
  .bc-new { animation: none; }
}
`;

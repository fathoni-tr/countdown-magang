"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { COLS, ROWS, dailyPuzzle, isAdjacent, randomPuzzle, type Puzzle } from "@/lib/strands";
import { ymd } from "@/lib/time";
import { WORDS } from "@/lib/words";

const WINS_KEY = "strands-wins";
/** Tanggal (YYYY-MM-DD) terakhir papan harian diselesaikan; cegah menang ganda. */
const DAILY_KEY = "strands-daily-done";
const SPAN_COLOR = "#f0b429";
const HINT_EVERY = 3;

type Mode = "daily" | "free";
const MODES: { id: Mode; label: string }[] = [
  { id: "daily", label: "Harian" },
  { id: "free", label: "Bebas" },
];

// Set kamus per panjang (4-6), dibuat sekali.
let dict: Record<number, Set<string>> | null = null;
const inDict = (w: string): boolean => {
  if (w.length < 4 || w.length > 6) return false;
  dict ??= { 4: new Set(WORDS[4]), 5: new Set(WORDS[5]), 6: new Set(WORDS[6]) };
  return dict[w.length].has(w);
};

export default function Strands() {
  // null sampai efek pertama / tiket datang (papan Bebas dibuat dari seed tiket).
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [mode, setMode] = useState<Mode>("free");
  const [found, setFound] = useState<string[]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintCells, setHintCells] = useState<number[]>([]);
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);

  const pathRef = useRef<number[]>([]);
  const drag = useRef({ active: false, moved: false, tapLast: false });
  const boardRef = useRef<HTMLDivElement>(null);
  // Papan peringkat: tiket ronde, jalur tiap kata tema yang ketemu, dan tanggal papan Harian.
  const ticket = useRef<Promise<RunTicket> | null>(null);
  const run = useRef<{ paths: number[][]; day?: string }>({ paths: [] });
  const gen = useRef(0);

  const setP = useCallback((p: number[]) => {
    pathRef.current = p;
    setPath(p);
  }, []);

  const start = useCallback(
    async (m: Mode) => {
      const my = ++gen.current;
      const today = ymd(new Date());
      const solved = m === "daily" && store.get(DAILY_KEY) === today;
      const t = solved ? null : getTicket("strands");
      ticket.current = t;
      run.current = { paths: [], ...(m === "daily" ? { day: today } : {}) };
      let p: Puzzle;
      if (m === "daily") p = dailyPuzzle(today);
      else {
        setPuzzle(null);
        const seed = (await t!).seed;
        // Mode/game baru dipilih lagi sebelum tiket datang: buang yang lama.
        if (my !== gen.current) return;
        p = randomPuzzle(rng(seed));
      }
      setMode(m);
      setWins(Number(store.get(WINS_KEY)) || 0);
      setPuzzle(p);
      setFound(solved ? p.words.map((w) => w.word) : []);
      setExtra([]);
      setHintsUsed(0);
      setHintCells([]);
      setMsg(solved ? "Papan harian sudah selesai. Coba mode Bebas!" : "");
      setP([]);
    },
    [setP],
  );

  useEffect(() => {
    // Papan dibuat di klien (tiket + localStorage), bukan saat render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start("free");
  }, [start]);

  const total = puzzle?.words.length ?? 0;
  const done = total > 0 && found.length === total;
  const hintsReady = Math.floor(extra.length / HINT_EVERY) - hintsUsed;

  const submit = useCallback(() => {
    const p = pathRef.current;
    setP([]);
    if (!puzzle || p.length === 0) return;
    const word = p.map((i) => puzzle.grid[i]).join("");
    if (word.length < 4) return setMsg("Minimal 4 huruf");
    const hit = puzzle.words.find((w) => w.word === word);
    if (hit) {
      if (found.includes(word)) return setMsg("Sudah ditemukan");
      const next = [...found, word];
      setFound(next);
      run.current.paths.push(p);
      setHintCells((h) => (h.some((c) => hit.cells.includes(c)) ? [] : h));
      if (next.length === puzzle.words.length) {
        const w = wins + 1;
        setWins(w);
        store.set(WINS_KEY, String(w));
        if (mode === "daily") store.set(DAILY_KEY, run.current.day ?? ymd(new Date()));
        const t = ticket.current;
        const data = { ...run.current, hints: hintsUsed };
        ticket.current = null;
        if (t) void t.then((tk) => submitRun(tk, data));
        setMsg("Semua kata ketemu!");
        void fire(false, () => {});
      } else setMsg(hit.spangram ? "Spangram! Membentang dari sisi ke sisi" : "Kata tema!");
      return;
    }
    if (extra.includes(word)) return setMsg("Sudah dihitung");
    if (inDict(word)) {
      const next = [...extra, word];
      setExtra(next);
      setMsg(next.length % HINT_EVERY === 0 ? "Petunjuk didapat!" : "Kata valid, tapi bukan tema");
      return;
    }
    setMsg("Bukan kata tema");
  }, [extra, found, hintsUsed, mode, puzzle, setP, wins]);

  // Sel di bawah titik, hanya bila dekat pusat sel (hindari salah tangkap di sudut).
  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cell]");
    if (!el || !boardRef.current?.contains(el)) return null;
    const r = el.getBoundingClientRect();
    const dx = Math.abs(x - (r.left + r.width / 2));
    const dy = Math.abs(y - (r.top + r.height / 2));
    if (dx > r.width * 0.36 || dy > r.height * 0.36) return null;
    return Number(el.dataset.cell);
  };

  const onDown = (e: React.PointerEvent) => {
    if (!puzzle || done) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { active: true, moved: false, tapLast: false };
    const p = pathRef.current;
    setMsg("");
    if (!p.length) return setP([c]);
    const last = p[p.length - 1];
    if (c === last) drag.current.tapLast = true;
    else if (p.includes(c)) setP(p.slice(0, p.indexOf(c) + 1));
    else if (isAdjacent(last, c)) setP([...p, c]);
    else setP([c]);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag.current.active) return;
    const c = cellAt(e.clientX, e.clientY);
    const p = pathRef.current;
    if (c === null || !p.length) return;
    const last = p[p.length - 1];
    if (c === last) return;
    if (p.length > 1 && c === p[p.length - 2]) {
      drag.current.moved = true;
      return setP(p.slice(0, -1));
    }
    if (!p.includes(c) && isAdjacent(last, c)) {
      drag.current.moved = true;
      setP([...p, c]);
    }
  };

  const onUp = () => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    // Seret lalu lepas = kirim; ketuk huruf terakhir lagi = kirim.
    if ((d.moved && pathRef.current.length > 1) || d.tapLast) submit();
  };

  const hint = () => {
    if (!puzzle || hintsReady <= 0) return;
    const left = puzzle.words.filter((w) => !found.includes(w.word));
    if (!left.length) return;
    const w = left[Math.floor(Math.random() * left.length)];
    setHintsUsed((n) => n + 1);
    setHintCells(w.cells);
    setMsg("Petunjuk: huruf kata tema disorot");
  };

  // Peta sel -> kata yang sudah ketemu (nilai = spangram?).
  const foundCells = useMemo(() => {
    const m = new Map<number, boolean>();
    puzzle?.words.forEach((w) => {
      if (found.includes(w.word)) w.cells.forEach((c) => m.set(c, w.spangram));
    });
    return m;
  }, [found, puzzle]);

  const center = (i: number) => `${(i % COLS) + 0.5},${Math.floor(i / COLS) + 0.5}`;
  const cur = puzzle ? path.map((i) => puzzle.grid[i]).join("") : "";
  // Isi tombol Petunjuk: penuh bila ada petunjuk siap, selain itu sebagian sesuai kata lain.
  const meter = hintsReady > 0 ? 1 : (extra.length % HINT_EVERY) / HINT_EVERY;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Strands</div>
        <div className="text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)] text-center">
        <div
          className="py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--fg)]"
          style={{ background: "color-mix(in oklab, var(--accent) 35%, var(--card))" }}
        >
          {mode === "daily" ? "Tema hari ini" : "Tema"}
        </div>
        <div className="px-3 py-2.5 text-base font-bold uppercase tracking-wide text-[var(--fg)]">{puzzle?.theme ?? "…"}</div>
      </div>

      <p className="text-xs text-[var(--dim)]">
        <b className="text-[var(--fg)]">{found.length}</b> dari <b className="text-[var(--fg)]">{total}</b> kata tema ditemukan.
      </p>

      <div className="flex h-9 w-full items-center justify-center gap-2 text-center">
        {cur ? (
          <>
            <span className="font-display text-2xl uppercase tracking-widest text-[var(--fg)]">{cur}</span>
            <button
              type="button"
              onClick={() => setP([])}
              aria-label="Hapus pilihan"
              className="rounded-full border border-[var(--line)] px-2.5 py-0.5 text-xs text-[var(--dim)] hover:text-[var(--fg)]"
            >
              Hapus
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={path.length < 2}
              className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-xs font-medium text-[var(--bg)] disabled:opacity-40"
            >
              Kirim
            </button>
          </>
        ) : (
          <span className="text-sm text-[var(--dim)]">{msg || "Seret atau ketuk huruf bersebelahan"}</span>
        )}
      </div>

      <div
        ref={boardRef}
        className="relative aspect-[6/8] w-[min(100%,360px)] select-none touch-none"
        style={{ touchAction: "none" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {puzzle && (
          <>
            {/* Garis penghubung di bawah huruf: kata yang ketemu dan pilihan aktif. */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="none">
              {puzzle.words
                .filter((w) => found.includes(w.word))
                .map((w) => (
                  <polyline
                    key={w.word}
                    points={w.cells.map(center).join(" ")}
                    fill="none"
                    stroke={w.spangram ? SPAN_COLOR : "var(--accent)"}
                    strokeWidth={0.22}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              {path.length > 1 && (
                <polyline
                  points={path.map(center).join(" ")}
                  fill="none"
                  stroke="var(--fg)"
                  strokeOpacity={0.35}
                  strokeWidth={0.22}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>
            <div className="relative grid h-full w-full" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gridTemplateRows: `repeat(${ROWS}, 1fr)` }}>
              {puzzle.grid.map((ch, i) => {
                const isSpan = foundCells.get(i);
                const isFound = isSpan !== undefined;
                const sel = path.includes(i);
                const hinted = hintCells.includes(i) && !isFound;
                let style: React.CSSProperties = { color: "var(--fg)" };
                if (isFound) style = { background: isSpan ? SPAN_COLOR : "var(--accent)", color: isSpan ? "#11161c" : "var(--bg)" };
                if (sel) style = { background: "color-mix(in oklab, var(--fg) 35%, var(--bg))", color: "var(--fg)" };
                return (
                  <div key={i} data-cell={i} className="flex items-center justify-center">
                    <span
                      className="pointer-events-none flex aspect-square w-[72%] items-center justify-center rounded-full text-2xl font-medium uppercase transition-colors sm:text-[1.7rem]"
                      style={{
                        ...style,
                        boxShadow: hinted ? "inset 0 0 0 2px var(--accent)" : undefined,
                      }}
                    >
                      {ch}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="flex w-full justify-center gap-3 pt-1 text-sm">
        <button
          type="button"
          onClick={hint}
          disabled={hintsReady <= 0 || done}
          title={`Temukan ${HINT_EVERY} kata lain (bukan tema) untuk 1 petunjuk`}
          className="relative w-36 overflow-hidden rounded-full border border-[var(--line)] py-2.5 font-semibold text-[var(--fg)] disabled:text-[var(--dim)]"
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 transition-[width]"
            style={{ width: `${meter * 100}%`, background: "color-mix(in oklab, var(--accent) 30%, transparent)" }}
          />
          <span className="relative">Petunjuk{hintsReady > 1 ? ` ×${hintsReady}` : ""}</span>
        </button>
        <button
          type="button"
          onClick={() => start("free")}
          className="w-36 rounded-full bg-[var(--fg)] py-2.5 font-semibold text-[var(--bg)]"
        >
          {done ? "Main lagi" : "Game baru"}
        </button>
      </div>
      <p className="-mt-1 text-[11px] text-[var(--dim)]">{extra.length} kata lain · tiap {HINT_EVERY} kata = 1 petunjuk</p>

      <div className="flex gap-2 text-sm" role="tablist" aria-label="Mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => start(m.id)}
            className={`w-28 rounded-full border py-2 font-semibold ${
              mode === m.id ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]" : "border-[var(--line)] text-[var(--fg)]"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

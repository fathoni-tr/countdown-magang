"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { HINT_PENALTY, LEVELS, SIZE, lineCells, makeBoard, matchWord, type Board, type Difficulty } from "@/lib/wordsearch";

const LEVEL_KEY = "wordsearch-level";
const wonKey = (d: Difficulty) => `wordsearch-won-${d}`;
const ORDER: Difficulty[] = ["mudah", "normal", "sulit"];
// Warna sorotan kata yang ketemu (semi-transparan, terbaca di tema terang & gelap).
const COLORS = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#a78bfa", "#f472b6", "#2dd4bf", "#fb923c", "#a3e635", "#818cf8"];

type Found = { word: string; cells: number[]; color: string };

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const rc = (i: number) => [Math.floor(i / SIZE), i % SIZE] as const;

/** Garis lurus dari a ke arah b, dibulatkan ke 8 arah terdekat dan dipotong di tepi grid. */
function snapLine(a: number, b: number): number[] {
  const exact = lineCells(a, b);
  if (exact) return exact;
  const [ar, ac] = rc(a);
  const [br, bc] = rc(b);
  const step = Math.round(Math.atan2(br - ar, bc - ac) / (Math.PI / 4));
  const dr = Math.round(Math.sin((step * Math.PI) / 4));
  const dc = Math.round(Math.cos((step * Math.PI) / 4));
  let n = Math.max(Math.abs(br - ar), Math.abs(bc - ac));
  while (n > 0) {
    const r = ar + dr * n, c = ac + dc * n;
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) break;
    n--;
  }
  return Array.from({ length: n + 1 }, (_, k) => (ar + dr * k) * SIZE + ac + dc * k);
}

export default function WordSearch() {
  const [level, setLevel] = useState<Difficulty>("normal");
  const [board, setBoard] = useState<Board | null>(null);
  const [found, setFound] = useState<Found[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [cursor, setCursor] = useState(0);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [hint, setHint] = useState<number | null>(null);
  const [penalty, setPenalty] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [wins, setWins] = useState(0);
  const [msg, setMsg] = useState("");
  // Kursor keyboard hanya tampil setelah keyboard dipakai.
  const [kbd, setKbd] = useState(false);

  const startedAt = useRef(0);
  const dragFrom = useRef<number | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // Papan dibuat dari seed tiket papan peringkat; jam mulai baru berjalan setelah tiket datang
  // karena server mengukur waktu sejak tiket dibuat.
  const ticket = useRef<RunTicket | null>(null);
  const gen = useRef(0);

  const total = board?.words.length ?? 0;
  const done = total > 0 && found.length === total;

  const start = useCallback(async (d: Difficulty) => {
    const my = ++gen.current;
    store.set(LEVEL_KEY, d);
    setLevel(d);
    setWins(ORDER.reduce((s, l) => s + (Number(store.get(wonKey(l))) || 0), 0));
    setBoard(null);
    setFound([]);
    setSel([]);
    setAnchor(null);
    setHint(null);
    setPenalty(0);
    setElapsed(0);
    setMsg("");
    const t = await getTicket("wordsearch");
    // Game/tingkat baru dipilih lagi sebelum tiket datang: buang yang lama.
    if (my !== gen.current) return;
    ticket.current = t;
    setBoard(makeBoard(d, rng(t.seed)));
    startedAt.current = Date.now();
  }, []);

  useEffect(() => {
    const saved = store.get(LEVEL_KEY) as Difficulty | null;
    // Papan dibuat di klien (tiket + localStorage), bukan saat render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start(saved && ORDER.includes(saved) ? saved : "normal");
  }, [start]);

  // Timer berjalan sampai semua kata ketemu.
  useEffect(() => {
    if (!board || done) return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [board, done]);

  const shown = elapsed + penalty;

  const tryCells = (cells: number[]) => {
    if (!board || done || cells.length < 2) return;
    const word = matchWord(board, cells, found.map((f) => f.word));
    if (!word) return setMsg(cells.length >= 3 ? "Bukan kata dalam daftar" : "");
    const next = [...found, { word, cells, color: COLORS[found.length % COLORS.length] }];
    setFound(next);
    setHint((h) => (h !== null && cells.includes(h) ? null : h));
    if (next.length < board.words.length) return setMsg(`${word.toUpperCase()} ketemu!`);
    const secs = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
    setElapsed(secs);
    const w = (Number(store.get(wonKey(level))) || 0) + 1;
    store.set(wonKey(level), String(w));
    const sum = ORDER.reduce((s, l) => s + (Number(store.get(wonKey(l))) || 0), 0);
    setWins(sum);
    // Server menghitung ulang semuanya; best (Sulit) = detik menurut jam server + penalti petunjuk.
    if (ticket.current) {
      const finds = next.map((f) => [f.cells[0], f.cells[f.cells.length - 1]]);
      void submitRun(ticket.current, { level, finds, hints: penalty / HINT_PENALTY, secs });
      ticket.current = null;
    }
    setMsg(`Selesai dalam ${fmt(secs + penalty)}!`);
    void fire(false, () => {});
  };

  const cellAt = (x: number, y: number): number | null => {
    const r = gridRef.current?.getBoundingClientRect();
    if (!r) return null;
    const c = Math.floor(((x - r.left) / r.width) * SIZE);
    const row = Math.floor(((y - r.top) / r.height) * SIZE);
    if (c < 0 || c >= SIZE || row < 0 || row >= SIZE) return null;
    return row * SIZE + c;
  };

  const onDown = (e: React.PointerEvent) => {
    if (!board || done) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragFrom.current = c;
    setKbd(false);
    setAnchor(null);
    setCursor(c);
    setMsg("");
    setSel([c]);
  };

  const onMove = (e: React.PointerEvent) => {
    const a = dragFrom.current;
    if (a === null) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c !== null) setSel(snapLine(a, c));
  };

  const onUp = () => {
    if (dragFrom.current === null) return;
    dragFrom.current = null;
    tryCells(sel);
    setSel([]);
  };

  // Keyboard: panah gerakkan kursor, Enter/Spasi = tandai awal lalu akhir, Esc = batal.
  const onKey = (e: React.KeyboardEvent) => {
    if (!board || done) return;
    setKbd(true);
    const d: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (e.key in d) {
      e.preventDefault();
      const [r, c] = rc(cursor);
      const nr = Math.min(SIZE - 1, Math.max(0, r + d[e.key][0]));
      const nc = Math.min(SIZE - 1, Math.max(0, c + d[e.key][1]));
      const n = nr * SIZE + nc;
      setCursor(n);
      if (anchor !== null) setSel(snapLine(anchor, n));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (anchor === null) {
        setAnchor(cursor);
        setSel([cursor]);
        setMsg("");
      } else {
        tryCells(snapLine(anchor, cursor));
        setAnchor(null);
        setSel([]);
      }
    } else if (e.key === "Escape") {
      setAnchor(null);
      setSel([]);
    }
  };

  const giveHint = () => {
    if (!board || done) return;
    const left = board.words.filter((w) => !found.some((f) => f.word === w.word));
    if (!left.length) return;
    const w = left[Math.floor(Math.random() * left.length)];
    setHint(w.cells[0]);
    setPenalty((p) => p + HINT_PENALTY);
    setMsg(`Petunjuk: huruf pertama ${w.word.toUpperCase()} (+${HINT_PENALTY} dtk)`);
  };

  const cycleLevel = () => start(ORDER[(ORDER.indexOf(level) + 1) % ORDER.length]);

  const center = (i: number) => {
    const [r, c] = rc(i);
    return { x: c + 0.5, y: r + 0.5 };
  };
  const capsule = (cells: number[], color: string, key: string, opacity: number) => {
    const a = center(cells[0]);
    const b = center(cells[cells.length - 1]);
    return (
      <line key={key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeOpacity={opacity} strokeWidth={0.78} strokeLinecap="round" />
    );
  };
  const foundCell = new Set(found.flatMap((f) => f.cells));

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Word Search</div>
          <div className="text-xs text-[var(--dim)]">Tema: {board?.theme ?? "…"}</div>
        </div>
        <div className="text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
        </div>
      </div>

      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--bg)]">
        <button type="button" onClick={() => start(level)} className="justify-self-start rounded-md px-2 py-1 hover:bg-[color-mix(in_oklab,var(--bg)_18%,transparent)]">
          {done ? "Main lagi" : "Game baru"}
        </button>
        <span className="font-display tabular-nums" aria-label="Waktu">
          {fmt(shown)}
        </span>
        <div className="flex items-center gap-1 justify-self-end">
          <button
            type="button"
            onClick={cycleLevel}
            title="Ganti tingkat kesulitan (mulai game baru)"
            className="rounded-md px-2 py-1 hover:bg-[color-mix(in_oklab,var(--bg)_18%,transparent)]"
          >
            {LEVELS[level].label}
          </button>
          <button
            type="button"
            onClick={giveHint}
            disabled={done}
            aria-label={`Petunjuk (+${HINT_PENALTY} detik)`}
            title={`Petunjuk (+${HINT_PENALTY} detik)`}
            className="rounded-md p-1 hover:bg-[color-mix(in_oklab,var(--bg)_18%,transparent)] disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z" />
              <path d="M12 0v1M3.5 3.5l.7.7M20.5 3.5l-.7.7M1 11h1M22 11h1" />
            </svg>
          </button>
        </div>
      </div>

      <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-sm sm:p-4">
        <div
          ref={gridRef}
          tabIndex={0}
          role="grid"
          aria-label="Grid huruf. Panah untuk bergerak, Enter untuk menandai awal dan akhir kata."
          className="relative aspect-square w-full select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          style={{ touchAction: "none" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
        >
          {board && (
            <>
              <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${SIZE} ${SIZE}`}>
                {found.map((f) => capsule(f.cells, f.color, f.word, 0.45))}
                {sel.length > 0 && capsule(sel, "var(--accent)", "sel", 0.4)}
              </svg>
              <div className="relative grid h-full w-full" style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)`, gridTemplateRows: `repeat(${SIZE}, 1fr)` }}>
                {board.grid.map((ch, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-center text-xl font-extrabold uppercase sm:text-[1.65rem]"
                    style={{ color: foundCell.has(i) || sel.includes(i) ? "var(--fg)" : "color-mix(in oklab, var(--fg) 82%, var(--card))" }}
                  >
                    <span
                      className="flex aspect-square w-[82%] items-center justify-center rounded-full"
                      style={{
                        boxShadow:
                          hint === i
                            ? "inset 0 0 0 2px var(--accent)"
                            : kbd && anchor !== null && cursor === i
                              ? "inset 0 0 0 2px var(--fg)"
                              : undefined,
                        outline: kbd && anchor === null && cursor === i ? "1px dashed var(--dim)" : undefined,
                      }}
                    >
                      {ch}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <p className="h-5 text-sm text-[var(--dim)]" aria-live="polite">
        {msg || `${found.length} dari ${total} kata ditemukan`}
      </p>

      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 px-2">
        {board?.words.map((w) => {
          const f = found.find((x) => x.word === w.word);
          return (
            <li
              key={w.word}
              className={`text-sm font-bold uppercase tracking-wide sm:text-base ${f ? "text-[var(--dim)] line-through decoration-2" : "text-[var(--fg)]"}`}
              style={f ? { textDecorationColor: f.color } : undefined}
            >
              {w.word}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

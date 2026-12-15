"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import { COLS, ROWS, isAdjacent, randomPuzzle, type Puzzle } from "@/lib/strands";
import { WORDS } from "@/lib/words";

const WINS_KEY = "strands-wins";
const SPAN_COLOR = "#f0b429";
const HINT_EVERY = 3;

// Set kamus per panjang (4-6), dibuat sekali.
let dict: Record<number, Set<string>> | null = null;
const inDict = (w: string): boolean => {
  if (w.length < 4 || w.length > 6) return false;
  dict ??= { 4: new Set(WORDS[4]), 5: new Set(WORDS[5]), 6: new Set(WORDS[6]) };
  return dict[w.length].has(w);
};

export default function Strands() {
  // null sampai efek pertama: membuat papan memakai Math.random.
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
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

  const setP = useCallback((p: number[]) => {
    pathRef.current = p;
    setPath(p);
  }, []);

  const start = useCallback(() => {
    setPuzzle(randomPuzzle());
    setFound([]);
    setExtra([]);
    setHintsUsed(0);
    setHintCells([]);
    setMsg("");
    setP([]);
  }, [setP]);

  useEffect(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    start();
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
      setHintCells((h) => (h.some((c) => hit.cells.includes(c)) ? [] : h));
      if (next.length === puzzle.words.length) {
        const w = wins + 1;
        setWins(w);
        store.set(WINS_KEY, String(w));
        reportScore("strands", w, hintsUsed);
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
  }, [extra, found, hintsUsed, puzzle, setP, wins]);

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

  // Peta sel -> kata yang sudah ketemu.
  const foundCells = useMemo(() => {
    const m = new Map<number, boolean>();
    puzzle?.words.forEach((w) => {
      if (found.includes(w.word)) w.cells.forEach((c) => m.set(c, w.spangram));
    });
    return m;
  }, [found, puzzle]);

  const center = (i: number) => `${(i % COLS) + 0.5},${Math.floor(i / COLS) + 0.5}`;
  const cur = puzzle ? path.map((i) => puzzle.grid[i]).join("") : "";
  const meter = extra.length % HINT_EVERY;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Strands</div>
          <div className="text-xs text-[var(--dim)]">Temukan kata tema, isi seluruh papan</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Ketemu" value={`${found.length}/${total}`} />
          <Stat label="Menang" value={String(wins)} />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-center">
        <div className="text-[10px] uppercase tracking-widest text-[var(--dim)]">Tema</div>
        <div className="font-display text-lg text-[var(--fg)]">{puzzle?.theme ?? "…"}</div>
      </div>

      <div className="flex h-8 items-center justify-center text-center">
        {cur ? (
          <span className="font-display text-2xl uppercase tracking-widest text-[var(--fg)]">{cur}</span>
        ) : (
          <span className="text-sm text-[var(--dim)]">{msg || "Seret atau ketuk huruf bersebelahan"}</span>
        )}
      </div>
      {cur && <p className="-mt-2 text-center text-xs text-[var(--dim)]">{msg}</p>}

      <div
        ref={boardRef}
        className="relative aspect-[6/8] w-full select-none touch-none"
        style={{ touchAction: "none" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {puzzle && (
          <>
            <div className="grid h-full w-full" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gridTemplateRows: `repeat(${ROWS}, 1fr)` }}>
              {puzzle.grid.map((ch, i) => {
                const isSpan = foundCells.get(i);
                const isFound = isSpan !== undefined;
                const sel = path.includes(i);
                const hinted = hintCells.includes(i) && !isFound;
                let style: React.CSSProperties = { background: "transparent", color: "var(--fg)" };
                if (isFound) style = { background: isSpan ? SPAN_COLOR : "var(--accent)", color: "var(--bg)" };
                if (sel) style = { background: "var(--fg)", color: "var(--bg)" };
                return (
                  <div key={i} data-cell={i} className="flex items-center justify-center p-[3px]">
                    <span
                      className="pointer-events-none flex h-full w-full items-center justify-center rounded-full font-display text-xl uppercase transition-colors sm:text-2xl"
                      style={{
                        ...style,
                        boxShadow: hinted ? "0 0 0 2px var(--accent)" : undefined,
                        border: hinted ? "none" : undefined,
                      }}
                    >
                      {ch}
                    </span>
                  </div>
                );
              })}
            </div>
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="none">
              {puzzle.words
                .filter((w) => found.includes(w.word))
                .map((w) => (
                  <polyline
                    key={w.word}
                    points={w.cells.map(center).join(" ")}
                    fill="none"
                    stroke={w.spangram ? SPAN_COLOR : "var(--accent)"}
                    strokeWidth={0.12}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.7}
                  />
                ))}
              {path.length > 1 && (
                <polyline
                  points={path.map(center).join(" ")}
                  fill="none"
                  stroke="var(--fg)"
                  strokeWidth={0.12}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.6}
                />
              )}
            </svg>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <div className="flex items-center gap-1.5" title="Temukan 3 kata lain untuk 1 petunjuk">
          <span>Petunjuk</span>
          {Array.from({ length: HINT_EVERY }, (_, i) => (
            <span
              key={i}
              className="h-2.5 w-2.5 rounded-full border border-[var(--line)]"
              style={{ background: i < meter || hintsReady > 0 ? "var(--accent)" : "transparent" }}
            />
          ))}
          {hintsReady > 0 && <span className="text-[var(--fg)]">×{hintsReady}</span>}
        </div>
        <span>{extra.length} kata lain</span>
      </div>

      <div className="flex justify-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => setP([])}
          disabled={!path.length}
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)] disabled:opacity-40"
        >
          Hapus
        </button>
        <button
          type="button"
          onClick={hint}
          disabled={hintsReady <= 0 || done}
          className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)] disabled:opacity-40"
        >
          Petunjuk
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={path.length < 2}
          className="rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-[var(--bg)] disabled:opacity-40"
        >
          Kirim
        </button>
        <button type="button" onClick={start} className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)]">
          {done ? "Main lagi" : "Baru"}
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1 text-center">
      <div className="text-[10px] uppercase tracking-widest text-[var(--dim)]">{label}</div>
      <div className="font-display text-base text-[var(--fg)]">{value}</div>
    </div>
  );
}

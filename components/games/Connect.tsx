"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { COLORS, MAX_MISTAKES, PUZZLES, allWords, judge, pickPuzzle, shuffle, type Color, type Puzzle } from "@/lib/connect";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const USED_KEY = "connect-used";
const WINS_KEY = "connect-wins";

const BAR: Record<Color, string> = {
  kuning: "bg-amber-300 text-[#11161c]",
  hijau: "bg-emerald-400 text-[#11161c]",
  biru: "bg-sky-400 text-[#11161c]",
  ungu: "bg-violet-400 text-[#11161c]",
};

function readUsed(): number[] {
  try {
    const v = JSON.parse(store.get(USED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export default function Connect() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [tiles, setTiles] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [solved, setSolved] = useState<Color[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);

  // Ronde baru: pilih teka-teki yang belum pernah keluar, catat ke localStorage.
  const start = useCallback(() => {
    const { index, used } = pickPuzzle(readUsed());
    store.set(USED_KEY, JSON.stringify(used));
    const p = PUZZLES[index];
    setPuzzle(p);
    setTiles(shuffle(allWords(p)));
    setSel([]);
    setSolved([]);
    setMistakes(0);
    setMsg("");
  }, []);

  useEffect(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    start();
  }, [start]);

  const won = solved.length === 4;
  const lost = mistakes >= MAX_MISTAKES;
  const done = won || lost;

  const toggle = (w: string) => {
    if (done) return;
    setMsg("");
    setSel((s) => (s.includes(w) ? s.filter((x) => x !== w) : s.length < 4 ? [...s, w] : s));
  };

  const submit = () => {
    if (!puzzle || done || sel.length !== 4) return;
    const v = judge(puzzle, sel, solved);
    if (v.kind === "correct") {
      const next = [...solved, v.group.color];
      setSolved(next);
      setTiles((t) => t.filter((w) => !v.group.words.includes(w)));
      setSel([]);
      setMsg("");
      if (next.length === 4) {
        const n = wins + 1;
        setWins(n);
        store.set(WINS_KEY, String(n));
        reportScore("connect", n, mistakes);
        void fire(false, () => {});
      }
      return;
    }
    const m = mistakes + 1;
    setMistakes(m);
    setMsg(v.kind === "oneaway" ? "Tinggal satu lagi!" : "Belum tepat");
    if (m >= MAX_MISTAKES) {
      // Kalah: semua grup ditampilkan (lihat `shown`) supaya pemain tahu jawabannya.
      setSel([]);
      setMsg("");
    }
  };

  if (!puzzle) return <div className="w-[min(94vw,460px)] text-sm text-[var(--dim)]">Memuat…</div>;

  // Saat kalah, semua grup ditampilkan; yang belum terpecahkan diberi tanda.
  const shown = lost ? COLORS : solved;
  const failed = (c: Color) => lost && !solved.includes(c);

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Connect</div>
          <div className="text-xs text-[var(--dim)]">Kelompokkan 16 kata ke 4 kategori</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1 text-center">
          <div className="text-sm font-semibold tabular-nums text-[var(--fg)]">{wins}</div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--dim)]">Menang</div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {shown.map((c) => {
          const g = puzzle.find((x) => x.color === c)!;
          return (
            <div key={c} className={"rounded-lg px-3 py-2 text-center " + BAR[c] + (failed(c) ? " opacity-60" : "")}>
              <div className="text-xs font-bold uppercase tracking-wider">{g.title}</div>
              <div className="text-xs">{g.words.join(", ")}</div>
            </div>
          );
        })}
        {!lost && (
          <div className="grid grid-cols-4 gap-1.5">
            {tiles.map((w) => {
              const on = sel.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => toggle(w)}
                  aria-pressed={on}
                  className={
                    "flex h-14 items-center justify-center overflow-hidden rounded-lg border px-0.5 text-[11px] font-semibold uppercase leading-tight tracking-tight transition-colors sm:text-xs " +
                    (on
                      ? "border-transparent bg-[var(--accent)] text-[var(--bg)]"
                      : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)]")
                  }
                >
                  {w}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex min-h-5 items-center justify-between text-xs">
        <span className="text-[var(--accent)]" aria-live="polite">
          {msg}
          {won && "Hebat, semua grup ketemu!"}
          {lost && "Kesempatan habis. Ini jawabannya."}
        </span>
        <span className="flex items-center gap-1 text-[var(--dim)]" aria-label={`Sisa kesempatan ${MAX_MISTAKES - mistakes}`}>
          Sisa
          {Array.from({ length: MAX_MISTAKES }, (_, i) => (
            <span
              key={i}
              className={"size-2.5 rounded-full " + (i < MAX_MISTAKES - mistakes ? "bg-[var(--accent)]" : "bg-[var(--line)]")}
            />
          ))}
        </span>
      </div>

      <div className="flex gap-2">
        {done ? (
          <button
            type="button"
            onClick={start}
            className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--bg)]"
          >
            Main lagi
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setTiles((t) => shuffle(t))}
              className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--fg)] hover:border-[var(--accent)]"
            >
              Acak
            </button>
            <button
              type="button"
              onClick={() => setSel([])}
              disabled={sel.length === 0}
              className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-40"
            >
              Batal pilih
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={sel.length !== 4}
              className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--bg)] disabled:opacity-40"
            >
              Kirim
            </button>
          </>
        )}
      </div>
    </div>
  );
}


"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { COLORS, MAX_MISTAKES, PUZZLES, allWords, judge, pickPuzzle, shuffle, type Color, type Puzzle } from "@/lib/connect";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const USED_KEY = "connect-used";
const WINS_KEY = "connect-wins";

const BAR: Record<Color, string> = {
  kuning: "bg-amber-300 text-[#11161c]",
  hijau: "bg-emerald-400 text-[#11161c]",
  biru: "bg-sky-400 text-[#11161c]",
  ungu: "bg-violet-400 text-[#11161c]",
};

// Ubin & tombol berbentuk pil, semua warna dari variabel tema.
const TILE_IDLE = "bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] text-[var(--fg)] hover:bg-[color-mix(in_oklab,var(--fg)_14%,var(--card))]";
const TILE_ON = "bg-[var(--fg)] text-[var(--bg)]";
const PILL =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:px-5";
const PILL_OUTLINE = PILL + " border border-[var(--fg)] text-[var(--fg)] hover:bg-[color-mix(in_oklab,var(--fg)_8%,transparent)] disabled:border-[var(--line)] disabled:text-[var(--dim)] disabled:hover:bg-transparent";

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
  const [no, setNo] = useState(0);
  const [tiles, setTiles] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [solved, setSolved] = useState<Color[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);
  const [hints, setHints] = useState<Color[]>([]);
  const [panel, setPanel] = useState<"help" | "stats" | null>(null);
  // Papan peringkat: tiket diambil di latar saat ronde mulai (soal tidak menunggu tiket);
  // tiap kiriman 4 kata dicatat untuk diputar ulang server (lib/runs/games/connect.ts).
  const ticket = useRef<Promise<RunTicket> | null>(null);
  const moves = useRef<string[][]>([]);

  const sendRun = (puzzle: number) => {
    const t = ticket.current;
    const data = { puzzle, moves: moves.current };
    ticket.current = null;
    if (t) void t.then((tk) => submitRun(tk, data));
  };

  // Ronde baru: pilih teka-teki yang belum pernah keluar, catat ke localStorage.
  const start = useCallback(() => {
    const { index, used } = pickPuzzle(readUsed());
    store.set(USED_KEY, JSON.stringify(used));
    const p = PUZZLES[index];
    ticket.current = getTicket("connect");
    moves.current = [];
    setPuzzle(p);
    setNo(index + 1);
    setTiles(shuffle(allWords(p)));
    setSel([]);
    setSolved([]);
    setMistakes(0);
    setMsg("");
    setHints([]);
  }, []);

  useEffect(() => {
    // Baca localStorage & acak soal setelah mount agar tidak beda dengan render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
    moves.current = [...moves.current, [...sel]];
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
        sendRun(no - 1);
        void fire(false, () => {});
      }
      return;
    }
    const m = mistakes + 1;
    setMistakes(m);
    setMsg(v.kind === "oneaway" ? "Tinggal satu lagi!" : "Belum tepat");
    if (m >= MAX_MISTAKES) {
      // Kalah: semua grup ditampilkan (lihat `shown`) supaya pemain tahu jawabannya.
      // Tetap dikirim: soal ini sudah "terpakai" untuk pemain ini di papan peringkat.
      sendRun(no - 1);
      setSel([]);
      setMsg("");
    }
  };

  if (!puzzle) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Memuat…</div>;

  // Petunjuk: buka nama kategori termudah yang belum terpecahkan & belum dibuka.
  const nextHint = COLORS.find((c) => !solved.includes(c) && !hints.includes(c));
  const hint = () => {
    if (done || !nextHint) return;
    setHints((h) => [...h, nextHint]);
    setMsg("");
  };
  const openHints = hints.filter((c) => !solved.includes(c));

  // Saat kalah, semua grup ditampilkan; yang belum terpecahkan diberi tanda.
  const shown = lost ? COLORS : solved;
  const failed = (c: Color) => lost && !solved.includes(c);
  const left = MAX_MISTAKES - mistakes;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-3 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
        <div className="flex items-center gap-2.5">
          <span className="grid grid-cols-2 gap-0.5" aria-hidden>
            {COLORS.map((c) => (
              <span key={c} className={"size-2.5 rounded-[3px] " + BAR[c]} />
            ))}
          </span>
          <span className="font-display text-lg uppercase tracking-[0.14em] text-[var(--fg)]">Connect</span>
        </div>
        <div className="flex items-center rounded-full bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] p-1 text-[11px] font-bold uppercase tracking-wider">
          <span className="rounded-full bg-[var(--fg)] px-3 py-1 text-[var(--bg)]">Soal #{no}</span>
          <button type="button" onClick={start} className="rounded-full px-3 py-1 text-[var(--dim)] hover:text-[var(--fg)]">
            Soal baru
          </button>
        </div>
        <div className="flex gap-1">
          <IconBtn label="Cara main" pressed={panel === "help"} onClick={() => setPanel((p) => (p === "help" ? null : "help"))}>
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01" />
          </IconBtn>
          <IconBtn label="Statistik" pressed={panel === "stats"} onClick={() => setPanel((p) => (p === "stats" ? null : "stats"))}>
            <path d="M6 20V12M12 20V5M18 20v-6" />
          </IconBtn>
        </div>
      </div>

      <div className="text-sm text-[var(--dim)]">
        Teka-teki #{no} dari {PUZZLES.length} · Menang <span className="tabular-nums text-[var(--fg)]">{wins}</span>
      </div>

      {panel === "help" && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-xs leading-relaxed text-[var(--dim)]">
          <div className="mb-1 font-display text-sm uppercase tracking-wider text-[var(--fg)]">Cara main</div>
          Pilih 4 kata yang punya kesamaan lalu tekan <b className="text-[var(--fg)]">Kirim</b>. Ada 4 kategori, dari{" "}
          <b className="text-amber-500">kuning</b> (termudah) sampai <b className="text-violet-500">ungu</b> (tersulit). Salah{" "}
          {MAX_MISTAKES} kali dan permainan berakhir. <b className="text-[var(--fg)]">Petunjuk</b> membuka nama satu kategori.
        </div>
      )}
      {panel === "stats" && (
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          <Stat label="Menang" value={wins} />
          <Stat label="Salah" value={mistakes} />
          <Stat label="Petunjuk" value={hints.length} />
        </div>
      )}

      <div className="flex flex-col gap-1.5 sm:gap-2.5">
        {shown.map((c) => {
          const g = puzzle.find((x) => x.color === c)!;
          return (
            <div
              key={c}
              className={
                "flex min-h-16 flex-col items-center justify-center rounded-xl px-3 py-2 text-center sm:min-h-24 " +
                BAR[c] +
                (failed(c) ? " opacity-60" : "")
              }
            >
              <div className="text-sm font-extrabold uppercase tracking-wider">{g.title}</div>
              <div className="text-xs font-medium uppercase sm:text-sm">{g.words.join(", ")}</div>
            </div>
          );
        })}
        {!lost && (
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
            {tiles.map((w) => {
              const on = sel.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => toggle(w)}
                  aria-pressed={on}
                  disabled={done}
                  className={
                    "flex min-h-16 items-center justify-center rounded-xl px-1 text-center text-[10px] font-extrabold uppercase leading-tight tracking-wide transition-[background-color,transform] [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:scale-95 min-[380px]:text-[11px] sm:min-h-24 sm:text-sm " +
                    (on ? TILE_ON : TILE_IDLE)
                  }
                >
                  {w}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex min-h-5 flex-col items-center gap-1 text-sm">
        {!done && (
          <span className="flex items-center gap-2 text-[var(--fg)]" aria-label={`Sisa kesempatan ${left}`}>
            Sisa kesalahan:
            <span className="flex gap-1.5" aria-hidden>
              {Array.from({ length: MAX_MISTAKES }, (_, i) => (
                <span
                  key={i}
                  className={"size-4 rounded-full transition-colors " + (i < left ? "bg-[color-mix(in_oklab,var(--fg)_70%,var(--card))]" : "bg-[var(--line)]")}
                />
              ))}
            </span>
          </span>
        )}
        {openHints.length > 0 && !done && (
          <span className="text-xs text-[var(--dim)]">
            Petunjuk:{" "}
            {openHints.map((c, i) => (
              <span key={c}>
                {i > 0 && ", "}
                <b className="text-[var(--fg)]">{puzzle.find((g) => g.color === c)!.title}</b>
              </span>
            ))}
          </span>
        )}
        <span className="text-xs font-semibold text-[var(--accent)]" aria-live="polite">
          {msg}
          {won && "Hebat, semua grup ketemu!"}
          {lost && "Kesempatan habis. Ini jawabannya."}
        </span>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {done ? (
          <button type="button" onClick={start} className={PILL + " bg-[var(--fg)] px-8 text-[var(--bg)] hover:opacity-90"}>
            Main lagi
          </button>
        ) : (
          <>
            <button type="button" onClick={hint} disabled={!nextHint} className={PILL_OUTLINE}>
              <svg viewBox="0 0 24 24" className="size-4 fill-amber-300 stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />
              </svg>
              Petunjuk
            </button>
            <button type="button" onClick={() => setTiles((t) => shuffle(t))} className={PILL_OUTLINE}>
              Acak
            </button>
            <button type="button" onClick={() => setSel([])} disabled={sel.length === 0} className={PILL_OUTLINE}>
              Batal pilih
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={sel.length !== 4}
              className={
                PILL +
                " bg-[var(--fg)] text-[var(--bg)] hover:opacity-90 disabled:bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] disabled:text-[var(--dim)] disabled:hover:opacity-100"
              }
            >
              Kirim
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="font-display text-xl tabular-nums text-[var(--fg)]">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-[var(--dim)]">{label}</div>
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
        "grid size-9 place-content-center rounded-full text-[var(--fg)] transition-colors hover:bg-[color-mix(in_oklab,var(--fg)_8%,transparent)] " +
        (pressed ? "bg-[color-mix(in_oklab,var(--fg)_10%,transparent)]" : "")
      }
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { MAX_LEN, MIN_LEN, SIZE, isAdjacent, makeBoard, type Board } from "@/lib/squares";

const BEST_KEY = "squares-best";
const HINTS = 3;

// Putar grid 90Â°; ketetanggaan tetap sama sehingga daftar kata tetap valid.
const rotate = (g: string[], cw: boolean) =>
  g.map((_, k) => {
    const r = Math.floor(k / SIZE);
    const c = k % SIZE;
    return cw ? g[(SIZE - 1 - c) * SIZE + r] : g[c * SIZE + (SIZE - 1 - r)];
  });

export default function Squares() {
  // null sampai efek pertama: membuat grid memakai Math.random.
  const [board, setBoard] = useState<Board | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [msg, setMsg] = useState("");
  const [best, setBest] = useState(0);
  const [hints, setHints] = useState(HINTS);
  const [tab, setTab] = useState<"order" | "length">("length");
  const gridRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const moved = useRef(false);
  const pathRef = useRef<number[]>([]);

  const setP = useCallback((p: number[]) => {
    pathRef.current = p;
    setPath(p);
  }, []);

  // Tiket grid ini + kata yang sudah dikirim; papan peringkat menyimpan jumlah kata tertinggi per grid.
  const ticket = useRef<RunTicket | null>(null);
  const foundRef = useRef<string[]>([]);
  const sent = useRef(0);
  const gen = useRef(0);

  // Kirim kata grid ini bila bertambah sejak kiriman terakhir (ganti grid, semua ketemu, tab ditinggal).
  const flush = useCallback(() => {
    const t = ticket.current;
    const words = foundRef.current;
    if (!t || words.length <= sent.current) return;
    sent.current = words.length;
    void submitRun(t, { words });
  }, []);

  const start = useCallback(async () => {
    flush();
    const g = ++gen.current;
    ticket.current = null;
    foundRef.current = [];
    sent.current = 0;
    setBoard(null);
    setFound([]);
    setP([]);
    setMsg("");
    setHints(HINTS);
    // Grid dibuat dari seed server supaya bisa diperiksa ulang (offline: seed lokal, tidak dikirim).
    const t = await getTicket("squares");
    if (g !== gen.current) return;
    ticket.current = t;
    setBoard(makeBoard(rng(t.seed)));
  }, [flush, setP]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(Number(store.get(BEST_KEY)) || 0);
    void start();
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush, start]);

  const wordOf = (p: number[]) => (board ? p.map((i) => board.grid[i]).join("") : "");

  const submit = useCallback(
    (p: number[]) => {
      if (!board) return;
      const w = wordOf(p);
      setP([]);
      if (w.length < 4) return setMsg(w.length ? "Minimal 4 huruf" : "");
      if (found.includes(w)) return setMsg("Sudah ditemukan");
      if (!board.words.includes(w)) return setMsg("Tidak ada di daftar kata");
      const next = [...found, w];
      setFound(next);
      foundRef.current = next;
      setMsg("Bagus!");
      if (next.length > best) {
        setBest(next.length);
        store.set(BEST_KEY, String(next.length));
      }
      if (next.length === board.words.length) {
        flush();
        void fire(false, () => {});
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, best, flush, found, setP],
  );

  const turn = (cw: boolean) => {
    if (!board) return;
    setBoard({ ...board, grid: rotate(board.grid, cw) });
    setP([]);
  };

  // Petunjuk: tampilkan 2 huruf awal + panjang satu kata yang belum ditemukan.
  const hint = () => {
    if (!board || !hints) return;
    const left = board.words.filter((w) => !found.includes(w));
    if (!left.length) return;
    const w = left[Math.floor(Math.random() * left.length)];
    setHints(hints - 1);
    setP([]);
    setMsg(`Petunjuk: ${w.slice(0, 2).toUpperCase()}${" _".repeat(w.length - 2)} (${w.length} huruf)`);
  };

  // Sel di bawah pointer; hanya bagian tengah sel agar geser diagonal tidak salah pilih.
  const cellAt = (x: number, y: number): number | null => {
    const el = gridRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cw = r.width / SIZE;
    const ch = r.height / SIZE;
    const c = Math.floor((x - r.left) / cw);
    const rw = Math.floor((y - r.top) / ch);
    if (c < 0 || c >= SIZE || rw < 0 || rw >= SIZE) return null;
    const fx = (x - r.left) / cw - c;
    const fy = (y - r.top) / ch - rw;
    if (fx < 0.15 || fx > 0.85 || fy < 0.15 || fy > 0.85) return null;
    return rw * SIZE + c;
  };

  // Tambah/mundurkan jalur untuk sel i. Mengembalikan true jika jalur berubah.
  const step = (i: number): boolean => {
    const p = pathRef.current;
    if (!p.length) {
      setP([i]);
      return true;
    }
    const last = p[p.length - 1];
    if (i === last) return false;
    if (p.length > 1 && i === p[p.length - 2]) {
      setP(p.slice(0, -1));
      return true;
    }
    if (p.includes(i) || !isAdjacent(last, i) || p.length >= 6) return false;
    setP([...p, i]);
    return true;
  };

  const onDown = (e: React.PointerEvent) => {
    const i = cellAt(e.clientX, e.clientY);
    if (i === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    moved.current = false;
    setMsg("");
    const p = pathRef.current;
    // Mode ketuk: lanjutkan jalur bila sel bertetangga, jika tidak mulai baru.
    if (p.length && !p.includes(i) && isAdjacent(p[p.length - 1], i)) step(i);
    else if (p.length && i === p[p.length - 1] && p.length >= 1) {
      // ketuk sel terakhir lagi: kirim kata
      dragging.current = false;
      submit(p);
    } else setP([i]);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i !== null && step(i)) moved.current = true;
  };
  const onUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (moved.current && pathRef.current.length > 1) submit(pathRef.current);
  };

  const cur = wordOf(path);
  const words = board?.words ?? [];
  const total = words.length;
  // Titik tengah sel untuk garis jalur (viewBox 0..4).
  const pts = path.map((i) => `${(i % SIZE) + 0.5},${Math.floor(i / SIZE) + 0.5}`).join(" ");
  const lengths = Array.from({ length: MAX_LEN - MIN_LEN + 1 }, (_, k) => MIN_LEN + k).filter((n) =>
    words.some((w) => w.length === n),
  );

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-6 md:w-[min(96vw,980px)] md:flex-row md:items-start">
      {/* Kolom kiri: skor, grid, tombol */}
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3">
        <div className="flex items-baseline justify-between text-left">
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Squares</div>
          <div className="text-xs text-[var(--dim)]">Terbaik {best}</div>
        </div>

        <ScoreBar value={found.length} max={total} />

        <div className="flex h-10 items-center justify-center font-display text-2xl uppercase tracking-widest text-[var(--fg)]">
          {cur || (
            <span className="text-sm normal-case tracking-normal text-[var(--dim)]">
              {msg || "Geser atau ketuk huruf bertetangga (4-6 huruf)"}
            </span>
          )}
        </div>

        <div
          ref={gridRef}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          style={{ touchAction: "none" }}
          className="relative mx-auto grid aspect-square w-full select-none grid-cols-4 gap-2"
        >
          {board?.grid.map((l, i) => {
            const on = path.includes(i);
            return (
              <div
                key={i}
                className={
                  "flex items-center justify-center rounded-lg border-2 text-4xl font-bold uppercase transition-transform sm:text-5xl " +
                  (on
                    ? "scale-95 border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)]")
                }
              >
                {l}
              </div>
            );
          })}
          {path.length > 1 && (
            <svg viewBox="0 0 4 4" className="pointer-events-none absolute inset-0 size-full">
              <polyline points={pts} fill="none" stroke="var(--fg)" strokeOpacity={0.35} strokeWidth={0.08} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
        {cur && msg && <p className="-mt-1 text-center text-xs text-[var(--dim)]">{msg}</p>}

        <div className="flex items-center justify-center gap-3">
          <RoundBtn label={`Petunjuk (sisa ${hints})`} onClick={hint} disabled={!hints} badge={hints}>
            <IconBulb />
          </RoundBtn>
          <RoundBtn label="Putar ke kiri" onClick={() => turn(false)}>
            <IconRotate />
          </RoundBtn>
          <RoundBtn label="Putar ke kanan" onClick={() => turn(true)}>
            <IconRotate flip />
          </RoundBtn>
          <RoundBtn label="Hapus pilihan" onClick={() => setP([])} disabled={!path.length}>
            <IconBack />
          </RoundBtn>
          <button
            type="button"
            onClick={() => submit(pathRef.current)}
            disabled={!path.length}
            className="h-12 flex-1 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--bg)] transition-opacity disabled:opacity-40"
          >
            Kirim
          </button>
        </div>

        <p className="text-center text-xs text-[var(--dim)]">
          <button onClick={() => void start()} className="underline underline-offset-4 hover:text-[var(--fg)]">
            Grid baru
          </button>
        </p>
      </div>

      {/* Kolom kanan: daftar kata */}
      <div className="w-full border-[var(--line)] text-left md:max-w-[420px] md:border-l md:pl-6">
        <Tabs tab={tab} setTab={setTab} />
        <div className="flex items-center justify-between border-b border-[var(--line)] py-2 text-sm text-[var(--dim)]">
          <span>Kata ditemukan</span>
          <span className="font-bold tabular-nums text-[var(--fg)]">
            {found.length} / {total}
          </span>
        </div>
        <div className="max-h-[60vh] overflow-y-auto py-2">
          {tab === "order" ? (
            found.length ? (
              <WordList words={found} />
            ) : (
              <p className="py-1 text-sm italic text-[var(--dim)]">Belum ada kata</p>
            )
          ) : (
            lengths.map((n) => {
              const all = words.filter((w) => w.length === n);
              const got = found.filter((w) => w.length === n);
              const rest = all.length - got.length;
              return (
                <div key={n} className="py-1.5">
                  <div className="text-xs">
                    <span className="font-bold uppercase tracking-wider text-[var(--dim)]">{n}-huruf</span>{" "}
                    <span className="tabular-nums text-[var(--dim)]">
                      {got.length}/{all.length}
                    </span>
                  </div>
                  {got.length > 0 && <WordList words={[...got].sort()} />}
                  {rest > 0 && <p className="mt-0.5 text-sm italic text-[var(--dim)] opacity-70">{rest} kata lagi</p>}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function WordList({ words }: { words: string[] }) {
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium uppercase text-[var(--fg)]">
      {words.map((w) => (
        <span key={w}>{w}</span>
      ))}
    </div>
  );
}

function Tabs({ tab, setTab }: { tab: "order" | "length"; setTab: (t: "order" | "length") => void }) {
  const opts = [
    ["order", "Urutan"],
    ["length", "Panjang"],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-1" role="tablist">
      {opts.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={tab === k}
          onClick={() => setTab(k)}
          className={
            "rounded-md py-2 text-xs font-bold uppercase tracking-wider transition-colors " +
            (tab === k ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
          }
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Skor kiri, maksimum kanan; bar 4 segmen dengan bintang di 25/50/75% dan piala di ujung.
function ScoreBar({ value, max }: { value: number; max: number }) {
  const pct = max ? Math.min(1, value / max) : 0;
  return (
    <div>
      <div className="flex items-end justify-between">
        <span className="font-display text-xl tabular-nums text-[var(--accent)]">{value}</span>
        <span className="text-sm tabular-nums text-[var(--dim)]">{max}</span>
      </div>
      <div className="mt-1 flex items-center gap-1" aria-label={`Progres ${value} dari ${max}`}>
        {[0, 1, 2, 3].map((k) => {
          const fill = Math.max(0, Math.min(1, pct * 4 - k));
          const reached = pct >= (k + 1) / 4;
          return (
            <div key={k} className="flex flex-1 items-center gap-1">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]">
                <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${fill * 100}%` }} />
              </div>
              <span className={reached ? "text-[var(--accent)]" : "text-[var(--line)]"}>{k < 3 ? <IconStar /> : <IconTrophy />}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RoundBtn({
  label,
  onClick,
  disabled,
  badge,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="relative flex size-12 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--fg)] transition-colors hover:bg-[var(--card)] disabled:opacity-40"
    >
      {children}
      {badge !== undefined && <span className="absolute right-1.5 top-0.5 text-[0.65rem] font-bold">{badge}</span>}
    </button>
  );
}

const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function IconBulb() {
  return (
    <svg {...svg}>
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3Z" />
    </svg>
  );
}
function IconRotate({ flip }: { flip?: boolean }) {
  return (
    <svg {...svg} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" />
    </svg>
  );
}
function IconBack() {
  return (
    <svg {...svg}>
      <path d="M9 6h11v12H9l-5-6 5-6ZM12.5 9.5l5 5M17.5 9.5l-5 5" />
    </svg>
  );
}
function IconStar() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
      <path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8L12 2Z" />
    </svg>
  );
}
function IconTrophy() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 15v3h4v3H7v-3h4v-3a5 5 0 0 1-3.7-3H7a4 4 0 0 1-4-4V5h3V3Zm0 4H5v1a2 2 0 0 0 1 1.7V7Zm12 0v2.7A2 2 0 0 0 19 8V7h-1Z" />
    </svg>
  );
}

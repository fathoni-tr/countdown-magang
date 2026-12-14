"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import { SIZE, isAdjacent, makeBoard, type Board } from "@/lib/squares";

const BEST_KEY = "squares-best";

export default function Squares() {
  // null sampai efek pertama: membuat grid memakai Math.random.
  const [board, setBoard] = useState<Board | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [msg, setMsg] = useState("");
  const [best, setBest] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const moved = useRef(false);
  const pathRef = useRef<number[]>([]);

  const setP = useCallback((p: number[]) => {
    pathRef.current = p;
    setPath(p);
  }, []);

  const start = useCallback(() => {
    setBoard(makeBoard());
    setFound([]);
    setP([]);
    setMsg("");
  }, [setP]);

  useEffect(() => {
    setBest(Number(store.get(BEST_KEY)) || 0);
    start();
  }, [start]);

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
      setMsg("Bagus!");
      if (next.length > best) {
        setBest(next.length);
        store.set(BEST_KEY, String(next.length));
        reportScore("squares", next.length);
      }
      if (next.length === board.words.length) void fire(false, () => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, best, found, setP],
  );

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
  const total = board?.words.length ?? 0;
  // Titik tengah sel untuk garis jalur (viewBox 0..4).
  const pts = path.map((i) => `${(i % SIZE) + 0.5},${Math.floor(i / SIZE) + 0.5}`).join(" ");

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Squares</div>
          <div className="text-xs text-[var(--dim)]">Geser atau ketuk huruf bertetangga</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Ketemu" value={`${found.length}/${total}`} />
          <Stat label="Terbaik" value={String(best)} />
        </div>
      </div>

      <div className="flex h-9 items-center justify-center font-display text-2xl uppercase tracking-widest text-[var(--fg)]">
        {cur || <span className="text-sm normal-case tracking-normal text-[var(--dim)]">{msg || "Bentuk kata 4-6 huruf"}</span>}
      </div>
      {cur && <p className="-mt-2 text-center text-xs text-[var(--dim)]">{msg}</p>}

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
          const idx = path.indexOf(i);
          const on = idx >= 0;
          return (
            <div
              key={i}
              className={
                "flex items-center justify-center rounded-xl border font-display text-3xl uppercase transition-transform " +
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

      <div className="flex justify-center gap-2 text-xs">
        <button type="button" onClick={() => setP([])} className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)]">
          Hapus
        </button>
        <button type="button" onClick={() => submit(pathRef.current)} className="rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-[var(--bg)]">
          Masuk
        </button>
      </div>

      <div className="max-h-24 overflow-y-auto rounded-lg border border-[var(--line)] p-2 text-xs uppercase text-[var(--fg)]">
        {found.length ? [...found].sort().join(" · ") : <span className="normal-case text-[var(--dim)]">Belum ada kata</span>}
      </div>

      <p className="text-center text-xs text-[var(--dim)]">
        <button onClick={start} className="underline underline-offset-4 hover:text-[var(--fg)]">
          Grid baru
        </button>
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}


"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyPenalty,
  clearBonus,
  click,
  DURATION_MS,
  EMPTY,
  generate,
  hasMoves,
  isCleared,
  PENALTY_MS,
  sizeOf,
  SIZES,
  type Board,
  type Hit,
  type SizeId,
} from "@/lib/colortiles";
import { NextTicket } from "@/lib/nextticket";
import { fire } from "@/lib/confetti";
import { submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

const SIZE_KEY = "colortiles-size";
const MARK_KEY = "colortiles-marks";
const bestKey = (s: SizeId) => `colortiles-best-${s}`;

/** Tiket ronde: disiapkan di latar belakang supaya ronde baru tidak menunggu jaringan. */
const pool = new NextTicket("colortiles");

type Phase = "ready" | "play" | "paused" | "over";
type End = "time" | "stuck" | "clear";
type Scan = { id: number; from: number; hits: Hit[]; removed: Set<number> };
type Pop = { id: number; i: number; color: number };
type Miss = { id: number; i: number };

// Warna petak di-scope ke .ct-root supaya ikut tema terang/gelap. Sepuluh warna
// yang saling jauh rona dan terangnya; cokelat dan abu-abu mengganti dua rona
// yang paling mirip (hijau muda, nila). Tanda bentuk membantu yang buta warna.
const STYLE = `
.ct-root{--ct-0:#e5484d;--ct-1:#f2811d;--ct-2:#f2c12e;--ct-3:#3fa45b;--ct-4:#14a3a0;--ct-5:#3b7bea;--ct-6:#8e5bd9;--ct-7:#e4609c;--ct-8:#9a6a45;--ct-9:#6b7787;--ct-empty:color-mix(in oklab,var(--line) 55%,var(--card))}
:root[data-theme="dark"] .ct-root{--ct-0:#f0646a;--ct-1:#f7953d;--ct-2:#f5cd4f;--ct-3:#55bb70;--ct-4:#2bbab6;--ct-5:#5b93f2;--ct-6:#a479e8;--ct-7:#ee7bb0;--ct-8:#b58560;--ct-9:#8794a6;--ct-empty:color-mix(in oklab,var(--line) 70%,var(--card))}
.ct-tile{position:absolute;inset:7%;border-radius:24%;box-shadow:inset 0 2px 0 rgb(255 255 255/.38),inset 0 -2px 0 rgb(0 0 0/.16),0 1px 0 rgb(0 0 0/.12)}
.ct-cell:hover .ct-hover{opacity:1}
@keyframes ct-pop{0%{transform:scale(1);opacity:1}35%{transform:scale(1.22);opacity:1}100%{transform:scale(.2);opacity:0}}
@keyframes ct-fade{0%{opacity:.9}70%{opacity:.9}100%{opacity:0}}
@keyframes ct-rise{0%{transform:translate(-50%,0);opacity:0}15%{opacity:1}100%{transform:translate(-50%,-150%);opacity:0}}
.ct-pop{animation:ct-pop .32s cubic-bezier(.3,.7,.4,1) forwards}
.ct-scan{animation:ct-fade .42s ease-out forwards}
.ct-rise{animation:ct-rise .8s ease-out forwards}
@media (prefers-reduced-motion:reduce){.ct-pop{animation-duration:.01s}.ct-rise{animation:ct-fade .8s forwards;transform:translate(-50%,-60%)}}
`;

// Tinta tanda: putih di warna gelap, gelap di warna terang.
const LIGHT_INK = new Set([0, 5, 6, 8, 9]);

function Mark({ c }: { c: number }) {
  const ink = LIGHT_INK.has(c) ? "rgb(255 255 255 / .9)" : "rgb(17 22 28 / .62)";
  const p = { fill: ink };
  const s = { fill: "none", stroke: ink, strokeWidth: 1.3 };
  const shape = [
    <circle key="0" cx="5" cy="5" r="2.5" {...p} />,
    <polygon key="1" points="5,2 8.2,7.8 1.8,7.8" {...p} />,
    <rect key="2" x="2.7" y="2.7" width="4.6" height="4.6" {...p} />,
    <polygon key="3" points="5,1.8 8.2,5 5,8.2 1.8,5" {...p} />,
    <path key="4" d="M4.2 2h1.6v2.2H8v1.6H5.8V8H4.2V5.8H2V4.2h2.2z" {...p} />,
    <path key="5" d="M2.6 2.6 7.4 7.4M7.4 2.6 2.6 7.4" {...s} strokeWidth={1.6} strokeLinecap="round" />,
    <circle key="6" cx="5" cy="5" r="2.4" {...s} />,
    <path key="7" d="M2.2 3.6h5.6M2.2 6.4h5.6" {...s} strokeWidth={1.4} strokeLinecap="round" />,
    <path key="8" d="M5 2.2v5.6" {...s} strokeWidth={1.8} strokeLinecap="round" />,
    <rect key="9" x="2.8" y="2.8" width="4.4" height="4.4" {...s} />,
  ][c];
  return (
    <svg viewBox="0 0 10 10" className="absolute left-[18%] top-[18%] h-[64%] w-[64%]" aria-hidden>
      {shape}
    </svg>
  );
}

const fmt = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function ColorTiles() {
  const [sizeId, setSizeId] = useState<SizeId>("besar");
  const size = sizeOf(sizeId);
  const [board, setBoard] = useState<Board | null>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [end, setEnd] = useState<{ reason: End; bonus: number; record: boolean } | null>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [msLeft, setMsLeft] = useState(DURATION_MS);
  const [marks, setMarks] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [kbd, setKbd] = useState(false);
  const [scanFx, setScanFx] = useState<Scan | null>(null);
  const [pops, setPops] = useState<Pop[]>([]);
  const [miss, setMiss] = useState<Miss | null>(null);
  const [say, setSay] = useState("");

  const boardEl = useRef<HTMLDivElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  const left = useRef(DURATION_MS);
  const phaseRef = useRef<Phase>("ready");
  const scoreRef = useRef(0);
  const bestRef = useRef(0);
  const fxId = useRef(0);
  // Ronde terverifikasi: seed tiket menentukan papan, taps = rekaman klik, ms = waktu
  // main yang dipakai timer (bonus waktu ikut dihitung server).
  const ticket = useRef<RunTicket | null>(null);
  const rand = useRef<() => number>(Math.random);
  const taps = useRef<number[]>([]);
  const misses = useRef(0);
  const sent = useRef<RunTicket | null>(null);
  const roundId = useRef(0);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const newGame = useCallback((s: SizeId) => {
    const z = sizeOf(s);
    setBoard(null);
    left.current = DURATION_MS;
    setMsLeft(DURATION_MS);
    scoreRef.current = 0;
    setScore(0);
    setEnd(null);
    setScanFx(null);
    setPops([]);
    setMiss(null);
    setCursor(Math.floor(z.h / 2) * z.w + Math.floor(z.w / 2));
    const b = Number(store.get(bestKey(s))) || 0;
    bestRef.current = b;
    setBest(b);
    phaseRef.current = "ready";
    setPhase("ready");
    // Papan baru dibuat setelah tiket datang; ronde lama yang belum selesai tidak dikirim.
    const id = ++roundId.current;
    sent.current = null;
    taps.current = [];
    misses.current = 0;
    pool.warm();
    void pool.take().then((t) => {
      if (id !== roundId.current) return;
      ticket.current = t;
      rand.current = rng(t.seed);
      setBoard(generate(z.w, z.h, rand.current));
    });
  }, []);

  // Papan acak hanya dibuat di klien (hindari beda isi SSR vs hidrasi). Layar
  // sempit tanpa pilihan tersimpan mulai dari papan ringkas.
  useEffect(() => {
    const saved = store.get(SIZE_KEY);
    const s: SizeId = saved === "besar" || saved === "ringkas" ? saved : window.innerWidth < 520 ? "ringkas" : "besar";
    /* eslint-disable react-hooks/set-state-in-effect -- baca localStorage/lebar layar sekali setelah mount */
    setSizeId(s);
    setMarks(store.get(MARK_KEY) === "1");
    newGame(s);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [newGame]);

  const finish = useCallback((reason: End) => {
    if (phaseRef.current === "over") return;
    const bonus = reason === "clear" ? clearBonus(left.current) : 0;
    const final = scoreRef.current + bonus;
    scoreRef.current = final;
    setScore(final);
    const record = final > bestRef.current;
    if (record) {
      bestRef.current = final;
      setBest(final);
      store.set(bestKey(sizeId), String(final));
    }
    // Akhir ronde: rekaman klik + waktu main. Skor di papan = hasil hitung server.
    const t = ticket.current;
    if (t && sent.current !== t) {
      sent.current = t;
      const ms = Math.max(0, DURATION_MS - left.current - PENALTY_MS * misses.current);
      void submitRun(t, { size: sizeId, taps: taps.current, ms });
    }
    if (reason === "clear") void fire(false, () => {});
    setEnd({ reason, bonus, record });
    setSay(reason === "clear" ? `Papan bersih! Skor ${final}` : reason === "time" ? `Waktu habis. Skor ${final}` : `Tidak ada langkah lagi. Skor ${final}`);
    go("over");
  }, [sizeId]);

  // Jam: rAF hanya berjalan saat main. Lebar bilah diubah langsung lewat ref
  // supaya tidak merender ulang 345 sel tiap frame; angka detik cukup tiap 100 ms.
  useEffect(() => {
    if (phase !== "play") return;
    let raf = 0;
    let last = performance.now();
    let shown = -1;
    const tick = (now: number) => {
      left.current = Math.max(0, left.current - (now - last));
      last = now;
      if (barEl.current) barEl.current.style.transform = `scaleX(${left.current / DURATION_MS})`;
      const tenth = Math.ceil(left.current / 100);
      if (tenth !== shown) {
        shown = tenth;
        setMsLeft(left.current);
      }
      if (left.current <= 0) return finish("time");
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, finish]);

  // Tab disembunyikan / jendela kehilangan fokus: jeda.
  useEffect(() => {
    const pause = () => {
      if (phaseRef.current === "play") go("paused");
    };
    const onVis = () => document.hidden && pause();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", pause);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", pause);
    };
  }, []);

  const shake = () => {
    const el = boardEl.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [{ translate: "0" }, { translate: "-5px" }, { translate: "4px" }, { translate: "-2px" }, { translate: "0" }],
      { duration: 260, easing: "ease-out" },
    );
  };

  const play = (i: number) => {
    if (!board || phaseRef.current === "over" || phaseRef.current === "paused") return;
    const r = click(board, i);
    if (r.kind === "ignored") return;
    taps.current.push(i);
    if (phaseRef.current === "ready") go("play");
    const id = ++fxId.current;
    if (r.kind === "miss") {
      misses.current++;
      left.current = applyPenalty(left.current);
      setMsLeft(left.current);
      if (barEl.current) barEl.current.style.transform = `scaleX(${left.current / DURATION_MS})`;
      setScanFx({ id, from: i, hits: r.hits, removed: new Set() });
      setMiss({ id, i });
      setSay("Meleset, minus 10 detik");
      shake();
      if (left.current <= 0) finish("time");
      return;
    }
    scoreRef.current += r.points;
    setScore(scoreRef.current);
    setBoard(r.board);
    setScanFx({ id, from: i, hits: r.hits, removed: new Set(r.removed) });
    const born = r.removed.map((j) => ({ id, i: j, color: board.cells[j] }));
    setPops((p) => [...p, ...born]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 400);
    setSay(`Plus ${r.points}`);
    if (isCleared(r.board)) finish("clear");
    else if (!hasMoves(r.board)) finish("stuck");
  };

  const onBoardClick = (e: React.MouseEvent) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (!cell) return;
    const i = Number(cell.dataset.i);
    setKbd(false);
    setCursor(i);
    play(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const { w, h } = size;
    const x = cursor % w;
    const y = Math.floor(cursor / w);
    const moves: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setKbd(true);
      const nx = Math.min(w - 1, Math.max(0, x + m[0]));
      const ny = Math.min(h - 1, Math.max(0, y + m[1]));
      setCursor(ny * w + nx);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setKbd(true);
      if (phaseRef.current === "paused") go("play");
      else play(cursor);
    } else if (e.key === "p" || e.key === "P") {
      if (phaseRef.current === "play") go("paused");
      else if (phaseRef.current === "paused") go("play");
    }
  };

  const changeSize = (s: SizeId) => {
    store.set(SIZE_KEY, s);
    setSizeId(s);
    newGame(s);
  };

  const toggleMarks = () => {
    setMarks((m) => {
      store.set(MARK_KEY, m ? "0" : "1");
      return !m;
    });
  };

  const { w, h } = size;
  const cells = board && board.w === w ? board.cells : Array<number>(w * h).fill(EMPTY);
  const tilesLeft = cells.filter((c) => c !== EMPTY).length;
  const low = msLeft <= 20_000;
  const pct = (i: number) => ({
    left: `${((i % w) / w) * 100}%`,
    top: `${(Math.floor(i / w) / h) * 100}%`,
    width: `${100 / w}%`,
    height: `${100 / h}%`,
  });

  return (
    <div className="ct-root flex w-[min(94vw,560px)] flex-col gap-3">
      <style>{STYLE}</style>

      <div className="flex items-end justify-between gap-3 text-left">
        <div>
          <div className="text-left font-display text-lg uppercase tracking-[0.16em] text-[var(--fg)]">Color Tiles</div>
          <div className="text-left text-xs text-[var(--dim)]">
            {phase === "ready" ? "Klik petak kosong untuk mulai" : `Sisa ${tilesLeft} petak`}
          </div>
        </div>
        <div className="flex gap-2">
          <Stat label="Skor" value={score} />
          <Stat label="Terbaik" value={best} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div
          className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]"
          role="progressbar"
          aria-label="Sisa waktu"
          aria-valuemin={0}
          aria-valuemax={DURATION_MS / 1000}
          aria-valuenow={Math.ceil(msLeft / 1000)}
        >
          <div
            ref={barEl}
            className="absolute inset-0 origin-left rounded-full transition-colors duration-300"
            style={{
              background: low ? "var(--bb-4)" : "var(--accent)",
              transform: `scaleX(${msLeft / DURATION_MS})`,
            }}
          />
        </div>
        <span
          className={
            "w-11 text-right font-display text-sm tabular-nums " + (low ? "text-[var(--bb-4)]" : "text-[var(--fg)]")
          }
        >
          {fmt(msLeft)}
        </span>
      </div>

      <div
        ref={boardEl}
        tabIndex={0}
        role="application"
        aria-label={`Papan Color Tiles ${w} kali ${h}. Panah untuk memindah kursor, Enter untuk mengklik.`}
        onClick={onBoardClick}
        onKeyDown={onKey}
        onBlur={() => setKbd(false)}
        className="relative w-full touch-manipulation select-none rounded-lg border border-[var(--line)] bg-[var(--card)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
        style={{ aspectRatio: `${w} / ${h}` }}
      >
        <div
          className="absolute inset-0 grid overflow-hidden rounded-[inherit]"
          style={{ gridTemplateColumns: `repeat(${w}, 1fr)`, gridTemplateRows: `repeat(${h}, 1fr)` }}
        >
          {cells.map((c, i) => {
            const checker = ((i % w) + Math.floor(i / w)) % 2 === 1;
            return (
              <div
                key={i}
                data-i={i}
                className={"ct-cell relative " + (c === EMPTY ? "cursor-pointer" : "")}
                style={{ background: checker ? "var(--ct-empty)" : undefined }}
              >
                {c === EMPTY ? (
                  <span className="ct-hover pointer-events-none absolute inset-[14%] rounded-[24%] border border-[var(--dim)] opacity-0 transition-opacity duration-100" />
                ) : (
                  <span className="ct-tile pointer-events-none" style={{ background: `var(--ct-${c})` }}>
                    {marks && <Mark c={c} />}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {pops.map((p) => (
          <div key={`${p.id}-${p.i}`} className="pointer-events-none absolute" style={pct(p.i)}>
            <span className="ct-tile ct-pop" style={{ background: `var(--ct-${p.color})` }}>
              {marks && <Mark c={p.color} />}
            </span>
          </div>
        ))}

        {scanFx && (
          <svg
            key={scanFx.id}
            className="ct-scan pointer-events-none absolute inset-0 h-full w-full"
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            aria-hidden
          >
            {scanFx.hits.map((hit) => (
              <line
                key={hit.dir}
                x1={(scanFx.from % w) + 0.5}
                y1={Math.floor(scanFx.from / w) + 0.5}
                x2={(hit.i % w) + 0.5}
                y2={Math.floor(hit.i / w) + 0.5}
                stroke="var(--fg)"
                strokeOpacity={scanFx.removed.has(hit.i) ? 0.85 : 0.35}
                strokeWidth={scanFx.removed.has(hit.i) ? 2 : 1.25}
                strokeDasharray={scanFx.removed.has(hit.i) ? undefined : "3 3"}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <circle
              cx={(scanFx.from % w) + 0.5}
              cy={Math.floor(scanFx.from / w) + 0.5}
              r={0.14}
              fill={scanFx.removed.size ? "var(--fg)" : "var(--bb-4)"}
            />
          </svg>
        )}

        {miss && (
          <div key={miss.id} className="pointer-events-none absolute" style={pct(miss.i)}>
            <span className="ct-rise absolute left-1/2 top-0 whitespace-nowrap rounded bg-[var(--bb-4)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white shadow-sm">
              −10 dtk
            </span>
          </div>
        )}

        {kbd && phase !== "over" && (
          <div
            className="pointer-events-none absolute rounded-[22%] ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--card)]"
            style={pct(cursor)}
          />
        )}

        {phase === "paused" && (
          <div className="absolute inset-0 grid place-content-center gap-3 rounded-lg bg-[var(--card)] text-center">
            <p className="font-display text-lg uppercase tracking-[0.14em] text-[var(--fg)]">Dijeda</p>
            <button
              onClick={(e) => {
                e.stopPropagation();
                go("play");
                boardEl.current?.focus();
              }}
              className="rounded-full bg-[var(--accent)] px-5 py-2 text-sm text-[var(--bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              Lanjut
            </button>
          </div>
        )}

        {phase === "over" && end && (
          <div className="absolute inset-0 grid place-content-center rounded-lg bg-[color-mix(in_oklab,var(--card)_72%,transparent)]">
            <div className="flex min-w-56 flex-col items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] px-6 py-5 text-center shadow-sm">
              <p className="font-display text-base uppercase tracking-[0.14em] text-[var(--fg)]">
                {end.reason === "clear" ? "Papan bersih" : end.reason === "time" ? "Waktu habis" : "Buntu"}
              </p>
              <p className="text-xs text-[var(--dim)]">
                {end.reason === "clear"
                  ? `Bonus waktu +${end.bonus}`
                  : end.reason === "stuck"
                    ? `Tak ada langkah lagi, sisa ${tilesLeft} petak`
                    : `Sisa ${tilesLeft} petak`}
              </p>
              <p className="font-display text-3xl tabular-nums text-[var(--fg)]">{score}</p>
              {end.record && <p className="text-xs font-semibold text-[var(--accent)]">Rekor baru</p>}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  newGame(sizeId);
                  boardEl.current?.focus();
                }}
                className="mt-1 rounded-full bg-[var(--accent)] px-5 py-2 text-sm text-[var(--bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Main lagi
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {say}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-[var(--dim)]">
        <div className="flex items-center gap-2">
          <div className="flex overflow-hidden rounded-full border border-[var(--line)]" role="group" aria-label="Ukuran papan">
            {SIZES.map((s) => (
              <button
                key={s.id}
                onClick={() => changeSize(s.id)}
                aria-pressed={sizeId === s.id}
                className={
                  "px-2.5 py-1 tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)] " +
                  (sizeId === s.id ? "bg-[var(--fg)] text-[var(--bg)]" : "hover:text-[var(--fg)]")
                }
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            onClick={toggleMarks}
            aria-pressed={marks}
            className={
              "rounded-full border px-2.5 py-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] " +
              (marks ? "border-[var(--fg)] text-[var(--fg)]" : "border-[var(--line)] hover:text-[var(--fg)]")
            }
            title="Tampilkan tanda bentuk di tiap warna"
          >
            Tanda bentuk
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline">Panah + Enter · P jeda</span>
          {(phase === "play" || phase === "paused") && (
            <button
              onClick={() => go(phase === "play" ? "paused" : "play")}
              className="underline underline-offset-4 hover:text-[var(--fg)]"
            >
              {phase === "play" ? "Jeda" : "Lanjut"}
            </button>
          )}
          <button onClick={() => newGame(sizeId)} className="underline underline-offset-4 hover:text-[var(--fg)]">
            Ulangi
          </button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

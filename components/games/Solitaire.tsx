"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  RANK_LABEL,
  SUITS,
  SUIT_GLYPH,
  allFaceUp,
  autoFinish,
  autoMoveTarget,
  canMove,
  color,
  deal,
  drawStock,
  foundationPile,
  getRun,
  isWon,
  moveCard,
  type Card,
  type Dst,
  type Game,
  type Loc,
} from "@/lib/solitaire";

const WINS_KEY = "solitaire-wins";
const BEST_KEY = "solitaire-best";

/** 65 -> "01:05". Dipakai untuk timer dan rekor (mm:ss). */
const fmt = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const locKey = (l: Loc) =>
  l.zone === "tableau" ? `t${l.pile}:${l.index}` : l.zone === "foundation" ? `f${l.pile}` : "waste";

/** Kulit kartu terbuka: var(--card) (putih di tema terang) dengan garis tipis. */
const FACE: CSSProperties = {
  background: "var(--card)",
  border: "1px solid var(--line)",
  borderRadius: "9%",
  boxShadow: "0 1px 2px color-mix(in oklab, #000 22%, transparent)",
  // Semua ukuran teks kartu memakai cqw supaya ikut mengecil di layar sempit.
  containerType: "inline-size",
  overflow: "hidden",
  userSelect: "none",
  WebkitUserSelect: "none",
  touchAction: "none",
};

/** Punggung kartu: var(--accent) dengan pola silang dua arah. */
const BACK: CSSProperties = {
  background: "var(--accent)",
  backgroundImage:
    "repeating-linear-gradient(45deg, color-mix(in oklab, #fff 34%, transparent) 0 2.5px, transparent 2.5px 8px), " +
    "repeating-linear-gradient(-45deg, color-mix(in oklab, #fff 22%, transparent) 0 2.5px, transparent 2.5px 8px)",
  border: "1px solid var(--line)",
  borderRadius: "9%",
  boxShadow:
    "inset 0 0 0 1.5px color-mix(in oklab, #fff 38%, transparent), 0 1px 2px color-mix(in oklab, #000 22%, transparent)",
  overflow: "hidden",
  userSelect: "none",
};

const EMPTY: CSSProperties = {
  border: "1px dashed color-mix(in oklab, var(--fg) 30%, transparent)",
  borderRadius: "9%",
  background: "color-mix(in oklab, var(--fg) 5%, transparent)",
};

/** Isi kartu: peringkat + jenis di kiri atas, glif besar di kanan bawah. */
function FaceContent({ card }: { card: Card }) {
  const glyph = SUIT_GLYPH[card.suit];
  const ink = color(card) === "red" ? "#dc2626" : "var(--fg)";
  return (
    <>
      <span
        aria-hidden
        style={{
          position: "absolute",
          left: "7%",
          top: "3%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          lineHeight: 1.05,
          fontWeight: 800,
          color: ink,
        }}
      >
        <span style={{ fontSize: "15cqw", letterSpacing: "-0.03em" }}>{RANK_LABEL[card.rank]}</span>
        <span style={{ fontSize: "12cqw", marginTop: "2cqw" }}>{glyph}</span>
      </span>
      <span
        aria-hidden
        style={{
          position: "absolute",
          right: "7%",
          bottom: "4%",
          fontSize: "27cqw",
          lineHeight: 1,
          color: ink,
          opacity: 0.92,
        }}
      >
        {glyph}
      </span>
    </>
  );
}

type DragState = {
  from: Loc;
  run: Card[];
  pointerId: number;
  startX: number;
  startY: number;
  offX: number;
  offY: number;
  w: number;
  h: number;
  active: boolean;
};

type Ghost = { x: number; y: number; offX: number; offY: number; w: number; h: number; run: Card[] };

export default function Solitaire() {
  const [game, setGame] = useState<Game | null>(null);
  const [history, setHistory] = useState<Game[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);
  const [drawMode, setDrawMode] = useState<1 | 3>(1);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [hover, setHover] = useState<Dst | null>(null);
  const [note, setNote] = useState("");

  const startedAt = useRef<number | null>(null);
  const drag = useRef<DragState | null>(null);
  const tapRef = useRef<{ key: string; timer: ReturnType<typeof setTimeout> | null }>({ key: "", timer: null });
  const cheered = useRef(false);
  const foundationRefs = useRef<(HTMLDivElement | null)[]>([]);
  const tableauRefs = useRef<(HTMLDivElement | null)[]>([]);

  const won = !!game && isWon(game);
  const moves = game?.moves ?? 0;

  const clearPending = useCallback(() => {
    const t = tapRef.current.timer;
    if (t) clearTimeout(t);
    tapRef.current = { key: "", timer: null };
  }, []);

  const newGame = useCallback(
    (draw: 1 | 3) => {
      setDrawMode(draw);
      setGame(deal(undefined, draw));
      setHistory([]);
      setElapsed(0);
      startedAt.current = null;
      cheered.current = false;
      drag.current = null;
      setGhost(null);
      setHover(null);
      clearPending();
    },
    [clearPending],
  );

  const load = useCallback(() => {
    setWins(Math.max(0, Math.floor(Number(store.get(WINS_KEY)) || 0)));
    setBest(Math.max(0, Math.floor(Number(store.get(BEST_KEY)) || 0)));
    newGame(1);
  }, [newGame]);

  useEffect(() => {
    // Bagi kartu dan baca localStorage di klien saja (efek pertama), bukan saat render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => () => clearPending(), [clearPending]);

  // Pesan "tidak bisa ditaruh di sana" hilang sendiri.
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 2200);
    return () => clearTimeout(t);
  }, [note]);

  // Timer mulai dari perpindahan pertama (startedAt diisi oleh doMove).
  useEffect(() => {
    if (!game || won) return;
    const t0 = startedAt.current;
    if (t0 === null) return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(id);
  }, [game, won]);

  // Auto-finish: semua tableau sudah terbuka dan tidak ada kartu di stock/waste.
  useEffect(() => {
    if (!game || won) return;
    if (!allFaceUp(game) || game.stock.length > 0 || game.waste.length > 0) return;
    const finished = autoFinish(game);
    if (finished === game) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistory((h) => [...h, game].slice(-80));

    setGame(finished);
  }, [game, won]);

  // Menang: confetti, simpan jumlah menang + waktu tercepat, kirim skor.
  useEffect(() => {
    if (!won || cheered.current) return;
    cheered.current = true;
    const t0 = startedAt.current;
    const secs = t0 === null ? 1 : Math.max(1, Math.round((Date.now() - t0) / 1000));
    const prevBest = Number(store.get(BEST_KEY)) || 0;
    const nb = prevBest > 0 ? Math.min(prevBest, secs) : secs;
    const nw = wins + 1;
    store.set(WINS_KEY, String(nw));
    store.set(BEST_KEY, String(nb));

    setElapsed(secs);

    setWins(nw);

    setBest(nb);
    void fire(false, () => {});
    reportScore("solitaire", nw, nb);
  }, [won, wins]);

  const doMove = (from: Loc, to: Dst): boolean => {
    if (!game) return false;
    const next = moveCard(game, from, to);
    if (!next) return false;
    if (startedAt.current === null) startedAt.current = Date.now();
    setNote("");
    setHistory((h) => [...h, game].slice(-80));
    setGame(next);
    return true;
  };

  const autoMove = (from: Loc) => {
    if (!game) return;
    const to = autoMoveTarget(game, from);
    if (to) doMove(from, to);
  };

  const doubleTap = (from: Loc) => {
    if (!game) return;
    const card = getRun(game, from)?.[0];
    if (card) {
      const to: Dst = { zone: "foundation", pile: foundationPile(card) };
      if (doMove(from, to)) return;
    }
    autoMove(from);
  };

  /** Satu ketukan = auto-move, dua ketukan cepat = langsung ke fondasi. */
  const tap = (from: Loc) => {
    if (!game || won) return;
    const key = locKey(from);
    const pending = tapRef.current;
    if (pending.timer && pending.key === key) {
      clearTimeout(pending.timer);
      tapRef.current = { key: "", timer: null };
      doubleTap(from);
      return;
    }
    clearPending();
    tapRef.current = {
      key,
      timer: setTimeout(() => {
        tapRef.current = { key: "", timer: null };
        autoMove(from);
      }, 240),
    };
  };

  const drawFromStock = () => {
    if (!game || won) return;
    const next = drawStock(game);
    if (next === game) return;
    clearPending();
    setHistory((h) => [...h, game].slice(-80));
    setGame(next);
  };

  const undo = () => {
    if (!game || !history.length || won) return;
    clearPending();
    drag.current = null;
    setGhost(null);
    setHover(null);
    setGame(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  };

  const toggleDraw = () => {
    clearPending();
    const next: 1 | 3 = drawMode === 1 ? 3 : 1;
    setDrawMode(next);
    setGame((g) => (g ? { ...g, draw: next } : g));
  };

  /** Rect zona tujuan untuk hit-test pointer (pakai ref, bukan elementFromPoint). */
  const hitTest = (x: number, y: number): Dst | null => {
    // Toleransi beberapa piksel: ujung kartu di tepi tumpukan tetap terhitung.
    const near = (r: DOMRect, padX: number, padTop: number, padBottom: number) =>
      x >= r.left - padX && x <= r.right + padX && y >= r.top - padTop && y <= r.bottom + padBottom;
    for (let i = 0; i < 4; i++) {
      const r = foundationRefs.current[i]?.getBoundingClientRect();
      if (r && near(r, 6, 6, 6)) return { zone: "foundation", pile: i };
    }
    // Tableau: pilih kolom terdekat, dan terima titik sampai jauh di bawah
    // kartu terakhir (tumpukan kosong hanya setinggi satu kartu).
    let best: Dst | null = null;
    let bestDx = Infinity;
    for (let i = 0; i < 7; i++) {
      const r = tableauRefs.current[i]?.getBoundingClientRect();
      if (!r) continue;
      if (y < r.top - 28) continue;
      if (x < r.left - 10 || x > r.right + 10) continue;
      const dx = Math.abs(x - (r.left + r.width / 2));
      if (dx < bestDx) {
        bestDx = dx;
        best = { zone: "tableau", pile: i };
      }
    }
    return best;
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>, from: Loc) => {
    if (!game || won) return;
    const run = getRun(game, from);
    if (!run) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    drag.current = {
      from,
      run,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offX: e.clientX - r.left,
      offY: e.clientY - r.top,
      w: r.width,
      h: r.height,
      active: false,
    };
    e.preventDefault();
  };

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    // Ambang 8 px: cukup untuk membedakan ketukan jari dari geseran kecil.
    if (!d.active && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 8) {
      d.active = true;
      // Geseran sungguhan membatalkan ketukan yang masih menunggu.
      clearPending();
    }
    if (!d.active) return;
    setGhost({ x: e.clientX, y: e.clientY, offX: d.offX, offY: d.offY, w: d.w, h: d.h, run: d.run });
    const to = hitTest(e.clientX, e.clientY);
    setHover(to && game && canMove(game, d.from, to) ? to : null);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    setGhost(null);
    setHover(null);
    if (d.active) {
      const to = hitTest(e.clientX, e.clientY);
      if (!to) setNote("Jatuhkan kartu tepat di salah satu tumpukan.");
      else if (!doMove(d.from, to)) setNote("Kartu itu tidak bisa ditaruh di sana.");
      return;
    }
    tap(d.from);
  };

  const cancelDrag = () => {
    drag.current = null;
    setGhost(null);
    setHover(null);
    clearPending();
  };

  const hoverOutline = (dst: Dst): CSSProperties | undefined => {
    const on = !!hover && hover.zone === dst.zone && hover.pile === dst.pile;
    return on ? { outline: "2px solid var(--accent)", outlineOffset: 2, borderRadius: "10%" } : undefined;
  };

  // Draw-1 hanya menampilkan kartu teratas; draw-3 menampilkan tiga kartu terakhir.
  const waste = game ? (game.draw === 3 ? game.waste.slice(-3) : game.waste.slice(-1)) : [];
  const wasteSpread = waste.length > 1 ? 10 : 0;
  const wasteWidth = 100 - wasteSpread * Math.max(0, waste.length - 1);

  return (
    <div className="flex w-[min(96vw,760px)] flex-col gap-2.5 text-left">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Solitaire</div>
          <div className="text-xs text-[var(--dim)]">Klondike · seret kartu atau ketuk untuk pindah otomatis</div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Stat label="Menang" value={String(wins)} />
          <Stat label="Rekor" value={best > 0 ? fmt(best) : "—"} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => newGame(drawMode)}
            className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] transition-colors hover:border-[var(--accent)]"
          >
            Game baru
          </button>
          <button
            type="button"
            onClick={undo}
            disabled={!history.length || !game || won}
            className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
          >
            Undo
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dim)]">
          <span>
            Langkah{" "}
            <b className="font-display text-sm tabular-nums text-[var(--fg)]">{moves}</b>
          </span>
          <span className="tabular-nums">
            Waktu <b className="font-display text-sm text-[var(--fg)]">{fmt(elapsed)}</b>
          </span>
          <button
            type="button"
            onClick={toggleDraw}
            aria-pressed={drawMode === 3}
            title="Ganti mode tarik kartu"
            className={
              "rounded-lg border px-3 py-1 transition-colors " +
              (drawMode === 3
                ? "border-[var(--accent)] text-[var(--accent)]"
                : "border-[var(--line)] text-[var(--fg)] hover:border-[var(--accent)]")
            }
          >
            Tarik {drawMode}
          </button>
        </div>
      </div>

      <div
        className="rounded-2xl border border-[var(--line)] p-2 sm:p-3"
        style={{
          background: "color-mix(in oklab, var(--fg) 6%, var(--bg))",
          // Di layar sentuh, geser kartu tidak boleh ikut menggulir halaman.
          touchAction: "none",
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Baris atas: stock, waste, lalu 4 fondasi di kanan (grid 7 kolom, sama dengan tableau). */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={drawFromStock}
            disabled={!game}
            aria-label={`Tarik kartu dari stock (${game?.stock.length ?? 0} sisa)`}
            className="relative aspect-[5/7] w-full rounded-[9%] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
            style={game && game.stock.length > 0 ? BACK : EMPTY}
          >
            {game && game.stock.length > 0 ? (
              <span
                className="absolute inset-0 grid place-items-center font-display font-bold"
                style={{ color: "var(--bg)", fontSize: "clamp(14px,3.4vw,24px)", opacity: 0.9 }}
              >
                {game.stock.length}
              </span>
            ) : (
              <span
                className="absolute inset-0 grid place-items-center"
                style={{ color: "var(--dim)", fontSize: "clamp(16px,4vw,26px)" }}
                aria-hidden
              >
                ↻
              </span>
            )}
          </button>

          <div className="relative aspect-[5/7] w-full">
            {!waste.length && <div className="absolute inset-0" style={EMPTY} aria-hidden />}
            {waste.map((c, k) => {
              const last = k === waste.length - 1;
              return (
                <div
                  key={c.id}
                  className="absolute top-0 bottom-0"
                  style={{ left: `${k * wasteSpread}%`, width: `${wasteWidth}%`, zIndex: 10 + k }}
                >
                  <div
                    className={"absolute inset-0 " + (last ? "" : "pointer-events-none")}
                    style={FACE}
                    onPointerDown={last ? (e) => startDrag(e, { zone: "waste" }) : undefined}
                    onPointerMove={last ? moveDrag : undefined}
                    onPointerUp={last ? endDrag : undefined}
                    onPointerCancel={last ? cancelDrag : undefined}
                  >
                    <FaceContent card={c} />
                  </div>
                </div>
              );
            })}
          </div>

          <div aria-hidden />

          {SUITS.map((suit, i) => {
            const pile = game?.foundations[i] ?? [];
            const topCard = pile[pile.length - 1];
            return (
              <div
                key={suit}
                ref={(el) => {
                  foundationRefs.current[i] = el;
                }}
                className="relative aspect-[5/7] w-full"
                style={hoverOutline({ zone: "foundation", pile: i })}
              >
                <div className="absolute inset-0 grid place-items-center" style={EMPTY} aria-hidden>
                  <span
                    style={{
                      fontSize: "clamp(15px,3.8vw,26px)",
                      lineHeight: 1,
                      color: "color-mix(in oklab, var(--fg) 26%, transparent)",
                    }}
                  >
                    {SUIT_GLYPH[suit]}
                  </span>
                </div>
                {topCard && (
                  <div
                    className="absolute inset-0 cursor-grab active:cursor-grabbing"
                    style={FACE}
                    onPointerDown={(e) => startDrag(e, { zone: "foundation", pile: i })}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={cancelDrag}
                  >
                    <FaceContent card={topCard} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 7 tumpukan tableau. Kartu berikutnya diberi margin negatif (persentase
            lebar kolom) supaya kipasnya otomatis mengecil di layar sempit. */}
        <div className="mt-2 grid grid-cols-7 items-start gap-1.5 sm:mt-3 sm:gap-2">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const pile = game?.tableau[i] ?? [];
            return (
              <div
                key={i}
                ref={(el) => {
                  tableauRefs.current[i] = el;
                }}
                className="flex flex-col rounded-[9%]"
                style={hoverOutline({ zone: "tableau", pile: i })}
              >
                {pile.length === 0 && (
                  <div
                    className="grid aspect-[5/7] w-full shrink-0 place-items-center"
                    style={EMPTY}
                    aria-hidden
                  >
                    <span
                      style={{
                        fontSize: "clamp(10px,2.2vw,14px)",
                        fontWeight: 700,
                        color: "color-mix(in oklab, var(--fg) 24%, transparent)",
                      }}
                    >
                      K
                    </span>
                  </div>
                )}
                {pile.map((c, index) => {
                  const up = c.up;
                  const fan =
                    index === 0 ? "" : up ? "-mt-[116%] sm:-mt-[110%]" : "-mt-[130%] sm:-mt-[124%]";
                  return (
                    <div
                      key={c.id}
                      className={"relative aspect-[5/7] w-full shrink-0 " + fan + (up ? " cursor-grab active:cursor-grabbing" : "")}
                      style={up ? FACE : BACK}
                      onPointerDown={up ? (e) => startDrag(e, { zone: "tableau", pile: i, index }) : undefined}
                      onPointerMove={up ? moveDrag : undefined}
                      onPointerUp={up ? endDrag : undefined}
                      onPointerCancel={up ? cancelDrag : undefined}
                    >
                      {up ? <FaceContent card={c} /> : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {note ? (
          <span className="font-semibold text-[var(--accent)]">{note}</span>
        ) : won ? (
          <>
            🎉 Menang dalam {fmt(elapsed)}!{" "}
            <button
              type="button"
              onClick={() => newGame(drawMode)}
              className="underline underline-offset-4 hover:text-[var(--fg)]"
            >
              Main lagi
            </button>
          </>
        ) : !game ? (
          "Membagi kartu…"
        ) : (
          "Ketuk kartu = pindah otomatis · ketuk dua kali = ke fondasi · klik stock untuk menarik"
        )}
      </p>

      {ghost && (
        <div
          className="pointer-events-none fixed z-[60]"
          style={{
            left: ghost.x - ghost.offX,
            top: ghost.y - ghost.offY,
            width: ghost.w,
            height: ghost.h + Math.max(0, ghost.run.length - 1) * ghost.h * 0.22,
            opacity: 0.95,
            filter: "drop-shadow(0 8px 12px rgba(0,0,0,0.35))",
          }}
        >
          {ghost.run.map((c, k) => (
            <div
              key={c.id}
              className="absolute"
              style={{ ...FACE, position: "absolute", left: 0, top: k * ghost.h * 0.22, width: ghost.w, height: ghost.h }}
            >
              <FaceContent card={c} />
            </div>
          ))}
        </div>
      )}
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

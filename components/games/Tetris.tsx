"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  CLEAR_DELAY,
  COLS,
  HIDDEN,
  LOG_SPEC,
  MAX_STEPS,
  ROWS,
  STEP,
  TOTAL_ROWS,
  TetrisGame,
  step,
  shapeOf,
  type PieceType,
} from "@/lib/tetris";
import { NextTicket } from "@/lib/nextticket";
import { InputLog } from "@/lib/inputlog";
import { submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

const BEST_KEY = "tetris-best";
/** Delayed Auto Shift & Auto Repeat Rate (detik). */
const DAS = 0.17;
const ARR = 0.05;
const tickets = new NextTicket("tetris");

/** Ronde yang sedang berjalan: tiket + rekaman aksi per langkah tetap. */
type Run = {
  ticket: RunTicket;
  log: InputLog;
  vals: number[];
  steps: number;
  /** Sisa waktu nyata yang belum diubah jadi langkah. */
  acc: number;
  /** Aksi yang menunggu langkah berikutnya: kiri, kanan, putar kiri, putar kanan, turun pelan, jatuh, simpan. */
  act: number[];
};
const newRun = (ticket: RunTicket): Run => ({
  ticket,
  log: new InputLog(LOG_SPEC.fields),
  vals: Array<number>(LOG_SPEC.fields).fill(0),
  steps: 0,
  acc: 0,
  act: Array<number>(LOG_SPEC.fields - 1).fill(0),
});

type Status = "ready" | "playing" | "paused" | "over";

interface Hud {
  score: number;
  lines: number;
  level: number;
  next: PieceType[];
  hold: PieceType | null;
  canHold: boolean;
}

const EMPTY_HUD: Hud = { score: 0, lines: 0, level: 1, next: [], hold: null, canHold: true };

/* ---------- warna: ikut variabel tema situs ---------- */

/** Warna dasar tiap bidak dalam CSS (untuk SVG pratinjau). L = jingga dari campuran kuning & merah. */
const CSS_COLOR: Record<PieceType, string> = {
  I: "var(--bb-5)",
  O: "var(--bb-1)",
  T: "var(--bb-3)",
  S: "var(--bb-2)",
  Z: "var(--bb-4)",
  J: "var(--accent)",
  L: "color-mix(in srgb, var(--bb-1) 55%, var(--bb-4))",
};

type RGB = [number, number, number];

function parseColor(s: string, fallback: RGB): RGB {
  const v = s.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((ch) => ch + ch).join("") : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(v);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return fallback;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as RGB;
const css = ([r, g, b]: RGB) => `rgb(${r} ${g} ${b})`;
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

interface Shades {
  face: string;
  edge: string;
  top: string;
  left: string;
  right: string;
  bottom: string;
}

/**
 * Bevel blok. Dipakai kanvas (warna jadi) dan SVG (lapisan putih/hitam
 * transparan di atas warna dasar), angkanya sama supaya keduanya serupa.
 */
const BEVEL = { edge: 0.5, top: 0.5, left: 0.28, right: 0.18, bottom: 0.34 };

function shadesOf(base: RGB): Shades {
  return {
    face: css(base),
    edge: css(mix(base, BLACK, BEVEL.edge)),
    top: css(mix(base, WHITE, BEVEL.top)),
    left: css(mix(base, WHITE, BEVEL.left)),
    right: css(mix(base, BLACK, BEVEL.right)),
    bottom: css(mix(base, BLACK, BEVEL.bottom)),
  };
}

interface Palette {
  piece: Record<PieceType, Shades>;
  field: string;
  grid: string;
  flash: string;
  ghost: Record<PieceType, string>;
}

function readPalette(): Palette {
  const st = getComputedStyle(document.documentElement);
  const v = (name: string, fb: RGB) => parseColor(st.getPropertyValue(name), fb);
  const amber = v("--bb-1", [245, 158, 11]);
  const red = v("--bb-4", [239, 68, 68]);
  const base: Record<PieceType, RGB> = {
    I: v("--bb-5", [6, 182, 212]),
    O: amber,
    T: v("--bb-3", [139, 92, 246]),
    S: v("--bb-2", [16, 185, 129]),
    Z: red,
    J: v("--accent", [29, 78, 216]),
    L: mix(amber, red, 0.45),
  };
  const card = v("--card", [255, 255, 255]);
  const accent = v("--accent", [29, 78, 216]);
  const fg = v("--fg", [17, 22, 28]);
  const field = mix(card, accent, 0.06);
  const piece = {} as Record<PieceType, Shades>;
  const ghost = {} as Record<PieceType, string>;
  for (const t of Object.keys(base) as PieceType[]) {
    piece[t] = shadesOf(base[t]);
    ghost[t] = css(base[t]);
  }
  return { piece, ghost, field: css(field), grid: css(mix(field, fg, 0.07)), flash: "#ffffff" };
}

/** Gambar satu blok berbevel di (px, py) berukuran c piksel. */
function drawBlock(ctx: CanvasRenderingContext2D, px: number, py: number, c: number, s: Shades) {
  ctx.fillStyle = s.edge;
  ctx.fillRect(px, py, c, c);
  const x0 = px + 1;
  const y0 = py + 1;
  const x1 = px + c - 1;
  const y1 = py + c - 1;
  const b = Math.max(2, Math.round(c * 0.17));
  const poly = (fill: string, pts: number[]) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
    ctx.closePath();
    ctx.fill();
  };
  poly(s.top, [x0, y0, x1, y0, x1 - b, y0 + b, x0 + b, y0 + b]);
  poly(s.left, [x0, y0, x0 + b, y0 + b, x0 + b, y1 - b, x0, y1]);
  poly(s.right, [x1, y0, x1, y1, x1 - b, y1 - b, x1 - b, y0 + b]);
  poly(s.bottom, [x0, y1, x0 + b, y1 - b, x1 - b, y1 - b, x1, y1]);
  ctx.fillStyle = s.face;
  ctx.fillRect(x0 + b, y0 + b, x1 - x0 - 2 * b, y1 - y0 - 2 * b);
}

/* ---------- komponen ---------- */

export default function Tetris() {
  const [status, setStatus] = useState<Status>("ready");
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [best, setBest] = useState(0);
  const [record, setRecord] = useState(false);
  const [cell, setCell] = useState(26);
  const [toast, setToast] = useState<{ id: number; big: string; small: string } | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<TetrisGame | null>(null);
  const runRef = useRef<Run | null>(null);
  const startingRef = useRef(false);
  const paletteRef = useRef<Palette | null>(null);
  const cellRef = useRef(26);
  const statusRef = useRef<Status>("ready");
  const bestRef = useRef(0);
  const reducedRef = useRef(false);
  const seen = useRef({ rev: -1, clear: null as unknown });
  const input = useRef({ left: false, right: false, dir: 0 as -1 | 0 | 1, das: 0, arr: 0, soft: false });

  const go = useCallback((s: Status) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // Rekor dari localStorage hanya ada di klien.
    setBest(b);
    tickets.warm();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedRef.current = mq.matches;
    const onMq = () => (reducedRef.current = mq.matches);
    mq.addEventListener("change", onMq);
    return () => mq.removeEventListener("change", onMq);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const P = (paletteRef.current ??= readPalette());
    const c = cellRef.current;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = COLS * c;
    const H = ROWS * c;
    ctx.fillStyle = P.field;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = P.grid;
    for (let x = 1; x < COLS; x++) ctx.fillRect(x * c, 0, 1, H);
    for (let y = 1; y < ROWS; y++) ctx.fillRect(0, y * c, W, 1);

    const g = gameRef.current;
    if (!g) return;
    for (let y = HIDDEN; y < TOTAL_ROWS; y++) {
      const row = g.board[y]!;
      for (let x = 0; x < COLS; x++) {
        const t = row[x];
        if (t) drawBlock(ctx, x * c, (y - HIDDEN) * c, c, P.piece[t]);
      }
    }

    // Kilatan baris yang dihapus: makin terang menjelang hilang.
    if (g.clearing.length) {
      const t = 1 - Math.max(0, g.clearTimer) / CLEAR_DELAY;
      ctx.fillStyle = P.flash;
      for (const y of g.clearing) {
        if (reducedRef.current) {
          ctx.globalAlpha = 0.7;
          ctx.fillRect(0, (y - HIDDEN) * c, W, c);
        } else {
          // Putih melebar dari tengah baris ke tepi.
          ctx.globalAlpha = 0.55 + 0.4 * t;
          const half = (W / 2) * Math.min(1, t * 1.6);
          ctx.fillRect(W / 2 - half, (y - HIDDEN) * c, half * 2, c);
        }
      }
      ctx.globalAlpha = 1;
    }

    const a = g.active;
    if (!a || g.over) return;
    const gy = g.ghostY();
    if (gy !== a.y) {
      ctx.strokeStyle = P.ghost[a.type];
      ctx.fillStyle = P.ghost[a.type];
      ctx.lineWidth = 2;
      for (const [cx, cy] of shapeOf(a.type, a.rot)) {
        const y = gy + cy - HIDDEN;
        if (y < 0) continue;
        const px = (a.x + cx) * c;
        ctx.globalAlpha = 0.14;
        ctx.fillRect(px + 1, y * c + 1, c - 2, c - 2);
        ctx.globalAlpha = 0.7;
        ctx.strokeRect(px + 2, y * c + 2, c - 4, c - 4);
      }
      ctx.globalAlpha = 1;
    }
    for (const [x, y] of g.cells()) {
      if (y < HIDDEN) continue;
      drawBlock(ctx, x * c, (y - HIDDEN) * c, c, P.piece[a.type]);
    }
  }, []);

  // Ukuran sel: bilangan bulat supaya grid tajam; dibatasi lebar wadah dan tinggi layar.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const byW = (el.clientWidth - 112 - 12 - 6) / COLS;
      const byH = (window.innerHeight - (coarse ? 270 : 190)) / ROWS;
      const c = Math.max(14, Math.min(30, Math.floor(Math.min(byW, byH))));
      cellRef.current = c;
      setCell(c);
      const cv = canvasRef.current;
      if (cv) {
        const dpr = window.devicePixelRatio || 1;
        cv.width = Math.round(COLS * c * dpr);
        cv.height = Math.round(ROWS * c * dpr);
        draw();
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [draw]);

  // Tema bisa berganti kapan saja: baca ulang palet lalu gambar lagi.
  useEffect(() => {
    const mo = new MutationObserver(() => {
      paletteRef.current = null;
      draw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    return () => mo.disconnect();
  }, [draw]);

  const syncHud = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    seen.current.rev = g.rev;
    setHud({
      score: g.score,
      lines: g.lines,
      level: g.level,
      next: g.queue.slice(0, 3),
      hold: g.hold,
      canHold: g.canHold,
    });
  }, []);

  const releaseAll = () => {
    const i = input.current;
    i.left = i.right = i.soft = false;
    i.dir = 0;
    const run = runRef.current;
    if (run) {
      run.act.fill(0);
      run.acc = 0;
    }
  };

  const start = useCallback(() => {
    if (startingRef.current) return;
    startingRef.current = true;
    // Tiket diambil lebih dulu (biasanya sudah siap): seed tiket -> urutan 7-bag ronde ini.
    void tickets.take().then((t) => {
      startingRef.current = false;
      gameRef.current = new TetrisGame(rng(t.seed));
      runRef.current = newRun(t);
      seen.current = { rev: -1, clear: null };
      releaseAll();
      setRecord(false);
      setToast(null);
      syncHud();
      go("playing");
    });
  }, [go, syncHud]);

  const finish = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    syncHud();
    go("over");
    if (g.score > bestRef.current) {
      setRecord(bestRef.current > 0);
      bestRef.current = g.score;
      setBest(g.score);
      store.set(BEST_KEY, String(g.score));
    }
    const r = runRef.current;
    if (r && g.score >= 1 && r.steps <= MAX_STEPS) void submitRun(r.ticket, { steps: r.steps, log: r.log.toString() });
    runRef.current = null;
  }, [go, syncHud]);

  const togglePause = useCallback(() => {
    const s = statusRef.current;
    if (s === "playing") {
      releaseAll();
      go("paused");
    } else if (s === "paused") go("playing");
  }, [go]);

  /* ---------- loop ---------- */
  useEffect(() => {
    if (status !== "playing") {
      draw();
      return;
    }
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      if (!g) return;
      const i = input.current;
      const run = runRef.current;
      // Langkah tetap (bukan frame-time): aksi pemain dipakai di awal langkah, persis seperti
      // pemutaran ulang server. DAS/ARR hanya menambah jumlah geser langkah itu.
      if (run) {
        run.acc += dt;
        while (run.acc >= STEP && !g.over) {
          run.acc -= STEP;
          if (i.dir) {
            i.das += STEP;
            if (i.das >= DAS) {
              i.arr += STEP;
              const f = i.dir < 0 ? 0 : 1;
              while (i.arr >= ARR) {
                i.arr -= ARR;
                if (run.act[f]! < LOG_SPEC.max[f]!) run.act[f]!++;
              }
            }
          }
          for (let f = 0; f < run.act.length; f++) run.vals[f] = run.act[f]!;
          run.vals[7] = i.soft ? 1 : 0;
          run.log.push(run.steps, run.vals);
          step(g, run.vals);
          run.act.fill(0);
          run.steps++;
        }
      }
      if (g.lastClear && g.lastClear !== seen.current.clear) {
        seen.current.clear = g.lastClear;
        const { count, points, levelUp } = g.lastClear;
        const names = ["", "Single", "Double", "Triple", "Tetris!"];
        setToast({
          id: now,
          big: levelUp ? `Level ${g.level}` : names[count]!,
          small: `+${points}`,
        });
      }
      if (g.rev !== seen.current.rev) syncHud();
      draw();
      if (g.over) {
        finish();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, finish, syncHud]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 900);
    return () => clearTimeout(id);
  }, [toast]);

  // Tab disembunyikan / jendela kehilangan fokus: jeda otomatis.
  useEffect(() => {
    const pause = () => {
      if (statusRef.current === "playing") {
        releaseAll();
        go("paused");
      }
    };
    const onVis = () => document.hidden && pause();
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [go]);

  /* ---------- aksi (dipakai keyboard, tombol, gestur) ---------- */
  /** Antrekan satu aksi untuk langkah simulasi berikutnya (sama persis dengan isi rekaman). */
  const queue = useCallback(
    (field: number) => {
      if (statusRef.current !== "playing") return;
      const run = runRef.current;
      if (!run) return;
      if (run.act[field]! < LOG_SPEC.max[field]!) run.act[field]!++;
      draw();
    },
    [draw],
  );

  const press = useCallback(
    (dir: -1 | 1) => {
      if (statusRef.current !== "playing") return;
      const i = input.current;
      if (dir < 0) i.left = true;
      else i.right = true;
      i.dir = dir;
      i.das = 0;
      i.arr = 0;
      const run = runRef.current;
      const f = dir < 0 ? 0 : 1;
      if (run && run.act[f]! < LOG_SPEC.max[f]!) run.act[f]!++;
    },
    [],
  );

  const release = useCallback((dir: -1 | 1) => {
    const i = input.current;
    if (dir < 0) i.left = false;
    else i.right = false;
    if (i.dir === dir) {
      // Arah lain masih ditahan: lanjutkan ke sana dengan DAS baru.
      const other = dir < 0 ? i.right : i.left;
      i.dir = other ? ((-dir) as -1 | 1) : 0;
      i.das = 0;
      i.arr = 0;
    }
  }, []);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const typing = (t: EventTarget | null) =>
      t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable);
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const s = statusRef.current;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (s === "ready" || s === "over") {
        if (k === "Enter" && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          start();
        }
        return;
      }
      if (k === "p" || k === "Escape") {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
      if (s !== "playing") return;
      const game = [" ", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "x", "z", "c", "Shift"];
      if (!game.includes(k)) return;
      e.preventDefault();
      if (e.repeat) return; // pengulangan diatur DAS/ARR sendiri
      switch (k) {
        case "ArrowLeft":
          return press(-1);
        case "ArrowRight":
          return press(1);
        case "ArrowDown":
          input.current.soft = true;
          return;
        case "ArrowUp":
        case "x":
          return queue(3);
        case "z":
          return queue(2);
        case " ":
          return queue(5);
        case "c":
        case "Shift":
          return queue(6);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") release(-1);
      else if (e.key === "ArrowRight") release(1);
      else if (e.key === "ArrowDown") input.current.soft = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [press, queue, release, start, togglePause]);

  /* ---------- gestur di papan ---------- */
  const gesture = useRef({ id: -1, x: 0, y: 0, sx: 0, sy: 0, t: 0, moved: false });
  const onPointerDown = (e: React.PointerEvent) => {
    if (statusRef.current !== "playing") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (g.id !== e.pointerId) return;
    const cellPx = cellRef.current;
    const run = runRef.current;
    while (Math.abs(e.clientX - g.x) >= cellPx) {
      const dir = e.clientX > g.x ? 1 : -1;
      const f = dir < 0 ? 0 : 1;
      if (run && run.act[f]! < LOG_SPEC.max[f]!) run.act[f]!++;
      g.x += dir * cellPx;
      g.moved = true;
    }
    // Seret pelan ke bawah = turun per sel (soft drop manual).
    while (e.clientY - g.y >= cellPx * 1.2) {
      if (run && run.act[4]! < LOG_SPEC.max[4]!) run.act[4]!++;
      g.y += cellPx * 1.2;
      g.moved = true;
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (g.id !== e.pointerId) return;
    g.id = -1;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    const dt = performance.now() - g.t;
    const fast = dt < 260;
    if (fast && dy > 48 && dy > Math.abs(dx) * 1.5) queue(5);
    else if (fast && dy < -48 && -dy > Math.abs(dx) * 1.5) queue(6);
    else if (!g.moved && Math.hypot(dx, dy) < 10 && dt < 350) queue(3);
  };

  const W = COLS * cell;
  const H = ROWS * cell;
  const playing = status === "playing";

  return (
    <div ref={wrapRef} className="flex w-[min(94vw,500px)] select-none flex-col gap-3">
      <style>{TETRIS_CSS}</style>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Tetris</div>
          <div className="text-left text-xs text-[var(--dim)]">Penuhi baris, jangan sampai menumpuk ke atas</div>
        </div>
        {status !== "ready" && (
          <button
            onClick={start}
            className="rounded text-xs text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Ulang
          </button>
        )}
      </div>

      <div className="flex items-start justify-center gap-3">
        {/* Papan */}
        <div
          className="tetris-frame relative shrink-0 touch-none rounded-[6px] border-[3px] p-0"
          style={{ width: W + 6, height: H + 6 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (gesture.current.id = -1)}
        >
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Papan Tetris, skor ${hud.score}, level ${hud.level}`}
            className="block rounded-[3px]"
            style={{ width: W, height: H }}
          />

          {toast && (
            <div key={toast.id} className="tetris-toast pointer-events-none absolute inset-x-0 top-[28%] text-center">
              <div className="font-display text-xl uppercase tracking-[0.12em] text-[var(--fg)]">{toast.big}</div>
              <div className="font-display text-sm tabular-nums text-[var(--accent)]">{toast.small}</div>
            </div>
          )}

          {status !== "playing" && (
            <div className="absolute inset-0 grid place-content-center gap-3 rounded-[3px] bg-[var(--card)]/92 p-4 text-center">
              {status === "ready" && (
                <>
                  <ReadyArt />
                  <p className="font-display text-lg uppercase tracking-[0.16em] text-[var(--fg)]">Siap?</p>
                  <OverlayButton onClick={start}>Mulai</OverlayButton>
                  <p className="text-[0.7rem] leading-relaxed text-[var(--dim)]">
                    <span className="pointer-coarse:hidden">Enter untuk mulai</span>
                    <span className="hidden pointer-coarse:inline">Ketuk putar · geser pindah · usap ke bawah jatuh</span>
                  </p>
                </>
              )}
              {status === "paused" && (
                <>
                  <p className="font-display text-lg uppercase tracking-[0.16em] text-[var(--fg)]">Jeda</p>
                  <OverlayButton onClick={togglePause}>Lanjut</OverlayButton>
                  <p className="text-[0.7rem] text-[var(--dim)] pointer-coarse:hidden">P / Esc</p>
                </>
              )}
              {status === "over" && (
                <>
                  <p className="font-display text-lg uppercase tracking-[0.16em] text-[var(--fg)]">Selesai</p>
                  <div>
                    <div className="font-display text-3xl tabular-nums text-[var(--fg)]">{hud.score.toLocaleString("id-ID")}</div>
                    <div className="mt-1 text-xs text-[var(--dim)]">
                      {record ? "Rekor baru!" : `Rekor ${best.toLocaleString("id-ID")}`} · {hud.lines} baris
                    </div>
                  </div>
                  <OverlayButton onClick={start}>Main lagi</OverlayButton>
                </>
              )}
            </div>
          )}
        </div>

        {/* Panel samping */}
        <div className="flex min-w-0 max-w-[150px] flex-1 flex-col gap-2">
          <Box label="Berikutnya">
            <div className="flex flex-col items-center gap-2 py-1">
              {[0, 1, 2].map((k) => (
                <div key={k} className="grid place-items-center" style={{ height: Math.round(cell * (k ? 0.6 : 0.8) * 2) }}>
                  {hud.next[k] && <Mini type={hud.next[k]} cell={Math.round(cell * (k ? 0.6 : 0.8))} />}
                </div>
              ))}
            </div>
          </Box>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => queue(6)}
            disabled={!playing}
            aria-label={hud.hold ? `Simpan: bidak ${hud.hold}` : "Simpan bidak"}
            className="tetris-box block w-full rounded-[6px] border-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-default"
          >
            <BoxLabel>Simpan</BoxLabel>
            <div className="grid place-items-center py-1.5" style={{ height: Math.round(cell * 0.8 * 2) + 12 }}>
              {hud.hold && (
                <div style={{ opacity: hud.canHold ? 1 : 0.35 }}>
                  <Mini type={hud.hold} cell={Math.round(cell * 0.8)} />
                </div>
              )}
            </div>
          </button>

          <div className="tetris-box divide-y-2 overflow-hidden rounded-[6px] border-2">
            <Stat label="Level" value={hud.level} />
            <Stat label="Skor" value={hud.score} />
            <Stat label="Baris" value={hud.lines} />
            <Stat label="Rekor" value={Math.max(best, hud.score)} dim />
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={togglePause}
            disabled={status !== "playing" && status !== "paused"}
            className="flex items-center justify-center gap-2 rounded-[6px] py-1.5 font-display text-xs uppercase tracking-[0.18em] text-[var(--dim)] hover:text-[var(--fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-40"
          >
            <span aria-hidden className="h-[3px] w-2 bg-current" />
            {status === "paused" ? "Lanjut" : "Jeda"}
            <span aria-hidden className="h-[3px] w-2 bg-current" />
          </button>
        </div>
      </div>

      {/* Tombol layar sentuh */}
      <div className="hidden grid-cols-[1fr_1fr_1fr_12px_1fr_1fr_1fr] gap-1.5 pointer-coarse:grid">
        <PadButton label="Kiri" onDown={() => press(-1)} onUp={() => release(-1)}>
          <Icon d="M15 5 L8 12 L15 19" />
        </PadButton>
        <PadButton label="Turun pelan" onDown={() => (input.current.soft = playing)} onUp={() => (input.current.soft = false)}>
          <Icon d="M5 9 L12 16 L19 9" />
        </PadButton>
        <PadButton label="Kanan" onDown={() => press(1)} onUp={() => release(1)}>
          <Icon d="M9 5 L16 12 L9 19" />
        </PadButton>
        <span />
        <PadButton label="Putar kiri" onDown={() => queue(2)}>
          <Icon d="M9 4 L5 8 L9 12 M5 8 H14 A5 5 0 0 1 14 18 H9" />
        </PadButton>
        <PadButton label="Putar kanan" onDown={() => queue(3)}>
          <Icon d="M15 4 L19 8 L15 12 M19 8 H10 A5 5 0 0 0 10 18 H15" />
        </PadButton>
        <PadButton label="Jatuhkan" onDown={() => queue(5)}>
          <Icon d="M12 4 V15 M7 10 L12 15 L17 10 M6 20 H18" />
        </PadButton>
      </div>

      <p className="text-center text-[0.7rem] leading-relaxed text-[var(--dim)] pointer-coarse:hidden">
        <Kbd>← →</Kbd> geser · <Kbd>↑</Kbd>/<Kbd>X</Kbd> <Kbd>Z</Kbd> putar · <Kbd>↓</Kbd> turun · <Kbd>Spasi</Kbd> jatuh ·{" "}
        <Kbd>C</Kbd> simpan · <Kbd>P</Kbd> jeda
      </p>
    </div>
  );
}

const TETRIS_CSS = `
.tetris-frame { border-color: color-mix(in oklab, var(--fg) 62%, var(--bg)); background: var(--card); }
.tetris-box { border-color: color-mix(in oklab, var(--fg) 62%, var(--bg)); background: color-mix(in oklab, var(--card) 94%, var(--accent)); }
.tetris-box > * + * { border-color: color-mix(in oklab, var(--fg) 62%, var(--bg)); }
@keyframes tetris-pop {
  0% { opacity: 0; transform: translateY(6px) scale(0.9); }
  18% { opacity: 1; transform: translateY(0) scale(1.04); }
  70% { opacity: 1; transform: translateY(-4px) scale(1); }
  100% { opacity: 0; transform: translateY(-10px) scale(1); }
}
.tetris-toast { animation: tetris-pop 0.9s ease-out both; text-shadow: 0 1px 0 var(--card), 0 0 6px var(--card); }
@media (prefers-reduced-motion: reduce) { .tetris-toast { animation: none; } }
`;

/** Pratinjau bidak dalam SVG; bevel = lapisan putih/hitam transparan di atas warna tema. */
function Mini({ type, cell }: { type: PieceType; cell: number }) {
  const cells = shapeOf(type, 0);
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX + 1;
  const h = Math.max(...ys) - minY + 1;
  const b = 0.17;
  const e = 1 / Math.max(cell, 8); // garis tepi 1 px dalam satuan sel
  return (
    <svg width={w * cell} height={h * cell} viewBox={`0 0 ${w} ${h}`} aria-hidden shapeRendering="crispEdges">
      {cells.map(([cx, cy]) => {
        const x = cx - minX;
        const y = cy - minY;
        const x0 = x + e;
        const y0 = y + e;
        const x1 = x + 1 - e;
        const y1 = y + 1 - e;
        return (
          <g key={`${cx},${cy}`}>
            <rect x={x} y={y} width={1} height={1} style={{ fill: CSS_COLOR[type] }} />
            <rect x={x} y={y} width={1} height={1} fill="#000" opacity={BEVEL.edge} />
            <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} style={{ fill: CSS_COLOR[type] }} />
            <polygon points={`${x0},${y0} ${x1},${y0} ${x1 - b},${y0 + b} ${x0 + b},${y0 + b}`} fill="#fff" opacity={BEVEL.top} shapeRendering="auto" />
            <polygon points={`${x0},${y0} ${x0 + b},${y0 + b} ${x0 + b},${y1 - b} ${x0},${y1}`} fill="#fff" opacity={BEVEL.left} shapeRendering="auto" />
            <polygon points={`${x1},${y0} ${x1},${y1} ${x1 - b},${y1 - b} ${x1 - b},${y0 + b}`} fill="#000" opacity={BEVEL.right} shapeRendering="auto" />
            <polygon points={`${x0},${y1} ${x0 + b},${y1 - b} ${x1 - b},${y1 - b} ${x1},${y1}`} fill="#000" opacity={BEVEL.bottom} shapeRendering="auto" />
          </g>
        );
      })}
    </svg>
  );
}

/** Ilustrasi kecil di layar awal: tumpukan bidak dengan satu baris nyaris penuh. */
function ReadyArt() {
  // 9 x 6 sel: baris bawah penuh kecuali sumur di kanan, I tegak sedang jatuh ke sumur.
  const layout: [PieceType, number, number][] = [
    ["J", 0, 4], ["J", 0, 5], ["J", 1, 5], ["J", 2, 5],
    ["S", 3, 5], ["S", 4, 5], ["S", 4, 4], ["S", 5, 4],
    ["L", 5, 5], ["L", 6, 5], ["L", 7, 5], ["L", 7, 4],
    ["T", 1, 3], ["T", 2, 3], ["T", 3, 3], ["T", 2, 4],
    ["I", 8, 0], ["I", 8, 1], ["I", 8, 2], ["I", 8, 3],
  ];
  return (
    <svg width={126} height={84} viewBox="0 0 9 6" aria-hidden className="mx-auto">
      {layout.map(([t, x, y]) => (
        <g key={`${x},${y}`}>
          <rect x={x} y={y} width={1} height={1} style={{ fill: CSS_COLOR[t] }} />
          <rect x={x} y={y} width={1} height={1} fill="none" stroke="#000" strokeOpacity={0.45} strokeWidth={0.08} />
          <polygon points={`${x + 0.05},${y + 0.05} ${x + 0.95},${y + 0.05} ${x + 0.8},${y + 0.2} ${x + 0.2},${y + 0.2}`} fill="#fff" opacity={0.5} />
          <polygon points={`${x + 0.05},${y + 0.95} ${x + 0.2},${y + 0.8} ${x + 0.8},${y + 0.8} ${x + 0.95},${y + 0.95}`} fill="#000" opacity={0.3} />
        </g>
      ))}
    </svg>
  );
}

function BoxLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2 pt-1.5 font-display text-[0.62rem] uppercase tracking-[0.18em] text-[var(--dim)]">{children}</div>
  );
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tetris-box rounded-[6px] border-2">
      <BoxLabel>{label}</BoxLabel>
      {children}
    </div>
  );
}

function Stat({ label, value, dim }: { label: string; value: number; dim?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-2 py-1.5">
      <span className="font-display text-[0.62rem] uppercase tracking-[0.14em] text-[var(--dim)]">{label}</span>
      <span className={`font-display text-sm tabular-nums ${dim ? "text-[var(--dim)]" : "text-[var(--fg)]"}`}>
        {value.toLocaleString("id-ID")}
      </span>
    </div>
  );
}

function OverlayButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto rounded-full bg-[var(--accent)] px-6 py-2 font-display text-xs uppercase tracking-[0.18em] text-[var(--bg)] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      {children}
    </button>
  );
}

function PadButton({ label, onDown, onUp, children }: { label: string; onDown: () => void; onUp?: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onDown();
      }}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      onContextMenu={(e) => e.preventDefault()}
      className="tetris-box grid h-12 touch-none place-items-center rounded-[8px] border-2 text-[var(--fg)] active:translate-y-px active:brightness-95"
    >
      {children}
    </button>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-[var(--line)] px-1 py-px font-sans text-[0.65rem] text-[var(--fg)]">{children}</kbd>
  );
}

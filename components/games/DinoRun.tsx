"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InputLog } from "@/lib/inputlog";
import { NextTicket } from "@/lib/nextticket";
import { submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  CACTUS_LARGE,
  CACTUS_SMALL,
  CLOUD,
  DINO_STAND,
  DINO_X,
  GROUND_Y,
  LOG_SPEC,
  PTERO_DOWN,
  PTERO_UP,
  PX,
  WORLD_H,
  createWorld,
  dinoSprite,
  pteroFrame,
  scoreOf,
  spriteH,
  stepLogged,
  type Input,
  type Sprite,
  type World,
} from "@/lib/dinorun";

const BEST_KEY = "dinorun-best";
/** Jeda setelah tabrakan sebelum tombol boleh memulai ulang (hindari restart tak sengaja). */
const RESTART_DELAY = 500;
const NIGHT_EVERY = 700;
/** Lama malam dalam bingkai (12 detik). */
const NIGHT_FRAMES = 720;

type Phase = "ready" | "running" | "paused" | "over";

/** Tiket papan peringkat diambil lebih awal supaya ronde bisa langsung mulai dari seed server. */
const tickets = new NextTicket("dinorun");

/* ----------------------------------------------------------- huruf piksel */

const GLYPHS: Record<string, Sprite> = {
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
};

/* ------------------------------------------------------------------ warna */

type RGB = [number, number, number];
function hexRgb(s: string, fallback: RGB): RGB {
  const m = s.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  let h = m[1]!;
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB) => `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;

function readTheme(): { fg: RGB; bg: RGB } {
  const cs = getComputedStyle(document.documentElement);
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    fg: hexRgb(cs.getPropertyValue("--fg"), dark ? [238, 242, 246] : [17, 22, 28]),
    bg: hexRgb(cs.getPropertyValue("--card"), dark ? [20, 27, 35] : [255, 255, 255]),
  };
}

/* ------------------------------------------------------------- gambar */

type Runs = [number, number, number][];
const runCache = new WeakMap<Sprite, Runs>();
/** Baris sprite dipecah jadi potongan horizontal: lebih sedikit fillRect. */
function runsOf(s: Sprite): Runs {
  let r = runCache.get(s);
  if (r) return r;
  r = [];
  s.forEach((row, j) => {
    let i = 0;
    while (i < row.length) {
      if (row[i] !== "#") {
        i++;
        continue;
      }
      const start = i;
      while (row[i] === "#") i++;
      r!.push([start, j, i - start]);
    }
  });
  runCache.set(s, r);
  return r;
}

/** Gambar sprite di koordinat dunia; tepi tiap piksel dibulatkan ke piksel layar. */
function paintSprite(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number, k: number, unit = PX) {
  for (const [i, j, len] of runsOf(s)) {
    const x0 = Math.round((x + i * unit) * k);
    const y0 = Math.round((y + j * unit) * k);
    ctx.fillRect(x0, y0, Math.round((x + (i + len) * unit) * k) - x0, Math.round((y + (j + 1) * unit) * k) - y0);
  }
}

function paintText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, k: number, unit: number) {
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) paintSprite(ctx, g, cx, y, k, unit);
    cx += 6 * unit;
  }
}
const textWidth = (text: string, unit: number) => text.length * 6 * unit - unit;

/** Hash bilangan bulat -> [0, 1) untuk pola tanah yang stabil saat bergulir. */
const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

function paintGround(ctx: CanvasRenderingContext2D, W: number, dist: number, k: number) {
  const lineY = GROUND_Y - 3;
  const r = (v: number) => Math.round(v * k);
  const SEG = 24;
  const first = Math.floor(dist / SEG);
  for (let n = first; n * SEG - dist < W; n++) {
    const x = n * SEG - dist;
    const h = hash(n);
    // Garis tanah: kebanyakan datar, sesekali gundukan atau cekungan 1 piksel.
    const dy = h < 0.12 ? -1.5 : h > 0.92 ? 1.5 : 0;
    ctx.fillRect(r(x), r(lineY + dy), r(x + SEG) - r(x), Math.max(1, r(lineY + dy + 1.5) - r(lineY + dy)));
    if (dy !== 0) {
      // Tepi gundukan menyambung ke garis.
      ctx.fillRect(r(x), r(Math.min(lineY, lineY + dy)), Math.max(1, r(1.5)), Math.max(1, r(Math.abs(dy) + 1.5)));
      ctx.fillRect(r(x + SEG - 1.5), r(Math.min(lineY, lineY + dy)), Math.max(1, r(1.5)), Math.max(1, r(Math.abs(dy) + 1.5)));
    }
    // Kerikil di bawah garis.
    const h2 = hash(n * 7 + 3);
    if (h2 < 0.55) {
      const px = x + h2 * 40;
      const py = lineY + 4 + Math.floor(hash(n * 13) * 3) * 2.5;
      const len = 1.5 + Math.floor(hash(n * 17) * 3) * 1.5;
      ctx.fillRect(r(px), r(py), Math.max(1, r(px + len) - r(px)), Math.max(1, r(py + 1.5) - r(py)));
    }
  }
}

type Cloud = { x: number; y: number };
type Fx = {
  clouds: Cloud[];
  stars: Cloud[];
  /** 0 = siang, 1 = malam (warna terbalik). */
  night: number;
  nightLeft: number;
  /** Bingkai tersisa untuk kedip skor kelipatan 100. */
  flash: number;
  flashScore: number;
  lastScore: number;
};

function drawFrame(
  ctx: CanvasRenderingContext2D,
  k: number,
  W: number,
  w: World,
  fx: Fx,
  theme: { fg: RGB; bg: RGB },
  best: number,
  phase: Phase,
  reduce: boolean,
) {
  const fg = mixRgb(theme.fg, theme.bg, fx.night);
  const bg = mixRgb(theme.bg, theme.fg, fx.night);
  ctx.fillStyle = css(bg);
  ctx.fillRect(0, 0, Math.round(W * k), Math.round(WORLD_H * k));

  // Langit malam: bulan sabit dan bintang, muncul bersama inversi.
  if (fx.night > 0.02) {
    ctx.globalAlpha = fx.night;
    ctx.fillStyle = css(fg);
    for (const s of fx.stars) ctx.fillRect(Math.round(s.x * k), Math.round(s.y * k), Math.max(1, Math.round(1.5 * k)), Math.max(1, Math.round(1.5 * k)));
    const mx = W - 110;
    ctx.beginPath();
    ctx.arc(mx * k, 30 * k, 9 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(bg);
    ctx.beginPath();
    ctx.arc((mx + 5) * k, 27 * k, 8 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = css(mixRgb(bg, fg, 0.28));
  for (const c of fx.clouds) paintSprite(ctx, CLOUD, c.x, c.y, k, 1.75);

  ctx.fillStyle = css(fg);
  paintGround(ctx, W, w.distance, k);

  for (const o of w.obstacles) {
    if (o.kind === "ptero") {
      paintSprite(ctx, pteroFrame(w.time) ? PTERO_DOWN : PTERO_UP, o.x, o.y, k);
    } else {
      const s = o.kind === "small" ? CACTUS_SMALL : CACTUS_LARGE;
      const sw = o.w / o.size;
      for (let i = 0; i < o.size; i++) paintSprite(ctx, s, o.x + i * sw, o.y, k);
    }
  }

  const d = w.dino;
  const sprite = phase === "ready" ? DINO_STAND : dinoSprite(d, w.time, w.crashed);
  paintSprite(ctx, sprite, DINO_X, GROUND_Y - spriteH(sprite) - d.lift, k);

  // Skor: "HI 00420  00117", kedip saat melewati kelipatan 100.
  const U = 1.5;
  const score = scoreOf(w);
  const pad = (n: number) => String(Math.min(99999, n)).padStart(5, "0");
  const cur = pad(fx.flash > 0 ? fx.flashScore : score);
  const showCur = fx.flash <= 0 || reduce || Math.floor(fx.flash / 12) % 2 === 1;
  const right = W - 10;
  const curX = right - textWidth(cur, U);
  if (showCur) paintText(ctx, cur, curX, 8, k, U);
  if (best > 0) {
    const hi = `HI ${pad(best)}`;
    ctx.fillStyle = css(mixRgb(bg, fg, 0.62));
    paintText(ctx, hi, curX - 6 * U * 2 - textWidth(hi, U), 8, k, U);
  }

  if (phase === "over") {
    ctx.fillStyle = css(fg);
    const t = "GAME OVER";
    const u = 2;
    paintText(ctx, t, (W - textWidth(t, u)) / 2, 38, k, u);
  }
}

/* -------------------------------------------------------------- komponen */

export default function DinoRun() {
  const [phase, setPhase] = useState<Phase>("ready");
  const [best, setBest] = useState(0);
  const [last, setLast] = useState(0);
  const [nightUi, setNightUi] = useState(false);
  const [loading, setLoading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<Phase>("ready");
  const bestRef = useRef(0);
  const widthRef = useRef(600);
  const worldRef = useRef<World>(createWorld(600, 1));
  const input = useRef<Input>({ jumpHeld: false, downHeld: false });
  /** Jumlah tekan lompat kumulatif ronde ini (masuk rekaman; stepLogged menekan saat naik). */
  const presses = useRef(0);
  // Rekaman ronde untuk papan peringkat: tiket, input per bingkai, dan jumlah bingkai.
  const ticketRef = useRef<RunTicket | null>(null);
  const logRef = useRef(new InputLog(LOG_SPEC.fields, LOG_SPEC.init));
  const stepsRef = useRef(0);
  const starting = useRef(false);
  const overAt = useRef(0);
  const fxRef = useRef<Fx>({ clouds: [], stars: [], night: 0, nightLeft: 0, flash: 0, flashScore: 0, lastScore: 0 });

  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
    tickets.warm();
  }, []);

  const setP = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const start = useCallback(() => {
    if (starting.current) return;
    starting.current = true;
    setLoading(true);
    // Biasanya tiket sudah siap (diambil lebih awal); kalau belum, tunggu sebentar.
    void tickets.take().then((t) => {
      starting.current = false;
      setLoading(false);
      ticketRef.current = t;
      worldRef.current = createWorld(widthRef.current, t.seed);
      logRef.current = new InputLog(LOG_SPEC.fields, LOG_SPEC.init);
      stepsRef.current = 0;
      // Tekan pertama yang memulai ronde langsung jadi lompatan.
      presses.current = 1;
      const fx = fxRef.current;
      fx.night = 0;
      fx.nightLeft = 0;
      fx.flash = 0;
      fx.lastScore = 0;
      setNightUi(false);
      phaseRef.current = "running";
      setPhase("running");
    });
  }, []);

  /** Tombol lompat / ketuk: mulai, lanjut, lompat, atau ulang. */
  const jumpDown = useCallback(() => {
    const ph = phaseRef.current;
    input.current.jumpHeld = true;
    if (ph === "ready") start();
    else if (ph === "running") presses.current++;
    else if (ph === "paused") {
      phaseRef.current = "running";
      setPhase("running");
    } else if (ph === "over" && performance.now() - overAt.current > RESTART_DELAY) start();
  }, [start]);

  // ---- loop ----
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    let theme = readTheme();
    const mo = new MutationObserver(() => {
      theme = readTheme();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fx = fxRef.current;
    fx.stars = Array.from({ length: 7 }, (_, i) => ({ x: 40 + i * 83 + ((i * 37) % 29), y: 12 + ((i * 53) % 55) }));

    const crash = (w: World) => {
      const score = scoreOf(w);
      overAt.current = performance.now();
      input.current.jumpHeld = false;
      setLast(score);
      if (score > bestRef.current) {
        bestRef.current = score;
        setBest(score);
        store.set(BEST_KEY, String(score));
      }
      const t = ticketRef.current;
      ticketRef.current = null;
      if (t && score > 0) void submitRun(t, { steps: stepsRef.current, log: logRef.current.toString() });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(40);
      phaseRef.current = "over";
      setPhase("over");
    };

    const nightRef = { current: false };
    fx.clouds = [
      { x: 130, y: 30 },
      { x: 390, y: 56 },
    ];
    let raf = 0;
    let prev = 0;
    let acc = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const elapsed = prev ? Math.min(now - prev, 100) : 0;
      prev = now;
      const w = worldRef.current;
      const W = widthRef.current;
      const reduce = mq.matches;

      if (phaseRef.current === "running") {
        // Langkah tetap 60 Hz: fisika sama di layar 60/120/144 Hz.
        acc += elapsed / (1000 / 60);
        while (acc >= 1 && phaseRef.current === "running") {
          acc -= 1;
          const v = [
            input.current.jumpHeld ? 1 : 0,
            input.current.downHeld ? 1 : 0,
            presses.current,
            widthRef.current === 600 ? 1 : 0,
          ];
          logRef.current.push(stepsRef.current++, v);
          if (stepLogged(w, v)) {
            crash(w);
            break;
          }
          for (const c of fx.clouds) c.x -= w.speed * 0.12;
          fx.clouds = fx.clouds.filter((c) => c.x > -60);
          const lastCloud = fx.clouds[fx.clouds.length - 1];
          if (!lastCloud || lastCloud.x < W - 120 - hash(Math.floor(w.distance)) * 260) {
            fx.clouds.push({ x: W + 10, y: 18 + hash(Math.floor(w.time)) * 52 });
          }
          const score = scoreOf(w);
          if (Math.floor(score / 100) > Math.floor(fx.lastScore / 100)) {
            fx.flash = 48;
            fx.flashScore = Math.floor(score / 100) * 100;
          }
          if (score >= NIGHT_EVERY && Math.floor(score / NIGHT_EVERY) > Math.floor(fx.lastScore / NIGHT_EVERY)) {
            fx.nightLeft = NIGHT_FRAMES;
          }
          fx.lastScore = score;
          if (fx.flash > 0) fx.flash--;
          if (fx.nightLeft > 0) fx.nightLeft--;
          const target = fx.nightLeft > 0 ? 1 : 0;
          fx.night = reduce ? target : fx.night + Math.sign(target - fx.night) * Math.min(Math.abs(target - fx.night), 1 / 24);
          if ((fx.night > 0.5) !== nightRef.current) {
            nightRef.current = fx.night > 0.5;
            setNightUi(nightRef.current);
          }
        }
      } else {
        acc = 0;
      }

      const cw = cv.clientWidth;
      if (!cw) return;
      // Dunia lebih sempit di layar kecil supaya dino tidak terlalu mungil.
      const nextW = cw < 440 ? 420 : 600;
      // Lebar dunia ikut rekaman: stepLogged memakainya mulai bingkai berikutnya.
      if (nextW !== widthRef.current) widthRef.current = nextW;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(cw * dpr);
      const ph = Math.round((cw * WORLD_H) / widthRef.current * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      drawFrame(ctx, pw / widthRef.current, widthRef.current, w, fx, theme, bestRef.current, phaseRef.current, reduce);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
    };
  }, []);

  // ---- papan ketik & blur ----
  useEffect(() => {
    const isJump = (k: string) => k === " " || k === "arrowup" || k === "w";
    const isDown = (k: string) => k === "arrowdown" || k === "s";
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const k = e.key.toLowerCase();
      if (el?.tagName === "BUTTON" && (k === " " || k === "enter")) return;
      if (isJump(k)) {
        e.preventDefault();
        if (!e.repeat) jumpDown();
      } else if (isDown(k)) {
        if (phaseRef.current === "running") e.preventDefault();
        input.current.downHeld = true;
      } else if (k === "enter" && phaseRef.current === "over") {
        e.preventDefault();
        jumpDown();
      } else if ((k === "p" || k === "escape") && phaseRef.current === "running") {
        setP("paused");
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (isJump(k)) input.current.jumpHeld = false;
      else if (isDown(k)) input.current.downHeld = false;
    };
    const away = () => {
      input.current.jumpHeld = false;
      input.current.downHeld = false;
      if (phaseRef.current === "running") setP("paused");
    };
    const vis = () => {
      if (document.hidden) away();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", away);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", away);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [jumpDown, setP]);

  // ---- sentuh: ketuk = lompat (tahan = lebih tinggi), geser ke bawah = merunduk ----
  const touch = useRef<{ id: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touch.current = { id: e.pointerId, y: e.clientY };
    jumpDown();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    if (e.clientY - t.y > 22) {
      input.current.jumpHeld = false;
      input.current.downHeld = true;
    }
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    touch.current = null;
    input.current.jumpHeld = false;
    input.current.downHeld = false;
  };

  const ink = nightUi ? "var(--card)" : "var(--fg)";

  return (
    <div className="flex w-[min(94vw,560px)] flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Dino Run</div>
          <div className="text-left text-xs text-[var(--dim)]">Lompati kaktus, hindari pterodaktil</div>
        </div>
        {phase === "running" && (
          <button
            type="button"
            onClick={() => setP("paused")}
            className="rounded-full border border-[var(--line)] px-3 py-1 text-xs text-[var(--dim)] outline-none hover:text-[var(--fg)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            Jeda
          </button>
        )}
      </div>

      <div
        role="application"
        aria-label="Dino Run. Spasi atau panah atas untuk melompat, tahan untuk lompat lebih tinggi, panah bawah untuk merunduk. Layar sentuh: ketuk untuk melompat, geser ke bawah untuk merunduk."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative w-full touch-none select-none overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <canvas ref={canvasRef} width={600} height={150} aria-hidden="true" className="block w-full" style={{ imageRendering: "pixelated" }} />

        {phase === "ready" && (
          <p className="pointer-events-none absolute inset-x-0 top-[30%] text-center text-xs text-[var(--dim)]">
            {loading ? (
              "Menyiapkan…"
            ) : (
              <>
                <span className="hidden sm:inline">Tekan Spasi untuk mulai</span>
                <span className="sm:hidden">Ketuk untuk mulai</span>
              </>
            )}
          </p>
        )}

        {phase === "paused" && (
          <div className="absolute inset-0 grid place-content-center gap-2 bg-[color-mix(in_srgb,var(--card)_72%,transparent)] text-center">
            <p className="font-display text-base uppercase tracking-[0.16em] text-[var(--fg)]">Jeda</p>
            <p className="text-xs text-[var(--dim)]">Spasi atau ketuk untuk lanjut</p>
          </div>
        )}

        {phase === "over" && (
          <button
            type="button"
            onClick={start}
            aria-label={`Main lagi. Skor ${last}`}
            style={{ color: ink }}
            className="absolute left-1/2 top-[52%] grid size-10 -translate-x-1/2 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <RestartPixel />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-[var(--dim)]">
        <span className="hidden sm:inline">
          <Kbd>Spasi</Kbd>/<Kbd>↑</Kbd> lompat (tahan = lebih tinggi) · <Kbd>↓</Kbd> merunduk · <Kbd>P</Kbd> jeda
        </span>
        <span className="sm:hidden">Ketuk = lompat · geser ke bawah = merunduk</span>
        {phase === "over" && (
          <span>
            Skor <b className="font-display text-[var(--fg)] tabular-nums">{last}</b>
            {last > 0 && last >= best ? " · rekor baru" : ""}
          </span>
        )}
      </div>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-[var(--line)] px-1 font-sans text-[0.68rem] text-[var(--fg)]">{children}</kbd>;
}

/** Ikon ulang gaya piksel (panah melingkar), digambar per kotak. */
function RestartPixel() {
  const rows = [
    "....####..#.",
    "..##....###.",
    ".#.....####.",
    ".#..........",
    "#...........",
    "#...........",
    "#..........#",
    "#..........#",
    ".#........#.",
    ".#........#.",
    "..##....##..",
    "....####....",
  ];
  const cells: [number, number][] = [];
  rows.forEach((r, y) => [...r].forEach((c, x) => c === "#" && cells.push([x, y])));
  return (
    <svg viewBox="0 0 12 12" className="size-8" aria-hidden="true" shapeRendering="crispEdges" fill="currentColor">
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />
      ))}
    </svg>
  );
}

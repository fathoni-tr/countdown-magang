"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  KEY_DIR,
  SIZES,
  SPEEDS,
  VEC,
  createGame,
  encodeTurn,
  enqueue,
  seededRandom,
  swipeDir,
  tick,
  type Dir,
  type Game,
  type Point,
  type SizeId,
  type SpeedId,
} from "@/lib/snake";

const PREFS_KEY = "snake-prefs";
const bestKey = (p: Prefs) => `snake-best-${p.size}-${p.speed}${p.wrap ? "-tembus" : ""}`;

type Phase = "ready" | "running" | "paused" | "over";
type Prefs = { speed: SpeedId; size: SizeId; wrap: boolean };
const DEFAULT_PREFS: Prefs = { speed: "normal", size: "sedang", wrap: false };

function parsePrefs(raw: string | null): Prefs {
  try {
    const p = JSON.parse(raw ?? "") as Partial<Prefs>;
    return {
      speed: p.speed && p.speed in SPEEDS ? p.speed : DEFAULT_PREFS.speed,
      size: p.size && p.size in SIZES ? p.size : DEFAULT_PREFS.size,
      wrap: p.wrap === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

const newGame = (p: Prefs) => createGame(SIZES[p.size].w, SIZES[p.size].h, p.wrap);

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
const lerpRgb = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: RGB, alpha = 1) =>
  `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${alpha})`;

type Palette = { a: string; b: string; body: RGB; tail: RGB; shade: RGB; shadow: string; pupil: string };

/** Warna diambil dari variabel tema situs; papan = dua nada --card yang berdekatan. */
function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const dark = document.documentElement.dataset.theme === "dark";
  const card = hexRgb(cs.getPropertyValue("--card"), dark ? [20, 27, 35] : [255, 255, 255]);
  const line = hexRgb(cs.getPropertyValue("--line"), dark ? [35, 45, 56] : [222, 227, 233]);
  const accent = hexRgb(cs.getPropertyValue("--accent"), dark ? [109, 155, 255] : [29, 78, 216]);
  return {
    a: css(card),
    b: css(lerpRgb(card, line, dark ? 0.55 : 0.48)),
    body: accent,
    tail: lerpRgb(accent, card, 0.35),
    shade: lerpRgb(accent, [0, 0, 0], 0.35),
    shadow: dark ? "rgba(0, 0, 0, 0.42)" : "rgba(17, 22, 28, 0.13)",
    pupil: "#11161c",
  };
}

/* ------------------------------------------------------------- gambar */

/**
 * Titik-titik tulang ular dalam satuan sel (pusat sel = +0.5). Kepala meluncur
 * dari sel lama ke sel baru sepanjang `t`, badan mengikuti pusat sel, ekor
 * ditarik dari sel lama. Hasilnya garis tebal yang mulus tanpa memotong sudut.
 */
function bodyPoints(g: Game, t: number): Point[] {
  const n = g.snake.length;
  const v = VEC[g.dir];
  const h0 = g.prev[0]!;
  const pts: Point[] = [{ x: h0.x + 0.5 + v.x * t, y: h0.y + 0.5 + v.y * t }];
  for (let i = 1; i < n; i++) pts.push({ x: g.snake[i]!.x + 0.5, y: g.snake[i]!.y + 0.5 });
  if (!g.grew && g.prev.length === n) {
    const a = g.prev[n - 1]!;
    const b = g.snake[n - 1]!;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    if (dx > 1) dx -= g.w;
    if (dx < -1) dx += g.w;
    if (dy > 1) dy -= g.h;
    if (dy < -1) dy += g.h;
    pts.push({ x: a.x + 0.5 + dx * t, y: a.y + 0.5 + dy * t });
  }
  // Mode tembus: buka lipatan supaya tiap titik bertetangga dengan sebelumnya;
  // salinan bergeser satu papan menggambar bagian yang keluar tepi.
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[i - 1]!;
    p.x += Math.round((q.x - p.x) / g.w) * g.w;
    p.y += Math.round((q.y - p.y) / g.h) * g.h;
  }
  return pts;
}

function paintApple(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, scale: number) {
  if (scale <= 0.02) return;
  const r = cell * 0.34 * scale;
  ctx.fillStyle = "rgba(17, 22, 28, 0.16)";
  ctx.beginPath();
  ctx.ellipse(x, y + cell * 0.3 * scale, r * 0.85, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  // Badan: dua lingkaran bertumpuk = lekuk di atas.
  ctx.fillStyle = "#e5432d";
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y + r * 0.04, r * 0.8, 0, Math.PI * 2);
  ctx.arc(x + r * 0.32, y + r * 0.04, r * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y + r * 0.2, r * 0.86, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.45, y - r * 0.18, r * 0.16, r * 0.26, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // Tangkai dan daun.
  ctx.strokeStyle = "#6b4226";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.6);
  ctx.quadraticCurveTo(x + r * 0.04, y - r * 0.95, x + r * 0.18, y - r * 1.1);
  ctx.stroke();
  ctx.fillStyle = "#3f9b4a";
  ctx.beginPath();
  ctx.ellipse(x + r * 0.5, y - r * 0.92, r * 0.36, r * 0.16, -0.45, 0, Math.PI * 2);
  ctx.fill();
}

function paintSnake(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  cell: number,
  pal: Palette,
  dir: Dir,
  dead: boolean,
) {
  const lw = cell * 0.72;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Bayangan jatuh tipis di bawah badan.
  ctx.strokeStyle = pal.shadow;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y + cell * 0.1);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y + cell * 0.1);
  ctx.stroke();

  // Badan: ruas per ruas dari ekor ke kepala, makin pudar ke arah ekor.
  const n = pts.length;
  for (let i = n - 2; i >= 0; i--) {
    const a = pts[i + 1]!;
    const b = pts[i]!;
    ctx.strokeStyle = css(lerpRgb(pal.body, pal.tail, n > 2 ? i / (n - 2) : 0));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Kepala.
  const h = pts[0]!;
  const d = VEC[dir];
  const px = -d.y;
  const py = d.x;
  ctx.fillStyle = css(pal.body);
  ctx.beginPath();
  ctx.arc(h.x, h.y, cell * 0.43, 0, Math.PI * 2);
  ctx.fill();

  // Lubang hidung.
  ctx.fillStyle = css(pal.shade);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(h.x + d.x * cell * 0.33 + px * s * cell * 0.09, h.y + d.y * cell * 0.33 + py * s * cell * 0.09, cell * 0.032, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mata menatap arah gerak.
  for (const s of [-1, 1]) {
    const ex = h.x - d.x * cell * 0.04 + px * s * cell * 0.21;
    const ey = h.y - d.y * cell * 0.04 + py * s * cell * 0.21;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex, ey, cell * 0.145, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.pupil;
    ctx.fillStyle = pal.pupil;
    if (dead) {
      const k = cell * 0.07;
      ctx.lineWidth = Math.max(1, cell * 0.04);
      ctx.beginPath();
      ctx.moveTo(ex - k, ey - k);
      ctx.lineTo(ex + k, ey + k);
      ctx.moveTo(ex + k, ey - k);
      ctx.lineTo(ex - k, ey + k);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(ex + d.x * cell * 0.055, ey + d.y * cell * 0.055, cell * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.lineWidth = lw;
}

type Sim = {
  game: Game;
  /** Milidetik yang terkumpul menuju langkah berikutnya. */
  acc: number;
  /** Apel yang baru dimakan: mengecil saat kepala masuk selnya. */
  eaten: Point | null;
  appleBorn: number;
  /** Acak posisi apel; diganti PRNG ber-seed server begitu tiket ronde tiba. */
  rnd: () => number;
  /** Tiket /api/run; null = ronde ini tidak dikirim ke papan peringkat. */
  ticket: RunTicket | null;
  /** Tiket masih diminta: arah pertama dicatat (`go`), ular baru jalan setelah tiket datang. */
  waiting: boolean;
  go: boolean;
  /** Rekaman untuk diputar ulang server: jumlah langkah + belokan yang dipakai tiap langkah. */
  ticks: number;
  turns: number[];
  lastTurn: number;
};

const newSim = (p: Prefs): Sim => ({
  game: newGame(p),
  acc: 0,
  eaten: null,
  appleBorn: -1e9,
  rnd: Math.random,
  ticket: null,
  waiting: false,
  go: false,
  ticks: 0,
  turns: [],
  lastTurn: -1,
});

function drawBoard(ctx: CanvasRenderingContext2D, W: number, H: number, s: Sim, t: number, pal: Palette, now: number, reduce: boolean) {
  const g = s.game;
  const cw = W / g.w;
  const ch = H / g.h;
  const cell = Math.min(cw, ch);

  // Papan catur: tepi dibulatkan ke piksel layar supaya tidak ada garis rambut.
  ctx.fillStyle = pal.a;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = pal.b;
  for (let y = 0; y < g.h; y++) {
    const y0 = Math.round(y * ch);
    const y1 = Math.round((y + 1) * ch);
    for (let x = (y & 1) ^ 1; x < g.w; x += 2) {
      const x0 = Math.round(x * cw);
      ctx.fillRect(x0, y0, Math.round((x + 1) * cw) - x0, y1 - y0);
    }
  }

  if (s.eaten && t < 1) paintApple(ctx, (s.eaten.x + 0.5) * cw, (s.eaten.y + 0.5) * ch, cell, 1 - t);
  if (g.apple) {
    const pop = reduce ? 1 : Math.min(1, (now - s.appleBorn) / 220);
    const bob = reduce ? 0 : Math.sin(now / 320) * 0.035;
    paintApple(ctx, (g.apple.x + 0.5) * cw, (g.apple.y + 0.5) * ch, cell, (pop < 1 ? 1 - (1 - pop) ** 3 : 1) * (1 + bob));
  }

  const pts = bodyPoints(g, t);
  const offs = g.wrap ? [-1, 0, 1] : [0];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  for (const ox of offs) {
    for (const oy of offs) {
      paintSnake(
        ctx,
        pts.map((p) => ({ x: (p.x + ox * g.w) * cw, y: (p.y + oy * g.h) * ch })),
        cell,
        pal,
        g.dir,
        g.over && !g.won,
      );
    }
  }
  ctx.restore();
}

/* -------------------------------------------------------------- komponen */

export default function Snake() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [phase, setPhase] = useState<Phase>("ready");
  const [apples, setApples] = useState(0);
  const [best, setBest] = useState(0);
  const [result, setResult] = useState<{ won: boolean; record: boolean }>({ won: false, record: false });

  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prefsRef = useRef<Prefs>(DEFAULT_PREFS);
  const phaseRef = useRef<Phase>("ready");
  const bestRef = useRef(0);
  const sim = useRef<Sim>(newSim(DEFAULT_PREFS));

  const run = useCallback((s: Sim) => {
    // Langkah pertama langsung terjadi di bingkai berikutnya: terasa responsif.
    s.acc = SPEEDS[prefsRef.current.speed].ms;
    phaseRef.current = "running";
    setPhase("running");
  }, []);

  const reset = useCallback((p: Prefs = prefsRef.current) => {
    const s = newSim(p);
    s.waiting = true;
    sim.current = s;
    // Gagal = ronde dimainkan biasa tanpa dikirim.
    void getTicket("snake").then((t) => {
      if (sim.current !== s) return;
      s.waiting = false;
      if (t.token) {
        s.ticket = t;
        s.rnd = seededRandom(t.seed);
      }
      if (s.go) run(s);
    });
    const b = Number(store.get(bestKey(p))) || 0;
    bestRef.current = b;
    setBest(b);
    setApples(0);
    phaseRef.current = "ready";
    setPhase("ready");
  }, [run]);

  // Preferensi & rekor dibaca setelah mount (hidrasi harus identik dengan server).
  useEffect(() => {
    const p = parsePrefs(store.get(PREFS_KEY));
    prefsRef.current = p;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefs(p);
    reset(p);
  }, [reset]);

  const changePrefs = (patch: Partial<Prefs>) => {
    const p = { ...prefsRef.current, ...patch };
    prefsRef.current = p;
    setPrefs(p);
    store.set(PREFS_KEY, JSON.stringify(p));
    reset(p);
  };

  const finish = useCallback((won: boolean) => {
    const s = sim.current;
    const g = s.game;
    const record = g.apples > bestRef.current;
    if (record) {
      bestRef.current = g.apples;
      setBest(g.apples);
      store.set(bestKey(prefsRef.current), String(g.apples));
    }
    if (s.ticket && g.apples > 0) {
      const p = prefsRef.current;
      void submitRun(s.ticket, { size: p.size, wrap: p.wrap, ticks: s.ticks, turns: s.turns });
    }
    setResult({ won, record });
    phaseRef.current = "over";
    setPhase("over");
    if (won) void fire(true, () => {});
    else if (record && g.apples >= 5) void fire(false, () => {});
    // Guncangan papan: ulang animasi CSS tanpa me-mount ulang kanvas.
    const el = hostRef.current;
    if (el && !won) {
      el.classList.remove("snk-shake");
      void el.offsetWidth;
      el.classList.add("snk-shake");
    }
  }, []);

  /** Belokan dari papan ketik/geser. Arah pertama sekaligus memulai ronde. */
  const steer = useCallback((d: Dir) => {
    const s = sim.current;
    const ph = phaseRef.current;
    if (ph === "over") return;
    enqueue(s.game, d);
    if (ph === "ready") {
      if (s.waiting) s.go = true;
      else run(s);
    } else if (ph === "paused") {
      phaseRef.current = "running";
      setPhase("running");
    }
  }, [run]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === "running") {
      phaseRef.current = "paused";
      setPhase("paused");
    } else if (phaseRef.current === "paused") {
      phaseRef.current = "running";
      setPhase("running");
    }
  }, []);

  // ---- loop gambar & langkah ----
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    let pal = readPalette();
    const mo = new MutationObserver(() => {
      pal = readPalette();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");

    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(now - last, 100) : 0;
      last = now;
      const s = sim.current;
      const g = s.game;
      const step = SPEEDS[prefsRef.current.speed].ms;

      if (phaseRef.current === "running") {
        s.acc += dt;
        while (s.acc >= step && phaseRef.current === "running") {
          s.acc -= step;
          s.eaten = null;
          const turn = g.queue[0];
          if (turn) {
            s.turns.push(encodeTurn(s.ticks, s.lastTurn, turn));
            s.lastTurn = s.ticks;
          }
          s.ticks++;
          const r = tick(g, s.rnd);
          if (r === "eat") {
            s.eaten = { ...g.snake[0]! };
            s.appleBorn = now;
            setApples(g.apples);
          } else if (r === "die" || r === "win") {
            s.acc = 0;
            setApples(g.apples);
            finish(r === "win");
          }
        }
      }

      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const t = phaseRef.current === "running" || phaseRef.current === "paused" ? Math.min(1, s.acc / step) : 0;
      drawBoard(ctx, pw, ph, s, t, pal, now, mq.matches);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
    };
  }, [finish]);

  // ---- papan ketik, blur ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      // Kolom teks dilewati; kotak centang "Tembus dinding" tidak (panah tetap menyetir).
      const typing = el instanceof HTMLInputElement ? !/^(checkbox|radio|button)$/.test(el.type) : false;
      if (el && (el.isContentEditable || typing || /^(TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const k = e.key.toLowerCase();
      const d = KEY_DIR[k];
      if (d) {
        if (phaseRef.current === "over") return;
        e.preventDefault();
        steer(d);
        return;
      }
      const onButton = el?.tagName === "BUTTON";
      if (k === "p" || k === "escape" || (k === " " && !onButton)) {
        if (phaseRef.current === "running" || phaseRef.current === "paused") {
          e.preventDefault();
          togglePause();
        } else if (phaseRef.current === "over" && k === " ") {
          e.preventDefault();
          reset();
        }
      } else if (k === "enter" && phaseRef.current === "over" && !onButton) {
        e.preventDefault();
        reset();
      }
    };
    const away = () => {
      if (phaseRef.current === "running") {
        phaseRef.current = "paused";
        setPhase("paused");
      }
    };
    const vis = () => {
      if (document.hidden) away();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", away);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", away);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [steer, togglePause, reset]);

  // ---- geser jari: satu gestur boleh berisi beberapa belokan ----
  const swipe = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    const d = swipeDir(e.clientX - s.x, e.clientY - s.y, 22);
    if (!d) return;
    steer(d);
    swipe.current = { id: s.id, x: e.clientX, y: e.clientY, moved: true };
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    swipe.current = null;
    if (!s.moved && phaseRef.current === "paused") togglePause();
  };

  const { w: gw, h: gh } = SIZES[prefs.size];
  const running = phase === "running";

  return (
    <div className="flex w-[min(94vw,520px)] flex-col gap-3">
      <style>{`
        @keyframes snk-shake {
          0%, 100% { transform: translateX(0); }
          15% { transform: translateX(-7px) rotate(-0.4deg); }
          30% { transform: translateX(6px) rotate(0.3deg); }
          45% { transform: translateX(-4px); }
          60% { transform: translateX(3px); }
          75% { transform: translateX(-1px); }
        }
        @keyframes snk-in { from { opacity: 0; transform: translateY(6px) scale(0.98); } }
        .snk-shake { animation: snk-shake 420ms cubic-bezier(.36,.07,.19,.97) both; }
        .snk-in { animation: snk-in 260ms 280ms ease-out both; }
        @media (prefers-reduced-motion: reduce) { .snk-shake, .snk-in { animation: none; } }
      `}</style>

      <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-[0_1px_0_var(--line)]">
        {/* Strip kepala ala Google Snake: apel + rekor di kiri, kontrol di kanan. */}
        <div className="flex items-center gap-4 border-b border-[var(--line)] px-3 py-2">
          <div className="flex items-center gap-1.5" aria-label={`${apples} apel`}>
            <AppleIcon className="size-6" />
            <span className="font-display min-w-[2ch] text-lg tabular-nums text-[var(--fg)]">{apples}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[var(--dim)]" aria-label={`Rekor ${best} apel`}>
            <TrophyIcon className="size-5" />
            <span className="font-display text-lg tabular-nums">{best}</span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <IconButton
              label={phase === "paused" ? "Lanjutkan" : "Jeda"}
              onClick={togglePause}
              disabled={!(running || phase === "paused")}
            >
              {phase === "paused" ? <PlayIcon /> : <PauseIcon />}
            </IconButton>
            <IconButton label="Ulangi dari awal" onClick={() => reset()}>
              <RestartIcon />
            </IconButton>
          </div>
        </div>

        <div className="p-2 sm:p-3">
          <div
            ref={hostRef}
            role="application"
            aria-label="Papan Snake. Arahkan ular dengan tombol panah atau WASD, geser jari di layar sentuh. Spasi untuk jeda."
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{ aspectRatio: `${gw} / ${gh}` }}
            className="relative w-full touch-none select-none overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]"
          >
            <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full" />

            {phase === "ready" && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3">
                <div className="rounded-2xl bg-[color-mix(in_srgb,var(--fg)_80%,transparent)] px-5 py-4 text-[var(--bg)]">
                  <StartHint />
                </div>
                <p className="rounded-full bg-[var(--card)] px-3 py-1 text-xs text-[var(--dim)] shadow-sm">
                  <span className="hidden sm:inline">Tekan panah atau WASD untuk mulai</span>
                  <span className="sm:hidden">Geser jari untuk mulai</span>
                </p>
              </div>
            )}

            {phase === "paused" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[color-mix(in_srgb,var(--card)_70%,transparent)]">
                <p className="font-display text-xl uppercase tracking-[0.16em] text-[var(--fg)]">Jeda</p>
                <button
                  type="button"
                  onClick={togglePause}
                  className="rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--fg)]"
                >
                  Lanjut
                </button>
              </div>
            )}

            {phase === "over" && (
              <div className="absolute inset-0 flex items-center justify-center bg-[color-mix(in_srgb,var(--card)_55%,transparent)] p-4">
                <div
                  role="dialog"
                  aria-label="Ronde selesai"
                  className="snk-in w-full max-w-[15rem] rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 text-center shadow-lg"
                >
                  <p className="font-display text-base uppercase tracking-[0.14em] text-[var(--fg)]">
                    {result.won ? "Papan penuh!" : "Ronde selesai"}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-[var(--bg)] py-2">
                      <AppleIcon className="mx-auto size-7" />
                      <div className="font-display mt-1 text-xl tabular-nums text-[var(--fg)]">{apples}</div>
                    </div>
                    <div className="rounded-xl bg-[var(--bg)] py-2 text-[var(--dim)]">
                      <TrophyIcon className="mx-auto size-7" />
                      <div className="font-display mt-1 text-xl tabular-nums text-[var(--fg)]">{best}</div>
                    </div>
                  </div>
                  <p className="mt-2 h-4 text-xs text-[var(--dim)]">
                    {result.record && apples > 0 ? "Rekor baru untuk mode ini" : `${SPEEDS[prefs.speed].label} · ${SIZES[prefs.size].label}${prefs.wrap ? " · tembus" : ""}`}
                  </p>
                  <button
                    type="button"
                    autoFocus
                    onClick={() => reset()}
                    className="mt-3 w-full rounded-full bg-[var(--accent)] py-2 text-sm font-semibold text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--fg)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]"
                  >
                    Main lagi
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-2 text-xs text-[var(--dim)] sm:grid-cols-[auto_auto_1fr] sm:items-center sm:gap-4">
        <Segmented
          label="Kecepatan"
          value={prefs.speed}
          options={(Object.keys(SPEEDS) as SpeedId[]).map((k) => [k, SPEEDS[k].label])}
          onChange={(v) => changePrefs({ speed: v })}
          disabled={running}
        />
        <Segmented
          label="Papan"
          value={prefs.size}
          options={(Object.keys(SIZES) as SizeId[]).map((k) => [k, SIZES[k].label])}
          onChange={(v) => changePrefs({ size: v })}
          disabled={running}
        />
        <label className={`flex items-center gap-2 sm:justify-self-end ${running ? "opacity-50" : "cursor-pointer"}`}>
          <input
            type="checkbox"
            checked={prefs.wrap}
            disabled={running}
            onChange={(e) => changePrefs({ wrap: e.target.checked })}
            className="size-4 accent-[var(--accent)]"
          />
          Tembus dinding
        </label>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- bagian UI */

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 sm:w-auto">{label}</span>
      <div role="radiogroup" aria-label={label} className={`flex rounded-full border border-[var(--line)] p-0.5 ${disabled ? "opacity-50" : ""}`}>
        {options.map(([k, text]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            disabled={disabled}
            onClick={() => onChange(k)}
            className={`rounded-full px-2.5 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              value === k ? "bg-[var(--fg)] text-[var(--bg)]" : "hover:text-[var(--fg)] disabled:hover:text-[var(--dim)]"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-8 place-items-center rounded-full text-[var(--dim)] outline-none transition-colors hover:bg-[var(--bg)] hover:text-[var(--fg)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-35 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function AppleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 7.2c-1.6-1-5.6-1.3-6.9 2.3-1.2 3.4.9 8.9 3.6 9.9 1.2.5 2.1-.2 3.3-.2s2.1.7 3.3.2c2.7-1 4.8-6.5 3.6-9.9C17.6 5.9 13.6 6.2 12 7.2Z" fill="#e5432d" />
      <ellipse cx="8.4" cy="10.6" rx="1.1" ry="1.9" transform="rotate(25 8.4 10.6)" fill="#fff" opacity="0.45" />
      <path d="M12 7.4c0-1.6.4-2.8 1.3-3.7" stroke="#6b4226" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <path d="M13.2 4.6c1.1-1.4 3-1.7 4.4-1.1-.7 1.4-2.6 2.2-4.4 1.1Z" fill="#3f9b4a" />
    </svg>
  );
}

function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 6H4.5v1.5A3 3 0 0 0 7.5 10.5M17 6h2.5v1.5a3 3 0 0 1-3 3" />
      <path d="M12 14v3M8.5 20h7M9.5 17h5v3h-5z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true" fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1.2" />
      <rect x="14" y="5" width="4" height="14" rx="1.2" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true" fill="currentColor">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5Z" />
    </svg>
  );
}

function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4v4.5H9" />
    </svg>
  );
}

/** Kotak petunjuk: tombol panah + tangan menggeser (meniru layar awal Google Snake). */
function StartHint() {
  const key = (x: number, y: number, rot: number) => (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-7" y="-7" width="14" height="14" rx="2.5" fill="currentColor" />
      <path d="M0 -3.2 3.4 2.2H-3.4Z" transform={`rotate(${rot})`} className="fill-[var(--fg)]" />
    </g>
  );
  return (
    <svg viewBox="0 0 100 62" className="h-16 w-[6.5rem]" aria-hidden="true">
      {key(24, 14, 0)}
      {key(8, 30, -90)}
      {key(24, 30, 180)}
      {key(40, 30, 90)}
      <g transform="translate(66 6)" fill="currentColor">
        <rect x="6" y="0" width="8" height="30" rx="4" />
        <rect x="4" y="18" width="26" height="26" rx="9" />
        <rect x="14" y="14" width="8" height="16" rx="4" />
        <rect x="21" y="16" width="8" height="16" rx="4" />
        <rect x="-6" y="24" width="16" height="7" rx="3.5" transform="rotate(38 2 27)" />
      </g>
    </svg>
  );
}

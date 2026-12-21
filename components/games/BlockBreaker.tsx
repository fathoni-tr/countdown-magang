"use client";

// Block Breaker: papan memantulkan bola untuk memecah balok. Fisika (tumbukan
// bersubstep, sudut pantul papan, level) ada di lib/blockbreaker; komponen ini
// memegang loop rAF, input, partikel, power-up, dan gambar kanvas.
//
// Keadaan permainan disimpan di satu objek ref dan digambar langsung ke
// kanvas. React hanya memegang layar (mulai/main/jeda/selesai) dan angka HUD
// yang diperbarui saat berubah, jadi tidak ada render 60x/detik.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BALL_R,
  H,
  HIT_POINTS,
  LEVELS,
  MAX_BALLS,
  PADDLE_H,
  PADDLE_W,
  PADDLE_WIDE,
  PADDLE_Y,
  POWER_CHANCE,
  POWER_FALL,
  POWER_H,
  POWER_KINDS,
  POWER_POINTS,
  POWER_W,
  SLOW_FACTOR,
  SLOW_TIME,
  W,
  WIDE_TIME,
  ballSpeed,
  brickScore,
  catches,
  cleared,
  isAlive,
  levelBonus,
  paddleBounce,
  parseLevel,
  splitBall,
  stepBall,
  type Ball,
  type Brick,
  type Paddle,
  type PowerKind,
} from "@/lib/blockbreaker";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "blockbreaker-best";
const LIVES = 3;
const KEY_SPEED = 470; // satuan dunia per detik
const CLEAR_TIME = 1.8;
const TWO_PI = Math.PI * 2;

type Phase = "start" | "playing" | "paused" | "clear" | "over";

type Power = { x: number; y: number; kind: PowerKind; t: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number };

type Game = {
  li: number;
  bricks: Brick[];
  flash: number[];
  balls: Ball[];
  stuck: boolean;
  stuckOff: number;
  paddle: Paddle;
  /** Posisi tujuan papan dari mouse/sentuh; null = dikendalikan tombol. */
  target: number | null;
  left: boolean;
  right: boolean;
  wideT: number;
  slowT: number;
  powers: Power[];
  parts: Particle[];
  lives: number;
  score: number;
  speed: number;
  clearT: number;
};

type Hud = { score: number; lives: number; level: number; wide: number; slow: number };

const POWER_INFO: Record<PowerKind, { label: string; color: number }> = {
  wide: { label: "Papan lebar", color: 1 },
  multi: { label: "Multi-bola", color: 2 },
  slow: { label: "Bola lambat", color: 4 },
};

function serve(g: Game) {
  g.balls = [{ x: g.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: 0, r: BALL_R }];
  g.stuck = true;
  g.stuckOff = (Math.random() * 2 - 1) * 12;
  g.powers = [];
  g.wideT = 0;
  g.slowT = 0;
}

function loadLevel(g: Game, li: number) {
  g.li = li;
  g.bricks = parseLevel(LEVELS[li % LEVELS.length].rows);
  g.flash = g.bricks.map(() => 0);
  g.speed = ballSpeed(li);
  g.parts = [];
  serve(g);
}

function newGame(): Game {
  const g: Game = {
    li: 0,
    bricks: [],
    flash: [],
    balls: [],
    stuck: true,
    stuckOff: 0,
    paddle: { x: W / 2, w: PADDLE_W },
    target: null,
    left: false,
    right: false,
    wideT: 0,
    slowT: 0,
    powers: [],
    parts: [],
    lives: LIVES,
    score: 0,
    speed: 0,
    clearT: 0,
  };
  loadLevel(g, 0);
  return g;
}

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function burst(g: Game, b: Brick) {
  const n = reducedMotion() ? 4 : 12;
  for (let k = 0; k < n; k++) {
    const a = Math.random() * TWO_PI;
    const s = 40 + Math.random() * 130;
    const max = 0.45 + Math.random() * 0.35;
    g.parts.push({
      x: b.x + Math.random() * b.w,
      y: b.y + Math.random() * b.h,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 60,
      life: max,
      max,
      color: b.color,
      size: 2 + Math.random() * 2.5,
    });
  }
}

type Event = "none" | "lost" | "over" | "clear";

function step(g: Game, dt: number): Event {
  // Papan: tombol menang atas mouse selama ditekan.
  const p = g.paddle;
  const tw = g.wideT > 0 ? PADDLE_WIDE : PADDLE_W;
  p.w += (tw - p.w) * Math.min(1, dt * 12);
  if (g.left !== g.right) {
    g.target = null;
    p.x += (g.right ? 1 : -1) * KEY_SPEED * dt;
  } else if (g.target !== null) {
    p.x = g.target;
  }
  p.x = Math.max(p.w / 2, Math.min(W - p.w / 2, p.x));

  g.wideT = Math.max(0, g.wideT - dt);
  g.slowT = Math.max(0, g.slowT - dt);
  for (let i = 0; i < g.flash.length; i++) if (g.flash[i] > 0) g.flash[i] = Math.max(0, g.flash[i] - dt * 6);

  for (let i = g.parts.length - 1; i >= 0; i--) {
    const q = g.parts[i];
    q.life -= dt;
    if (q.life <= 0) {
      g.parts.splice(i, 1);
      continue;
    }
    q.vy += 520 * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
  }

  if (g.stuck) {
    const lim = p.w / 2 - BALL_R;
    const b = g.balls[0];
    b.x = p.x + Math.max(-lim, Math.min(lim, g.stuckOff));
    b.y = PADDLE_Y - BALL_R;
    return "none";
  }

  const bdt = g.slowT > 0 ? dt * SLOW_FACTOR : dt;
  for (let i = g.balls.length - 1; i >= 0; i--) {
    const ball = g.balls[i];
    const r = stepBall(ball, g.bricks, p, bdt);
    for (const h of r.hits) {
      g.flash[h] = 1;
      const b = g.bricks[h];
      if (!b.solid && b.hp > 0) g.score += HIT_POINTS;
    }
    for (const d of r.destroyed) {
      const b = g.bricks[d];
      g.score += brickScore(b);
      burst(g, b);
      if (Math.random() < POWER_CHANCE && g.powers.length < 3) {
        const pool = g.balls.length >= MAX_BALLS ? POWER_KINDS.filter((k) => k !== "multi") : POWER_KINDS;
        g.powers.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, kind: pool[(Math.random() * pool.length) | 0], t: 0 });
      }
    }
    if (r.lost) g.balls.splice(i, 1);
  }

  for (let i = g.powers.length - 1; i >= 0; i--) {
    const pw = g.powers[i];
    pw.y += POWER_FALL * dt;
    pw.t += dt;
    if (catches(pw.x, pw.y, p)) {
      g.powers.splice(i, 1);
      g.score += POWER_POINTS;
      if (pw.kind === "wide") g.wideT = WIDE_TIME;
      else if (pw.kind === "slow") g.slowT = SLOW_TIME;
      else {
        const extra: Ball[] = [];
        for (const b of g.balls) if (g.balls.length + extra.length < MAX_BALLS) extra.push(...splitBall(b));
        g.balls.push(...extra.slice(0, MAX_BALLS - g.balls.length));
      }
    } else if (pw.y - POWER_H > H) {
      g.powers.splice(i, 1);
    }
  }

  if (cleared(g.bricks)) {
    g.score += levelBonus(g.li + 1, g.lives);
    g.clearT = CLEAR_TIME;
    return "clear";
  }
  if (g.balls.length === 0) {
    g.lives -= 1;
    if (g.lives <= 0) return "over";
    serve(g);
    return "lost";
  }
  return "none";
}

function launch(g: Game) {
  if (!g.stuck) return;
  const b = g.balls[0];
  const v = paddleBounce(b.x, g.paddle, g.speed);
  b.vx = v.vx;
  b.vy = v.vy;
  g.stuck = false;
}

// ------------------------------------------------------------------ gambar
type Theme = { card: string; fg: string; dim: string; line: string; accent: string; pal: string[] };

function readTheme(): Theme {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    card: v("--card") || "#fff",
    fg: v("--fg") || "#11161c",
    dim: v("--dim") || "#5a6572",
    line: v("--line") || "#dee3e9",
    accent: v("--accent") || "#1d4ed8",
    pal: [1, 2, 3, 4, 5, 6].map((i) => v(`--bb-${i}`) || "#888"),
  };
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Retak tetap per balok (bukan acak per frame). */
function crack(ctx: CanvasRenderingContext2D, b: Brick, n: number) {
  const seed = b.row * 31 + b.col * 17;
  for (let k = 0; k < n; k++) {
    const s = (seed + k * 53) % 97;
    const x0 = b.x + b.w * (0.25 + (s % 5) * 0.12);
    ctx.beginPath();
    ctx.moveTo(x0, b.y + 1.5);
    ctx.lineTo(x0 + ((s % 3) - 1) * 4, b.y + b.h * 0.45);
    ctx.lineTo(x0 + ((s % 2) ? 5 : -4), b.y + b.h * 0.62);
    ctx.lineTo(x0 + ((s % 2) ? 2 : -1), b.y + b.h - 1.5);
    ctx.stroke();
  }
}

function drawPowerIcon(ctx: CanvasRenderingContext2D, kind: PowerKind, x: number, y: number, col: string) {
  ctx.fillStyle = col;
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  if (kind === "wide") {
    ctx.beginPath();
    ctx.moveTo(x - 7, y);
    ctx.lineTo(x + 7, y);
    ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + s * 9, y);
      ctx.lineTo(x + s * 5, y - 3.5);
      ctx.lineTo(x + s * 5, y + 3.5);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === "multi") {
    for (const dx of [-6, 0, 6]) {
      ctx.beginPath();
      ctx.arc(x + dx, y, 2.3, 0, TWO_PI);
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, TWO_PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 2.4);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 2, y + 1);
    ctx.stroke();
  }
}

function draw(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, g: Game, phase: Phase, now: number) {
  const cw = cv.clientWidth;
  const ch = cv.clientHeight;
  if (!cw || !ch) return;
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(cw * dpr);
  const ph = Math.round(ch * dpr);
  if (cv.width !== pw || cv.height !== ph) {
    cv.width = pw;
    cv.height = ph;
  }
  const s = (cw / W) * dpr;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  const t = readTheme();

  ctx.fillStyle = t.card;
  ctx.fillRect(0, 0, W, H);

  // Garis bantu tipis di belakang balok: kolom lapangan.
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(0, PADDLE_Y + PADDLE_H + 14.5);
  ctx.lineTo(W, PADDLE_Y + PADDLE_H + 14.5);
  ctx.setLineDash([2, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Balok.
  for (let i = 0; i < g.bricks.length; i++) {
    const b = g.bricks[i];
    if (!isAlive(b)) continue;
    if (b.solid) {
      ctx.fillStyle = t.dim;
      rr(ctx, b.x, b.y, b.w, b.h, 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = t.card;
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 2.5, b.y + 2.5, b.w - 5, b.h - 5);
      ctx.globalAlpha = 1;
      ctx.fillStyle = t.card;
      for (const rx of [b.x + 5, b.x + b.w - 5]) {
        ctx.beginPath();
        ctx.arc(rx, b.y + b.h / 2, 1.4, 0, TWO_PI);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = t.pal[b.color];
      rr(ctx, b.x, b.y, b.w, b.h, 3);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(b.x + 3, b.y + 2, b.w - 6, 2);
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.fillRect(b.x + 2, b.y + b.h - 3, b.w - 4, 2);
      if (b.maxHp > 1) {
        // Balok kuat: bingkai dalam, satu garis per pukulan ekstra.
        ctx.strokeStyle = "rgba(0,0,0,0.32)";
        ctx.lineWidth = 1.2;
        for (let k = 1; k < b.maxHp; k++) {
          const inset = 1.5 + k * 2.5;
          ctx.strokeRect(b.x + inset, b.y + inset - 1, b.w - inset * 2, b.h - inset * 2 + 2);
        }
      }
      if (b.hp < b.maxHp) {
        ctx.strokeStyle = "rgba(0,0,0,0.5)";
        ctx.lineWidth = 1;
        crack(ctx, b, b.maxHp - b.hp);
      }
    }
    if (g.flash[i] > 0) {
      ctx.globalAlpha = g.flash[i] * 0.55;
      ctx.fillStyle = "#fff";
      rr(ctx, b.x, b.y, b.w, b.h, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Partikel pecahan.
  for (const q of g.parts) {
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    ctx.fillStyle = t.pal[q.color];
    ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  ctx.globalAlpha = 1;

  // Power-up: kapsul berwarna, ikon dari warna kartu.
  for (const pw of g.powers) {
    const info = POWER_INFO[pw.kind];
    const wob = Math.sin(pw.t * 8) * 0.8;
    ctx.fillStyle = t.pal[info.color];
    rr(ctx, pw.x - POWER_W / 2, pw.y - POWER_H / 2 + wob, POWER_W, POWER_H, POWER_H / 2);
    ctx.fill();
    ctx.strokeStyle = t.fg;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawPowerIcon(ctx, pw.kind, pw.x, pw.y + wob, t.card);
  }

  // Papan.
  const p = g.paddle;
  ctx.fillStyle = t.fg;
  rr(ctx, p.x - p.w / 2, PADDLE_Y, p.w, PADDLE_H, PADDLE_H / 2);
  ctx.fill();
  ctx.fillStyle = t.accent;
  const sw = p.w * 0.42;
  rr(ctx, p.x - sw / 2, PADDLE_Y + 3.5, sw, 3, 1.5);
  ctx.fill();

  // Panduan arah saat bola masih di papan.
  if (g.stuck && (phase === "playing" || phase === "start")) {
    const b = g.balls[0];
    const v = paddleBounce(b.x, p, 1);
    ctx.fillStyle = t.dim;
    for (let k = 1; k <= 5; k++) {
      const d = 10 + k * 11 + ((now / 40) % 11);
      ctx.globalAlpha = 0.55 * (1 - k / 6);
      ctx.beginPath();
      ctx.arc(b.x + v.vx * d, b.y + v.vy * d, 1.6, 0, TWO_PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Bola.
  for (const b of g.balls) {
    ctx.fillStyle = t.fg;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = t.card;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.32, 0, TWO_PI);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ komponen
export default function BlockBreaker() {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const phaseRef = useRef<Phase>("start");
  const bestRef = useRef(0);

  const [phase, setPhaseState] = useState<Phase>("start");
  const [hud, setHud] = useState<Hud>({ score: 0, lives: LIVES, level: 1, wide: 0, slow: 0 });
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [stuck, setStuck] = useState(true);
  const [clearName, setClearName] = useState("");

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const syncHud = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const next = {
      score: g.score,
      lives: g.lives,
      level: g.li + 1,
      wide: Math.ceil(g.wideT),
      slow: Math.ceil(g.slowT),
    };
    setHud((h) =>
      h.score === next.score && h.lives === next.lives && h.level === next.level && h.wide === next.wide && h.slow === next.slow
        ? h
        : next,
    );
    setStuck(g.stuck);
  }, []);

  const start = useCallback(() => {
    gameRef.current = newGame();
    setNewBest(false);
    syncHud();
    setPhase("playing");
    boxRef.current?.focus();
  }, [setPhase, syncHud]);

  const finish = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    setPhase("over");
    syncHud();
    if (g.score > bestRef.current) {
      bestRef.current = g.score;
      setBest(g.score);
      setNewBest(true);
      store.set(BEST_KEY, String(g.score));
      reportScore("blockbreaker", g.score);
      void fire(false, () => {});
    }
  }, [setPhase, syncHud]);

  const pause = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    const g = gameRef.current;
    if (g) {
      g.left = g.right = false;
    }
    setPhase("paused");
  }, [setPhase]);

  const resume = useCallback(() => {
    if (phaseRef.current !== "paused") return;
    setPhase("playing");
    boxRef.current?.focus();
  }, [setPhase]);

  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
    gameRef.current = newGame();
  }, []);

  // Loop simulasi + gambar.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = 0;
    let hudT = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 0;
      last = now;
      const g = gameRef.current;
      if (!g) return;
      const ph = phaseRef.current;
      if (ph === "playing" && !document.hidden) {
        const before = g.score;
        const ev = step(g, dt);
        if (ev === "over") finish();
        else if (ev === "clear") {
          setClearName(LEVELS[(g.li + 1) % LEVELS.length].name);
          setPhase("clear");
          syncHud();
        } else if (ev === "lost" || g.score !== before) syncHud();
        hudT += dt;
        if (hudT > 0.25) {
          hudT = 0;
          syncHud();
        }
      } else if (ph === "clear") {
        // Partikel tetap jatuh selama jeda antar level.
        for (const q of g.parts) {
          q.life -= dt;
          q.vy += 520 * dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
        }
        g.clearT -= dt;
        if (g.clearT <= 0) {
          loadLevel(g, g.li + 1);
          setPhase("playing");
          syncHud();
        }
      }
      draw(ctx, cv, g, phaseRef.current, now);
    };
    raf = requestAnimationFrame(loop);

    const onHide = () => {
      last = 0;
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", pause);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", pause);
    };
  }, [finish, pause, setPhase, syncHud]);

  // Keyboard.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const g = gameRef.current;
      const ph = phaseRef.current;
      if (!g) return;
      const k = e.key;
      if (k === "ArrowLeft" || k === "a" || k === "A") {
        if (ph === "playing") {
          g.left = true;
          e.preventDefault();
        }
      } else if (k === "ArrowRight" || k === "d" || k === "D") {
        if (ph === "playing") {
          g.right = true;
          e.preventDefault();
        }
      } else if (k === " " || e.code === "Space") {
        if (ph === "playing") {
          e.preventDefault();
          if (g.stuck) {
            launch(g);
            setStuck(false);
          }
        } else if (ph === "paused") {
          e.preventDefault();
          resume();
        }
      } else if (k === "p" || k === "P" || k === "Escape") {
        if (ph === "playing") pause();
        else if (ph === "paused") resume();
      }
    };
    const up = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g) return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") g.left = false;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") g.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [pause, resume]);

  // Mouse: papan mengikuti kursor. Sentuh: geser jari, lepas untuk meluncur.
  const toWorld = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * W;
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || phaseRef.current !== "playing") return;
    if (e.pointerType !== "mouse" && e.buttons === 0) return;
    g.target = toWorld(e);
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || phaseRef.current !== "playing") return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    g.target = toWorld(e);
    if (e.pointerType === "mouse" && g.stuck) {
      launch(g);
      setStuck(false);
    }
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || phaseRef.current !== "playing") return;
    if (e.pointerType !== "mouse" && g.stuck) {
      launch(g);
      setStuck(false);
    }
  };

  const level = LEVELS[(hud.level - 1) % LEVELS.length];
  const round = Math.floor((hud.level - 1) / LEVELS.length) + 1;
  const btn =
    "justify-self-center rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";
  const veil = "absolute inset-0 grid place-content-center gap-2 bg-[var(--card)]/85 p-6 text-center backdrop-blur-[2px]";

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0 text-left">
          <div className="text-left font-display text-lg uppercase tracking-[0.16em] text-[var(--fg)]">Block Breaker</div>
          <div className="truncate text-xs text-[var(--dim)]">
            Level {hud.level} · {level.name}
            {round > 1 ? ` · putaran ${round}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-2 py-1.5" aria-label={`Nyawa ${hud.lives}`}>
            {Array.from({ length: LIVES }, (_, i) => (
              <span
                key={i}
                className={`block h-1.5 w-4 rounded-full ${i < hud.lives ? "bg-[var(--fg)]" : "bg-[var(--line)]"}`}
              />
            ))}
          </div>
          <div className="min-w-16 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
            <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">Skor</div>
            <div className="font-display text-sm tabular-nums text-[var(--fg)]">{hud.score}</div>
          </div>
        </div>
      </div>

      <div
        ref={boxRef}
        tabIndex={0}
        aria-label="Area permainan Block Breaker. Panah kiri/kanan menggerakkan papan, Spasi meluncurkan bola, P untuk jeda."
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        className="relative w-full cursor-none touch-none select-none overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <canvas ref={canvasRef} className="block aspect-[4/5] w-full" role="img" aria-label="Lapangan Block Breaker" />

        {phase === "playing" && stuck && (
          <p className="pointer-events-none absolute inset-x-0 bottom-[11%] text-center text-xs text-[var(--dim)]">
            <span className="hidden [@media(pointer:fine)]:inline">Klik atau Spasi untuk meluncurkan bola</span>
            <span className="[@media(pointer:fine)]:hidden">Geser papan, lepas untuk meluncurkan</span>
          </p>
        )}

        {phase === "start" && (
          <div className={`${veil} cursor-auto`}>
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Block Breaker</p>
            <p className="mx-auto max-w-[17rem] text-xs leading-relaxed text-[var(--dim)]">
              Gerakkan papan dengan mouse, jari, atau tombol panah. Bola memantul makin miring kalau kena ujung papan.
              Balok bergaris butuh beberapa pukulan; balok abu-abu tidak bisa pecah.
            </p>
            <button type="button" onClick={start} className={`${btn} mt-2`}>
              Mulai
            </button>
          </div>
        )}

        {phase === "paused" && (
          <div className={`${veil} cursor-auto`}>
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Jeda</p>
            <p className="text-xs text-[var(--dim)]">Skor {hud.score} · Level {hud.level}</p>
            <button type="button" onClick={resume} className={`${btn} mt-2`}>
              Lanjut
            </button>
          </div>
        )}

        {phase === "clear" && (
          <div className="pointer-events-none absolute inset-x-0 top-[38%] grid gap-1 text-center" role="status">
            <p className="font-display text-2xl uppercase tracking-[0.14em] text-[var(--fg)]">Level beres</p>
            <p className="text-xs text-[var(--dim)]">Berikutnya: {clearName}</p>
          </div>
        )}

        {phase === "over" && (
          <div className={`${veil} cursor-auto gap-1`}>
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">Bola habis</p>
            <p className="font-display text-4xl tabular-nums text-[var(--fg)]">{hud.score}</p>
            <p className="text-xs text-[var(--dim)]">
              Sampai level {hud.level} · Terbaik {best}
            </p>
            {newBest && (
              <p className="text-sm font-semibold text-[var(--accent)]" role="status">
                Rekor baru!
              </p>
            )}
            <button type="button" onClick={start} className={`${btn} mt-2`}>
              Main lagi
            </button>
          </div>
        )}
      </div>

      <div className="flex min-h-6 items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {hud.wide > 0 && <Chip label={POWER_INFO.wide.label} secs={hud.wide} color={1} />}
          {hud.slow > 0 && <Chip label={POWER_INFO.slow.label} secs={hud.slow} color={4} />}
          {hud.wide === 0 && hud.slow === 0 && (
            <span>
              {phase === "playing" ? (
                <button type="button" onClick={pause} className="underline-offset-2 hover:underline">
                  Jeda (P)
                </button>
              ) : (
                "Panah / mouse / geser · Spasi"
              )}
            </span>
          )}
        </div>
        <span className="tabular-nums">
          Terbaik <b className="font-display text-[var(--fg)]">{best}</b>
        </span>
      </div>
    </div>
  );
}

function Chip({ label, secs, color }: { label: string; secs: number; color: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2 py-0.5 text-[var(--fg)]">
      <span className="size-2 rounded-full" style={{ background: `var(--bb-${color + 1})` }} />
      {label}
      <span className="tabular-nums text-[var(--dim)]">{secs}s</span>
    </span>
  );
}

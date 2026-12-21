"use client";

// Space Invaders: formasi 5×11 berbaris ke samping lalu turun di tepi, makin
// cepat saat alien berkurang. Meriam hanya boleh punya satu peluru di layar.
// Bunker terkikis per piksel. Aturan murni ada di lib/spaceinvaders.
//
// Kanvas digambar pada resolusi asli 224×256 lalu diperbesar dengan
// image-rendering: pixelated, jadi tiap piksel sprite tetap kotak tajam.
// Warna dibaca dari variabel tema setiap frame, jadi ganti tema langsung ikut.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BOOM,
  BUNKER_H,
  BUNKER_W,
  COLS,
  EXTRA_LIFE_AT,
  H,
  INVADE_Y,
  KIND_POINTS,
  KIND_SPRITES,
  PLAYER,
  PLAYER_BOOM,
  PLAYER_Y,
  ROWS,
  ROW_KIND,
  SHOTS,
  CRAB,
  OCTO,
  SQUID,
  UFO,
  W,
  aliveBounds,
  aliveCount,
  alienRect,
  bottomAlien,
  bunkerHit,
  erode,
  hitAlien,
  newBunkers,
  newFormation,
  scrape,
  stepFormation,
  stepInterval,
  ufoPoints,
  type Bunker,
  type Formation,
  type Sprite,
} from "@/lib/spaceinvaders";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "spaceinvaders-best";
const LIVES = 3;
const GROUND_Y = 240;
const UFO_Y = 24;
const PLAYER_SPEED = 76;
const SHOT_SPEED = 250;
const SHOT_H = 4;
const BUFFER = 0.25; // tombol tembak ditahan di buffer selama ini (detik)
const DIGITS = [
  "###,#.#,#.#,#.#,###",
  ".#.,##.,.#.,.#.,###",
  "###,..#,###,#..,###",
  "###,..#,.##,..#,###",
  "#.#,#.#,###,..#,..#",
  "###,#..,###,..#,###",
  "###,#..,###,#.#,###",
  "###,..#,.#.,.#.,.#.",
  "###,#.#,###,#.#,###",
  "###,#.#,###,..#,###",
].map((d) => d.split(","));

type Phase = "start" | "playing" | "paused" | "over";

type AlienShot = { x: number; y: number; kind: number; t: number };
type Pop = { x: number; y: number; t: number; kind: "shot" | "ground" };

type Game = {
  f: Formation;
  wave: number;
  bunkers: Bunker[];
  px: number; // kiri meriam
  shot: { x: number; y: number } | null;
  ashots: AlienShot[];
  stepT: number;
  fireT: number;
  shotsFired: number;
  score: number;
  lives: number;
  extra: boolean;
  ufo: { x: number; dir: 1 | -1 } | null;
  ufoT: number;
  ufoPop: { x: number; t: number; pts: number } | null;
  boom: { x: number; y: number; t: number } | null;
  pops: Pop[];
  dying: number;
  clearT: number;
  left: boolean;
  right: boolean;
  /** Sisa waktu buffer tombol tembak. */
  fireBuf: number;
  invaded: boolean;
};

type Hud = { score: number; lives: number; wave: number };

function newGame(): Game {
  return {
    f: newFormation(1),
    wave: 1,
    bunkers: newBunkers(),
    px: 24,
    shot: null,
    ashots: [],
    stepT: 0,
    fireT: 1.2,
    shotsFired: 0,
    score: 0,
    lives: LIVES,
    extra: false,
    ufo: null,
    ufoT: 18,
    ufoPop: null,
    boom: null,
    pops: [],
    dying: 0,
    clearT: 0,
    left: false,
    right: false,
    fireBuf: 0,
    invaded: false,
  };
}

function nextWave(g: Game) {
  g.wave += 1;
  g.f = newFormation(g.wave);
  g.bunkers = newBunkers();
  g.shot = null;
  g.ashots = [];
  g.stepT = 0;
  g.fireT = 1.2;
  g.ufo = null;
  g.ufoT = 18;
  g.boom = null;
  g.px = 24;
}

const overlap = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

type Ev = "none" | "over" | "hud";

function step(g: Game, dt: number): Ev {
  let ev: Ev = "none";
  const addScore = (n: number) => {
    g.score += n;
    if (!g.extra && g.score >= EXTRA_LIFE_AT) {
      g.extra = true;
      g.lives += 1;
    }
    ev = "hud";
  };

  for (let i = g.pops.length - 1; i >= 0; i--) {
    g.pops[i].t -= dt;
    if (g.pops[i].t <= 0) g.pops.splice(i, 1);
  }
  if (g.ufoPop) {
    g.ufoPop.t -= dt;
    if (g.ufoPop.t <= 0) g.ufoPop = null;
  }
  g.fireBuf = Math.max(0, g.fireBuf - dt);

  // Meriam meledak: semua berhenti sampai animasi selesai.
  if (g.dying > 0) {
    g.dying -= dt;
    if (g.dying <= 0) {
      if (g.lives <= 0 || g.invaded) return "over";
      g.px = 24;
      g.fireT = 1;
    }
    return ev;
  }

  // Gelombang habis: jeda sebentar lalu formasi baru, lebih rendah.
  if (g.clearT > 0) {
    g.clearT -= dt;
    if (g.clearT <= 0) {
      nextWave(g);
      return "hud";
    }
  }

  // Meriam.
  if (g.left !== g.right) g.px += (g.right ? 1 : -1) * PLAYER_SPEED * dt;
  g.px = Math.max(8, Math.min(W - 8 - PLAYER.w, g.px));
  if (g.fireBuf > 0 && !g.shot && g.clearT <= 0) {
    g.fireBuf = 0;
    g.shot = { x: Math.round(g.px) + (PLAYER.w >> 1), y: PLAYER_Y - SHOT_H };
    g.shotsFired += 1;
  }

  // Formasi berhenti sebentar saat alien meledak (seperti aslinya).
  if (g.boom) {
    g.boom.t -= dt;
    if (g.boom.t <= 0) g.boom = null;
  }
  const alive = aliveCount(g.f);
  if (!g.boom && alive > 0) {
    g.stepT += dt;
    const iv = stepInterval(alive);
    if (g.stepT >= iv) {
      g.stepT = Math.min(g.stepT - iv, iv);
      stepFormation(g.f);
      // Alien menggerus bunker yang dilewatinya.
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          if (!g.f.alive[r * COLS + c]) continue;
          const a = alienRect(g.f, r, c);
          if (a.y + a.h < g.bunkers[0].y) continue;
          for (const b of g.bunkers) scrape(b, a.x, a.y, a.w, a.h);
        }
      const bd = aliveBounds(g.f);
      if (bd && bd.bottom >= INVADE_Y) {
        g.invaded = true;
        g.lives = 0;
        g.dying = 1.4;
        g.shot = null;
        g.ashots = [];
        return "hud";
      }
    }
  }

  // Peluru meriam: kotak sapuan dari posisi lama ke baru, jadi tidak ada yang terlewat.
  if (g.shot) {
    const s = g.shot;
    const oldY = s.y;
    s.y -= SHOT_SPEED * dt;
    const sy = Math.floor(s.y);
    const sh = Math.ceil(oldY) + SHOT_H - sy;
    let done = false;

    // Tabrakan dengan peluru alien.
    for (let i = 0; i < g.ashots.length && !done; i++) {
      const a = g.ashots[i];
      if (overlap(s.x - 1, sy, 3, sh, a.x, a.y, 3, 7)) {
        g.ashots.splice(i, 1);
        g.pops.push({ x: s.x, y: a.y + 3, t: 0.2, kind: "shot" });
        done = true;
      }
    }
    // Bunker dari bawah.
    for (const b of g.bunkers) {
      if (done) break;
      const h = bunkerHit(b, s.x, sy, 1, sh, true);
      if (h) {
        erode(b, h.x, h.y);
        done = true;
      }
    }
    // Alien.
    if (!done) {
      const i = hitAlien(g.f, s.x, sy, 1, sh);
      if (i >= 0) {
        g.f.alive[i] = false;
        const r = Math.floor(i / COLS);
        const a = alienRect(g.f, r, i % COLS);
        g.boom = { x: a.x + (a.w >> 1) - (BOOM.w >> 1), y: a.y, t: 0.27 };
        addScore(KIND_POINTS[ROW_KIND[r]]);
        if (aliveCount(g.f) === 0) {
          g.clearT = 1.6;
          g.ashots = [];
        }
        done = true;
      }
    }
    // UFO.
    if (!done && g.ufo && overlap(s.x, sy, 1, sh, g.ufo.x, UFO_Y, UFO.w, UFO.h)) {
      const pts = ufoPoints(g.shotsFired);
      g.ufoPop = { x: g.ufo.x, t: 1.2, pts };
      g.ufo = null;
      addScore(pts);
      done = true;
    }
    if (!done && sy < 16) {
      g.pops.push({ x: s.x, y: 16, t: 0.25, kind: "shot" });
      done = true;
    }
    if (done) g.shot = null;
  }

  // UFO.
  if (g.ufo) {
    g.ufo.x += g.ufo.dir * 38 * dt;
    if (g.ufo.x < -UFO.w - 2 || g.ufo.x > W + 2) g.ufo = null;
  } else if (g.clearT <= 0) {
    g.ufoT -= dt;
    if (g.ufoT <= 0) {
      g.ufoT = 20 + Math.random() * 8;
      if (aliveCount(g.f) >= 8) {
        const dir: 1 | -1 = g.shotsFired % 2 === 0 ? 1 : -1;
        g.ufo = { x: dir === 1 ? -UFO.w : W, dir };
      }
    }
  }

  // Tembakan alien: dari alien terbawah di kolom, sering dari atas meriam.
  if (g.clearT <= 0 && alive > 0) {
    g.fireT -= dt;
    const maxShots = alive > 8 ? 3 : 2;
    if (g.fireT <= 0 && g.ashots.length < maxShots) {
      g.fireT = Math.max(0.35, 1.1 - g.wave * 0.08) * (0.6 + Math.random() * 0.8);
      const cols: number[] = [];
      for (let c = 0; c < COLS; c++) if (bottomAlien(g.f, c) !== null) cols.push(c);
      const pcx = g.px + PLAYER.w / 2;
      let col = cols[(Math.random() * cols.length) | 0];
      if (Math.random() < 0.4) {
        col = cols.reduce((best, c) =>
          Math.abs(alienRect(g.f, 0, c).x + 6 - pcx) < Math.abs(alienRect(g.f, 0, best).x + 6 - pcx) ? c : best,
        );
      }
      const r = bottomAlien(g.f, col)!;
      const a = alienRect(g.f, r, col);
      g.ashots.push({ x: a.x + (a.w >> 1) - 1, y: a.y + a.h, kind: (Math.random() * SHOTS.length) | 0, t: 0 });
    }
  }

  const aSpeed = (alive <= 8 ? 100 : 78) + Math.min(g.wave - 1, 5) * 4;
  for (let i = g.ashots.length - 1; i >= 0; i--) {
    const a = g.ashots[i];
    const oldY = a.y;
    a.y += aSpeed * dt;
    a.t += dt;
    const ay = Math.floor(oldY);
    const ah = Math.ceil(a.y) + 7 - ay;
    let gone = false;
    for (const b of g.bunkers) {
      const h = bunkerHit(b, a.x, ay, 3, ah, false);
      if (h) {
        erode(b, h.x, h.y);
        gone = true;
        break;
      }
    }
    if (!gone && overlap(a.x, ay, 3, ah, Math.round(g.px), PLAYER_Y, PLAYER.w, PLAYER.h)) {
      gone = true;
      g.lives -= 1;
      g.dying = 1.3;
      g.shot = null;
      g.ashots = [];
      ev = "hud";
      break;
    }
    if (!gone && a.y + 7 >= GROUND_Y) {
      g.pops.push({ x: a.x + 1, y: GROUND_Y - 4, t: 0.25, kind: "ground" });
      gone = true;
    }
    if (gone) g.ashots.splice(i, 1);
  }
  return ev;
}

// ------------------------------------------------------------------ gambar
function blit(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number) {
  x = Math.round(x);
  y = Math.round(y);
  for (let j = 0; j < s.h; j++) {
    let run = -1;
    for (let i = 0; i <= s.w; i++) {
      const on = i < s.w && s.bits[j * s.w + i] === 1;
      if (on && run < 0) run = i;
      else if (!on && run >= 0) {
        ctx.fillRect(x + run, y + j, i - run, 1);
        run = -1;
      }
    }
  }
}

function drawNumber(ctx: CanvasRenderingContext2D, n: number, x: number, y: number) {
  const s = String(n);
  s.split("").forEach((ch, k) => {
    const d = DIGITS[Number(ch)];
    d.forEach((row, j) => {
      for (let i = 0; i < 3; i++) if (row[i] === "#") ctx.fillRect(x + k * 4 + i, y + j, 1, 1);
    });
  });
}

function draw(ctx: CanvasRenderingContext2D, g: Game, now: number) {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const bg = v("--card", "#fff");
  const fg = v("--fg", "#111");
  const dim = v("--dim", "#666");
  const green = v("--bb-2", "#10b981");
  const red = v("--bb-4", "#ef4444");
  const accent = v("--accent", "#1d4ed8");

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Formasi.
  ctx.fillStyle = fg;
  for (let r = 0; r < ROWS; r++) {
    const spr = KIND_SPRITES[ROW_KIND[r]][g.f.frame];
    for (let c = 0; c < COLS; c++) {
      if (!g.f.alive[r * COLS + c]) continue;
      const a = alienRect(g.f, r, c);
      blit(ctx, spr, a.x, a.y);
    }
  }
  if (g.boom) blit(ctx, BOOM, g.boom.x, g.boom.y);

  // UFO dan nilainya.
  ctx.fillStyle = red;
  if (g.ufo) blit(ctx, UFO, g.ufo.x, UFO_Y);
  if (g.ufoPop) drawNumber(ctx, g.ufoPop.pts, Math.round(g.ufoPop.x + 2), UFO_Y + 1);

  // Bunker.
  ctx.fillStyle = green;
  for (const b of g.bunkers) {
    for (let y = 0; y < BUNKER_H; y++) {
      let run = -1;
      for (let x = 0; x <= BUNKER_W; x++) {
        const on = x < BUNKER_W && b.px[y * BUNKER_W + x] === 1;
        if (on && run < 0) run = x;
        else if (!on && run >= 0) {
          ctx.fillRect(b.x + run, b.y + y, x - run, 1);
          run = -1;
        }
      }
    }
  }

  // Meriam (atau ledakannya).
  ctx.fillStyle = green;
  if (g.dying > 0) {
    blit(ctx, PLAYER_BOOM[Math.floor(now / 90) % 2], g.px, PLAYER_Y);
  } else {
    blit(ctx, PLAYER, g.px, PLAYER_Y);
  }

  // Peluru.
  ctx.fillStyle = accent;
  if (g.shot) ctx.fillRect(g.shot.x, Math.round(g.shot.y), 1, SHOT_H);
  ctx.fillStyle = fg;
  for (const a of g.ashots) {
    const s = SHOTS[a.kind];
    // Animasi: geser baris sprite peluru (zig-zag berputar).
    const ph = Math.floor(a.t * 16) % 4;
    const y = Math.round(a.y);
    for (let j = 0; j < 7; j++) {
      const row = (j + ph) % 7;
      for (let i = 0; i < 3; i++) if (s.bits[row * 3 + i]) ctx.fillRect(a.x + i, y + j, 1, 1);
    }
  }
  for (const p of g.pops) {
    ctx.fillStyle = p.kind === "ground" ? green : fg;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    ctx.fillRect(x - 2, y, 1, 1);
    ctx.fillRect(x + 2, y, 1, 1);
    ctx.fillRect(x, y - 2, 1, 1);
    ctx.fillRect(x - 1, y - 1, 3, 3);
    ctx.fillRect(x - 1, y + 2, 1, 1);
    ctx.fillRect(x + 1, y + 2, 1, 1);
  }

  // Tanah.
  ctx.fillStyle = green;
  ctx.fillRect(0, GROUND_Y, W, 1);
  // Sisa nyawa seperti mesin aslinya: angka lalu meriam cadangan.
  ctx.fillStyle = dim;
  drawNumber(ctx, Math.max(0, g.lives), 6, GROUND_Y + 6);
  ctx.fillStyle = green;
  for (let i = 0; i < Math.min(g.lives - 1, 5); i++) blit(ctx, PLAYER, 16 + i * 17, GROUND_Y + 5);
}

/** Sprite bit sebagai SVG (dipakai di HUD dan layar awal). */
function SpriteSvg({ s, scale = 2, className }: { s: Sprite; scale?: number; className?: string }) {
  let d = "";
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.bits[y * s.w + x]) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg
      viewBox={`0 0 ${s.w} ${s.h}`}
      width={s.w * scale}
      height={s.h * scale}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
}

// ------------------------------------------------------------------ komponen
export default function SpaceInvaders() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const phaseRef = useRef<Phase>("start");
  const bestRef = useRef(0);

  const [phase, setPhaseState] = useState<Phase>("start");
  const [hud, setHud] = useState<Hud>({ score: 0, lives: LIVES, wave: 1 });
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [invaded, setInvaded] = useState(false);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const syncHud = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    setHud((h) =>
      h.score === g.score && h.lives === g.lives && h.wave === g.wave ? h : { score: g.score, lives: g.lives, wave: g.wave },
    );
  }, []);

  const start = useCallback(() => {
    gameRef.current = newGame();
    setNewBest(false);
    setInvaded(false);
    syncHud();
    setPhase("playing");
    boxRef.current?.focus();
  }, [setPhase, syncHud]);

  const finish = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    setInvaded(g.invaded);
    syncHud();
    setPhase("over");
    if (g.score > bestRef.current) {
      bestRef.current = g.score;
      setBest(g.score);
      setNewBest(true);
      store.set(BEST_KEY, String(g.score));
      reportScore("spaceinvaders", g.score);
      void fire(false, () => {});
    }
  }, [setPhase, syncHud]);

  const pause = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    const g = gameRef.current;
    if (g) g.left = g.right = false;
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

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 0;
      last = now;
      const g = gameRef.current;
      if (!g) return;
      if (phaseRef.current === "playing" && !document.hidden) {
        const ev = step(g, dt);
        if (ev === "over") finish();
        else if (ev === "hud") syncHud();
      }
      draw(ctx, g, now);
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
  }, [finish, pause, syncHud]);

  useEffect(() => {
    const isLeft = (k: string) => k === "ArrowLeft" || k === "a" || k === "A";
    const isRight = (k: string) => k === "ArrowRight" || k === "d" || k === "D";
    const isFire = (e: KeyboardEvent) => e.key === " " || e.code === "Space" || e.key === "ArrowUp" || e.key === "w" || e.key === "W";
    const down = (e: KeyboardEvent) => {
      const g = gameRef.current;
      const ph = phaseRef.current;
      if (!g) return;
      if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        if (ph === "playing") pause();
        else if (ph === "paused") resume();
        return;
      }
      if (ph === "paused" && isFire(e)) {
        e.preventDefault();
        resume();
        return;
      }
      if (ph !== "playing") return;
      if (isLeft(e.key)) g.left = true;
      else if (isRight(e.key)) g.right = true;
      else if (isFire(e)) {
        if (!e.repeat) g.fireBuf = BUFFER;
      } else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g) return;
      if (isLeft(e.key)) g.left = false;
      if (isRight(e.key)) g.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [pause, resume]);

  // Tombol layar sentuh.
  const hold = (dir: "left" | "right", on: boolean, e: React.PointerEvent) => {
    const g = gameRef.current;
    if (!g) return;
    if (on) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    g[dir] = on && phaseRef.current === "playing";
  };
  const shoot = (e: React.PointerEvent) => {
    e.preventDefault();
    const g = gameRef.current;
    if (g && phaseRef.current === "playing") g.fireBuf = BUFFER;
  };

  const btn =
    "justify-self-center rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";
  const veil = "absolute inset-0 grid place-content-center gap-2 bg-[var(--card)]/90 p-6 text-center";
  const pad =
    "grid h-14 touch-none select-none place-items-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] active:bg-[var(--line)]";

  return (
    <div className="flex w-[min(94vw,448px)] flex-col gap-3">
      <div className="grid grid-cols-3 items-end gap-2">
        <div className="text-left">
          <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">Skor</div>
          <div className="font-display text-lg tabular-nums text-[var(--fg)]">{String(hud.score).padStart(4, "0")}</div>
        </div>
        <div className="text-center">
          <div className="font-display text-sm uppercase tracking-[0.16em] text-[var(--fg)]">Space Invaders</div>
          <div className="text-xs text-[var(--dim)]">Gelombang {hud.wave}</div>
        </div>
        <div className="text-right">
          <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">Hi-skor</div>
          <div className="font-display text-lg tabular-nums text-[var(--fg)]">
            {String(Math.max(best, hud.score)).padStart(4, "0")}
          </div>
        </div>
      </div>

      <div
        ref={boxRef}
        tabIndex={0}
        aria-label="Area permainan Space Invaders. Panah kiri/kanan untuk bergerak, Spasi untuk menembak, P untuk jeda."
        className="relative w-full select-none overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="block aspect-[224/256] w-full [image-rendering:pixelated]"
          role="img"
          aria-label={`Formasi alien, nyawa ${hud.lives}`}
        />

        {phase === "start" && (
          <div className={veil}>
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Space Invaders</p>
            <ul className="mx-auto grid gap-1.5 text-sm tabular-nums text-[var(--fg)]">
              <ScoreRow s={UFO} label="= ? misteri" tone="text-[var(--bb-4)]" />
              <ScoreRow s={SQUID[0]} label="= 30 poin" />
              <ScoreRow s={CRAB[0]} label="= 20 poin" />
              <ScoreRow s={OCTO[0]} label="= 10 poin" />
            </ul>
            <p className="mx-auto max-w-[16rem] text-xs leading-relaxed text-[var(--dim)]">
              Satu peluru di layar sekali tembak. Berlindung di balik bunker, tapi bunker ikut terkikis.
            </p>
            <button type="button" onClick={start} className={`${btn} mt-1`}>
              Mulai
            </button>
          </div>
        )}

        {phase === "paused" && (
          <div className={veil}>
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Jeda</p>
            <p className="text-xs text-[var(--dim)]">Gelombang {hud.wave} · Skor {hud.score}</p>
            <button type="button" onClick={resume} className={`${btn} mt-1`}>
              Lanjut
            </button>
          </div>
        )}

        {phase === "over" && (
          <div className={`${veil} gap-1`}>
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">
              {invaded ? "Alien mendarat" : "Meriam habis"}
            </p>
            <p className="font-display text-4xl tabular-nums text-[var(--fg)]">{hud.score}</p>
            <p className="text-xs text-[var(--dim)]">
              Sampai gelombang {hud.wave} · Hi-skor {best}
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

      {/* Kontrol sentuh: hanya di perangkat dengan pointer kasar. */}
      <div className="hidden grid-cols-[1fr_1fr_1.4fr] gap-2 [@media(pointer:coarse)]:grid">
        <button
          type="button"
          aria-label="Gerak kiri"
          className={pad}
          onPointerDown={(e) => hold("left", true, e)}
          onPointerUp={(e) => hold("left", false, e)}
          onPointerCancel={(e) => hold("left", false, e)}
          onLostPointerCapture={(e) => hold("left", false, e)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg viewBox="0 0 20 20" className="size-6" aria-hidden>
            <path d="M13 4 6 10l7 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Gerak kanan"
          className={pad}
          onPointerDown={(e) => hold("right", true, e)}
          onPointerUp={(e) => hold("right", false, e)}
          onPointerCancel={(e) => hold("right", false, e)}
          onLostPointerCapture={(e) => hold("right", false, e)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg viewBox="0 0 20 20" className="size-6" aria-hidden>
            <path d="m7 4 7 6-7 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Tembak"
          className={`${pad} font-display text-sm uppercase tracking-[0.14em]`}
          onPointerDown={shoot}
          onContextMenu={(e) => e.preventDefault()}
        >
          Tembak
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span className="tabular-nums" aria-live="polite">
          Nyawa {Math.max(0, hud.lives)}
        </span>
        <span>
          {phase === "playing" ? (
            <button type="button" onClick={pause} className="underline-offset-2 hover:underline">
              Jeda (P)
            </button>
          ) : (
            <span className="[@media(pointer:coarse)]:hidden">Panah / A-D · Spasi menembak</span>
          )}
        </span>
      </div>
    </div>
  );
}

function ScoreRow({ s, label, tone = "text-[var(--fg)]" }: { s: Sprite; label: string; tone?: string }) {
  return (
    <li className="grid grid-cols-[2.5rem_auto] items-center gap-3 text-left">
      <span className={`grid justify-items-center ${tone}`}>
        <SpriteSvg s={s} scale={2} />
      </span>
      <span>{label}</span>
    </li>
  );
}

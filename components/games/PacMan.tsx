"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { NextTicket } from "@/lib/nextticket";
import { InputLog } from "@/lib/inputlog";
import { submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  COLS,
  DEATH_TIME,
  DOWN,
  DX,
  DY,
  FRUIT_POS,
  FRUITS,
  LEFT,
  LOG_SPEC,
  MAX_STEPS,
  NONE,
  RIGHT,
  ROWS,
  STEP,
  UP,
  createGame,
  pressVals,
  frightWhite,
  fruitFor,
  idx,
  input,
  update,
  wallLinks,
  type Dir,
  type Game,
  type GameEvent,
  type Ghost,
} from "@/lib/pacman";

const BEST_KEY = "pacman-best";
const tickets = new NextTicket("pacman");

/** Rekaman ronde untuk papan peringkat: langkah tetap + tekanan arah per langkah. */
type Run = { ticket: RunTicket; log: InputLog; vals: number[]; steps: number; queue: Dir[]; acc: number };
const newRun = (ticket: RunTicket): Run => ({ ticket, log: new InputLog(LOG_SPEC.fields), vals: [0, 0], steps: 0, queue: [], acc: 0 });
/** Labirin 31 baris + 2 baris bawah untuk nyawa dan buah. */
const VIEW_ROWS = ROWS + 2;

/* ------------------------------------------------------------------ warna */

// Layar arcade selalu gelap di kedua tema (seperti mesin aslinya); bingkai,
// HUD, dan panel di sekelilingnya memakai var(--*) situs.
const C = {
  bg: "#05071a",
  wall: "#3554e6",
  wallFlash: "#e8ecff",
  door: "#ffb3e0",
  dot: "#f6c9ab",
  pac: "#ffd23f",
  text: "#ffd23f",
  over: "#ff4b3e",
  ghostPts: "#40e0f0",
  fruitPts: "#ffb3e0",
  fright: "#2b3bdc",
  frightFace: "#ffd5b8",
  frightWhite: "#f4f4ff",
  frightWhiteFace: "#ff3b30",
  eyeWhite: "#ffffff",
  pupil: "#2235c8",
} as const;
const GHOST_COLORS = ["#ff4b3e", "#ffb3e6", "#40e0f0", "#ffb64d"] as const;

/* ------------------------------------------------------------- penggambar */

type Ctx = CanvasRenderingContext2D;
const ANGLE = [-Math.PI / 2, Math.PI, Math.PI / 2, 0];

/** Dinding digambar sekali ke kanvas cadangan (per ukuran & warna). */
function paintWalls(ctx: Ctx, g: Game, color: string) {
  const { links, outer } = wallLinks(g.maze);
  const inner = new Path2D();
  const outerPath = new Path2D();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const mask = links[idx(c, r)]!;
      if (!mask) continue;
      const p = outer[idx(c, r)] ? outerPath : inner;
      const dirs = [0, 1, 2, 3].filter((d) => mask & (1 << d));
      const corner = dirs.length === 2 && (dirs[0]! + dirs[1]!) % 2 === 1;
      if (corner) {
        // Pojok: seperempat lingkaran yang menyinggung tengah kedua sisi ubin.
        const [a, b] = dirs as [number, number];
        p.moveTo(c + DX[a]! * 0.5, r + DY[a]! * 0.5);
        p.arcTo(c, r, c + DX[b]! * 0.5, r + DY[b]! * 0.5, 0.5);
      } else {
        for (const d of dirs) {
          p.moveTo(c, r);
          p.lineTo(c + DX[d]! * 0.5, r + DY[d]! * 0.5);
        }
      }
    }
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.15;
  ctx.stroke(inner);
  // Bingkai luar bergaris ganda: tabung lebar lalu dilubangi warna latar.
  ctx.lineWidth = 0.58;
  ctx.stroke(outerPath);
  ctx.strokeStyle = C.bg;
  ctx.lineWidth = 0.28;
  ctx.stroke(outerPath);
  // Pintu rumah hantu.
  ctx.fillStyle = C.door;
  ctx.fillRect(12.5, -0.09 + 12, 2, 0.18);
}

function paintPac(ctx: Ctx, x: number, y: number, face: Dir, mouth: number) {
  const a = ANGLE[face === NONE ? LEFT : face]!;
  ctx.fillStyle = C.pac;
  ctx.beginPath();
  if (mouth <= 0.001) ctx.arc(x, y, 0.8, 0, Math.PI * 2);
  else {
    ctx.moveTo(x, y);
    ctx.arc(x, y, 0.8, a + mouth, a - mouth + Math.PI * 2);
    ctx.closePath();
  }
  ctx.fill();
}

function paintDeath(ctx: Ctx, x: number, y: number, t: number) {
  // t 0..1: mulut membuka sampai habis, lalu letupan kecil.
  if (t < 0.85) {
    const m = 0.05 * Math.PI + (t / 0.85) * 0.95 * Math.PI;
    ctx.fillStyle = C.pac;
    ctx.beginPath();
    ctx.moveTo(x, y + 0.15);
    ctx.arc(x, y + 0.15, 0.8, -Math.PI / 2 + m, -Math.PI / 2 - m + Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    return;
  }
  const k = (t - 0.85) / 0.15;
  ctx.strokeStyle = C.pac;
  ctx.lineWidth = 0.12;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI / 4) * i;
    const r0 = 0.25 + k * 0.3;
    const r1 = 0.55 + k * 0.3;
    ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
    ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1);
  }
  ctx.stroke();
}

function paintEyes(ctx: Ctx, x: number, y: number, dir: Dir) {
  const d = dir === NONE ? LEFT : dir;
  const ox = DX[d]! * 0.09;
  const oy = DY[d]! * 0.09;
  for (const s of [-1, 1]) {
    const ex = x + s * 0.31 + ox;
    const ey = y - 0.18 + oy;
    ctx.fillStyle = C.eyeWhite;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 0.22, 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.pupil;
    ctx.beginPath();
    ctx.arc(ex + DX[d]! * 0.1, ey + DY[d]! * 0.12, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Badan hantu: kepala setengah lingkaran, rok bergelombang dua bingkai. */
function paintGhost(ctx: Ctx, gh: Ghost, t: number, white: boolean) {
  const { x, y } = gh;
  if (gh.state === "eaten" || gh.state === "entering") {
    paintEyes(ctx, x, y, gh.dir);
    return;
  }
  const frame = Math.floor(t * 8) % 2;
  const fright = gh.fright;
  ctx.fillStyle = fright ? (white ? C.frightWhite : C.fright) : GHOST_COLORS[gh.id]!;
  ctx.beginPath();
  ctx.moveTo(x - 0.82, y + 0.72);
  ctx.lineTo(x - 0.82, y - 0.08);
  ctx.arc(x, y - 0.08, 0.82, Math.PI, 0);
  ctx.lineTo(x + 0.82, y + 0.72);
  const N = 18;
  for (let i = 1; i <= N; i++) {
    const u = i / N;
    const px = x + 0.82 - u * 1.64;
    const py = y + 0.66 + 0.14 * Math.cos(u * Math.PI * 6 + frame * Math.PI);
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  if (!fright) {
    paintEyes(ctx, x, y, gh.dir);
    return;
  }
  // Wajah takut: dua mata kotak dan mulut zig-zag.
  const face = white ? C.frightWhiteFace : C.frightFace;
  ctx.fillStyle = face;
  ctx.fillRect(x - 0.38, y - 0.3, 0.2, 0.2);
  ctx.fillRect(x + 0.18, y - 0.3, 0.2, 0.2);
  ctx.strokeStyle = face;
  ctx.lineWidth = 0.09;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const px = x - 0.56 + (i * 1.12) / 6;
    const py = y + 0.3 + (i % 2 ? -0.1 : 0.06);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function leaf(ctx: Ctx, x: number, y: number, rot: number, color = "#3cb45a") {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.26, 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function circle(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Delapan buah bonus arcade, digambar dalam satuan ubin (lebar ~1,5). */
function paintFruit(ctx: Ctx, kind: number, x: number, y: number) {
  ctx.lineCap = "round";
  switch (FRUITS[kind]!.id) {
    case "cherry":
      ctx.strokeStyle = "#a8743c";
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.moveTo(x - 0.35, y + 0.2);
      ctx.quadraticCurveTo(x - 0.1, y - 0.3, x + 0.45, y - 0.65);
      ctx.moveTo(x + 0.3, y + 0.3);
      ctx.quadraticCurveTo(x + 0.3, y - 0.2, x + 0.45, y - 0.65);
      ctx.stroke();
      circle(ctx, x - 0.38, y + 0.32, 0.34, "#e8282b");
      circle(ctx, x + 0.3, y + 0.42, 0.34, "#e8282b");
      circle(ctx, x - 0.48, y + 0.24, 0.08, "#ffffff");
      circle(ctx, x + 0.2, y + 0.34, 0.08, "#ffffff");
      return;
    case "strawberry":
      ctx.fillStyle = "#e8282b";
      ctx.beginPath();
      ctx.moveTo(x - 0.62, y - 0.3);
      ctx.quadraticCurveTo(x, y - 0.62, x + 0.62, y - 0.3);
      ctx.quadraticCurveTo(x + 0.55, y + 0.35, x, y + 0.72);
      ctx.quadraticCurveTo(x - 0.55, y + 0.35, x - 0.62, y - 0.3);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      for (const [sx, sy] of [[-0.3, -0.1], [0.05, -0.15], [0.32, 0], [-0.15, 0.2], [0.15, 0.32], [-0.02, 0.5]] as const)
        ctx.fillRect(x + sx - 0.04, y + sy - 0.04, 0.08, 0.08);
      leaf(ctx, x - 0.2, y - 0.5, -0.4);
      leaf(ctx, x + 0.2, y - 0.5, 0.4);
      return;
    case "orange":
      circle(ctx, x, y + 0.1, 0.62, "#ff9a1f");
      circle(ctx, x - 0.2, y - 0.08, 0.12, "#ffc066");
      leaf(ctx, x + 0.22, y - 0.55, -0.5);
      ctx.strokeStyle = "#a8743c";
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(x, y - 0.48);
      ctx.lineTo(x + 0.05, y - 0.66);
      ctx.stroke();
      return;
    case "apple":
      ctx.fillStyle = "#e8282b";
      ctx.beginPath();
      ctx.arc(x - 0.25, y + 0.1, 0.45, 0, Math.PI * 2);
      ctx.arc(x + 0.25, y + 0.1, 0.45, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, x - 0.35, y - 0.05, 0.1, "#ffb0a8");
      ctx.strokeStyle = "#a8743c";
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.moveTo(x, y - 0.3);
      ctx.lineTo(x + 0.08, y - 0.68);
      ctx.stroke();
      leaf(ctx, x + 0.32, y - 0.55, -0.3);
      return;
    case "melon":
      circle(ctx, x, y + 0.08, 0.64, "#7fd36a");
      ctx.strokeStyle = "#2f8a3a";
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      for (const dx of [-0.32, 0, 0.32]) {
        ctx.moveTo(x + dx * 0.6, y - 0.5);
        ctx.quadraticCurveTo(x + dx * 1.6, y + 0.08, x + dx * 0.6, y + 0.66);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 0.56);
      ctx.lineTo(x + 0.12, y - 0.74);
      ctx.stroke();
      return;
    case "galaxian":
      // Kapal bendera Galaxian: badan kuning, sayap biru, moncong merah.
      ctx.fillStyle = "#3d6bff";
      ctx.beginPath();
      ctx.moveTo(x - 0.7, y - 0.3);
      ctx.lineTo(x, y + 0.2);
      ctx.lineTo(x + 0.7, y - 0.3);
      ctx.lineTo(x + 0.7, y + 0.05);
      ctx.lineTo(x, y + 0.55);
      ctx.lineTo(x - 0.7, y + 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath();
      ctx.moveTo(x - 0.2, y - 0.45);
      ctx.lineTo(x + 0.2, y - 0.45);
      ctx.lineTo(x + 0.12, y + 0.5);
      ctx.lineTo(x - 0.12, y + 0.5);
      ctx.closePath();
      ctx.fill();
      circle(ctx, x, y - 0.55, 0.16, "#e8282b");
      return;
    case "bell":
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath();
      ctx.moveTo(x - 0.62, y + 0.42);
      ctx.quadraticCurveTo(x - 0.5, y + 0.2, x - 0.45, y - 0.15);
      ctx.quadraticCurveTo(x - 0.4, y - 0.65, x, y - 0.66);
      ctx.quadraticCurveTo(x + 0.4, y - 0.65, x + 0.45, y - 0.15);
      ctx.quadraticCurveTo(x + 0.5, y + 0.2, x + 0.62, y + 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#40e0f0";
      ctx.fillRect(x - 0.62, y + 0.4, 1.24, 0.14);
      circle(ctx, x + 0.1, y + 0.6, 0.12, "#f4f4ff");
      circle(ctx, x - 0.18, y - 0.3, 0.08, "#fff3b8");
      return;
    case "key":
      ctx.strokeStyle = "#40e0f0";
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.ellipse(x, y - 0.38, 0.3, 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#e8ecff";
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.moveTo(x, y - 0.14);
      ctx.lineTo(x, y + 0.7);
      ctx.moveTo(x, y + 0.42);
      ctx.lineTo(x + 0.22, y + 0.42);
      ctx.moveTo(x, y + 0.64);
      ctx.lineTo(x + 0.18, y + 0.64);
      ctx.stroke();
      return;
  }
}

/** Gambar dengan salinan bungkus supaya mulus saat lewat terowongan. */
function wrapped(x: number, paint: (x: number) => void) {
  paint(x);
  if (x < 1) paint(x + COLS);
  if (x > COLS - 2) paint(x - COLS);
}

type View = { T: number; dpr: number; font: string; reduced: boolean };

function drawFrame(ctx: Ctx, g: Game, v: View, walls: HTMLCanvasElement, wallsFlash: HTMLCanvasElement) {
  const { T, dpr } = v;
  const W = COLS * T;
  const H = VIEW_ROWS * T;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const clearing = g.phase === "clear" && g.phaseT > 0.8;
  const flashOn = clearing && !v.reduced && Math.floor((g.phaseT - 0.8) / 0.22) % 2 === 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(flashOn ? wallsFlash : walls, 0, 0);

  // Satuan ubin: pusat ubin (c, r) di ((c+0.5)T, (r+0.5)T).
  const tile = () => ctx.setTransform(dpr * T, 0, 0, dpr * T, dpr * T * 0.5, dpr * T * 0.5);
  tile();
  ctx.save();
  ctx.beginPath();
  ctx.rect(-0.5, -0.5, COLS, VIEW_ROWS);
  ctx.clip();

  // Titik.
  const blinkOn = g.phase !== "play" || Math.floor(g.time / 0.2) % 2 === 0;
  ctx.fillStyle = C.dot;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const d = g.maze.dots[idx(c, r)];
      if (d === 1) ctx.fillRect(c - 0.13, r - 0.13, 0.26, 0.26);
      else if (d === 2 && blinkOn) {
        ctx.beginPath();
        ctx.arc(c, r, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (g.fruit) paintFruit(ctx, g.fruit.kind, FRUIT_POS.x, FRUIT_POS.y);

  const showGhosts =
    g.phase !== "over" && !(g.phase === "dying" && g.phaseT > 1) && !(g.phase === "clear" && g.phaseT > 0.8);
  if (showGhosts) {
    const white = frightWhite(g);
    // Mata (hantu yang dimakan) digambar paling bawah, hantu utuh di atasnya.
    const order = [...g.ghosts].sort((a, b) => Number(b.state === "eaten") - Number(a.state === "eaten"));
    for (const gh of order) {
      if (g.phase === "eat" && g.eaten?.id === gh.id) continue;
      wrapped(gh.x, (x) => paintGhost(ctx, { ...gh, x }, g.time, white));
    }
  }

  // Pac-Man.
  const pac = g.pac;
  if (g.phase === "dying") {
    if (g.phaseT < 1) wrapped(pac.x, (x) => paintPac(ctx, x, pac.y, pac.face, 0.2 * Math.PI));
    else if (g.phaseT < DEATH_TIME - 0.4) wrapped(pac.x, (x) => paintDeath(ctx, x, pac.y, (g.phaseT - 1) / (DEATH_TIME - 1.4)));
  } else if (g.phase !== "eat" && g.phase !== "over") {
    const moving = g.phase === "play" && pac.dir !== NONE;
    const mouth = g.phase === "ready" ? 0 : moving || g.phase === "play" ? 0.04 * Math.PI + 0.26 * Math.PI * Math.abs(Math.sin(pac.anim * Math.PI * 1.4)) : 0.2 * Math.PI;
    wrapped(pac.x, (x) => paintPac(ctx, x, pac.y, pac.face, g.phase === "clear" ? 0 : mouth));
  }
  ctx.restore();

  // Teks di kanvas memakai piksel, bukan satuan ubin (ukuran font kecil
  // di bawah transformasi besar kurang tajam di sebagian peramban).
  const text = (s: string, x: number, y: number, color: string, size: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = color;
    ctx.font = `${Math.round(size * T)}px ${v.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, (x + 0.5) * T, (y + 0.5) * T);
  };
  if (g.phase === "eat" && g.eaten) text(String(g.eaten.pts), g.eaten.x, g.eaten.y, C.ghostPts, 0.78);
  for (const p of g.popups) text(String(p.pts), p.x, p.y, C.fruitPts, 0.78);
  if (g.phase === "ready") text("SIAP!", 13.5, 17, C.text, 1.05);
  if (g.phase === "over") text("TAMAT", 13.5, 17, C.over, 1.05);

  // Baris bawah: cadangan nyawa (kiri) dan buah level terakhir (kanan).
  tile();
  const y = ROWS + 0.6;
  for (let i = 0; i < Math.min(g.lives - 1, 6); i++) paintPac(ctx, 2 + i * 2, y, LEFT, 0.22 * Math.PI);
  for (let i = 0, lv = g.level; i < 7 && lv >= 1; i++, lv--) paintFruit(ctx, fruitFor(lv), 25 - i * 2, y);
}

/* -------------------------------------------------------------- komponen */

type Ui = "title" | "running" | "paused" | "over";
const KEYS: Record<string, Dir> = {
  arrowup: UP,
  w: UP,
  arrowleft: LEFT,
  a: LEFT,
  arrowdown: DOWN,
  s: DOWN,
  arrowright: RIGHT,
  d: RIGHT,
};

export default function PacMan() {
  const [ui, setUi] = useState<Ui>("title");
  const [hud, setHud] = useState({ score: 0, level: 1, lives: 3 });
  const [best, setBest] = useState(0);
  const [finalScore, setFinalScore] = useState(0);
  const [loading, setLoading] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const uiRef = useRef<Ui>("title");
  const bestRef = useRef(0);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const runRef = useRef<Run | null>(null);
  const startingRef = useRef(false);

  const setMode = useCallback((u: Ui) => {
    uiRef.current = u;
    setUi(u);
  }, []);

  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
    tickets.warm();
  }, []);

  // Ronde baru menunggu tiket (biasanya sudah diambil lebih dulu): seed tiket = keacakan ronde.
  const start = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setLoading(true);
    const t = await tickets.take();
    startingRef.current = false;
    setLoading(false);
    gameRef.current = createGame(t.seed);
    runRef.current = newRun(t);
    setHud({ score: 0, level: 1, lives: 3 });
    setMode("running");
    hostRef.current?.focus({ preventScroll: true });
  }, [setMode]);

  /** Tekanan arah masuk antrean; tiap langkah simulasi memakai paling banyak satu. */
  const press = useCallback((d: Dir) => {
    const r = runRef.current;
    if (r && r.queue.length < 8) r.queue.push(d);
  }, []);

  const togglePause = useCallback(() => {
    if (uiRef.current === "running") setMode("paused");
    else if (uiRef.current === "paused") setMode("running");
  }, [setMode]);

  // ---- kanvas: ukuran, loop, dan pembersihan ----
  useEffect(() => {
    const cv = canvasRef.current;
    const host = hostRef.current;
    if (!cv || !host) return;
    if (!gameRef.current) gameRef.current = createGame();

    const walls = document.createElement("canvas");
    const wallsFlash = document.createElement("canvas");
    const reducedQ = window.matchMedia("(prefers-reduced-motion: reduce)");
    let font = "monospace";
    let sizeKey = "";

    const fit = () => {
      const w = cv.clientWidth;
      if (!w) return null;
      const dpr = window.devicePixelRatio || 1;
      const T = w / COLS;
      const pw = Math.round(w * dpr);
      const ph = Math.round(T * VIEW_ROWS * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
      }
      const key = `${pw}x${ph}`;
      if (key !== sizeKey && gameRef.current) {
        sizeKey = key;
        if (titleRef.current) font = getComputedStyle(titleRef.current).fontFamily || font;
        for (const [cnv, color] of [
          [walls, C.wall],
          [wallsFlash, C.wallFlash],
        ] as const) {
          cnv.width = pw;
          cnv.height = ph;
          const wc = cnv.getContext("2d");
          if (!wc) continue;
          wc.setTransform(dpr * T, 0, 0, dpr * T, dpr * T * 0.5, dpr * T * 0.5);
          paintWalls(wc, gameRef.current, color);
        }
      }
      return { T, dpr };
    };

    const ro = new ResizeObserver(() => fit());
    ro.observe(host);

    let raf = 0;
    let last = 0;
    let hudClock = 0;

    const endGame = (g: Game) => {
      setMode("over");
      setFinalScore(g.score);
      setHud({ score: g.score, level: g.level, lives: 0 });
      const r = runRef.current;
      if (r && g.score > 0 && r.steps <= MAX_STEPS) void submitRun(r.ticket, { steps: r.steps, log: r.log.toString() });
      runRef.current = null;
      if (g.score > bestRef.current) {
        bestRef.current = g.score;
        setBest(g.score);
        store.set(BEST_KEY, String(g.score));
        void fire(false, () => {});
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      if (document.hidden) return;
      const g = gameRef.current;
      if (!g) return;
      const run = runRef.current;
      if (uiRef.current === "running" && dt > 0 && run) {
        // Simulasi maju dalam langkah tetap (sama persis dengan pemutaran ulang server).
        const events: GameEvent[] = [];
        run.acc += dt;
        while (run.acc >= STEP && g.phase !== "over") {
          run.acc -= STEP;
          const d = run.queue.shift();
          if (d !== undefined) {
            run.vals = pressVals(run.vals, d);
            run.log.push(run.steps, run.vals);
            input(g, d);
          }
          events.push(...update(g, STEP));
          run.steps++;
        }
        if (events.some((e) => e.kind === "over")) endGame(g);
        hudClock += dt;
        if (hudClock > 0.1 || events.length) {
          hudClock = 0;
          setHud((h) => (h.score === g.score && h.level === g.level && h.lives === g.lives ? h : { score: g.score, level: g.level, lives: g.lives }));
        }
      } else if (uiRef.current === "title") {
        // Layar judul: hantu tetap berayun di rumah, titik besar berkedip.
        g.time += dt;
      }
      const v = fit();
      const ctx = cv.getContext("2d");
      if (!v || !ctx) return;
      drawFrame(ctx, g, { ...v, font, reduced: reducedQ.matches }, walls, wallsFlash);
    };
    raf = requestAnimationFrame(frame);

    // Jeda otomatis saat tab/jendela ditinggal.
    const away = () => {
      if (uiRef.current === "running") setMode("paused");
    };
    const onVis = () => document.hidden && away();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", away);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", away);
    };
  }, [setMode]);

  // ---- papan tombol ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const k = e.key.toLowerCase();
      const d = KEYS[k];
      const mode = uiRef.current;
      if (d !== undefined) {
        if (mode === "title" || mode === "over") return;
        e.preventDefault();
        if (mode === "paused") setMode("running");
        press(d);
      } else if (k === "p" || k === "escape") {
        if (mode === "running" || mode === "paused") {
          e.preventDefault();
          togglePause();
        }
      } else if (k === "enter" || k === " ") {
        if (el && el.tagName === "BUTTON") return;
        if (mode === "title" || mode === "over") {
          e.preventDefault();
          void start();
        } else if (mode === "paused") {
          e.preventDefault();
          setMode("running");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [start, togglePause, setMode, press]);

  // ---- usap layar: tiap 18 px geseran = satu arah, bisa berantai ----
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (uiRef.current !== "running" || e.pointerType === "mouse") return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP;
    press(d);
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerUp = () => {
    swipe.current = null;
  };

  const shownScore = ui === "over" ? finalScore : hud.score;

  return (
    <div className="flex w-[min(94vw,560px)] flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div ref={titleRef} className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">
            Pac-Man
          </div>
          <div className="text-left text-xs text-[var(--dim)]">Level {hud.level}</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Skor" value={shownScore} />
          <Stat label="Tertinggi" value={Math.max(best, shownScore)} />
        </div>
      </div>

      <div
        ref={hostRef}
        tabIndex={-1}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative w-full touch-none select-none overflow-hidden rounded-xl border border-[var(--line)] bg-[#05071a] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        style={{ aspectRatio: `${COLS} / ${VIEW_ROWS}` }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Labirin Pac-Man, level ${hud.level}, skor ${shownScore}, nyawa ${Math.max(hud.lives, 0)}`}
          className="absolute inset-0 size-full"
        />

        {ui === "title" && (
          <Overlay>
            <p className="font-display text-2xl uppercase tracking-[0.16em] text-[var(--fg)]">Pac-Man</p>
            <p className="mx-auto max-w-[22rem] text-xs leading-relaxed text-[var(--dim)]">
              Habiskan semua titik. Titik besar membuat hantu takut selama beberapa detik: saat itu mereka bisa dimakan.
            </p>
            <ul className="mx-auto grid max-w-[22rem] gap-1 text-left text-xs text-[var(--dim)]">
              <li>
                <b className="text-[var(--fg)]">Panah</b> atau <b className="text-[var(--fg)]">WASD</b>; tekan lebih awal untuk belok di
                persimpangan berikutnya
              </li>
              <li>
                Layar sentuh: <b className="text-[var(--fg)]">usap</b> ke arah tujuan
              </li>
              <li>
                <b className="text-[var(--fg)]">P</b> / <b className="text-[var(--fg)]">Esc</b> untuk jeda
              </li>
            </ul>
            <PrimaryButton onClick={start}>{loading ? "Menyiapkan…" : "Mulai"}</PrimaryButton>
          </Overlay>
        )}

        {ui === "paused" && (
          <Overlay>
            <p className="font-display text-xl uppercase tracking-[0.16em] text-[var(--fg)]">Jeda</p>
            <p className="text-xs text-[var(--dim)]">Skor {hud.score} · Level {hud.level}</p>
            <PrimaryButton onClick={() => setMode("running")}>Lanjut</PrimaryButton>
          </Overlay>
        )}

        {ui === "over" && (
          <Overlay lower>
            <div className="text-sm text-[var(--dim)]">
              Skor <b className="font-display text-base text-[var(--fg)]">{finalScore}</b> · sampai level {hud.level}
            </div>
            <p className="text-xs text-[var(--dim)]">
              Tertinggi <b className="text-[var(--fg)]">{best}</b>
              {finalScore > 0 && finalScore >= best ? " · rekor baru!" : ""}
            </p>
            <PrimaryButton onClick={start}>{loading ? "Menyiapkan…" : "Main lagi"}</PrimaryButton>
          </Overlay>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span className="hidden sm:inline">Panah / WASD · P jeda · Enter mulai</span>
        <span className="sm:hidden">Usap untuk berbelok</span>
        <div className="flex gap-3">
          {(ui === "running" || ui === "paused") && (
            <button type="button" onClick={togglePause} className="underline underline-offset-4 hover:text-[var(--fg)] focus-visible:text-[var(--fg)]">
              {ui === "paused" ? "Lanjut" : "Jeda"}
            </button>
          )}
          <button type="button" onClick={start} className="underline underline-offset-4 hover:text-[var(--fg)] focus-visible:text-[var(--fg)]">
            Ulangi
          </button>
        </div>
      </div>
    </div>
  );
}

function Overlay({ children, lower = false }: { children: React.ReactNode; lower?: boolean }) {
  return (
    <div
      className={`absolute inset-x-0 grid place-content-center gap-2 p-5 text-center ${
        lower ? "bottom-[9%]" : "inset-y-0 bg-[#05071a]/55"
      }`}
    >
      <div className="grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] px-5 py-4 shadow-lg">{children}</div>
    </div>
  );
}

function PrimaryButton({ onClick, children }: { onClick: () => unknown; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto mt-1 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]"
    >
      {children}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-16 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}


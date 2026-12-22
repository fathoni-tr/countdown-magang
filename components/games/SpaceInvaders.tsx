"use client";

// Space Invaders: formasi 5×11 berbaris ke samping lalu turun di tepi, makin
// cepat saat alien berkurang. Meriam hanya boleh punya satu peluru di layar.
// Bunker terkikis per piksel. Aturan murni ada di lib/spaceinvaders.
//
// Kanvas digambar pada resolusi asli 224×256 lalu diperbesar dengan
// image-rendering: pixelated, jadi tiap piksel sprite tetap kotak tajam.
// Warna dibaca dari variabel tema setiap frame, jadi ganti tema langsung ikut.
import { useCallback, useEffect, useRef, useState } from "react";
import { NextTicket } from "@/lib/nextticket";
import { InputLog } from "@/lib/inputlog";
import {
  BOOM,
  BUNKER_H,
  BUNKER_W,
  COLS,
  DIR_LEFT,
  DIR_NONE,
  DIR_RIGHT,
  GROUND_Y,
  H,
  KIND_SPRITES,
  LIVES,
  LOG_SPEC,
  MAX_STEPS,
  PLAYER,
  PLAYER_BOOM,
  PLAYER_Y,
  ROWS,
  ROW_KIND,
  SHOTS,
  CRAB,
  OCTO,
  SQUID,
  STEP,
  SHOT_H,
  UFO,
  UFO_Y,
  W,
  alienRect,
  createGame,
  step,
  type Ev,
  type Game,
  type Sprite,
} from "@/lib/spaceinvaders";
import { fire } from "@/lib/confetti";
import { submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "spaceinvaders-best";
const tickets = new NextTicket("spaceinvaders");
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

/** Rekaman ronde untuk papan peringkat: langkah tetap + arah/tembak per langkah. */
type Run = { ticket: RunTicket; log: InputLog; left: boolean; right: boolean; fire: boolean; steps: number; acc: number };
const newRun = (ticket: RunTicket): Run => ({
  ticket,
  log: new InputLog(LOG_SPEC.fields),
  left: false,
  right: false,
  fire: false,
  steps: 0,
  acc: 0,
});

type Hud = { score: number; lives: number; wave: number };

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
  const runRef = useRef<Run | null>(null);
  const startingRef = useRef(false);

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

  // Ronde baru memakai seed tiket server (keacakan UFO dan tembakan alien).
  const start = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    const t = await tickets.take();
    startingRef.current = false;
    gameRef.current = createGame(t.seed);
    runRef.current = newRun(t);
    setNewBest(false);
    setInvaded(false);
    setHud({ score: 0, lives: LIVES, wave: 1 });
    setPhase("playing");
    boxRef.current?.focus();
  }, [setPhase]);

  const finish = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    // Kirim ronde: langkah tetap + rekaman input; server yang menghitung skornya.
    const r = runRef.current;
    if (r && g.score > 0 && r.steps <= MAX_STEPS) void submitRun(r.ticket, { steps: r.steps, log: r.log.toString() });
    runRef.current = null;
    setInvaded(g.invaded);
    syncHud();
    setPhase("over");
    if (g.score > bestRef.current) {
      bestRef.current = g.score;
      setBest(g.score);
      setNewBest(true);
      store.set(BEST_KEY, String(g.score));
      void fire(false, () => {});
    }
  }, [setPhase, syncHud]);

  const pause = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    const r = runRef.current;
    if (r) r.left = r.right = r.fire = false;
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
    // Layar judul: satu formasi diam untuk dipandang.
    gameRef.current = createGame(1);
    tickets.warm();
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
        const r = runRef.current;
        if (r) {
          // Simulasi maju dalam langkah tetap (sama persis dengan pemutaran ulang server).
          let ev: Ev = "none";
          r.acc += dt;
          while (r.acc >= STEP) {
            r.acc -= STEP;
            const f = r.fire;
            r.fire = false;
            const dir = r.left === r.right ? DIR_NONE : r.right ? DIR_RIGHT : DIR_LEFT;
            r.log.push(r.steps, [dir, f ? 1 : 0]);
            const e = step(g, STEP, dir, f);
            r.steps++;
            if (e !== "none") ev = e;
            if (e === "over") break;
          }
          if (ev === "over") finish();
          else if (ev === "hud") syncHud();
        }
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
      const r = runRef.current;
      if (!r) return;
      if (isLeft(e.key)) r.left = true;
      else if (isRight(e.key)) r.right = true;
      else if (isFire(e)) {
        if (!e.repeat) r.fire = true;
      } else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      const r = runRef.current;
      if (!r) return;
      if (isLeft(e.key)) r.left = false;
      if (isRight(e.key)) r.right = false;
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
    const r = runRef.current;
    if (!r) return;
    if (on) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    r[dir] = on && phaseRef.current === "playing";
  };
  const shoot = (e: React.PointerEvent) => {
    e.preventDefault();
    const r = runRef.current;
    if (r && phaseRef.current === "playing") r.fire = true;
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

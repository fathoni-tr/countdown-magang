"use client";

// Drift Boss: mobil melaju sendiri di jalan isometrik yang terus berbelok 90°.
// Satu tombol: TAHAN membuat mobil berbelok ke satu sisi, LEPAS ke sisi lain.
// Keluar dari platform = jatuh = selesai. Skor = jarak + 100 per koin.
//
// Semua gerak ada di dalam Run (ref) dan digambar langsung ke canvas; React
// hanya memegang layar (start/bermain/selesai) dan angka HUD yang diperbarui
// ~10x/detik, supaya render tidak jalan 60x/detik.
//
// Papan peringkat: lintasan dibuat dari seed tiket server, simulasi berjalan dengan langkah tetap
// 1/60 detik, dan tombol per langkah direkam lalu dikirim saat jatuh (lib/runs/games/driftboss.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COIN_POINTS,
  LOG_SPEC,
  STEP_MS,
  createRun,
  scoreOf,
  stepLogged,
  tileKey,
  tilesOf,
  type DriftRun,
  type Tile,
} from "@/lib/driftboss";
import { fire } from "@/lib/confetti";
import { InputLog } from "@/lib/inputlog";
import { NextTicket } from "@/lib/nextticket";
import { submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "driftboss-best";
const TWO_PI = Math.PI * 2;

type Phase = "start" | "playing" | "over";

type Run = DriftRun & {
  tiles: Tile[];
  tileSet: Set<string>;
  /** Tombol sedang ditahan (direkam tiap langkah). */
  held: boolean;
  /** 0..1, animasi jatuh setelah game over. */
  overT: number;
};

const runFor = (seed: number): Run => {
  const base = createRun(seed);
  const tiles = tilesOf(base.track);
  return { ...base, tiles, tileSet: new Set(tiles.map(tileKey)), held: false, overT: 0 };
};

/** Tiket papan peringkat diambil lebih awal supaya ronde bisa langsung mulai dari seed server. */
const tickets = new NextTicket("driftboss");

/** Warna jalan dipaku (bukan warna tema) supaya tetap hangat di terang & gelap. */
const TOP = "#dbc9a5";
const SIDE_X = "#b79c74";
const SIDE_Z = "#a98e67";
const LINE = "rgba(80,62,36,0.18)";

/**
 * Satu frame: proyeksi isometrik (x,z) -> layar, kamera mengikuti mobil,
 * ubin digambar belakang->depan, lalu koin dan mobil.
 */
function drawScene(
  ctx: CanvasRenderingContext2D,
  cv: HTMLCanvasElement,
  run: Run,
  phase: Phase,
  now: number,
) {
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
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // U = piksel per satuan dunia. Ubin 1×1 jadi belah ketupat 2U × U.
  const U = Math.min(w / 11, h / 6.5);
  const cx = w / 2;
  const cy = h * 0.54;
  const car = run.car;
  const sx = (x: number, z: number) => cx + (x - car.x - (z - car.z)) * U;
  const sy = (x: number, z: number) => cy + (x - car.x + (z - car.z)) * U * 0.5;

  const D = U * 0.42; // tebal sisi platform
  const pad = 2 * U;

  for (const t of run.tiles) {
    const x = sx(t.i, t.j);
    const y = sy(t.i, t.j);
    // Culling: ubin yang jauh di luar layar tidak perlu digambar.
    if (x + U < -pad || x - U > w + pad || y + U / 2 + D < -pad || y - U / 2 > h + pad) continue;

    // Sisi yang terlihat cuma dua: menghadap +x dan +z (bawah layar).
    if (!run.tileSet.has(`${t.i + 1},${t.j}`)) {
      ctx.beginPath();
      ctx.moveTo(x + U, y);
      ctx.lineTo(x, y + U / 2);
      ctx.lineTo(x, y + U / 2 + D);
      ctx.lineTo(x + U, y + D);
      ctx.closePath();
      ctx.fillStyle = SIDE_X;
      ctx.fill();
    }
    if (!run.tileSet.has(`${t.i},${t.j + 1}`)) {
      ctx.beginPath();
      ctx.moveTo(x - U, y);
      ctx.lineTo(x, y + U / 2);
      ctx.lineTo(x, y + U / 2 + D);
      ctx.lineTo(x - U, y + D);
      ctx.closePath();
      ctx.fillStyle = SIDE_Z;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(x, y - U / 2);
    ctx.lineTo(x + U, y);
    ctx.lineTo(x, y + U / 2);
    ctx.lineTo(x - U, y);
    ctx.closePath();
    ctx.fillStyle = TOP;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = LINE;
    ctx.stroke();
  }

  // Koin, dengan bayangan kecil di jalan supaya terasa melayang.
  for (let i = 0; i < run.track.coins.length; i++) {
    if (run.taken.has(i)) continue;
    const c = run.track.coins[i];
    const x = sx(c.x, c.z);
    const y = sy(c.x, c.z);
    if (x < -pad || x > w + pad || y < -pad || y > h + pad) continue;
    const bob = Math.sin(now / 280 + i) * U * 0.05;

    ctx.globalAlpha = 0.18;
    ctx.fillStyle = "#1f2937";
    ctx.beginPath();
    ctx.ellipse(x, y + U * 0.2, U * 0.17, U * 0.08, 0, 0, TWO_PI);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(x, y - U * 0.3 + bob);
    ctx.fillStyle = "#e9b52c";
    ctx.beginPath();
    ctx.ellipse(0, 0, U * 0.19, U * 0.22, 0, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = "#b8860b";
    ctx.lineWidth = Math.max(1, U * 0.03);
    ctx.stroke();
    ctx.fillStyle = "#f8dc86";
    ctx.beginPath();
    ctx.ellipse(-U * 0.03, -U * 0.04, U * 0.09, U * 0.13, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  // Mobil: kotak membulat yang diputar searah heading di layar.
  const over = phase === "over" ? run.overT : 0;
  const fall = over * over * U * 3.4;
  const px = sx(car.x, car.z);
  const py = sy(car.x, car.z);
  const dx = Math.cos(car.heading);
  const dz = Math.sin(car.heading);
  const ang = Math.atan2((dx + dz) * 0.5, dx - dz);

  // Bayangan di jalan.
  ctx.save();
  ctx.translate(px, py + U * 0.16);
  ctx.rotate(ang);
  ctx.globalAlpha = 0.22 * (1 - over);
  ctx.fillStyle = "#1f2937";
  ctx.beginPath();
  ctx.ellipse(0, 0, U * 0.6, U * 0.26, 0, 0, TWO_PI);
  ctx.fill();
  ctx.restore();

  const L = U * 1.05;
  const B = U * 0.58;
  ctx.save();
  ctx.translate(px, py + fall);
  ctx.rotate(ang + over * 1.6);
  ctx.globalAlpha = 1 - over * 0.9;
  // Badan gelap (outline) lalu bodi biru.
  ctx.fillStyle = "#1f2937";
  ctx.beginPath();
  ctx.roundRect(-L / 2, -B / 2, L, B, B * 0.34);
  ctx.fill();
  ctx.fillStyle = "#2f6f9f";
  ctx.beginPath();
  ctx.roundRect(-L / 2 + U * 0.02, -B / 2 + U * 0.02, L - U * 0.04, B - U * 0.04, B * 0.3);
  ctx.fill();
  // Kaca depan.
  ctx.fillStyle = "#cfe7f5";
  ctx.beginPath();
  ctx.roundRect(L * 0.02, -B * 0.34, L * 0.3, B * 0.68, B * 0.16);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath();
  ctx.roundRect(L * 0.06, -B * 0.28, L * 0.08, B * 0.56, B * 0.08);
  ctx.fill();
  // Lampu depan.
  ctx.fillStyle = "#ffe9a8";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(L * 0.45, side * B * 0.26, Math.max(1.5, U * 0.055), 0, TWO_PI);
    ctx.fill();
  }
  ctx.restore();
}

export default function DriftBoss() {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const phaseRef = useRef<Phase>("start");
  const bestRef = useRef(0);
  // Rekaman ronde untuk papan peringkat: tiket, input per langkah, dan jumlah langkah.
  const ticketRef = useRef<RunTicket | null>(null);
  const logRef = useRef(new InputLog(LOG_SPEC.fields));
  const stepsRef = useRef(0);
  const starting = useRef(false);
  const [loading, setLoading] = useState(false);

  const [phase, setPhase] = useState<Phase>("start");
  const [dist, setDist] = useState(0);
  const [coins, setCoins] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);

  const startGame = useCallback(() => {
    if (starting.current) return;
    starting.current = true;
    setLoading(true);
    // Biasanya tiket sudah siap (diambil lebih awal); kalau belum, tunggu sebentar.
    void tickets.take().then((t) => {
      starting.current = false;
      setLoading(false);
      ticketRef.current = t;
      runRef.current = runFor(t.seed);
      logRef.current = new InputLog(LOG_SPEC.fields);
      stepsRef.current = 0;
      phaseRef.current = "playing";
      setDist(0);
      setCoins(0);
      setNewBest(false);
      setPhase("playing");
    });
  }, []);

  const finish = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    run.held = false;
    run.overT = 0;
    phaseRef.current = "over";
    const s = scoreOf(run.distance, run.coins);
    const t = ticketRef.current;
    ticketRef.current = null;
    if (t && s > 0) void submitRun(t, { steps: stepsRef.current, log: logRef.current.toString() });
    setDist(Math.floor(run.distance));
    setCoins(run.coins);
    setPhase("over");
    if (s > bestRef.current) {
      bestRef.current = s;
      setBest(s);
      setNewBest(true);
      store.set(BEST_KEY, String(s));
      void fire(false, () => {});
    } else {
      setNewBest(false);
    }
  }, []);

  // Rekor dibaca setelah mount (localStorage tidak ada saat SSR), dan satu
  // lintasan disiapkan untuk layar awal.
  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
    runRef.current = runFor((Math.random() * 0x7fffffff) | 0);
    tickets.warm();
  }, []);

  // Loop gambar + simulasi. Satu rAF, dt dibatasi 50 ms, berhenti saat unmount.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = 0;
    let hud = 0;
    let acc = 0;

    /** Langkah tetap 1/60 detik: fisika sama di semua layar dan bisa diputar ulang server. */
    const step = (run: Run, dt: number) => {
      acc += dt * 1000;
      while (acc >= STEP_MS && phaseRef.current === "playing") {
        acc -= STEP_MS;
        const v = [run.held ? 1 : 0];
        logRef.current.push(stepsRef.current++, v);
        if (stepLogged(run, v)) {
          finish();
          return;
        }
      }
      hud += dt;
      if (hud >= 0.1) {
        hud = 0;
        setDist(Math.floor(run.distance));
        setCoins(run.coins);
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      const run = runRef.current;
      if (!run) return;
      if (phaseRef.current === "playing") {
        // Tab disembunyikan = jeda; frame yang menumpuk tidak dihitung.
        if (!document.hidden) step(run, dt);
        else acc = 0;
      } else if (phaseRef.current === "over") {
        acc = 0;
        run.overT = Math.min(1, run.overT + dt * 2.2);
      }
      drawScene(ctx, cv, run, phaseRef.current, now);
    };
    raf = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => {
      const run = runRef.current;
      if (run) drawScene(ctx, cv, run, phaseRef.current, performance.now());
    });
    // Ukuran kanvas = lebar kotak (canvas-nya 100%), jadi amati kotaknya.
    if (boxRef.current) ro.observe(boxRef.current);

    const onVisibility = () => {
      last = 0;
      if (document.hidden && runRef.current) runRef.current.held = false;
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [finish]);

  // Spasi = tombol. Lepas/buram juga melepas tombol, jadi mobil tidak terus
  // berbelok setelah fokus pindah.
  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === "Space" || e.key === " ";
    const down = (e: KeyboardEvent) => {
      if (!isSpace(e) || phaseRef.current !== "playing") return;
      e.preventDefault();
      if (runRef.current) runRef.current.held = true;
    };
    const up = (e: KeyboardEvent) => {
      if (!isSpace(e) || !runRef.current) return;
      runRef.current.held = false;
    };
    const blur = () => {
      if (runRef.current) runRef.current.held = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const press = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== "playing" || !runRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    runRef.current.held = true;
  };
  const release = () => {
    if (runRef.current) runRef.current.held = false;
  };

  const score = scoreOf(dist, coins);

  return (
    <div className="flex w-[min(96vw,720px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">
            Drift Boss
          </div>
          <div className="text-xs text-[var(--dim)]">Satu tombol: tahan atau lepas untuk berbelok</div>
        </div>
        <div className="flex items-center gap-2">
          <Stat label="Jarak" value={dist} />
          <Stat label="Koin" value={coins} />
        </div>
      </div>

      <div
        ref={boxRef}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        className="relative w-full touch-none select-none overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-sm"
      >
        <canvas
          ref={canvasRef}
          className="block aspect-[16/10] w-full"
          role="img"
          aria-label="Jalan isometrik Drift Boss"
        />

        {phase === "start" && (
          <div className="absolute inset-0 grid place-content-center gap-3 bg-[var(--card)]/85 p-6 text-center backdrop-blur-sm">
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">
              Drift Boss
            </p>
            <p className="text-sm text-[var(--fg)]">Tahan tombol untuk berbelok</p>
            <p className="mx-auto max-w-xs text-xs leading-relaxed text-[var(--dim)]">
              Tahan di satu sisi, lepas ke sisi sebaliknya. Mobil terus melaju, jadi berbeloklah
              tepat di tikungan. Jangan sampai keluar dari jalan; tiap koin bernilai {COIN_POINTS}{" "}
              poin.
            </p>
            <button
              type="button"
              onClick={startGame}
              disabled={loading}
              className="justify-self-center rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
            >
              {loading ? "Menyiapkan…" : "Mulai"}
            </button>
          </div>
        )}

        {phase === "over" && (
          <div className="absolute inset-0 grid place-content-center gap-1 bg-[var(--card)]/85 p-6 text-center backdrop-blur-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">Jatuh dari jalan</p>
            <p className="font-display text-4xl tabular-nums text-[var(--fg)]">{score}</p>
            <p className="text-xs text-[var(--dim)]">
              Jarak {dist} · Koin {coins} · Terbaik {best}
            </p>
            {newBest && (
              <p className="text-sm font-semibold text-[var(--accent)]" role="status">
                Rekor baru!
              </p>
            )}
            <button
              type="button"
              onClick={startGame}
              disabled={loading}
              className="mt-2 justify-self-center rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
            >
              {loading ? "Menyiapkan…" : "Main lagi"}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span>{phase === "playing" ? "Tahan / lepas · Spasi" : "Tahan untuk satu sisi, lepas untuk sisi lain"}</span>
        <span className="tabular-nums">
          Terbaik <b className="font-display text-[var(--fg)]">{best}</b>
        </span>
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

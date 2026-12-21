"use client";

// Flappy Rupiah — versi grafik trading: USD/IDR tampil seperti chart 5 hari
// (grid, sumbu harga, candle hijau/merah), burung jadi penanda nilai tukar
// yang meninggalkan garis harga di belakangnya. Nilai tukar mulai dari
// Rp 18.400 per dolar: burung naik = kurs naik, turun = kurs turun, dan waktu
// terus mendorongnya naik. Skor = nilai tukar tertinggi.
//
// Mekaniknya tetap dari lib/flappy.ts (murni, ada tesnya). Di sini hanya
// gambar: seluruh gerak hidup di ref dan digambar langsung ke canvas, React
// memegang layar (mulai/bermain/selesai) dan HUD yang diperbarui ~10x/detik.
//
// Papan peringkat: ronde dibuat dari seed tiket server, simulasi berjalan dengan langkah tetap
// 1/60 detik, dan jumlah kepakan per langkah direkam lalu dikirim saat selesai (lib/runs/games/flappyrupiah.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import {
  BIRD_X,
  GATE_BONUS,
  GROUND_Y,
  LOG_SPEC,
  NOTE_VALUES,
  RATE0,
  STEP_MS,
  WORLD_H,
  WORLD_W,
  makeFlappy,
  notePos,
  pipeRects,
  scoreOf,
  stepLogged,
  type Flappy,
} from "@/lib/flappy";
import { InputLog } from "@/lib/inputlog";
import { formatRupiah } from "@/lib/money";
import { NextTicket } from "@/lib/nextticket";
import { submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "flappyrupiah-best";
const TWO_PI = Math.PI * 2;

/** Skala sumbu: rupiah per satuan dunia, dipakai untuk label di sekitar kurs. */
const RATE_PER_UNIT = 26;
const DAYS = ["15 Des", "16 Des", "17 Des", "18 Des", "19 Des"];

type Phase = "start" | "playing" | "over";

/** Tiket papan peringkat diambil lebih awal supaya ronde bisa langsung mulai dari seed server. */
const tickets = new NextTicket("flappyrupiah");

/** Warna dipaku (tidak ikut tema) supaya chart tetap terang di terang & gelap. */
const INK = "#1f2937";
const GRID = "rgba(31,41,55,0.09)";
const AXIS = "rgba(31,41,55,0.48)";
const UP = "#16a34a";
const DOWN = "#dc2626";
const PRICE = "#1a73e8";
const CARD = "#ffffff";

const priceText = (v: number) => Math.round(v).toLocaleString("id-ID");

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Harga di ketinggian y, relatif terhadap kurs sekarang di posisi burung. */
const priceAt = (y: number, run: Flappy) => run.rate + (run.y - y) * RATE_PER_UNIT;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Latar chart: gradien putih, grid, sumbu harga, tanggal, dan candle hiasan. */
function drawChart(ctx: CanvasRenderingContext2D, run: Flappy) {
  const bg = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  bg.addColorStop(0, "#fdfefe");
  bg.addColorStop(1, "#eef4f8");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_W, GROUND_Y);

  // Pita sumbu tanggal di bawah chart (digambar dulu supaya label tanggal
  // tidak tertutup).
  ctx.fillStyle = "#f7fafc";
  ctx.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);
  ctx.strokeStyle = "rgba(31,41,55,0.16)";
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(WORLD_W, GROUND_Y);
  ctx.stroke();

  // Grid harga + label di kanan.
  ctx.font = "1.32px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const bottom = priceAt(GROUND_Y, run);
  const top = priceAt(0, run);
  const STEP = 250;
  for (let p = Math.ceil(bottom / STEP) * STEP; p <= top; p += STEP) {
    const y = run.y + (run.rate - p) / RATE_PER_UNIT;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_W, y);
    ctx.stroke();
    ctx.fillStyle = AXIS;
    ctx.fillText(priceText(p), WORLD_W - 1.2, y - 0.9);
  }

  // Grid tanggal; bergeser pelan mengikuti waktu permainan.
  const shift = (run.t * run.speed * 0.35) % 20;
  ctx.textAlign = "center";
  for (let i = -1; i < 7; i++) {
    const x = i * 20 - shift;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 0.12;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, GROUND_Y);
    ctx.stroke();
    ctx.fillStyle = AXIS;
    ctx.fillText(DAYS[(i + 5) % DAYS.length], x, GROUND_Y + 3.4);
  }

  // Candle hiasan di belakang (hanya dekorasi; tidak bertabrakan).
  const drift = (run.t * run.speed * 0.22) % 12;
  for (let i = -2; i < 10; i++) {
    const x = i * 12 - drift;
    const cy = 29 + Math.sin(i * 1.7) * 8 + Math.sin(i * 0.9 + 1) * 2.5;
    const h = 3.6 + Math.abs(Math.sin(i * 2.3)) * 3.4;
    const up = Math.sin(i * 1.7 + 0.5) >= 0;
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = up ? UP : DOWN;
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(x + 1.05, cy - h / 2 - 1.1);
    ctx.lineTo(x + 1.05, cy + h / 2 + 1.1);
    ctx.stroke();
    ctx.fillStyle = up ? UP : DOWN;
    ctx.fillRect(x, cy - h / 2, 2.1, h);
    ctx.globalAlpha = 1;
  }

  // Judul pair ala halaman finance.
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(31,41,55,0.55)";
  ctx.font = "bold 2.1px system-ui, sans-serif";
  ctx.fillText("USD/IDR", 3, 5.2);
  ctx.fillStyle = INK;
  ctx.font = "bold 2.9px system-ui, sans-serif";
  ctx.fillText(priceText(run.rate), 3, 9.3);
  ctx.fillStyle = "rgba(31,41,55,0.4)";
  ctx.font = "1.35px system-ui, sans-serif";
  ctx.fillText("Rupiah per dolar AS", 3, 11.6);

  // Badge 5D di kanan atas.
  ctx.fillStyle = "rgba(26,115,232,0.1)";
  roundRect(ctx, WORLD_W - 10.5, 2.2, 7.6, 3.6, 1.1);
  ctx.fill();
  ctx.fillStyle = PRICE;
  ctx.font = "bold 1.6px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("5D", WORLD_W - 6.7, 4.05);
  ctx.textAlign = "left";
}

/** Blok candle yang jadi rintangan: sumbu (wick) + badan + garis tebal di tepi celah. */
function drawCandleWall(
  ctx: CanvasRenderingContext2D,
  rc: { x: number; y: number; w: number; h: number },
  cap: "top" | "bottom",
  up: boolean,
) {
  if (rc.h <= 0.3) return;
  const color = up ? UP : DOWN;
  const cx = rc.x + rc.w / 2;

  // Wick menembus badan dan sedikit ke arah celah.
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(cx, rc.y - 0.8);
  ctx.lineTo(cx, rc.y + rc.h + 0.8);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Badan candle: cukup pekat supaya jelas sebagai rintangan.
  const inX = rc.x + 1.1;
  const inW = rc.w - 2.2;
  const inY = cap === "bottom" ? rc.y + 0.9 : rc.y;
  const inH = cap === "bottom" ? rc.h - 1.4 : rc.h - 0.9;
  if (inW > 0 && inH > 0) {
    ctx.globalAlpha = 0.17;
    ctx.fillStyle = color;
    ctx.fillRect(inX, inY, inW, inH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 0.24;
    ctx.strokeRect(inX, inY, inW, inH);
    ctx.globalAlpha = 1;
  }

  // Bibir celah: garis tebal, dari situ harga memantul.
  const edgeY = cap === "bottom" ? rc.y + rc.h - 0.9 : rc.y;
  ctx.fillStyle = color;
  ctx.fillRect(rc.x, edgeY, rc.w, 0.9);

  // Label transaksi di badan yang cukup tinggi.
  if (rc.h > 14) {
    ctx.save();
    ctx.translate(cx, rc.y + rc.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "bold 2.2px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(up ? "BELI" : "JUAL", 0, 0.2);
    ctx.restore();
  }
}

/** Lembaran rupiah di celah: label profit kecil yang bergoyang. */
function drawNote(ctx: CanvasRenderingContext2D, x: number, y: number, value: number, now: number) {
  const w = value >= 1_000 ? 6.6 : 5.8;
  const h = 3.2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(now / 520 + x * 0.6) * 0.16);

  ctx.fillStyle = "rgba(31,41,55,0.18)";
  roundRect(ctx, -w / 2 + 0.25, -h / 2 + 0.35, w, h, 0.6);
  ctx.fill();

  ctx.fillStyle = "#0f766e";
  roundRect(ctx, -w / 2, -h / 2, w, h, 0.6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 0.18;
  roundRect(ctx, -w / 2 + 0.35, -h / 2 + 0.35, w - 0.7, h - 0.7, 0.35);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.font = "bold 1.45px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(value >= 1_000 ? `Rp ${value / 1000}rb` : `Rp ${value}`, 0, 0.1);
  ctx.restore();
}

/** Garis harga + penanda harga (koin Rp) + label harga berjalan. */
function drawPriceLine(
  ctx: CanvasRenderingContext2D,
  trail: number[],
  run: Flappy,
  now: number,
) {
  const y = run.y;
  if (trail.length > 1) {
    ctx.save();
    ctx.strokeStyle = PRICE;
    ctx.lineWidth = 0.55;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(26,115,232,0.35)";
    ctx.shadowBlur = 1.5;
    ctx.beginPath();
    trail.forEach((ty, i) => {
      const x = BIRD_X - (trail.length - 1 - i) * 1.1;
      if (i === 0) ctx.moveTo(x, ty);
      else ctx.lineTo(x, ty);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Garis harga saat ini, tipis putus-putus.
  ctx.save();
  ctx.strokeStyle = "rgba(26,115,232,0.25)";
  ctx.lineWidth = 0.2;
  ctx.setLineDash([1.4, 1.4]);
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(BIRD_X, y);
  ctx.stroke();
  ctx.restore();

  // Penanda: koin emas bertuliskan Rp, sedikit berdenyut.
  const pulse = 1 + Math.sin(now / 260) * 0.05;
  ctx.save();
  ctx.translate(BIRD_X, y);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = "rgba(31,41,55,0.28)";
  ctx.beginPath();
  ctx.arc(0.15, 0.35, 2.15, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = "#d9a02c";
  ctx.beginPath();
  ctx.arc(0, 0, 2.05, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = "#f5c542";
  ctx.beginPath();
  ctx.arc(0, 0, 1.75, 0, TWO_PI);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,80,10,0.45)";
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.arc(0, 0, 1.75, 0, TWO_PI);
  ctx.stroke();
  ctx.fillStyle = "#5b3d0a";
  ctx.font = "bold 1.4px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Rp", 0, 0.15);
  ctx.restore();

  // Label harga mengikuti posisi penanda.
  const label = priceText(run.rate);
  ctx.save();
  ctx.font = "bold 1.55px system-ui, sans-serif";
  const tw = ctx.measureText(label).width;
  const bw = tw + 2.2;
  const bx = BIRD_X + 3.2;
  const by = clamp(y - 2.2, 0.4, GROUND_Y - 4.8);
  ctx.fillStyle = INK;
  roundRect(ctx, bx, by, bw, 4, 0.9);
  ctx.fill();
  ctx.fillStyle = CARD;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, bx + bw / 2, by + 2.05);
  ctx.restore();
}

function drawScene(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, run: Flappy, now: number, trail: number[]) {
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

  ctx.fillStyle = "#eef4f8";
  ctx.fillRect(0, 0, w, h);

  const S = Math.min(w / WORLD_W, h / WORLD_H);
  const ox = (w - WORLD_W * S) / 2;
  const oy = (h - WORLD_H * S) / 2;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(S, S);

  drawChart(ctx, run);

  // Garis harga (di bawah candle supaya rintangan tetap terbaca).
  drawPriceLine(ctx, trail, run, now);

  // Candle rintangan.
  for (const p of run.pipes) {
    const [top, bottom] = pipeRects(p);
    drawCandleWall(ctx, top, "bottom", false);
    drawCandleWall(ctx, bottom, "top", true);
  }

  // Lembaran rupiah.
  for (const p of run.pipes) {
    if (p.note === null || p.noteTaken) continue;
    const [nx, ny] = notePos(p);
    if (nx < -8 || nx > WORLD_W + 8) continue;
    drawNote(ctx, nx, ny, p.note, now);
  }

  ctx.restore();
}

export default function FlappyRupiah() {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Flappy | null>(null);
  const phaseRef = useRef<Phase>("start");
  const bestRef = useRef(0);
  const trailRef = useRef<number[]>([]);
  /** Jumlah kepakan kumulatif ronde ini (masuk rekaman; stepLogged mengepak saat naik). */
  const flapsRef = useRef(0);
  // Rekaman ronde untuk papan peringkat: tiket, input per langkah, dan jumlah langkah.
  const ticketRef = useRef<RunTicket | null>(null);
  const logRef = useRef(new InputLog(LOG_SPEC.fields));
  const stepsRef = useRef(0);
  const starting = useRef(false);
  const [loading, setLoading] = useState(false);

  const [phase, setPhase] = useState<Phase>("start");
  const [rate, setRate] = useState(RATE0);
  const [peak, setPeak] = useState(RATE0);
  const [gates, setGates] = useState(0);
  const [notes, setNotes] = useState(0);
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
      runRef.current = makeFlappy(t.seed);
      flapsRef.current = 0;
      logRef.current = new InputLog(LOG_SPEC.fields);
      stepsRef.current = 0;
      trailRef.current = [];
      phaseRef.current = "playing";
      setRate(RATE0);
      setPeak(RATE0);
      setGates(0);
      setNotes(0);
      setNewBest(false);
      setPhase("playing");
    });
  }, []);

  const finish = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    run.alive = false;
    phaseRef.current = "over";
    const score = scoreOf(run);
    const t = ticketRef.current;
    ticketRef.current = null;
    if (t && score > 0) void submitRun(t, { steps: stepsRef.current, log: logRef.current.toString() });
    setRate(run.rate);
    setPeak(score);
    setGates(run.gates);
    setNotes(run.notes);
    setPhase("over");
    if (score > bestRef.current) {
      bestRef.current = score;
      setBest(score);
      setNewBest(true);
      store.set(BEST_KEY, String(score));
      if (score > 0) void fire(false, () => {});
    }
  }, []);

  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
    runRef.current = makeFlappy((Math.random() * 0x7fffffff) | 0);
    tickets.warm();
  }, []);

  // Satu rAF: simulasi + gambar. Tab tersembunyi tidak ikut menghitung waktu.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = 0;
    let hud = 0;
    let acc = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const elapsed = last ? Math.min(now - last, 100) : 0;
      last = now;
      const run = runRef.current;
      if (!run) return;
      if (phaseRef.current === "playing" && !document.hidden) {
        // Langkah tetap 1/60 detik: fisika sama di layar 60/120/144 Hz dan bisa diputar ulang server.
        acc += elapsed;
        while (acc >= STEP_MS && phaseRef.current === "playing") {
          acc -= STEP_MS;
          const v = [flapsRef.current];
          logRef.current.push(stepsRef.current++, v);
          const dead = stepLogged(run, v);
          trailRef.current.push(run.y);
          if (trailRef.current.length > 64) trailRef.current.shift();
          if (dead) finish();
        }
        hud += elapsed / 1000;
        if (hud >= 0.1) {
          hud = 0;
          setRate(run.rate);
          setGates(run.gates);
          setNotes(run.notes);
        }
      } else {
        acc = 0;
      }
      drawScene(ctx, cv, run, now, trailRef.current);
    };
    raf = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => {
      const run = runRef.current;
      if (run) drawScene(ctx, cv, run, performance.now(), trailRef.current);
    });
    if (boxRef.current) ro.observe(boxRef.current);

    const onVisibility = () => {
      last = 0;
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [finish]);

  // Spasi / panah atas = kepakan; di layar awal juga menyalakan game.
  useEffect(() => {
    const isFlap = (e: KeyboardEvent) => e.code === "Space" || e.key === " " || e.key === "ArrowUp";
    const onKey = (e: KeyboardEvent) => {
      if (!isFlap(e)) return;
      e.preventDefault();
      if (phaseRef.current === "start" || phaseRef.current === "over") startGame();
      else if (phaseRef.current === "playing") flapsRef.current++;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startGame]);

  const tap = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== "playing" || !runRef.current) return;
    e.preventDefault();
    flapsRef.current++;
  };

  return (
    <div className="flex w-[min(96vw,720px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">
            Flappy Rupiah
          </div>
          <div className="text-xs text-[var(--dim)]">Chart USD/IDR · ketuk untuk mengepak</div>
        </div>
        <div className="flex items-center gap-2">
          <Stat label="Kurs" value={formatRupiah(rate)} />
          <Stat label="Gerbang" value={String(gates)} />
        </div>
      </div>

      <div
        ref={boxRef}
        onPointerDown={tap}
        className="relative w-full touch-none select-none overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] shadow-sm"
      >
        <canvas
          ref={canvasRef}
          className="block aspect-[16/10] w-full"
          role="img"
          aria-label="Grafik trading Flappy Rupiah: nilai tukar USD/IDR terbang melewati celah candle"
        />

        {phase === "start" && (
          <div className="absolute inset-0 grid place-content-center gap-3 bg-[var(--card)]/85 p-6 text-center backdrop-blur-sm">
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Flappy Rupiah</p>
            <p className="text-sm text-[var(--fg)]">Ketuk layar atau tekan Spasi untuk mengepak</p>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-[var(--dim)]">
              Mulai dari kurs <b className="text-[var(--fg)]">{formatRupiah(RATE0)}</b> per dolar. Burung naik = kurs
              naik, turun = kurs turun, dan waktu terus mendorongnya naik. Tiap gerbang menambah{" "}
              <b className="text-[var(--fg)]">{formatRupiah(GATE_BONUS)}</b>; lembaran rupiah di celah{" "}
              {formatRupiah(NOTE_VALUES[0])}–{formatRupiah(NOTE_VALUES[NOTE_VALUES.length - 1])}. Menyentuh candle
              atau sumbu bawah = selesai.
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
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">Nilai tukar tertinggi</p>
            <p className="font-display text-3xl tabular-nums text-[var(--fg)] sm:text-4xl">{formatRupiah(peak)}</p>
            <p className="text-xs text-[var(--dim)]">
              kurs terakhir {formatRupiah(rate)} · {gates} gerbang · {notes} lembar uang · terbaik{" "}
              {formatRupiah(best)}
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
        <span>{phase === "playing" ? "Ketuk / Spasi untuk mengepak" : "Satu ketukan = satu kepakan"}</span>
        <span className="tabular-nums">
          Terbaik <b className="font-display text-[var(--fg)]">{formatRupiah(best)}</b>
        </span>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-16 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

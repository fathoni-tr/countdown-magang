"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

// Kembang api canvas 2D buatan sendiri. Selalu bergerak, termasuk saat prefers-reduced-motion (permintaan
// eksplisit, sama seperti confetti). Path impor dan nama props mengikuti
// Fireworks dari shadcn.io (kodenya terkunci di balik akun), jadi berkas ini
// bisa ditimpa versi aslinya tanpa mengubah pemakainya.
type Props = {
  className?: string;
  children?: ReactNode;
  colors?: string[];
  /** Ledakan per detik, 0.1 sampai 1.5. */
  frequency?: number;
  /** Cahaya lembut di sekitar percikan dan ledakan, 0 sampai 1. */
  glow?: number;
  /** 0 = percikan menggantung, 2 = jatuh cepat. */
  gravity?: number;
  /** Tinggi ledakan: 0 = dasar kotak, 1 = puncak. */
  height?: number;
  /** Tebal kepala percikan dalam piksel. */
  lineWidth?: number;
  /** Rata-rata ledakan tiap peluncuran; jumlahnya diacak dari 1 sampai hampir dua kalinya. */
  shells?: number;
  /** Diameter ledakan terbesar dalam piksel; yang lain acak sampai seperempatnya. */
  size?: number;
  /** Rentang naik-turun titik ledakan di sekitar `height`, bagian dari tinggi kotak. */
  spread?: number;
  /** Jumlah percikan di ledakan terbesar. */
  sparks?: number;
  /** Kelip saat percikan padam, 0 sampai 1. */
  twinkle?: number;
};

type Spark = { inner: boolean; dx: number; dy: number; life: number; phase: number };
/** `from` = titik luncur mendatar di dasar kotak. */
type Burst = { from: number; x: number; y: number; r: number; color: string; core: string; born: number; sparks: Spark[] };

const COLORS = ["#ff4d6d", "#ffb703", "#4cc9f0", "#b388ff"];
const CLIMB = 1.1; // detik roket naik sebelum meledak
const BEND = 0.3; // lengkungan lintasan roket
const TRAIL = 0.09; // panjang ekor roket, bagian dari lintasannya
const LIFE = 2.6; // umur percikan terlama, detik
const DRAG = 2.6; // hambatan udara
const TAIL = 0.2; // panjang ekor, detik

/** Bulatan cahaya siap tempel: jauh lebih murah daripada shadowBlur untuk ribuan percikan per frame. */
function halo(color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "rgb(0 0 0 / 1)");
  fade.addColorStop(0.25, "rgb(0 0 0 / 0.4)");
  fade.addColorStop(0.6, "rgb(0 0 0 / 0.1)");
  fade.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

/** Tetesan siap tempel: ekor di kiri, kepala bulat di kanan. Jauh lebih murah daripada mengisi path tiap percikan. */
function drop(color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.moveTo(0, 8);
  ctx.arc(56, 8, 8, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  return c;
}

export function Fireworks({
  className,
  children,
  colors = COLORS,
  frequency = 0.8,
  glow = 0.6,
  gravity = 1,
  height = 0.72,
  lineWidth = 2.5,
  shells = 1,
  size = 280,
  spread = 0.16,
  sparks = 96,
  twinkle = 0.5,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const palette = colors.join("|");

  // Lewat ref: keramaian boleh berubah tanpa mengulang pertunjukan dari awal.
  const pace = useRef({ frequency, shells });
  useEffect(() => {
    pace.current = { frequency, shells };
  }, [frequency, shells]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const hues = palette.split("|");
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let clock = 0;
    let last = 0;
    let next = 0;
    let count = 0;
    let bursts: Burst[] = [];

    /** Titik terjauh dari ledakan yang masih ada, dari beberapa calon acak: tersebar, tidak menumpuk. */
    const place = () => {
      let best = { x: 0, y: 0 };
      let far = -1;
      for (let i = 0; i < 8; i++) {
        const x = w * (0.04 + Math.random() * 0.92);
        const y = h * Math.max(0.05, 1 - height + (Math.random() - 0.5) * spread);
        const d = Math.min(Infinity, ...bursts.map((b) => Math.hypot(b.x - x, b.y - y)));
        if (d > far) {
          far = d;
          best = { x, y };
        }
      }
      return best;
    };

    const launch = (born: number): Burst => {
      // Pangkat > 1: lebih banyak yang kecil, sesekali satu yang besar.
      const scale = 0.25 + 0.75 * Math.random() ** 1.4;
      const at = place();
      // Kebanyakan diluncurkan dari dekat tengah, sisanya dari dekat tujuannya supaya tidak seragam. Selalu di
      // paruh layar yang sama dengan tujuannya: roket kiri tidak menyeberang ke kanan, dan sebaliknya.
      const left = at.x < w / 2;
      const gap = Math.abs(at.x - w / 2);
      const off = Math.random() < 0.8 ? w * (0.02 + Math.random() * 0.12) : Math.max(w * 0.02, gap - w * (0.1 + Math.random() * 0.15));
      const from = w / 2 + (left ? -off : off);
      const r = (Math.min(size, Math.min(w, h) * 0.6) / 2) * scale;
      const hue = count++;
      // Separuh cincin satu warna, separuh dua warna: cincin luar + percikan dalam warna berikutnya.
      const outer = Math.round(Math.min(sparks, 16 + r * 0.38));
      const inner = Math.random() < 0.5 ? Math.round(outer * 0.6) : 0;
      const ring = (n: number, from: number, to: number): Spark[] =>
        Array.from({ length: n }, (_, i) => {
          const a = ((i + Math.random() * 0.8) / n) * Math.PI * 2;
          const s = from + Math.random() * (to - from);
          return {
            inner: to < 0.8,
            dx: Math.cos(a) * s,
            dy: Math.sin(a) * s,
            life: LIFE * (0.7 + Math.random() * 0.3),
            phase: Math.random() * Math.PI * 2,
          };
        });
      return {
        ...at,
        from,
        r,
        color: hues[hue % hues.length],
        core: hues[(hue + 1) % hues.length],
        born,
        sparks: [...ring(outer, 0.84, 1), ...ring(inner, 0.3, 0.68)],
      };
    };

    /** Satu peluncuran: jumlah roketnya acak, meledak susul-menyusul. */
    const volley = (born: number) => {
      const n = Math.round(1 + Math.random() * 2 * (pace.current.shells - 1));
      for (let i = 0; i < n; i++) bursts.push(launch(born + Math.random() * 0.45));
    };

    const halos = new Map<string, HTMLCanvasElement>();
    const drops = new Map<string, HTMLCanvasElement>();
    const teardrop = (color: string, len: number, alpha: number) => {
      let img = drops.get(color);
      if (!img) drops.set(color, (img = drop(color)));
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, -len, -lineWidth / 2, (len * 64) / 56, lineWidth);
    };
    const shine = (color: string, x: number, y: number, r: number, alpha: number) => {
      if (alpha <= 0) return;
      let img = halos.get(color);
      if (!img) halos.set(color, (img = halo(color)));
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
    };

    const draw = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
      // Di latar terang cahaya cuma jadi semburat tipis, kalau tidak teksnya kotor.
      const light = glow * (dark ? 1 : 0.35);
      for (const b of bursts) {
        // Di latar terang warnanya digelapkan supaya tetap terbaca.
        const tone = (c: string) => (dark ? c : `color-mix(in oklab, ${c} 78%, black)`);
        const color = tone(b.color);
        const core = tone(b.core);
        const t = clock - b.born;
        if (t < 0) {
          // Melengkung tipis dan rata sepanjang jalan (BEND 0 = lurus). Ekornya memudar ke belakang.
          const p = 1 + t / CLIMB;
          const point = (q: number): [number, number] => {
            const up = 1 - (1 - q) ** 2;
            return [b.from + (b.x - b.from) * up * (1 - BEND * (1 - up)), h - (h - b.y) * up];
          };
          ctx.strokeStyle = color;
          ctx.lineWidth = lineWidth * 0.6;
          ctx.lineCap = "butt"; // ujung bulat menumpuk jadi titik terang di tiap sambungan ekor
          for (let i = 0; i < 4; i++) {
            const q = p - TRAIL + (i * TRAIL) / 4;
            if (q < 0) continue;
            ctx.globalAlpha = (0.8 * (i + 1)) / 4;
            ctx.beginPath();
            ctx.moveTo(...point(q));
            ctx.lineTo(...point(q + TRAIL / 4));
            ctx.stroke();
          }
          shine(color, ...point(p), 14, light * 0.9);
          continue;
        }
        // Melesat lalu melambat (hambatan udara), kemudian jatuh.
        const reach = (s: number) => b.r * (1 - Math.exp(-DRAG * s));
        const fall = (s: number) => gravity * 55 * (s - (1 - Math.exp(-DRAG * s)) / DRAG);
        const t0 = Math.max(0, t - TAIL);
        // Semburat besar saat meledak: muncul lembut lalu padam.
        shine(color, b.x, b.y, b.r * 1.5, light * 0.5 * Math.min(1, t / 0.08) * Math.exp(-t * 2.5));
        // Di latar gelap percikan membuka putih panas, lalu mendingin ke warnanya.
        const hot = dark ? Math.exp(-t * 3) : 0;
        for (const s of b.sparks) {
          const left = 1 - t / s.life;
          if (left <= 0) continue;
          const glitter = 1 - twinkle * (1 - left) * (0.5 + 0.5 * Math.sin(t * 13 + s.phase));
          const alpha = Math.min(1, left * 1.6, t / 0.15) * glitter;
          const x = b.x + s.dx * reach(t);
          const y = b.y + s.dy * reach(t) + fall(t);
          // Tetesan: kepala bulat, menyempit ke ekor.
          const tx = b.x + s.dx * reach(t0);
          const ty = b.y + s.dy * reach(t0) + fall(t0);
          const len = Math.hypot(x - tx, y - ty) || 1;
          const cos = ((x - tx) / len) * dpr;
          const sin = ((y - ty) / len) * dpr;
          const tint = s.inner ? core : color;
          ctx.setTransform(cos, sin, -sin, cos, x * dpr, y * dpr);
          teardrop(tint, Math.max(len, lineWidth * 2), alpha);
          // Hanya ujungnya yang putih, supaya tengah ledakan tidak jadi bulatan putih.
          if (hot > 0.1) teardrop("#fff", Math.min(Math.max(len, lineWidth * 2), lineWidth * 4), alpha * hot);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          shine(tint, x, y, lineWidth * 4.5, light * 0.6 * alpha);
        }
      }
      ctx.globalAlpha = 1;
    };

    const frame = (now: number) => {
      // Dibatasi supaya kembali dari tab lain tidak melompat jauh.
      clock += Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      if (clock >= next) {
        bursts = bursts.filter((b) => clock - b.born < LIFE);
        volley(clock + CLIMB);
        // Jedanya diacak supaya tidak berirama, paling rapat 0.5 detik supaya tidak jadi kilatan beruntun.
        next = clock + Math.max(0.5, (0.6 + Math.random() * 0.8) / Math.min(1.5, Math.max(0.1, pace.current.frequency)));
      }
      draw();
      raf = requestAnimationFrame(frame);
    };

    // Kotak berukuran 0 (display:none di mode game) menghentikan loop-nya.
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      if (!w || !h) return;
      dpr = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      last = 0;
      raf = requestAnimationFrame(frame);
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [palette, glow, gravity, height, lineWidth, size, spread, sparks, twinkle]);

  return (
    <div data-slot="fireworks" className={cn("relative", className)}>
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      {children}
    </div>
  );
}

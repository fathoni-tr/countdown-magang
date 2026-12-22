"use client";

// Dial ala penala radio FM untuk memilih SATU angka bulat (tahun / bulan / tanggal): seret, ketuk, roda mouse,
// atau panah; jarum berpegas dan bunyi "tik" tiap angka. Desainnya dari komponen FmRadioTuner kiriman pemilik, diperkecil dan memakai warna tema situs.
// Pemanggil memberi `key` berbeda per mode supaya jarum tidak meluncur dari rentang lama.
import { Fragment, useCallback, useEffect, useRef, useState } from "react";

// Huruf & angka piksel: tiap baris dipisah spasi, "#" = piksel menyala.
const GLYPHS: Record<string, string> = {
  "0": ".###. #...# #...# #...# #...# #...# .###.",
  "1": ".#. ##. .#. .#. .#. .#. ###",
  "2": ".###. #...# ....# .###. #.... #.... #####",
  "3": "####. ....# ....# .###. ....# ....# ####.",
  "4": "...## ..#.# .#..# #...# ##### ....# ....#",
  "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": ".###. #.... ####. #...# #...# #...# .###.",
  "7": "##### ....# ...#. ..#.. .#... .#... .#...",
  "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ....# .###.",
  A: ".##. #..# #..# #### #..# #..#",
  B: "###. #..# ###. #..# #..# ###.",
  D: "###. #..# #..# #..# #..# ###.",
  E: "#### #... ###. #... #... ####",
  F: "#### #... ###. #... #... #...",
  G: ".### #... #... #.## #..# .###",
  H: "#..# #..# #### #..# #..# #..#",
  I: "### .#. .#. .#. .#. ###",
  J: "..## ...# ...# ...# #..# .##.",
  K: "#..# #.#. ##.. ##.. #.#. #..#",
  L: "#... #... #... #... #... ####",
  M: "#...# ##.## #.#.# #.#.# #...# #...#",
  N: "#..# ##.# ##.# #.## #.## #..#",
  O: ".##. #..# #..# #..# #..# .##.",
  P: "###. #..# #..# ###. #... #...",
  R: "###. #..# #..# ###. #.#. #..#",
  S: ".### #... .##. ...# ...# ###.",
  T: "### .#. .#. .#. .#. .#.",
  U: "#..# #..# #..# #..# #..# .##.",
  V: "#...# #...# #...# #...# .#.#. ..#..",
};

function PixelText({ text, size }: { text: string; size: number }) {
  let x = 0;
  let rows = 0;
  let d = "";
  for (const ch of text) {
    const grid = GLYPHS[ch]?.split(" ");
    if (!grid) continue;
    rows = Math.max(rows, grid.length);
    grid.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) if (row[c] === "#") d += `M${(x + c) * size} ${r * size}h${size}v${size}h${-size}z`;
    });
    x += grid[0].length + 1;
  }
  return (
    <svg width={Math.max(1, (x - 1) * size)} height={rows * size} className="overflow-visible" aria-hidden>
      <path d={d} fill="currentColor" />
    </svg>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type DateTunerProps = {
  value: number;
  min: number;
  max: number;
  /** Jarak antar angka di dial (px). */
  spacing: number;
  /** Label angka & garis putih tiap kelipatan ini. */
  majorEvery: number;
  /** Teks lencana kiri atas LCD (huruf kapital yang ada di GLYPHS). */
  band: string;
  /** Teks di samping angka besar. */
  unit: string;
  /** Nama slider untuk pembaca layar, dan nilainya dalam kata-kata. */
  label: string;
  valueText: string;
  disabled?: boolean;
  onChange: (v: number) => void;
  onBandClick: () => void;
};

export default function DateTuner(props: DateTunerProps) {
  const { value, min, max, spacing, majorEvery, band, unit, label, valueText, disabled, onChange, onBandClick } = props;
  /** Posisi jarum (pecahan saat diseret atau berpegas). */
  const [pos, setPos] = useState(value);
  const [dragging, setDragging] = useState(false);
  const posRef = useRef(value);
  const velocity = useRef(0);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const dial = useRef<HTMLDivElement>(null);
  const audio = useRef<AudioContext | null>(null);

  const move = useCallback((p: number) => {
    posRef.current = p;
    setPos(p);
  }, []);

  // Jarum berpegas menuju nilai terpilih.
  useEffect(() => {
    if (dragging) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const dt = clamp((now - last) / 1000, 0.001, 0.032);
      last = now;
      let p = posRef.current;
      for (let k = 0; k < 8; k++) {
        velocity.current += ((-420 * (p - value) - 36 * velocity.current) / 0.7) * (dt / 8);
        p += velocity.current * (dt / 8);
      }
      if (still || (Math.abs(p - value) < 0.002 && Math.abs(velocity.current) < 0.02)) {
        velocity.current = 0;
        move(value);
        return;
      }
      move(p);
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [value, dragging, move]);

  /** Bunyi "tik" pendek. Diblokir browser -> diam saja. */
  const tickSound = () => {
    try {
      const ctx = (audio.current ??= new AudioContext());
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1100, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.018);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
    } catch {
      // Tanpa Web Audio: dial tetap jalan.
    }
  };
  useEffect(() => () => void audio.current?.close().catch(() => {}), []);

  const commit = (raw: number) => {
    const next = clamp(Math.round(raw), min, max);
    if (disabled || next === value) return;
    tickSound();
    onChange(next);
  };

  // Listener manual: React menandai wheel sebagai passive, jadi halaman ikut tergulir.
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheel.current = (e) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (disabled || !delta) return;
      e.preventDefault();
      commit(value + Math.sign(delta));
    };
  });
  useEffect(() => {
    const el = dial.current;
    if (!el) return;
    const on = (e: WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  const release = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    if (d.moved || cancelled) return;
    // Ketuk tanpa geser = lompat ke angka yang diketuk.
    const r = e.currentTarget.getBoundingClientRect();
    commit(posRef.current + (e.clientX - r.left - r.width / 2) / spacing);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const big = e.shiftKey ? majorEvery : 1;
    const to: Record<string, number> = {
      ArrowRight: value + big,
      ArrowUp: value + big,
      ArrowLeft: value - big,
      ArrowDown: value - big,
      PageUp: value + majorEvery,
      PageDown: value - majorEvery,
      Home: min,
      End: max,
    };
    if (!(e.key in to)) return;
    e.preventDefault();
    commit(to[e.key]);
  };

  const reach = Math.ceil(220 / spacing);
  const ticks: number[] = [];
  for (let t = Math.max(min, Math.floor(pos) - reach); t <= Math.min(max, Math.ceil(pos) + reach); t++) ticks.push(t);

  return (
    <div className={`w-full max-w-[320px] select-none overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--bg)] ${disabled ? "opacity-60" : ""}`}>
      {/* Layar */}
      <div className="mx-2.5 mt-2.5 flex h-[68px] items-center justify-between rounded-[18px] bg-[color-mix(in_oklab,var(--accent)_14%,var(--card))] px-4 text-[var(--accent)]">
        <div className="flex items-end gap-2" aria-hidden>
          <PixelText text={String(value)} size={4.5} />
          <PixelText text={unit} size={2.5} />
        </div>
        <button
          type="button"
          onClick={onBandClick}
          disabled={disabled}
          aria-label={`${label}. Ganti bagian tanggal`}
          className="flex h-8 min-w-11 items-center justify-center rounded-lg bg-[var(--accent)] px-2 text-[var(--bg)] transition-transform hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-safe:active:scale-95"
        >
          <PixelText text={band} size={2} />
        </button>
      </div>

      {/* Skala analog */}
      <div
        ref={dial}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        aria-disabled={disabled}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, from: posRef.current, moved: false };
          velocity.current = 0;
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 3) d.moved = true;
          if (!d.moved) return;
          const p = clamp(d.from - dx / spacing, min, max);
          move(p);
          commit(p);
        }}
        onPointerUp={(e) => release(e, false)}
        onPointerCancel={(e) => release(e, true)}
        className={`relative h-[92px] w-full touch-none overflow-hidden rounded-b-[28px] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--accent)] ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        {ticks.map((t) => {
          const offset = (t - pos) * spacing;
          const left = `calc(50% + ${offset}px)`;
          const major = t % majorEvery === 0;
          const near = Math.max(0, 1 - Math.abs(offset) / 90);
          return (
            <Fragment key={t}>
              {major && (
                <span
                  aria-hidden
                  style={{ left, transform: `translateX(-50%) scale(${1 + near * 0.06})` }}
                  className="pointer-events-none absolute top-[12px] text-[13px] leading-none tabular-nums text-[var(--fg)]"
                >
                  {t}
                </span>
              )}
              <div
                aria-hidden
                style={{ left, transform: `translateX(-50%) scaleY(${1 + near * (major ? 0.08 : 0.14)})` }}
                className={`pointer-events-none absolute rounded-full ${major ? "top-[40px] h-[30px] w-[2px] bg-[var(--fg)]" : "top-[45px] h-[20px] w-[1.5px] bg-[var(--dim)] opacity-45"}`}
              />
            </Fragment>
          );
        })}
        {/* Jarum */}
        <div
          aria-hidden
          style={{ transform: `translateX(-50%) ${dragging ? "scale(0.92, 1.07)" : ""}` }}
          className="pointer-events-none absolute left-1/2 top-[32px] h-[46px] w-[8px] rounded-full bg-[var(--accent)] motion-safe:transition-transform"
        />
      </div>
    </div>
  );
}

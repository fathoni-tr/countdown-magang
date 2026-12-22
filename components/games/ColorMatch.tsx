"use client";

// Color Match: hafalkan warna, lalu tiru dengan slider hue / saturation / brightness. Lima ronde.
// Logika warna dan skor di lib/colormatch.ts (murni, ada tesnya).
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { fire } from "@/lib/confetti";
import {
  HSB_MAX,
  hsbCss,
  isHsb,
  MAX_ROUND_SCORE,
  MEMORIZE_SECONDS,
  oklab,
  ROUNDS,
  roundScore,
  targetColor,
  type ColorFeedback,
  type ColorView,
  type Hsb,
} from "@/lib/colormatch";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";

const BEST_KEY = "colormatch-best";
const START: Hsb = [180, 50, 50];
const NAMES = ["Hue", "Saturation", "Brightness"] as const;
const LABELS = ["Rona (hue)", "Saturasi", "Kecerahan"] as const;

type Phase = "start" | "memorize" | "adjust" | "reveal" | "final";
type Result = { target: Hsb; guess: Hsb; score: number };

/** Ronde tersegel: warna target datang dari server, tebakan dinilai server. */
const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;
/** Warna teks yang terbaca di atas warna `c`. */
const ink = (c: Hsb) => (oklab(c)[0] > 0.65 ? "#111827" : "#ffffff");

export default function ColorMatch() {
  const [phase, setPhase] = useState<Phase>("start");
  const [target, setTarget] = useState<Hsb>(START);
  const [guess, setGuess] = useState<Hsb>(START);
  const [active, setActive] = useState(0);
  const [left, setLeft] = useState(MEMORIZE_SECONDS);
  const [results, setResults] = useState<Result[]>([]);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Tersegel: token server. Offline (token null): target = targetColor(seed lokal, ronde).
  const ticket = useRef<RunTicket | null>(null);
  const next = useRef<Hsb>(START);
  const gen = useRef(0);
  const hueRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(Math.max(0, Math.floor(Number(store.get(BEST_KEY))) || 0));
    const g = gen;
    return () => {
      g.current++;
    };
  }, []);

  useEffect(() => {
    if (phase !== "memorize") return;
    const t = setTimeout(() => {
      if (left > 1) setLeft(left - 1);
      else setPhase("adjust");
    }, 1000);
    return () => clearTimeout(t);
  }, [phase, left]);

  useEffect(() => {
    if (phase === "adjust") hueRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const memorize = (color: Hsb) => {
    setTarget(color);
    setGuess(START);
    setActive(0);
    setLeft(MEMORIZE_SECONDS);
    setErr(null);
    setPhase("memorize");
  };

  const start = async () => {
    const g = ++gen.current;
    setBusy(true);
    const t = await getTicket("colormatch");
    if (g !== gen.current) return;
    setBusy(false);
    const view = (isSealed(t) ? t.view : null) as Partial<ColorView> | null;
    const sealed = isHsb(view?.target);
    ticket.current = sealed ? t : { ...t, token: null };
    setResults([]);
    setNewBest(false);
    memorize(sealed ? view!.target! : targetColor(t.seed, 0));
  };

  const submit = async () => {
    const t = ticket.current;
    if (phase !== "adjust" || busy || !t) return;
    const i = results.length;
    let score: number;
    let shown = target;
    if (isSealed(t)) {
      const g = gen.current;
      setBusy(true);
      setErr(null);
      const res = await stepRun(t, guess);
      if (g !== gen.current) return;
      setBusy(false);
      const fb = res.ok ? (res.feedback as Partial<ColorFeedback> | null) : null;
      if (!res.ok || typeof fb?.score !== "number" || !isHsb(fb.target) || (i < ROUNDS - 1 && !isHsb(fb.next))) {
        setErr(stepError(res.ok ? "bad-reply" : res.reason));
        return;
      }
      score = fb.score;
      shown = fb.target;
      if (fb.next) next.current = fb.next;
    } else {
      score = roundScore(target, guess);
      next.current = targetColor(t.seed, i + 1);
    }
    setResults([...results, { target: shown, guess, score }]);
    setPhase("reveal");
  };

  const total = results.reduce((sum, r) => sum + r.score, 0);

  const proceed = () => {
    if (results.length < ROUNDS) return memorize(next.current);
    setPhase("final");
    if (total > best) {
      setBest(total);
      setNewBest(true);
      store.set(BEST_KEY, String(total));
      void fire(false, () => {});
    }
    // Server menilai dari tebakan di dalam token tersegel; data klien diabaikan.
    const t = ticket.current;
    if (isSealed(t)) void submitRun(t, {});
    ticket.current = null;
  };

  const set = (i: number, v: number) => {
    setActive(i);
    setGuess((c) => c.map((old, k) => (k === i ? Math.round(Math.min(HSB_MAX[k]!, Math.max(0, v))) : old)) as Hsb);
  };

  const [h, s, b] = guess;
  const tracks = [
    `linear-gradient(to top, ${[0, 60, 120, 180, 240, 300, 360].map((x) => hsbCss([x % 360, 100, 100])).join(", ")})`,
    `linear-gradient(to top, ${hsbCss([h, 0, b])}, ${hsbCss([h, 100, b])})`,
    `linear-gradient(to top, #000000, ${hsbCss([h, s, 100])})`,
  ];
  const last = results[results.length - 1];
  const round = Math.min(ROUNDS, results.length + (phase === "reveal" ? 0 : 1));
  const card = phase === "memorize" ? target : guess;

  return (
    <div className="flex w-[min(94vw,380px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Color Match</div>
          <div className="text-xs text-[var(--dim)]">Hafalkan warnanya, lalu tiru</div>
        </div>
        <div className="text-right text-xs text-[var(--dim)]">
          Terbaik <span className="font-display text-sm tabular-nums text-[var(--fg)]">{best > 0 ? best : "–"}</span>
        </div>
      </div>

      <div
        className="relative h-[min(68vh,540px)] min-h-96 w-full overflow-hidden rounded-3xl border border-[var(--line)] shadow-lg"
        style={{ backgroundColor: phase === "start" || phase === "final" ? "var(--card)" : hsbCss(card), color: ink(card) }}
      >
        {phase === "start" && (
          <div className="grid h-full place-content-center gap-3 p-6 text-center text-[var(--fg)]">
            <p className="font-display text-xl uppercase tracking-[0.14em]">Color Match</p>
            <p className="mx-auto max-w-xs text-xs leading-relaxed text-[var(--dim)]">
              Sebuah warna tampil selama {MEMORIZE_SECONDS} detik lalu hilang. Buat ulang dengan tiga slider: rona, saturasi, dan
              kecerahan. {ROUNDS} ronde, maksimal {ROUNDS * MAX_ROUND_SCORE} poin.
            </p>
            <PrimaryButton onClick={start} disabled={busy}>
              Mulai
            </PrimaryButton>
          </div>
        )}

        {phase === "memorize" && (
          <div className="grid h-full place-content-center gap-2 text-center">
            <p className="font-display text-7xl tabular-nums">{left}</p>
            <p className="text-xs uppercase tracking-[0.18em]">Hafalkan warna ini</p>
            <p className="absolute right-4 top-3 font-display text-sm tabular-nums">
              {round} / {ROUNDS}
            </p>
          </div>
        )}

        {phase === "adjust" && (
          <>
            <div className="absolute inset-y-0 left-0 flex">
              {NAMES.map((name, i) => (
                <Slider
                  key={name}
                  ref={i === 0 ? hueRef : undefined}
                  label={LABELS[i]!}
                  value={guess[i]!}
                  max={HSB_MAX[i]!}
                  unit={i === 0 ? " derajat" : "%"}
                  track={tracks[i]!}
                  onFocus={() => setActive(i)}
                  onChange={(v) => set(i, v)}
                />
              ))}
            </div>
            <p className="absolute right-4 top-3 font-display text-sm tabular-nums">
              {round} / {ROUNDS}
            </p>
            <p className="pointer-events-none absolute bottom-[5.5rem] left-44 text-xs font-semibold uppercase tracking-[0.18em]" aria-hidden>
              {NAMES[active]}
            </p>
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              aria-label="Kirim jawaban"
              title="Kirim jawaban"
              className="absolute bottom-4 right-4 grid size-14 place-items-center rounded-full bg-white text-gray-900 shadow-lg transition-transform active:scale-95 disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </>
        )}

        {phase === "reveal" && last && (
          <div className="flex h-full flex-col">
            <div className="grid flex-1 grid-cols-2">
              <Swatch title="Target" color={last.target} />
              <Swatch title="Tebakanmu" color={last.guess} />
            </div>
            <div className="flex flex-col items-center gap-2 bg-[var(--card)] p-4 text-[var(--fg)]">
              <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">
                Ronde {results.length} / {ROUNDS}
              </p>
              <p className="font-display text-3xl tabular-nums">
                {last.score}
                <span className="text-base text-[var(--dim)]"> / {MAX_ROUND_SCORE}</span>
              </p>
              <PrimaryButton onClick={proceed} autoFocus>
                {results.length < ROUNDS ? "Lanjut" : "Lihat hasil"}
              </PrimaryButton>
            </div>
          </div>
        )}

        {phase === "final" && (
          <div className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-4 text-center text-[var(--fg)]">
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">Skor total</p>
            <p className="font-display text-4xl tabular-nums">
              {total}
              <span className="text-base text-[var(--dim)]"> / {ROUNDS * MAX_ROUND_SCORE}</span>
            </p>
            {newBest && <p className="text-xs text-[var(--dim)]">Rekor baru!</p>}
            <ul className="flex w-full max-w-60 flex-col gap-1.5">
              {results.map((r, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className="w-4 text-xs text-[var(--dim)]">{i + 1}</span>
                  <span className="flex flex-1 overflow-hidden rounded-md" role="img" aria-label={`Target ${hsbCss(r.target)}, tebakan ${hsbCss(r.guess)}`}>
                    <span className="h-7 flex-1" style={{ backgroundColor: hsbCss(r.target) }} />
                    <span className="h-7 flex-1" style={{ backgroundColor: hsbCss(r.guess) }} />
                  </span>
                  <span className="w-8 text-right tabular-nums">{r.score}</span>
                </li>
              ))}
            </ul>
            <p className="text-[0.65rem] text-[var(--dim)]">Kiri: target · kanan: tebakanmu</p>
            <PrimaryButton onClick={start} disabled={busy} autoFocus>
              Main lagi
            </PrimaryButton>
          </div>
        )}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {err ??
          (phase === "memorize"
            ? "Ingat baik-baik, warnanya akan hilang."
            : phase === "adjust"
              ? busy
                ? "Memeriksa…"
                : "Geser slider (atau pakai tombol panah), lalu kirim."
              : phase === "reveal" && last
                ? `Skor ronde ${last.score} dari ${MAX_ROUND_SCORE}.`
                : phase === "final"
                  ? `Selesai: ${total} poin.`
                  : "")}
      </p>
    </div>
  );
}

function Slider({
  ref,
  label,
  value,
  max,
  unit,
  track,
  onChange,
  onFocus,
}: {
  ref?: React.Ref<HTMLDivElement>;
  label: string;
  value: number;
  max: number;
  unit: string;
  track: string;
  onChange: (v: number) => void;
  onFocus: () => void;
}) {
  // Knob (2.5rem) selalu di dalam jalur: pusatnya bergerak dari 1.75rem sampai tinggi - 1.75rem.
  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pad = r.width / 2;
    onChange(((r.bottom - pad - e.clientY) / (r.height - 2 * pad)) * max);
  };
  const onKey = (e: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -max, End: max };
    const d = step[e.key];
    if (d === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    onChange(value + (e.shiftKey ? d * 10 : d));
  };
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value}${unit}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.focus({ preventScroll: true });
        fromPointer(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e);
      }}
      onKeyDown={onKey}
      onFocus={onFocus}
      className="relative h-full w-14 cursor-ns-resize touch-none select-none outline-none focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-white"
      style={{ background: track }}
    >
      <span
        className="pointer-events-none absolute left-1/2 size-10 -translate-x-1/2 translate-y-1/2 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.45)]"
        style={{ bottom: `calc(1.75rem + (100% - 3.5rem) * ${value / max})` }}
      />
    </div>
  );
}

function Swatch({ title, color }: { title: string; color: Hsb }) {
  return (
    <div className="flex flex-col items-center justify-end gap-1 p-4 text-center" style={{ backgroundColor: hsbCss(color), color: ink(color) }}>
      <p className="text-xs font-semibold uppercase tracking-[0.14em]">{title}</p>
      <p className="text-xs tabular-nums">
        H {color[0]}° S {color[1]}% B {color[2]}%
      </p>
    </div>
  );
}

function PrimaryButton(props: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className="justify-self-center rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-60"
    />
  );
}

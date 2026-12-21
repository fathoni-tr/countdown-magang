"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import {
  BUZZ_FREQ,
  CHANCES,
  INPUT_TIMEOUT,
  MAX_LEVEL,
  PADS,
  check,
  extend,
  keyToPad,
  timing,
  type Pad,
} from "@/lib/simon";

const BEST_KEY = "simon-best";
const MUTE_KEY = "simon-mute";
const STRICT_KEY = "simon-strict";
/** Tiket yang disiapkan lebih tua dari ini diminta ulang (tiket server kedaluwarsa 4 jam). */
const TICKET_FRESH_MS = 10 * 60_000;

/* ----------------------------------------------------------------- audio */

/** Satu AudioContext per halaman, dibuat saat gestur pertama. */
let audio: AudioContext | null = null;
function ctx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    return audio;
  } catch {
    return null;
  }
}

function tone(freq: number, ms: number, kind: "pad" | "buzz") {
  const ac = ctx();
  if (!ac) return;
  const t0 = ac.currentTime;
  const t1 = t0 + ms / 1000;
  const out = ac.createGain();
  // Ampop lembut di awal & akhir supaya tidak "klik".
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(kind === "pad" ? 0.22 : 0.16, t0 + 0.012);
  out.gain.setValueAtTime(kind === "pad" ? 0.22 : 0.16, t1 - 0.03);
  out.gain.linearRampToValueAtTime(0, t1);
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = kind === "pad" ? 2400 : 900;
  lp.connect(out);
  out.connect(ac.destination);
  // Nada pad: segitiga + sedikit kotak (warna mirip Simon asli).
  // Dengung salah: gergaji 42 Hz + oktaf atasnya supaya terdengar di speaker HP.
  const oscs =
    kind === "pad"
      ? ([
          ["triangle", freq, 1],
          ["square", freq, 0.18],
        ] as const)
      : ([
          ["sawtooth", BUZZ_FREQ, 1],
          ["sawtooth", BUZZ_FREQ * 2, 0.7],
          ["square", BUZZ_FREQ * 3, 0.25],
        ] as const);
  for (const [type, f, level] of oscs) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.value = level;
    o.connect(g);
    g.connect(lp);
    o.start(t0);
    o.stop(t1 + 0.02);
  }
}

/* ------------------------------------------------------------- geometri SVG */

const CX = 200;
const R_OUT = 178;
const R_IN = 84;
const GAP = 7;
/** Sudut awal tiap kuadran (SVG: y ke bawah). Hijau kiri atas, merah kanan atas, kuning kiri bawah, biru kanan bawah. */
const QUAD: Record<Pad, { a0: number; sx: number; sy: number }> = {
  0: { a0: Math.PI, sx: -1, sy: -1 },
  1: { a0: Math.PI * 1.5, sx: 1, sy: -1 },
  2: { a0: Math.PI * 0.5, sx: -1, sy: 1 },
  3: { a0: 0, sx: 1, sy: 1 },
};

function sector(p: Pad): string {
  const { a0, sx, sy } = QUAD[p];
  const a1 = a0 + Math.PI / 2;
  const ox = sx * GAP;
  const oy = sy * GAP;
  const pt = (r: number, a: number) => `${(CX + ox + r * Math.cos(a)).toFixed(2)} ${(CX + oy + r * Math.sin(a)).toFixed(2)}`;
  return [
    `M ${pt(R_OUT, a0)}`,
    `A ${R_OUT} ${R_OUT} 0 0 1 ${pt(R_OUT, a1)}`,
    `L ${pt(R_IN, a1)}`,
    `A ${R_IN} ${R_IN} 0 0 0 ${pt(R_IN, a0)}`,
    "Z",
  ].join(" ");
}

/** Warna pad mengikuti palet tema; padam = dicampur dengan badan perangkat. */
const PAD_VAR = ["var(--bb-2)", "var(--bb-4)", "var(--bb-1)", "var(--accent)"] as const;
const BODY = "#151a21";
const padFill = (p: Pad, lit: boolean) =>
  lit ? `color-mix(in srgb, ${PAD_VAR[p]} 72%, white)` : `color-mix(in srgb, ${PAD_VAR[p]} 62%, ${BODY})`;

const KEY_HINT = ["Q", "W", "A", "S"] as const;

/* -------------------------------------------------------------- komponen */

type Phase = "idle" | "show" | "input" | "fail" | "over";

export default function Simon() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seq, setSeq] = useState<Pad[]>([]);
  const [pos, setPos] = useState(0);
  const [lit, setLit] = useState<Pad | null>(null);
  const [completed, setCompleted] = useState(0);
  const [chances, setChances] = useState(CHANCES);
  const [best, setBest] = useState(0);
  const [strict, setStrict] = useState(false);
  const [muted, setMuted] = useState(false);
  const [message, setMessage] = useState("Tekan Mulai, lalu ulangi urutan warna.");

  const timers = useRef<number[]>([]);
  const timeoutRef = useRef<number | null>(null);
  // Nilai terbaru untuk callback penjadwal (setTimeout menangkap closure lama).
  const live = useRef({ phase: "idle" as Phase, seq: [] as Pad[], pos: 0, completed: 0, chances: CHANCES, strict: false, muted: false, best: 0 });
  // Tiket ronde (seed server) dan rekaman tekanan pemain untuk /api/run.
  const ticketRef = useRef<{ t: RunTicket; at: number } | null>(null);
  const roundRef = useRef<{ ticket: RunTicket; rand: () => number; attempts: Pad[][][]; cur: Pad[] } | null>(null);
  // Naik tiap "Mulai" supaya await tiket yang telat tidak memulai ronde ganda.
  const startSeq = useRef(0);

  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    const m = store.get(MUTE_KEY) === "1";
    const s = store.get(STRICT_KEY) === "1";
    live.current.best = b;
    live.current.muted = m;
    live.current.strict = s;
    /* eslint-disable react-hooks/set-state-in-effect */
    setBest(b);
    setMuted(m);
    setStrict(s);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Tiket sudah diminta sebelum pemain menekan "Mulai" supaya klik tetap seketika.
  useEffect(() => {
    void getTicket("simon").then((t) => {
      ticketRef.current ??= { t, at: Date.now() };
    });
  }, []);

  const clearTimers = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const go = useCallback((p: Phase) => {
    live.current.phase = p;
    setPhase(p);
  }, []);

  /** Simpan tekanan yang terkumpul sebagai satu percobaan di level yang sedang dimainkan. */
  const commitAttempt = useCallback(() => {
    const r = roundRef.current;
    if (!r || r.cur.length === 0) return;
    r.attempts[r.attempts.length - 1]!.push(r.cur);
    r.cur = [];
  }, []);

  const flash = useCallback(
    (p: Pad, ms: number) => {
      setLit(p);
      if (!live.current.muted) tone(PADS[p].freq, ms, "pad");
      later(ms, () => setLit((cur) => (cur === p ? null : cur)));
    },
    [later],
  );

  // Dipanggil saat salah tekan atau waktu habis. Dideklarasikan lewat ref
  // karena saling memanggil dengan playback.
  const failRef = useRef<(reason: "wrong" | "timeout", pressed?: Pad) => void>(() => {});

  const armTimeout = useCallback(() => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => failRef.current("timeout"), INPUT_TIMEOUT);
  }, []);

  const playback = useCallback(
    (s: Pad[], delay: number) => {
      clearTimers();
      go("show");
      setPos(0);
      live.current.pos = 0;
      setMessage("Perhatikan…");
      const { on, gap } = timing(s.length);
      s.forEach((p, i) => later(delay + i * (on + gap), () => flash(p, on)));
      later(delay + s.length * (on + gap), () => {
        go("input");
        setMessage(`Giliranmu: 0 / ${s.length}`);
        armTimeout();
      });
    },
    [clearTimers, go, later, flash, armTimeout],
  );

  const finish = useCallback(() => {
    const done = live.current.completed;
    go("over");
    const r = roundRef.current;
    if (r) {
      commitAttempt();
      roundRef.current = null;
      // Tanpa token (offline / tiket lokal) submitRun tidak mengirim apa pun.
      void submitRun(r.ticket, { levels: r.attempts });
    }
    // Siapkan tiket ronde berikutnya sambil pemain melihat hasil.
    void getTicket("simon").then((t) => {
      ticketRef.current ??= { t, at: Date.now() };
    });
    if (done > live.current.best) {
      live.current.best = done;
      setBest(done);
      store.set(BEST_KEY, String(done));
      if (done >= 5) void fire(false, () => {});
    }
    setMessage(done > 0 ? `Selesai di level ${done}. Tekan Mulai untuk main lagi.` : "Belum ada level yang lolos. Coba lagi.");
  }, [commitAttempt, go]);

  useEffect(() => {
    failRef.current = (reason, pressed) => {
      if (live.current.phase !== "input") return;
      clearTimers();
      commitAttempt(); // percobaan gagal (tekanan salah / waktu habis) ikut direkam
      go("fail");
      const s = live.current.seq;
      const want = s[live.current.pos]!;
      setLit(null);
      if (!live.current.muted) tone(BUZZ_FREQ, 650, "buzz");
      setMessage(
        reason === "timeout"
          ? `Waktu habis. Seharusnya ${PADS[want].name}.`
          : `Salah: ${PADS[pressed!].name}. Seharusnya ${PADS[want].name}.`,
      );
      // Tunjukkan pad yang benar: kedip tiga kali tanpa suara.
      for (let k = 0; k < 3; k++) {
        later(150 + k * 300, () => setLit(want));
        later(300 + k * 300, () => setLit(null));
      }
      const left = live.current.chances - 1;
      live.current.chances = left;
      setChances(left);
      if (left <= 0) later(1300, finish);
      else
        later(1500, () => {
          setMessage("Sekali lagi, urutan yang sama.");
          playback(s, 500);
        });
    };
  }, [clearTimers, commitAttempt, go, later, finish, playback]);

  const start = useCallback(async () => {
    ctx(); // buka kunci audio di dalam gestur pengguna
    const mine = ++startSeq.current;
    clearTimers();
    // Tiket ronde: seed server dipakai untuk seluruh urutan. Offline -> tiket lokal (tidak dikirim).
    const cached = ticketRef.current;
    ticketRef.current = null;
    const ticket = (cached && Date.now() - cached.at < TICKET_FRESH_MS ? cached.t : null) ?? (await getTicket("simon"));
    if (mine !== startSeq.current) return; // "Mulai" lain sudah menggantikan ronde ini
    const rand = rng(ticket.seed);
    roundRef.current = { ticket, rand, attempts: [[]], cur: [] };
    const first = extend([], rand);
    live.current = { ...live.current, seq: first, pos: 0, completed: 0, chances: live.current.strict ? 1 : CHANCES };
    setSeq(first);
    setCompleted(0);
    setChances(live.current.chances);
    setLit(null);
    playback(first, 600);
  }, [clearTimers, playback]);

  const press = useCallback(
    (p: Pad) => {
      if (live.current.phase !== "input") return;
      roundRef.current?.cur.push(p);
      const s = live.current.seq;
      const verdict = check(s, live.current.pos, p);
      if (verdict === "wrong") {
        failRef.current("wrong", p);
        return;
      }
      flash(p, Math.min(timing(s.length).on, 260));
      const nextPos = live.current.pos + 1;
      live.current.pos = nextPos;
      setPos(nextPos);
      if (verdict === "ok") {
        setMessage(`Giliranmu: ${nextPos} / ${s.length}`);
        armTimeout();
        return;
      }
      // Urutan lengkap: naik level, tambah satu langkah.
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
      live.current.completed = s.length;
      setCompleted(s.length);
      if (s.length > live.current.best) {
        live.current.best = s.length;
        setBest(s.length);
        store.set(BEST_KEY, String(s.length));
      }
      const r = roundRef.current;
      if (r) {
        commitAttempt();
        if (s.length < MAX_LEVEL) r.attempts.push([]); // level berikutnya
      }
      if (s.length >= MAX_LEVEL) {
        go("fail");
        later(400, finish);
        return;
      }
      go("fail");
      setMessage(`Level ${s.length} lolos.`);
      const nxt = extend(s, r?.rand ?? Math.random);
      live.current.seq = nxt;
      setSeq(nxt);
      later(800, () => playback(nxt, 0));
    },
    [flash, armTimeout, commitAttempt, go, later, finish, playback],
  );

  // Keyboard: Q W A S, 1–4, panah. Enter/Spasi = mulai saat tidak bermain.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const p = keyToPad(e.key);
      const ph = live.current.phase;
      if (p !== null && ph !== "idle" && ph !== "over") {
        e.preventDefault();
        press(p);
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && (ph === "idle" || ph === "over") && el?.tagName !== "BUTTON") {
        e.preventDefault();
        start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, start]);

  // Pindah tab saat bermain: jangan biarkan batas waktu menghukum. Ulangi urutan.
  useEffect(() => {
    let paused = false;
    const onVis = () => {
      const ph = live.current.phase;
      if (document.hidden && (ph === "show" || ph === "input")) {
        clearTimers();
        setLit(null);
        go("fail");
        setMessage("Dijeda. Urutan diputar ulang.");
        paused = true;
      } else if (!document.hidden && paused) {
        paused = false;
        if (live.current.phase === "fail") playback(live.current.seq, 700);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [clearTimers, go, playback]);

  const toggleStrict = () => {
    if (phase !== "idle" && phase !== "over") return;
    const v = !strict;
    live.current.strict = v;
    setStrict(v);
    store.set(STRICT_KEY, v ? "1" : "0");
  };
  const toggleMute = () => {
    const v = !muted;
    live.current.muted = v;
    setMuted(v);
    store.set(MUTE_KEY, v ? "1" : "0");
  };

  const playing = phase !== "idle" && phase !== "over";
  const shownLevel = playing ? seq.length : completed;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Simon</div>
          <div className="text-left text-xs text-[var(--dim)]">Ulangi urutan warna dan nada</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Level" value={completed} />
          <Stat label="Terbaik" value={best} />
        </div>
      </div>

      <div className="relative mx-auto aspect-square w-full max-w-[420px] select-none">
        <svg viewBox="0 0 400 400" className="size-full touch-manipulation" aria-label="Perangkat Simon">
          <circle cx={CX} cy={CX} r={198} fill={BODY} />
          <circle cx={CX} cy={CX} r={198} fill="none" style={{ stroke: "var(--line)" }} strokeWidth={2} />
          {([0, 1, 2, 3] as Pad[]).map((p) => {
            const on = lit === p;
            const { sx, sy } = QUAD[p];
            return (
              <g key={p}>
                <path
                  d={sector(p)}
                  role="button"
                  tabIndex={playing ? 0 : -1}
                  aria-label={`${PADS[p].name} (${KEY_HINT[p]})`}
                  aria-disabled={phase !== "input"}
                  style={{ fill: padFill(p, on) }}
                  stroke={on ? "rgba(255,255,255,0.7)" : "transparent"}
                  strokeWidth={3}
                  className={`outline-none transition-[fill] duration-75 focus-visible:[stroke:var(--fg)] ${
                    phase === "input" ? "cursor-pointer" : "cursor-default"
                  }`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    press(p);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      press(p);
                    }
                  }}
                />
                {/* Kilau di tepi luar pad: memberi kesan plastik cembung. */}
                <path
                  d={`M ${CX + sx * GAP + Math.cos(QUAD[p].a0 + 0.18) * 160} ${CX + sy * GAP + Math.sin(QUAD[p].a0 + 0.18) * 160} A 160 160 0 0 1 ${
                    CX + sx * GAP + Math.cos(QUAD[p].a0 + Math.PI / 2 - 0.18) * 160
                  } ${CX + sy * GAP + Math.sin(QUAD[p].a0 + Math.PI / 2 - 0.18) * 160}`}
                  fill="none"
                  stroke="white"
                  strokeOpacity={on ? 0.45 : 0.12}
                  strokeWidth={4}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
                <text
                  x={CX + sx * 128}
                  y={CX + sy * 128}
                  dy="0.35em"
                  textAnchor="middle"
                  fontSize={15}
                  fontWeight={600}
                  fill="white"
                  fillOpacity={0.55}
                  pointerEvents="none"
                  className="hidden sm:inline"
                >
                  {KEY_HINT[p]}
                </text>
              </g>
            );
          })}
          {/* Hub tengah. */}
          <circle cx={CX} cy={CX} r={R_IN - 2} fill={BODY} />
          <circle cx={CX} cy={CX} r={R_IN - 12} fill="none" stroke="#2a323d" strokeWidth={1.5} />
        </svg>

        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="pointer-events-auto flex w-[34%] flex-col items-center gap-[0.35rem] text-center">
            <span className="font-display text-[0.6rem] uppercase tracking-[0.3em] text-white/60">Simon</span>
            <span
              className="min-w-[3ch] rounded-md bg-black/50 px-2 py-0.5 font-display text-2xl leading-tight tabular-nums text-[#ff6b5e] ring-1 ring-white/10"
              aria-live="polite"
              aria-label={`Level ${shownLevel}`}
            >
              {String(shownLevel).padStart(2, "0")}
            </span>
            <button
              type="button"
              onClick={start}
              className="rounded-full bg-[var(--accent)] px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-wider text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {phase === "idle" ? "Mulai" : playing ? "Ulang" : "Lagi"}
            </button>
          </div>
        </div>
      </div>

      <p className="min-h-5 text-center text-sm text-[var(--fg)]" role="status">
        {message}
      </p>
      {playing && !strict && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--dim)]" aria-label={`Sisa kesempatan ${chances}`}>
          Kesempatan
          {Array.from({ length: CHANCES }, (_, i) => (
            <span key={i} className={`size-2 rounded-full ${i < chances ? "bg-[var(--fg)]" : "border border-[var(--line)]"}`} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span className="hidden sm:inline">Q W A S · 1–4 · panah searah jarum jam</span>
        <span className="sm:hidden">Ketuk warna sesuai urutan</span>
        <div className="flex gap-2">
          <Toggle on={strict} onClick={toggleStrict} disabled={playing} label="Ketat" title="Mode ketat: sekali salah langsung selesai" />
          <Toggle on={!muted} onClick={toggleMute} label={muted ? "Bisu" : "Suara"} title="Nyalakan atau matikan suara" />
        </div>
      </div>
      {pos > 0 && phase === "input" && <span className="sr-only">{`${pos} dari ${seq.length}`}</span>}
    </div>
  );
}

function Toggle({ on, onClick, label, title, disabled = false }: { on: boolean; onClick: () => void; label: string; title: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      title={title}
      className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 text-[var(--fg)] outline-none hover:border-[var(--dim)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
    >
      <span className={`size-1.5 rounded-full ${on ? "bg-[var(--bb-2)]" : "bg-[var(--line)]"}`} />
      {label}
    </button>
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

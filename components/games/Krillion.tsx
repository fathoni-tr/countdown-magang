"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  DEPTH_FACTS,
  dailyRound,
  dayIndex,
  depthOf,
  MAX_DEPTH,
  MAX_DIVE,
  MAX_ROUND_SCORE,
  normalize,
  pickRound,
  pressureAt,
  ROUND_PROMPTS,
  tierOf,
  validKey,
  ZONES,
  type Question,
} from "@/lib/krillion-round";
import { loadDaily, saveDaily, type DailyState } from "@/lib/krillion-daily";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

const BEST_KEY = "krillion-best";
/** Batas waktu menjawab tiap soal (detik). Habis = soal dilewati (0 poin). */
const ANSWER_SECONDS = 25;

/* Geometri laut (px). Permukaan di SURF, 1 m = PX px. Kedalaman bertambah sepanjang ronde,
   jadi dunianya sedalam MAX_DIVE (7 jawaban x 1000 m). */
const PX = 1.6;
const SURF = 150;
const WORLD_H = SURF + MAX_DIVE * PX + 240;
const yOf = (m: number) => SURF + m * PX;
/** Durasi tenggelam menurut tambahan kedalaman: 1,5 s (dangkal) sampai 2,5 s (+1000 m). */
const diveMs = (m: number) => Math.round(1500 + (m / MAX_DEPTH) * 1000);
const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)"; // = easeOutCubic di DepthCounter
const GREY = "#94a3b8";
/** Sisa waktu minimum (ms) sesudah peringatan/koreksi muncul, sekali per soal, supaya sempat diperbaiki. */
const GRACE_MS = 5000;

type Result = {
  prompt: Question;
  key: string;
  points: number;
  skipped: boolean;
  /** Tambahan kedalaman (m) dari poin; 0 untuk dilewati. Menentukan tingkat kelangkaan. */
  depth: number;
  /** Kedalaman total sebelum dan sesudah jawaban ini (m). */
  from: number;
  to: number;
};
type Top = { display: string; count: number };
type Phase = "input" | "diving" | "landed" | "done";

const ERR: Record<string, string> = {
  invalid: "Jawaban harus 2–30 huruf.",
  "bad-word": "Jawaban ini tidak diterima.",
  "slow-down": "Pelan-pelan, coba lagi sebentar.",
  "bad-prompt": "Soal tidak dikenal, mulai ronde baru.",
  unavailable: "Server sedang bermasalah, coba lagi.",
};

function clearAll(ids: Set<number>) {
  ids.forEach((id) => clearTimeout(id));
  ids.clear();
}

/** Susun lagi hasil ronde harian yang tersimpan (kedalaman dihitung ulang dari poin). */
function restore(s: DailyState, round: Question[]): Result[] {
  let from = 0;
  return s.answers.map((a, i) => {
    const depth = a.skipped ? 0 : depthOf(a.points);
    const r = { prompt: round[i], key: a.key, points: a.points, skipped: a.skipped, depth, from, to: from + depth };
    from = r.to;
    return r;
  });
}

const colorOf = (r: Result) => (r.skipped ? GREY : tierOf(r.depth).color);

/* Hiasan statis (deterministik: aman untuk hidrasi). */
const BUBBLES = [
  { l: 6, s: 6, d: 9, w: -1 },
  { l: 14, s: 4, d: 7, w: -5 },
  { l: 23, s: 8, d: 11, w: -8 },
  { l: 31, s: 3, d: 6.5, w: -2.5 },
  { l: 42, s: 5, d: 10, w: -6 },
  { l: 55, s: 4, d: 8, w: -0.5 },
  { l: 63, s: 7, d: 12, w: -9 },
  { l: 71, s: 3, d: 7.5, w: -4 },
  { l: 79, s: 5, d: 9.5, w: -7 },
  { l: 87, s: 4, d: 8.5, w: -3 },
];
const FISH = [
  { m: 28, s: 22, d: 26, w: -4, c: "#d7f0ff", o: 0.5, rev: false, glow: false },
  { m: 36, s: 14, d: 26, w: -5.5, c: "#d7f0ff", o: 0.45, rev: false, glow: false },
  { m: 75, s: 18, d: 19, w: -11, c: "#bfe3ff", o: 0.4, rev: true, glow: false },
  { m: 250, s: 34, d: 30, w: -6, c: "#9cc9ef", o: 0.3, rev: false, glow: false },
  { m: 600, s: 70, d: 48, w: -20, c: "#7aa7d1", o: 0.16, rev: true, glow: false },
  { m: 1300, s: 20, d: 22, w: -9, c: "#6b93bd", o: 0.3, rev: false, glow: false },
  { m: 2600, s: 26, d: 28, w: -14, c: "#4f6f93", o: 0.45, rev: true, glow: true },
  { m: 4500, s: 24, d: 34, w: -3, c: "#3c5878", o: 0.5, rev: false, glow: true },
  { m: 6400, s: 22, d: 30, w: -11, c: "#3c5878", o: 0.5, rev: true, glow: true },
];
const RULER = Array.from({ length: MAX_DIVE / 100 }, (_, i) => (i + 1) * 100);

const OCEAN_BG = `linear-gradient(to bottom,
  #a5dcf7 0px, #4aa8e0 ${SURF}px, #1a7fc0 ${SURF}px,
  #0f5f9a ${yOf(200)}px, #0a4277 ${yOf(600)}px, #062a50 ${yOf(1000)}px,
  #03162f ${yOf(2500)}px, #010a18 ${yOf(4000)}px, #00040b ${WORLD_H}px)`;

function KrillIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <path d="M7 14c3-7 12-10 20-8 5 1 8 4 9 8" />
      <path d="M12 10.5l1.5 4M17 8.5l1 4.5M22 7.5l.5 4.5M27 7.8v4" />
      <path d="M36 14l3-3M36 14l3.5 1.5M36 14l1 3.5" />
      <path d="M7 14C4 10 3 6 5 1M7 14C4 13 1.5 12 .5 9" />
      <path d="M13 16l-1.5 5M18 15.5l-1 5M23 15l-.5 4.5M28 14l-.5 4" />
      <circle cx="9.5" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Fish({ glow }: { glow: boolean }) {
  return (
    <svg viewBox="0 0 40 20" className="block h-full w-full" aria-hidden>
      <path d="M2 10Q14 0 28 10Q14 20 2 10ZM27 10L38 3L35.5 10L38 17Z" fill="currentColor" />
      {glow && (
        <>
          <path d="M6 7Q4 2 0 3" stroke="currentColor" strokeWidth="1" fill="none" />
          <circle cx="0.8" cy="3" r="1.6" className="krillion-lure" />
        </>
      )}
    </svg>
  );
}

/** Angka KEDALAMAN yang menghitung naik/turun; hanya komponen kecil ini yang dirender ulang tiap frame. */
function DepthCounter({ value, ms }: { value: number; ms: number }) {
  const [n, setN] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = from.current;
    if (a === value) return;
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const v = Math.round(a + (value - a) * (1 - (1 - k) ** 3));
      from.current = v;
      setN(v);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);
  return <>{n}</>;
}

function Panel({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`krillion-panel rounded-md px-2.5 py-1.5 ${className}`}>
      <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-sky-200/70">{label}</div>
      <div className="font-display text-lg leading-tight text-white tabular-nums sm:text-xl">{children}</div>
    </div>
  );
}

export default function Krillion() {
  // null sampai efek pertama jalan: pilihan acak tidak boleh terjadi saat render (hidrasi).
  const [round, setRound] = useState<Question[] | null>(null);
  /** true = soal harian (sekali sehari, ganti tiap tengah malam WIB; lib/krillion-daily.ts); false = ronde latihan acak. */
  const [daily, setDaily] = useState(true);
  const [idx, setIdx] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [phase, setPhase] = useState<Phase>("input");
  const [dive, setDive] = useState<Result | null>(null);
  /** Kedalaman (m) yang sedang dituju tag + kamera. */
  const [cur, setCur] = useState(0);
  const [ms, setMs] = useState(900);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  /** Koreksi yang menunggu persetujuan pemain sebelum dikirim. */
  const [suggest, setSuggest] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [tops, setTops] = useState<Record<string, Top[] | null>>({});
  const [vh, setVh] = useState(480);
  const inputRef = useRef<HTMLInputElement>(null);
  const oceanRef = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(ANSWER_SECONDS);
  const submitRef = useRef<(skip?: boolean) => Promise<void>>(async () => {});
  const busyRef = useRef(false);
  const endRef = useRef(0);
  const graceRef = useRef(-1);
  // Set tetap (tidak pernah diganti) -> aman dipakai di cleanup efek.
  const timers = useRef(new Set<number>());
  // Tiket ronde ini + hari soal harian; di akhir ronde server menilai ulang jawaban dari hitungan store.
  const ticket = useRef<RunTicket | null>(null);
  const day = useRef(0);
  const gen = useRef(0);

  const later = (fn: () => void, wait: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, wait);
    timers.current.add(id);
  };

  const finish = useCallback((list: Result[], isDaily: boolean) => {
    setPhase("done");
    const sum = list.reduce((s, r) => s + r.points, 0);
    const prev = Number(store.get(BEST_KEY)) || 0;
    if (sum > prev) {
      store.set(BEST_KEY, String(sum));
      setBest(sum);
      setNewBest(true);
    }
    // Kirim jawaban (bukan poin): server menilai ulang tiap jawaban dari hitungan di store.
    const answers = list.map((r) => (r.skipped ? "" : r.key));
    const t = ticket.current;
    ticket.current = null;
    if (t && !isDaily) void submitRun(t, { daily: false, answers });
    const saved = isDaily ? loadDaily(day.current) : null;
    if (t && isDaily && !saved?.sent) {
      const d = day.current;
      void submitRun(t, { daily: true, day: d, answers }).then((r) => {
        // Belum diputuskan (tanpa nama, nama dipakai orang, server sibuk): dikirim lagi saat dibuka berikutnya.
        const final = r && (r.ok || ["used", "expired", "invalid-run", "bad-token", "banned"].includes(r.reason));
        const s = final && loadDaily(d);
        if (s) saveDaily({ ...s, sent: true });
      });
    }
    setTops(Object.fromEntries(list.map((r) => [r.prompt.id, null])));
    for (const r of list) {
      const id = r.prompt.id;
      fetch(`/api/krillion?prompt=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((d: { entries?: Top[] }) => setTops((t) => ({ ...t, [id]: d.entries ?? [] })))
        .catch(() => setTops((t) => ({ ...t, [id]: [] })));
    }
  }, []);

  const start = useCallback(async (isDaily: boolean) => {
    clearAll(timers.current);
    const g = ++gen.current;
    ticket.current = null;
    setRound(null);
    // Soal harian hari ini sudah dimulai: lanjutkan dari jawaban terakhir (atau tampilkan hasilnya).
    let saved = isDaily ? loadDaily(dayIndex()) : null;
    // Ronde latihan dibuat dari seed server supaya bisa diperiksa ulang (offline: seed lokal, tidak dikirim).
    const t = saved ? saved.ticket : await getTicket("krillion");
    if (g !== gen.current) return;
    ticket.current = t;
    day.current = saved?.day ?? dayIndex();
    if (isDaily && !saved) {
      saved = { day: day.current, ticket: t?.token ? t : null, answers: [] };
      saveDaily(saved);
    }
    const next = isDaily ? dailyRound(day.current) : pickRound(rng(t!.seed));
    const done = saved ? restore(saved, next) : [];
    setRound(next);
    setDaily(isDaily);
    setIdx(Math.min(done.length, next.length - 1));
    setResults(done);
    setPhase("input");
    setDive(null);
    setMs(900);
    setCur(done.at(-1)?.to ?? 0);
    setText("");
    setErr("");
    setSuggest(null);
    graceRef.current = -1;
    setTops({});
    setNewBest(false);
    setBest(Number(store.get(BEST_KEY)) || 0);
    if (done.length >= next.length) finish(done, isDaily);
  }, [finish]);

  useEffect(() => {
    const t = timers.current;
    // Ronde pertama dibuat setelah mount (acak & tanggal tidak boleh terjadi saat render/hidrasi).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start(true);
    return () => clearAll(t);
  }, [start]);

  const ready = round !== null;
  useEffect(() => {
    const el = oceanRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVh(e.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  useEffect(() => {
    // `busy`: input nonaktif selama menunggu server, fokus dikembalikan supaya bisa langsung diubah.
    if (phase === "input" && !busy) inputRef.current?.focus({ preventScroll: true });
  }, [phase, idx, busy]);

  // Hitung mundur 25 detik per soal; habis -> otomatis dilewati.
  useEffect(() => {
    if (!ready || phase !== "input") return;
    endRef.current = Date.now() + ANSWER_SECONDS * 1000;
    const saved = daily ? loadDaily(day.current) : null;
    if (saved?.deadline?.i === idx) endRef.current = Math.min(endRef.current, saved.deadline.at);
    else if (saved) saveDaily({ ...saved, deadline: { i: idx, at: endRef.current } });
     
    setLeft(Math.max(0, (endRef.current - Date.now()) / 1000));
    const id = window.setInterval(() => {
      if (busyRef.current) {
        // Menunggu server: waktu dibekukan supaya jawaban yang sudah dikirim tidak hangus.
        endRef.current += 100;
        return;
      }
      const s = Math.max(0, (endRef.current - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0 && !busyRef.current) {
        window.clearInterval(id);
        void submitRef.current(true);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [ready, phase, idx, daily]);

  function launch(r: Result) {
    const target = r.to;
    // Disimpan sebelum animasi: refresh di tengah penyelaman tidak membuka lagi soal yang sudah dijawab.
    const saved = daily ? loadDaily(day.current) : null;
    if (saved)
      saveDaily({
        ...saved,
        answers: [...results, r].map((x) => ({ id: x.prompt.id, key: x.key, points: x.points, skipped: x.skipped })),
      });
    const t = diveMs(r.to - r.from);
    setDive(r);
    setText("");
    setErr("");
    setSuggest(null);
    setPhase("diving");
    setMs(t);
    // Tag dirender dulu di permukaan, lalu target diubah supaya transisi berjalan.
    later(() => setCur(target), 60);
    later(() => {
      setResults((rs) => [...rs, r]);
      setPhase("landed");
    }, 60 + t + 80);
  }

  /** `answer` = koreksi yang disetujui; `decline` = koreksi ditolak (ketikan asli dicatat sebagai kata baru). */
  async function submit(skip = false, { answer, decline }: { answer?: string; decline?: boolean } = {}) {
    if (!round || busy || phase !== "input") return;
    // Tab lain sudah lebih jauh di soal harian yang sama: ikuti, jangan jawab soal yang hasilnya sudah terlihat.
    if (daily && (loadDaily(day.current)?.answers.length ?? 0) > results.length) return void start(true);
    const prompt = round[idx];
    const from = cur;
    if (skip) return launch({ prompt, key: "", points: 0, skipped: true, depth: 0, from, to: from });
    const key = normalize(answer ?? text);
    if (!validKey(key)) return setErr(ERR.invalid);
    setBusy(true);
    busyRef.current = true;
    setErr("");
    setSuggest(null);
    try {
      const res = await fetch("/api/krillion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: prompt.id, answer: key, decline }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        status?: "ok" | "confirm" | "unknown";
        key?: string;
        suggestion?: string;
        points?: number;
        offline?: boolean;
        reason?: string;
      };
      if (!res.ok) {
        setErr(res.status === 503 ? ERR.unavailable : (ERR[d.reason ?? ""] ?? ERR.unavailable));
        return;
      }
      if (d.offline) setOffline(true);
      if (d.status !== "ok") {
        if (graceRef.current !== idx) {
          graceRef.current = idx;
          endRef.current = Math.max(endRef.current, Date.now() + GRACE_MS);
        }
        if (d.status === "confirm" && d.suggestion) setSuggest(d.suggestion);
        else if (d.status === "unknown")
          setErr(`“${key}” belum ada di daftar jawaban, jadi belum bisa dipakai. Ganti jawabanmu.${d.offline ? "" : " Katamu sudah dicatat."}`);
        else setErr(ERR.unavailable);
        return;
      }
      const pts = d.points ?? 0;
      const gain = depthOf(pts);
      launch({ prompt, key: d.key || key, points: pts, skipped: false, depth: gain, from, to: from + gain });
    } catch {
      setErr(ERR.unavailable);
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }

  useEffect(() => {
    submitRef.current = submit;
  });

  function next() {
    if (phase !== "landed") return;
    // Kamera tetap di kedalaman sekarang: jawaban berikutnya menyelam lebih dalam dari sini.
    setDive(null);
    if (idx + 1 >= ROUND_PROMPTS) return finish(results, daily);
    setIdx(idx + 1);
    setPhase("input");
  }

  if (!round) return <div className="h-[min(64vh,560px)] w-[min(94vw,560px)]" />;

  const total = results.reduce((s, r) => s + r.points, 0);
  const prompt = round[Math.min(idx, round.length - 1)];
  const diving = phase === "diving";
  const transition = `transform ${ms}ms ${diving ? EASE_OUT : "cubic-bezier(0.65, 0, 0.35, 1)"}`;
  // Kamera: tag dijaga di ~45% tinggi laut, dijepit agar tidak keluar dunia.
  const cam = Math.max(-(WORLD_H - vh), Math.min(0, vh * 0.45 - yOf(cur)));
  const landed = phase === "landed" && dive ? dive : null;
  // Jawaban di kedalaman yang sama (mis. jawaban baru tanpa poin) ditumpuk ke bawah supaya tidak menimpa.
  const pins = results
    .filter((r) => r !== dive && !r.skipped)
    .map((r, i, all) => ({ r, stack: all.slice(0, i).filter((o) => o.to === r.to).length }));
  const passedFact = landed && !landed.skipped ? [...DEPTH_FACTS].reverse().find((f) => f.m > landed.from && f.m <= landed.to) : undefined;
  const hudDepth = cur;

  const btn =
    "rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40";

  return (
    <div className="flex w-[min(94vw,560px)] flex-col gap-2.5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <KrillIcon className="h-5 w-8 text-rose-400" />
            <span className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Krillion</span>
          </div>
          <div className="text-xs text-[var(--dim)]">Jawab yang jarang terpikir orang — makin langka, makin dalam kamu tenggelam.</div>
        </div>
        <div className="shrink-0 text-right text-xs text-[var(--dim)]">
          Rekor <span className="font-display text-[var(--fg)]">{best}</span>
          <span className="text-[10px]"> / {MAX_ROUND_SCORE}</span>
          <div className="mt-0.5 text-[10px] uppercase tracking-wider text-sky-500">{daily ? "Soal hari ini" : "Ronde latihan"}</div>
        </div>
      </div>

      {/* ---------------- laut ---------------- */}
      <div
        ref={oceanRef}
        className="krillion-ocean relative h-[min(64vh,560px)] w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-[#00040b] select-none"
      >
        <div
          className="absolute inset-x-0 top-0"
          style={{ height: WORLD_H, background: OCEAN_BG, transform: `translateY(${cam}px)`, transition }}
        >
          <div className="krillion-rays absolute inset-x-0" style={{ top: SURF, height: 260 * PX }} />
          <div className="krillion-wave absolute inset-x-0 h-2" style={{ top: SURF - 4 }} />

          {/* garis zona laut */}
          {ZONES.map((t) => (
            <div key={t.name} className="absolute left-0 right-11" style={{ top: yOf(t.from) }}>
              <div className="border-t border-dashed opacity-50" style={{ borderColor: t.color }} />
              <div
                className="font-display absolute bottom-1 left-2.5 text-[10px] tracking-[0.15em]"
                style={{ color: t.color, textShadow: `0 0 8px ${t.color}` }}
              >
                {t.name}
              </div>
            </div>
          ))}

          {/* fakta kedalaman */}
          {DEPTH_FACTS.map((f) => (
            <div
              key={f.m}
              className="absolute left-2.5 max-w-[46%] text-[10px] leading-snug text-sky-100/55"
              style={{ top: yOf(f.m) + 4 }}
            >
              <span className="font-display text-sky-200/70">{f.m} m</span> · {f.text}
              <span className="block text-sky-100/35">tekanan {pressureAt(f.m)}× permukaan</span>
            </div>
          ))}

          {/* penggaris */}
          <div className="absolute bottom-0 right-0 w-11 border-l border-white/10" style={{ top: SURF }}>
            {RULER.map((m) => {
              const major = m % 100 === 0;
              return (
                <div key={m} className="absolute right-0 flex items-center gap-1" style={{ top: m * PX - 1 }}>
                  {major && <span className="font-display text-[9px] text-sky-100/60">-{m}m</span>}
                  <span className={`block h-px bg-sky-100/40 ${major ? "w-2.5" : "w-1.5"}`} />
                </div>
              );
            })}
          </div>

          {/* ikan */}
          {FISH.map((f, i) => (
            <div
              key={i}
              className="krillion-swim pointer-events-none absolute inset-x-0"
              style={
                {
                  top: yOf(f.m),
                  animationDuration: `${f.d}s`,
                  animationDelay: `${f.w}s`,
                  animationDirection: f.rev ? "reverse" : "normal",
                } as CSSProperties
              }
            >
              <div
                style={{ width: f.s, height: f.s / 2, color: f.c, opacity: f.o, transform: f.rev ? "scaleX(-1)" : undefined }}
              >
                <Fish glow={f.glow} />
              </div>
            </div>
          ))}

          <div className="font-display absolute inset-x-0 text-center text-[10px] tracking-[0.3em] text-sky-100/25" style={{ top: yOf(MAX_DIVE) + 70 }}>
            DASAR PERMAINAN · {MAX_DIVE} M
          </div>

          {/* jawaban sebelumnya di ronde ini */}
          {pins.map(({ r, stack }, i) => (
            <div key={i} className="absolute inset-x-0 flex justify-center" style={{ top: yOf(r.to) + stack * 18 }}>
              <span
                className="krillion-pin font-display -translate-y-1/2 rounded px-1.5 py-0.5 text-[9px] uppercase"
                style={{ "--t": colorOf(r) } as CSSProperties}
              >
                {r.key}
              </span>
            </div>
          ))}

          {/* tag yang sedang tenggelam */}
          {dive && (
            <div
              className="absolute inset-x-0 top-0 z-10 flex justify-center"
              style={{ transform: `translateY(${yOf(cur)}px)`, transition }}
            >
              <div className="-translate-y-1/2">
                <div
                  className={`krillion-tag font-display flex items-center gap-2 rounded-md px-3 py-1.5 text-sm uppercase tracking-wider sm:text-base ${dive.skipped ? "krillion-tag-new" : ""}`}
                  style={{ "--t": colorOf(dive) } as CSSProperties}
                >
                  <span className="max-w-[60vw] truncate">{dive.skipped ? "dilewati" : dive.key}</span>
                  {landed && <span className="text-xs opacity-90">+{dive.points}</span>}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* gelembung */}
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {BUBBLES.map((b, i) => (
            <span
              key={i}
              className="krillion-bubble"
              style={{ left: `${b.l}%`, width: b.s, height: b.s, animationDuration: `${b.d}s`, animationDelay: `${b.w}s` }}
            />
          ))}
        </div>
        <div className="krillion-vignette pointer-events-none absolute inset-0" aria-hidden />

        {/* HUD */}
        <div className="absolute inset-x-0 top-0 z-20 flex flex-col items-center gap-2 p-2.5">
          <div className="flex w-full items-start justify-between gap-2">
            <Panel label="Kedalaman" className="min-w-[5.5rem]">
              <DepthCounter value={hudDepth} ms={ms} />
              <span className="ml-0.5 text-xs text-sky-200/70">m</span>
            </Panel>
            <div className="krillion-panel flex flex-col items-center gap-1 rounded-md px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-sky-200/70">
                {phase === "done" ? "Ronde selesai" : `Soal ${idx + 1} dari ${ROUND_PROMPTS}`}
              </div>
              <div className="flex gap-1">
                {Array.from({ length: ROUND_PROMPTS }, (_, i) => {
                  const r = results[i];
                  const current = i === idx && phase !== "done" && !r;
                  return (
                    <span
                      key={i}
                      className={`h-2.5 w-2.5 rounded-[2px] border ${current ? "krillion-blink border-white/80" : "border-white/25"}`}
                      style={r ? { background: colorOf(r), borderColor: colorOf(r), boxShadow: `0 0 6px ${colorOf(r)}` } : undefined}
                    />
                  );
                })}
              </div>
            </div>
            <Panel label="Skor" className="min-w-[5.5rem] text-right">
              {total}
            </Panel>
          </div>
          {phase !== "done" && (
            <>
              <div className="krillion-panel max-w-[92%] rounded-2xl px-4 py-2 text-center text-base font-semibold leading-snug text-white sm:text-lg">{prompt.text}</div>
              {phase === "input" && (
                <div className="flex w-40 items-center gap-2" role="timer" aria-label={`Sisa waktu ${Math.ceil(left)} detik`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(left / ANSWER_SECONDS) * 100}%`,
                        background: left <= 5 ? "#f87171" : left <= 10 ? "#fbbf24" : "#7dd3fc",
                      }}
                    />
                  </div>
                  <span
                    className={`font-display w-6 text-right text-sm tabular-nums ${left <= 5 ? "text-red-400" : "text-white"}`}
                  >
                    {Math.ceil(left)}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* hasil penyelaman */}
        {landed && (
          <div className="krillion-card krillion-rise-in absolute inset-x-2.5 bottom-2.5 z-20 rounded-xl p-3 text-sm text-sky-50">
            {!landed.skipped ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className="font-display text-base tracking-[0.12em]"
                    style={{ color: tierOf(landed.depth).color, textShadow: `0 0 10px ${tierOf(landed.depth).color}` }}
                  >
                    {tierOf(landed.depth).name}
                  </span>
                  <span className="font-display text-base text-white">+{landed.points} poin</span>
                </div>
                <div className="mt-0.5 text-xs text-sky-100/75">
                  +{landed.depth} m · kedalaman {landed.to} m · tekanan {pressureAt(landed.to)}× permukaan
                  {passedFact && <> · lebih dalam dari “{passedFact.text.toLowerCase()}”</>}
                </div>
              </>
            ) : (
              <div className="text-xs text-sky-100/80">Soal dilewati · 0 poin</div>
            )}
            <button
              autoFocus
              onClick={next}
              className="mt-2.5 w-full rounded-lg bg-white/15 py-1.5 font-display text-sm tracking-[0.15em] text-white transition-colors hover:bg-white/25"
            >
              {idx + 1 >= ROUND_PROMPTS ? "LIHAT HASIL" : "LANJUT"}
            </button>
          </div>
        )}

        {/* ringkasan ronde */}
        {phase === "done" && (
          <div className="krillion-card krillion-rise-in absolute inset-x-2.5 bottom-2.5 top-[4.6rem] z-30 flex flex-col rounded-xl p-3 text-sky-50">
            <div className="flex items-baseline justify-between">
              <div className="font-display text-sm tracking-[0.15em]">HASIL RONDE</div>
              <div className="font-display text-lg">
                {total}
                <span className="text-xs text-sky-200/60"> / {MAX_ROUND_SCORE}</span>
              </div>
            </div>
            <div className="text-xs text-sky-100/70">Kedalaman akhir {cur} m · tekanan {pressureAt(cur)}× permukaan</div>
            {newBest && total > 0 && <div className="text-xs text-amber-300">Rekor baru!</div>}
            {daily && <div className="text-xs text-sky-200/70">Soal harian hanya bisa dimainkan sekali. Soal baru muncul besok; mau main lagi? Coba ronde latihan.</div>}
            <ol className="mt-2 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
              {results.map((r, i) => {
                const top = tops[r.prompt.id];
                const color = colorOf(r);
                return (
                  <li key={i} className="rounded-lg bg-white/5 px-2.5 py-1.5">
                    <div className="truncate text-[11px] text-sky-100/55">{r.prompt.text}</div>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-semibold uppercase" style={{ color }}>
                        {r.skipped ? "—" : r.key}
                      </span>
                      <span className="shrink-0 text-xs">
                        <span style={{ color }}>
                          {r.skipped ? "DILEWATI" : tierOf(r.depth).name}
                        </span>{" "}
                        <span className="font-display text-white">+{r.points}</span>
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-sky-100/50">
                      Jawaban paling umum:{" "}
                      {top === undefined || top === null
                        ? "memuat…"
                        : top.length
                          ? top.slice(0, 3).map((t) => t.display).join(", ")
                          : "belum tersedia"}
                    </div>
                  </li>
                );
              })}
            </ol>
            <button
              onClick={() => void start(false)}
              autoFocus
              className="mt-2.5 w-full rounded-lg bg-white/15 py-1.5 font-display text-sm tracking-[0.15em] text-white transition-colors hover:bg-white/25"
            >
              RONDE LATIHAN (ACAK)
            </button>
          </div>
        )}
      </div>

      {/* ---------------- input ---------------- */}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value.slice(0, 30));
            setErr("");
            setSuggest(null);
          }}
          placeholder={phase === "input" ? "Ketik jawaban lalu Enter" : "…"}
          aria-label={prompt.text}
          maxLength={30}
          disabled={busy || phase !== "input"}
          className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-[var(--fg)] outline-none focus:border-[var(--accent)] disabled:opacity-60"
        />
        <button type="submit" disabled={busy || phase !== "input" || !text.trim()} className={btn}>
          Selam
        </button>
        <button type="button" onClick={() => void submit(true)} disabled={busy || phase !== "input"} className={btn}>
          Lewati
        </button>
      </form>
      {suggest && phase === "input" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[var(--fg)]">
          <span>
            Maksud kamu <b className="uppercase">{suggest}</b>?
          </span>
          <button type="button" onClick={() => void submit(false, { answer: suggest })} disabled={busy} className={btn}>
            Ya, kirim
          </button>
          <button type="button" onClick={() => void submit(false, { decline: true })} disabled={busy} className={btn}>
            Bukan itu
          </button>
        </div>
      )}
      {(err || offline) && (
        <div className="flex justify-between gap-2 text-xs">
          <span role="alert" className="text-[var(--accent)]">{err}</span>
          {offline && <span className="text-[var(--dim)]">mode offline: database belum siap</span>}
        </div>
      )}
    </div>
  );
}

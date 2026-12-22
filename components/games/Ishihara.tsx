"use client";

// Tes buta warna bergaya EnChroma: panel gelap, satu pelat Ishihara di kiri,
// tombol 1–9 + "Tidak ada" di kanan. Dua belas pelat (lihat lib/ishihara.ts):
// satu demo, empat pelat garis-bingung protan, empat deutan, satu kontrol
// biru-kuning, dan dua pelat tersembunyi yang jawaban normalnya "Tidak ada".
//
// Seperti tes aslinya, tidak ada umpan balik per pelat -- jawaban langsung
// lanjut ke pelat berikutnya; hasil dan tafsirannya muncul di akhir.
// Panel sengaja selalu gelap (tidak ikut tema): latar netral gelap membuat
// warna pelat konsisten di mode terang maupun gelap.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NONE,
  PLATE_SIZE,
  TEST_KINDS,
  assess,
  decodeDots,
  makePlate,
  makeTest,
  type Plate,
  type PlateDot,
  type PlateKind,
  type SealedFeedback,
} from "@/lib/ishihara";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const TOTAL_KEY = "ishihara-total";
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const COUNT = TEST_KINDS.length;

type Spec = { kind: PlateKind; digit: string; seed: number };
/** Pelat yang sedang tampil: titik-titiknya + kunci animasi. */
type Shown = { key: string; dots: PlateDot[] };

/** Ronde tersegel: pelat datang dari server satu per satu, jawaban benar tidak pernah ada di klien. */
const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;

function stepError(reason: string): string {
  return reason === "network" || reason === "unavailable" || reason === "slow-down" || reason === "too-fast" || reason === "503"
    ? "Koneksi ke server terputus, jawaban belum terkirim. Coba jawab lagi."
    : "Tes ini ditolak server. Mulai ulang tes.";
}

/** Font judul ramping ala EnChroma; jatuh ke sans biasa kalau tidak ada. */
const TITLE_FONT = {
  fontFamily: '"Oswald", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", var(--font-sans), sans-serif',
  fontStretch: "condensed",
} as const;

export default function Ishihara() {
  // Lokal (offline): semua spesifikasi pelat dari seed lokal sejak awal. Tersegel: null sampai tes
  // selesai, lalu diisi jenis + angka dari server untuk layar hasil.
  const [specs, setSpecs] = useState<Spec[] | null>(null);
  const [sealed, setSealed] = useState(false);
  const [sealedPlate, setSealedPlate] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  // Tiket tes. `round` naik tiap tes baru supaya tiket / balasan yang terlambat untuk tes lama diabaikan.
  const ticket = useRef<RunTicket | null>(null);
  const round = useRef(0);

  const start = useCallback(() => {
    const my = ++round.current;
    ticket.current = null;
    setSpecs(null);
    setSealed(false);
    setSealedPlate(null);
    setBusy(false);
    setErr(null);
    setAnswers([]);
    void getTicket("ishihara").then((t) => {
      if (round.current !== my) return;
      ticket.current = t;
      if (isSealed(t)) {
        setSealed(true);
        const dots = decodeDots((t.view as { p?: unknown } | undefined)?.p);
        if (!dots.length) return setErr(stepError("bad-view"));
        setSealedPlate({ key: `${my}-0`, dots });
        return;
      }
      setSpecs(makeTest(t.seed));
    });
  }, []);

  useEffect(() => {
    // localStorage dan seed acak hanya ada di klien; render pertama = SSR.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTotal(Number(store.get(TOTAL_KEY)) || 0);
    start();
  }, [start]);

  const idx = answers.length;
  const done = !!specs && idx >= specs.length;

  // Pelat lokal yang sudah dikemas, per tes (Map baru tiap tes baru).
  const cache = useMemo(() => (specs && !sealed ? new Map<number, Plate>() : null), [specs, sealed]);

  const plateAt = useCallback(
    (i: number): Plate | null => {
      const s = specs?.[i];
      if (!s || !cache) return null;
      let p = cache.get(i);
      if (!p) {
        p = makePlate(s.seed, s.digit, s.kind);
        cache.set(i, p);
      }
      return p;
    },
    [specs, cache],
  );

  const plate = useMemo((): Shown | null => {
    if (done) return null;
    if (sealed) return busy ? null : sealedPlate;
    const p = plateAt(idx);
    return p ? { key: `${p.seed}-${idx}`, dots: p.dots } : null;
  }, [done, sealed, busy, sealedPlate, idx, plateAt]);

  // Lokal: siapkan pelat berikutnya saat pemain masih melihat yang sekarang (pengemasan ±50 ms).
  useEffect(() => {
    if (!cache || done) return;
    const t = setTimeout(() => plateAt(idx + 1), 120);
    return () => clearTimeout(t);
  }, [cache, idx, done, plateAt]);

  const verdict = useMemo(() => (done && specs ? assess(specs, answers) : null), [done, specs, answers]);

  /** Tes selesai: tambahkan jawaban benar ke total perangkat; papan peringkat menghitung sendiri di server. */
  const finish = useCallback((sp: Spec[], all: string[], t: RunTicket | null) => {
    const sum = (Number(store.get(TOTAL_KEY)) || 0) + assess(sp, all).correct;
    store.set(TOTAL_KEY, String(sum));
    setTotal(sum);
    if (isSealed(t)) void submitRun(t, {});
    ticket.current = null;
  }, []);

  const answer = useCallback(
    (a: string) => {
      if (busy || done || answers.length >= COUNT) return;
      const next = [...answers, a];
      const t = ticket.current;
      if (sealed) {
        if (!sealedPlate || !isSealed(t)) return;
        const my = round.current;
        setFlash(a);
        setBusy(true);
        setErr(null);
        void stepRun(t, a).then((res) => {
          if (round.current !== my) return;
          setBusy(false);
          if (!res.ok) return setErr(stepError(res.reason));
          const fb = res.feedback as SealedFeedback | null;
          if (res.done) {
            const r = fb?.r;
            if (!Array.isArray(r) || r.length !== COUNT || !r.every((x) => Array.isArray(x) && typeof x[1] === "string"))
              return setErr(stepError("bad-reply"));
            const sp = r.map(([kind, digit], i) => ({ kind, digit, seed: i }));
            setAnswers(next);
            setSpecs(sp);
            finish(sp, next, t);
            return;
          }
          const dots = decodeDots(fb?.p);
          if (!dots.length) return setErr(stepError("bad-reply"));
          setAnswers(next);
          setSealedPlate({ key: `${my}-${next.length}`, dots });
        });
        return;
      }
      if (!specs) return;
      setFlash(a);
      setAnswers(next);
      if (next.length === specs.length) finish(specs, next, t);
    },
    [busy, done, answers, sealed, sealedPlate, specs, finish],
  );

  useEffect(() => {
    if (flash === null) return;
    const t = setTimeout(() => setFlash(null), 140);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (done) {
        if (e.key === "Enter" || e.key === "r" || e.key === "R") {
          e.preventDefault();
          start();
        }
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        e.preventDefault();
        answer(e.key);
      } else if (e.key === "0" || e.key === "n" || e.key === "N") {
        e.preventDefault();
        answer(NONE);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer, done, start]);

  const close = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("game");
    url.searchParams.delete("mode");
    window.history.replaceState(null, "", url);
  };

  const count = COUNT;

  return (
    <section
      aria-label="Tes Buta Warna"
      className="relative w-[min(94vw,560px)] rounded-[20px] border border-white/25 bg-[#050505] px-5 pb-5 pt-4 text-white shadow-[0_18px_50px_-20px_rgba(0,0,0,0.6)] sm:px-6"
    >
      <style>{`
        @keyframes ishi-in { from { opacity: 0; transform: scale(.985) } to { opacity: 1; transform: none } }
        .ishi-in { animation: ishi-in .28s cubic-bezier(.2,.7,.2,1) both }
        @media (prefers-reduced-motion: reduce) { .ishi-in { animation: none } }
      `}</style>

      <header className="flex items-start justify-between gap-3">
        <h2 className="text-[1.65rem] font-bold leading-none tracking-[-0.01em]" style={TITLE_FONT}>
          Tes Buta Warna
        </h2>
        <div className="-mr-2 -mt-1 flex items-center">
          <HeadBtn label="Mulai ulang tes" onClick={start}>
            <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
            <path d="M19.8 4.2v3.6h-3.6" />
          </HeadBtn>
          <HeadBtn label="Tutup" onClick={close}>
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
          </HeadBtn>
        </div>
      </header>

      {!done ? (
        <>
          <div className="mt-5 grid items-center gap-6 sm:grid-cols-[minmax(0,1fr)_200px] sm:gap-7">
            <div className="mx-auto w-full max-w-[300px]">
              {plate ? (
                <PlateCanvas key={plate.key} dots={plate.dots} />
              ) : (
                <div className="aspect-square w-full rounded-full bg-white/5" aria-hidden />
              )}
            </div>

            <div
              className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-2.5 sm:max-w-none"
              role="group"
              aria-label="Jawaban"
            >
              {DIGITS.map((d) => (
                <Pill key={d} onClick={() => answer(d)} active={flash === d} disabled={!plate || busy} label={`Angka ${d}`}>
                  {d}
                </Pill>
              ))}
              <Pill wide onClick={() => answer(NONE)} active={flash === NONE} disabled={!plate || busy} label="Tidak ada angka">
                Tidak ada
              </Pill>
            </div>
          </div>

          {err && (
            <p role="alert" className="mt-4 text-center text-[12px] text-[#ff8a80]">
              {err}
            </p>
          )}
          <footer className="mt-6 flex items-center gap-3 text-[11px] text-white/55">
            <span className="tabular-nums">
              Pelat <b className="font-semibold text-white">{Math.min(idx + 1, count)}</b> / {count}
            </span>
            <div
              className="flex flex-1 gap-1"
              role="progressbar"
              aria-label="Kemajuan tes"
              aria-valuemin={0}
              aria-valuemax={count}
              aria-valuenow={idx}
            >
              {Array.from({ length: count }, (_, i) => (
                <span
                  key={i}
                  className={
                    "h-[3px] flex-1 rounded-full transition-colors duration-300 " +
                    (i < idx ? "bg-white" : i === idx ? "bg-white/45" : "bg-white/10")
                  }
                />
              ))}
            </div>
            <span className="hidden sm:inline">
              <Kbd>1</Kbd>–<Kbd>9</Kbd> · <Kbd>0</Kbd> tidak ada
            </span>
          </footer>
        </>
      ) : (
        verdict &&
        specs && (
          <Result
            correct={verdict.correct}
            count={specs.length}
            level={verdict.level}
            type={verdict.type}
            shaky={verdict.shaky}
            total={total}
            specs={specs}
            answers={answers}
            onRestart={start}
          />
        )
      )}
    </section>
  );
}

/** Pelat digambar di canvas sesuai devicePixelRatio supaya tepi titik tajam. */
function PlateCanvas({ dots }: { dots: PlateDot[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const css = cv.clientWidth;
      if (!css) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const px = Math.round(css * dpr);
      if (cv.width !== px) {
        cv.width = px;
        cv.height = px;
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const k = px / PLATE_SIZE;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, px);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      for (const d of dots) {
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [dots]);

  return (
    <canvas
      ref={ref}
      className="ishi-in block aspect-square w-full"
      role="img"
      aria-label="Pelat titik-titik berwarna. Angka berapa yang terlihat?"
    />
  );
}

function Pill({
  children,
  onClick,
  wide,
  active,
  disabled,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  wide?: boolean;
  active?: boolean;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={
        "h-11 rounded-full border text-[13px] font-semibold tabular-nums outline-none transition-[background-color,color,transform] duration-150 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050505] active:scale-[0.97] disabled:opacity-40 " +
        (wide ? "col-span-3 mt-1.5 " : "") +
        (active
          ? "border-white bg-white text-black"
          : "border-white/85 bg-transparent text-white hover:bg-white hover:text-black")
      }
    >
      {children}
    </button>
  );
}

function HeadBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-9 place-items-center rounded-full text-white/75 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-white/70"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-[21px]"
        aria-hidden
      >
        {children}
      </svg>
    </button>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-0.5 inline-grid min-w-[1.35em] place-items-center rounded border border-white/25 px-1 font-sans text-[10px] leading-[1.5] text-white/80">
      {children}
    </kbd>
  );
}

const KIND_LABEL: Record<PlateKind, string> = {
  demo: "Demo",
  tritan: "Kontrol",
  protan: "Protan",
  deutan: "Deutan",
  "hidden-protan": "Tersembunyi",
  "hidden-deutan": "Tersembunyi",
};

function Result({
  correct,
  count,
  level,
  type,
  shaky,
  total,
  specs,
  answers,
  onRestart,
}: {
  correct: number;
  count: number;
  level: "normal" | "ringan" | "kuat";
  type: "protan" | "deutan" | "campur" | null;
  shaky: boolean;
  total: number;
  specs: Spec[];
  answers: string[];
  onRestart: () => void;
}) {
  const headline =
    level === "normal"
      ? "Penglihatan warnamu tampak normal"
      : level === "ringan"
        ? "Ada sedikit tanda kesulitan merah-hijau"
        : "Kemungkinan ada defisiensi warna merah-hijau";

  const typeText =
    type === "protan"
      ? "Pola jawabanmu lebih mirip tipe protan (kepekaan merah berkurang)."
      : type === "deutan"
        ? "Pola jawabanmu lebih mirip tipe deutan (kepekaan hijau berkurang), jenis yang paling umum."
        : type === "campur"
          ? "Pola jawabanmu tidak condong jelas ke protan maupun deutan."
          : "Hampir semua pelat merah-hijau terbaca dengan benar.";

  return (
    <div className="ishi-in mt-5 grid gap-6 sm:grid-cols-[minmax(0,1fr)_200px] sm:gap-7">
      <div>
        <p className="text-[11px] uppercase tracking-[0.2em] text-white/50">Hasil</p>
        <p className="mt-1 text-[2.9rem] font-bold leading-none tabular-nums" style={TITLE_FONT}>
          {correct}
          <span className="text-2xl text-white/45"> / {count}</span>
        </p>
        <p className="mt-3 text-[15px] font-semibold leading-snug" role="status">
          {headline}
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-white/70">{typeText}</p>
        {shaky && (
          <p className="mt-1.5 text-[13px] leading-relaxed text-white/70">
            Pelat kontrol juga ada yang terlewat, jadi hasil ini kurang bisa dipegang. Coba ulangi dengan layar lebih
            terang.
          </p>
        )}
        <p className="mt-4 border-l-2 border-white/20 pl-3 text-[11.5px] leading-relaxed text-white/50">
          Ini bukan diagnosis medis. Warna layar, kecerahan, mode malam, dan cahaya ruangan ikut memengaruhi hasil.
          Untuk kepastian, periksakan ke dokter mata.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <ol className="grid grid-cols-2 gap-x-3 text-[11.5px]" aria-label="Rincian jawaban">
          {specs.map((s, i) => {
            const hidden = s.kind === "hidden-protan" || s.kind === "hidden-deutan";
            const ok = hidden ? answers[i] === NONE : answers[i] === s.digit;
            const show = (v: string | undefined) => (v === NONE ? "–" : v);
            return (
              <li key={i} className="flex items-center justify-between gap-2 border-b border-white/10 py-1">
                <span className="text-white/55">{KIND_LABEL[s.kind]}</span>
                <span className="flex items-center gap-1.5 tabular-nums">
                  {!ok && <span className="text-white/40 line-through">{show(answers[i])}</span>}
                  <span>{hidden ? "–" : s.digit}</span>
                  <Mark ok={ok} />
                </span>
              </li>
            );
          })}
        </ol>
        <p className="text-[11px] text-white/45">
          Total benar di perangkat ini: <b className="tabular-nums text-white/80">{total}</b>
        </p>
        <button
          type="button"
          onClick={onRestart}
          className="h-11 rounded-full border border-white bg-white text-[13px] font-semibold text-black outline-none transition-colors hover:bg-transparent hover:text-white focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050505]"
        >
          Ulangi tes
        </button>
      </div>
    </div>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <svg viewBox="0 0 12 12" className="size-3" aria-label={ok ? "benar" : "salah"} role="img">
      {ok ? (
        <path
          d="M2.5 6.4l2.3 2.2 4.7-5"
          fill="none"
          stroke="#7ee0a1"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path d="M3.2 3.2l5.6 5.6M8.8 3.2l-5.6 5.6" fill="none" stroke="#ff8a80" strokeWidth="1.6" strokeLinecap="round" />
      )}
    </svg>
  );
}

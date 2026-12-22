"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { fire } from "@/lib/confetti";
import { LEVELS, MAX_POINTS, MOTHSHOT, ROUND, STEPS, fmt, isAsks, isShotF, parseGuess, shareText, type Ask, type Shot, type ShotF } from "@/lib/mothshot";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";
import { playStep, viewOf } from "@/lib/wordplay";

// Skor total tetap memakai kunci lama supaya poin pemain lama tidak hilang.
const TOTAL_KEY = "mothshot-points";
const BEST_KEY = "mothshot-best";
const ROUNDS_KEY = "mothshot-rounds";
/** Galat langkah yang membuat ronde tidak bisa dilanjutkan. */
const DEAD = new Set(["expired", "bad-token", "stale", "over"]);

// Palet adegan malam: bingkai game selalu malam, di tema terang maupun gelap.
const C = {
  ink: "#0b0a1f",
  card: "#211a5e",
  cardHi: "#3a2f9a",
  cardLo: "#120e3a",
  field: "#0e0b2c",
  text: "#f3f0ff",
  dim: "#b4aee6",
  mute: "#7d75c4",
  yellow: "#ffd166",
  yellowLo: "#c8901f",
  bad: "#ff9b8a",
};

const MONO: CSSProperties = {
  fontFamily: '"Cascadia Mono", "JetBrains Mono", Consolas, "SFMono-Regular", Menlo, "DejaVu Sans Mono", ui-monospace, monospace',
};
// Garis tepi gelap 1px di semua sisi + bayangan jatuh: label tetap terbaca di atas atap dan pohon.
const SHADOW = "-1px -1px 0 #0b0a1f, 1px -1px 0 #0b0a1f, -1px 1px 0 #0b0a1f, 2px 2px 0 #0b0a1f";

type Phase = "ask" | "fly" | "result" | "summary";
type Played = ShotF & { guess: number };

const num = (k: string) => Math.max(0, Math.floor(Number(store.get(k)) || 0));

/** Batas tiap tingkat dalam kata-kata: "≤3%", "≤2×". */
const STEP_LABEL = STEPS.map((r) => (r >= 2 ? `≤${r}×` : `≤${Math.round((r - 1) * 100)}%`));

export default function Mothshot() {
  const [qs, setQs] = useState<Ask[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [shots, setShots] = useState<Played[]>([]);
  const [phase, setPhase] = useState<Phase>("ask");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [flight, setFlight] = useState({ alt: 0, ms: 0 });
  const [stats, setStats] = useState({ best: 0, total: 0, rounds: 0 });
  const [newBest, setNewBest] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [help, setHelp] = useState(false);
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const inputRef = useRef<HTMLInputElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const touched = useRef(false);
  // Tiket ronde. Tersegel: soal & jawaban hanya di server (lib/runs/games/mothshot.ts), tiap tebakan
  // dinilai lewat playStep. Lokal (offline): soal latihan, dinilai di klien, tidak masuk papan.
  const ticket = useRef<RunTicket | null>(null);
  const busyRef = useRef(false);
  const gen = useRef(0);

  const newRound = useCallback(async () => {
    const my = ++gen.current;
    window.clearTimeout(timer.current);
    ticket.current = null;
    busyRef.current = false;
    setBusy(false);
    setDead(false);
    setQs(null);
    setShots([]);
    setPhase("ask");
    setText("");
    setErr("");
    setCopied("");
    setNewBest(false);
    setFlight({ alt: 0, ms: 900 });
    setStats({ best: num(BEST_KEY), total: num(TOTAL_KEY), rounds: num(ROUNDS_KEY) });
    let t = await getTicket("mothshot");
    let view = await viewOf(t, MOTHSHOT.sealed!);
    if (!isAsks(view)) {
      // Balasan server tidak dikenali (mis. versi lama): main latihan saja.
      t = localTicket("mothshot");
      view = await viewOf(t, MOTHSHOT.sealed!);
    }
    if (my !== gen.current || !isAsks(view)) return;
    ticket.current = t;
    setQs(view);
  }, []);

  useEffect(() => {
    // Soal diambil setelah mount supaya render server tidak beda dengan klien.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void newRound();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const on = () => setReduce(mq.matches);
    mq.addEventListener("change", on);
    return () => {
      gen.current++;
      mq.removeEventListener("change", on);
      window.clearTimeout(timer.current);
    };
  }, [newRound]);

  // Fokus mengikuti fase supaya Enter selalu melakukan langkah berikutnya.
  useEffect(() => {
    if (!touched.current || help) return;
    const el = phase === "ask" ? inputRef.current : phase === "fly" ? null : actionRef.current;
    el?.focus({ preventScroll: true });
  }, [phase, help, qs]);

  const qi = phase === "ask" ? shots.length : Math.max(0, shots.length - 1);
  const fact = qs ? qs[Math.min(qi, qs.length - 1)] : null;
  const last = shots.at(-1);
  const roundScore = shots.reduce((s, x) => s + x.points, 0);

  const submit = async () => {
    const t = ticket.current;
    if (!t || !fact || phase !== "ask" || dead || busyRef.current) return;
    touched.current = true;
    const n = parseGuess(text);
    if (n === null) {
      setErr("Belum terbaca. Coba 1.250, 661,5, 2,5rb atau 3jt");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    const r = await playStep(t, MOTHSHOT.sealed!, "", shots.map((s) => s.guess), n);
    if (t !== ticket.current) return;
    busyRef.current = false;
    setBusy(false);
    if (!r.ok || !isShotF(r.feedback)) {
      const reason = r.ok ? "bad-reply" : r.reason;
      setDead(DEAD.has(reason));
      setErr(stepError(reason));
      return;
    }
    const shot: Played = { ...r.feedback, guess: n };
    const next = [...shots, shot];
    setShots(next);
    setErr("");
    setPhase("fly");
    setFlight({ alt: shot.alt, ms: reduce ? 0 : 1300 + shot.alt * 110 });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPhase("result"), reduce ? 120 : 1450 + shot.alt * 110);
    if (shot.level === LEVELS.length - 1) void fire(false, () => {});

    if (next.length === ROUND) {
      // Ronde selesai: simpan dan laporkan langsung, jangan tunggu tombol ringkasan.
      const score = next.reduce((s, x) => s + x.points, 0);
      const prevBest = num(BEST_KEY);
      const total = num(TOTAL_KEY) + score;
      const best = Math.max(prevBest, score);
      const rounds = num(ROUNDS_KEY) + 1;
      store.set(TOTAL_KEY, String(total));
      store.set(BEST_KEY, String(best));
      store.set(ROUNDS_KEY, String(rounds));
      setNewBest(score > prevBest);
      setStats({ best, total, rounds });
      // Server menilai dari tebakan di dalam token (data diabaikan).
      void submitRun(t, {});
    }
  };

  const proceed = () => {
    touched.current = true;
    if (shots.length >= ROUND) {
      setPhase("summary");
      return;
    }
    setText("");
    setPhase("ask");
    setFlight({ alt: 0, ms: reduce ? 0 : 900 });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText(shots, roundScore));
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  };

  // Kartu hasil menjauh dari ngengat: di atas bila ngengat rendah, di bawah bila tinggi.
  const mothLow = (() => {
    const y = altY(flight.alt);
    return (y + camFor(y)) / VIEW_H > 0.5;
  })();
  const reached = phase === "result" || phase === "summary" ? (last?.level ?? -1) : -1;

  return (
    <div
      className="relative h-[580px] w-[min(94vw,720px)] touch-manipulation overflow-hidden rounded-[6px] text-[13px] select-none sm:h-[540px]"
      style={{ ...MONO, background: C.ink, color: C.text, boxShadow: `0 0 0 3px ${C.ink}, 0 0 0 4px var(--line)` }}
    >
      <style>{CSS}</style>
      <Scene alt={flight.alt} ms={flight.ms} reduce={reduce} flying={phase === "fly"} />

      {/* Judul + skor */}
      <div className="pointer-events-none absolute top-2.5 left-3 z-10 leading-none" style={{ textShadow: SHADOW }}>
        <h2 className="text-[22px] font-black tracking-[0.04em] sm:text-[26px]">
          MOTH<span style={{ color: C.yellow }}>SHOT</span>
        </h2>
        <p className="mt-1 text-[11px] font-semibold" style={{ color: C.dim }}>
          Ronde {stats.rounds + (phase === "summary" ? 0 : 1)} · Terbaik {fmt(stats.best)}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setHelp((h) => !h)}
        aria-label="Cara main"
        aria-expanded={help}
        className="ms-btn absolute top-2.5 right-2.5 z-20 grid size-8 place-content-center text-[15px] font-black"
        style={{ background: C.cardHi, color: C.yellow, boxShadow: `0 0 0 2px ${C.ink}, inset 0 -3px 0 ${C.card}` }}
      >
        ?
      </button>

      <Ladder alt={flight.alt} ms={flight.ms} reached={reached} score={roundScore} />

      {/* Area kartu: sisakan kolom kanan untuk tangga ketinggian. */}
      <div
        className={
          "absolute inset-y-0 left-0 right-[66px] z-10 flex flex-col items-center px-3 sm:right-[110px] sm:pl-[110px] sm:pr-0 " +
          (phase === "result" ? (mothLow ? "justify-start pt-14 pb-3" : "justify-end pt-14 pb-3") : "justify-center pt-14 pb-14")
        }
      >
        {help ? (
          <Help onClose={() => setHelp(false)} />
        ) : !fact || !qs ? (
          <Card>
            <p className="py-10 text-center" style={{ color: C.dim }}>
              Memuat soal…
            </p>
          </Card>
        ) : phase === "ask" || phase === "fly" ? (
          <Card hidden={phase === "fly"}>
            <CardHead qi={qi} shots={shots} />
            <div className="mt-2 flex justify-center">
              <span className="px-2 py-[3px] text-[11px] font-bold tracking-[0.12em]" style={{ background: C.cardHi, color: C.yellow }}>
                {fact.cat}
              </span>
            </div>
            <p
              className="mt-2.5 text-center text-[16px] leading-[1.3] font-black text-balance sm:text-[20px]"
              style={{ textShadow: SHADOW }}
            >
              {fact.q}
            </p>
            <form
              className="mt-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (dead) void newRound();
                else void submit();
              }}
            >
              <label
                className="ms-field flex h-12 items-stretch"
                style={{ background: C.field, boxShadow: `0 0 0 2px ${err ? C.bad : C.yellow}` }}
              >
                <span className="sr-only">Tebakanmu dalam {fact.unit}</span>
                <input
                  ref={inputRef}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setErr("");
                  }}
                  disabled={phase !== "ask" || dead}
                  readOnly={busy}
                  inputMode="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  maxLength={24}
                  placeholder="Tebakan"
                  aria-invalid={!!err}
                  aria-describedby="ms-hint"
                  className="min-w-0 flex-1 bg-transparent px-3 text-[18px] font-bold outline-none placeholder:font-semibold placeholder:text-[#6f68b0]"
                  style={{ color: C.text }}
                />
                <span
                  className="grid max-w-[46%] shrink-0 place-content-center truncate px-3 text-[13px] font-bold"
                  style={{ background: C.cardHi, color: C.yellow }}
                  title={fact.unit}
                >
                  {fact.unit}
                </span>
              </label>
              <p id="ms-hint" className="mt-2 min-h-4 text-center text-[11px] leading-tight" style={{ color: err ? C.bad : C.dim }} aria-live="polite">
                {err || "Tebakan terbaikmu — 2,5rb, 3jt, dan 1,2e6 juga bisa"}
              </p>
              <button
                type="submit"
                className="ms-btn ms-go mt-3 h-12 w-full text-[18px] font-black tracking-[0.22em]"
                disabled={phase !== "ask" || busy}
              >
                {dead ? "RONDE BARU" : busy ? "MENILAI…" : "TERBANG!"}
              </button>
            </form>
          </Card>
        ) : phase === "result" && last ? (
          <Card>
            <CardHead qi={qi} shots={shots} />
            <div className="mt-2 flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold tracking-[0.12em]" style={{ color: C.dim }}>
                  NGENGAT SAMPAI
                </p>
                <p className="text-[24px] leading-none font-black uppercase sm:text-[28px]" style={{ color: C.yellow, textShadow: SHADOW }}>
                  {LEVELS[last.level]}
                </p>
              </div>
              <p className="text-right text-[18px] font-black tabular-nums" style={{ textShadow: SHADOW }}>
                +{last.points}
                <span className="ml-1 text-[11px] font-bold" style={{ color: C.dim }}>
                  poin
                </span>
              </p>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-px text-[12px]" style={{ background: C.cardHi }}>
              <Stat k="Tebakanmu" v={fmt(last.guess)} unit={fact.unit} />
              <Stat k="Jawaban" v={fmt(last.a)} unit={fact.unit} hi />
              <Stat k="Akurasi" v={`${Math.floor(last.acc)}%`} />
              <Stat k="Tebakanmu" v={last.dir === "exact" ? "Tepat!" : last.dir === "up" ? "Kekecilan" : "Kebesaran"} />
            </dl>
            <p className="mt-2.5 text-[12px] leading-snug" style={{ color: C.dim }}>
              {last.note}
            </p>
            <button ref={actionRef} type="button" onClick={proceed} className="ms-btn ms-go mt-3 h-11 w-full text-[15px] font-black tracking-[0.16em]">
              {shots.length >= ROUND ? "LIHAT HASIL" : "SOAL BERIKUTNYA"}
            </button>
          </Card>
        ) : (
          <Card>
            <div className="flex items-baseline justify-between">
              <p className="text-[12px] font-bold tracking-[0.12em]" style={{ color: C.dim }}>
                RONDE SELESAI
              </p>
              {newBest && (
                <p className="text-[11px] font-black tracking-[0.1em]" style={{ color: C.yellow }}>
                  REKOR BARU
                </p>
              )}
            </div>
            <p className="mt-1 text-[38px] leading-none font-black tabular-nums" style={{ color: C.yellow, textShadow: SHADOW }}>
              {roundScore}
              <span className="ml-1.5 text-[14px]" style={{ color: C.dim }}>
                / {ROUND * MAX_POINTS} poin
              </span>
            </p>
            <ol className="mt-3 flex flex-col gap-px" style={{ background: C.cardHi }}>
              {shots.map((s, i) => (
                <li key={i} className="grid grid-cols-[1.25rem_1fr_auto] items-center gap-2 px-2 py-1.5 text-[12px]" style={{ background: C.card }}>
                  <span style={{ color: C.mute }}>{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{LEVELS[s.level]}</span>
                    <span className="block truncate text-[10px]" style={{ color: C.dim }}>
                      {qs[i].cat} · {Math.floor(s.acc)}%
                    </span>
                  </span>
                  <span className="font-black tabular-nums" style={{ color: C.yellow }}>
                    +{s.points}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-[11px]" style={{ color: C.dim }}>
              Terbaik {fmt(stats.best)} · Total {fmt(stats.total)} poin
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={copy}
                className="ms-btn h-11 text-[13px] font-black tracking-[0.12em]"
                style={{ background: C.cardHi, color: C.yellow, boxShadow: `0 0 0 2px ${C.ink}, inset 0 -4px 0 ${C.cardLo}` }}
              >
                {copied === "ok" ? "TERSALIN" : copied === "fail" ? "GAGAL" : "SALIN"}
              </button>
              <button ref={actionRef} type="button" onClick={() => void newRound()} className="ms-btn ms-go h-11 text-[13px] font-black tracking-[0.12em]">
                MAIN LAGI
              </button>
            </div>
          </Card>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {phase === "result" && last && fact
          ? `Ngengat sampai ${LEVELS[last.level]}. Jawaban ${fmt(last.a)} ${fact.unit}, akurasi ${Math.floor(last.acc)} persen, ${last.points} poin.`
          : phase === "summary"
            ? `Ronde selesai, ${roundScore} poin.`
            : ""}
      </p>
    </div>
  );
}

function Card({ children, hidden = false }: { children: React.ReactNode; hidden?: boolean }) {
  return (
    <div
      className={"ms-card w-full max-w-[440px] p-3.5 sm:p-4 " + (hidden ? "ms-card-out" : "")}
      style={{ background: C.card, boxShadow: `0 0 0 3px ${C.ink}, inset 0 0 0 2px ${C.cardHi}, 6px 6px 0 3px rgba(5,4,20,.55)` }}
    >
      {children}
    </div>
  );
}

function CardHead({ qi, shots }: { qi: number; shots: Shot[] }) {
  return (
    <div className="flex items-center justify-between">
      <p className="text-[12px] font-bold tracking-[0.1em]" style={{ color: C.dim }}>
        SOAL {qi + 1}/{ROUND}
      </p>
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: ROUND }, (_, i) => (
          <span
            key={i}
            className="size-2.5"
            style={{ background: i === qi ? C.text : i < shots.length ? C.yellow : C.cardHi, opacity: i < shots.length && i !== qi ? 0.75 : 1 }}
          />
        ))}
      </div>
    </div>
  );
}

function Stat({ k, v, unit, hi = false }: { k: string; v: string; unit?: string; hi?: boolean }) {
  return (
    <div className="min-w-0 px-2.5 py-1.5" style={{ background: C.cardLo }}>
      <dt className="text-[10px] font-bold tracking-[0.08em] uppercase" style={{ color: C.mute }}>
        {k}
      </dt>
      <dd className="truncate font-black tabular-nums" style={{ color: hi ? C.yellow : C.text }} title={unit ? `${v} ${unit}` : v}>
        {v}
        {unit && <span className="ml-1 text-[10px] font-bold" style={{ color: C.dim }}>{unit}</span>}
      </dd>
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  return (
    <Card>
      <p className="text-[12px] font-bold tracking-[0.12em]" style={{ color: C.yellow }}>
        CARA MAIN
      </p>
      <p className="mt-2 text-[12px] leading-relaxed">
        Lima soal, satu tebakan per soal. Makin dekat tebakanmu, makin tinggi ngengat terbang. Sampai Bulan = {MAX_POINTS} poin.
      </p>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]" style={{ color: C.dim }}>
        {LEVELS.slice(1)
          .map((l, i) => [l, STEP_LABEL[i]] as const)
          .reverse()
          .map(([l, s]) => (
            <li key={l} className="flex justify-between gap-2">
              <span>{l}</span>
              <span style={{ color: C.text }}>meleset {s}</span>
            </li>
          ))}
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed" style={{ color: C.dim }}>
        Tulis 17.504 atau 661,5. Singkatan juga bisa: 2,5rb, 3jt, 1,2M (miliar), 1,2e6.
      </p>
      <button type="button" onClick={onClose} className="ms-btn ms-go mt-3 h-10 w-full text-[13px] font-black tracking-[0.16em]" autoFocus>
        MENGERTI
      </button>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Tangga ketinggian                                                   */
/* ------------------------------------------------------------------ */

function Ladder({ alt, ms, reached, score }: { alt: number; ms: number; reached: number; score: number }) {
  const pct = (alt / (LEVELS.length - 1)) * 100;
  const ease = `${ms}ms cubic-bezier(.3,.75,.25,1)`;
  return (
    <div className="pointer-events-none absolute top-[58px] right-2 bottom-[34px] z-10 w-[58px] sm:right-3 sm:w-[100px]" aria-hidden>
      {/* rel */}
      <div className="absolute top-0 right-0 bottom-0 w-[8px]" style={{ background: C.cardLo, boxShadow: `0 0 0 2px ${C.ink}` }}>
        <div
          className="absolute bottom-0 left-0 w-full"
          style={{ height: `${pct}%`, background: C.yellow, boxShadow: `inset -2px 0 0 ${C.yellowLo}`, transition: `height ${ease}` }}
        />
      </div>
      {LEVELS.map((l, k) => {
        const on = k === reached;
        return (
          <div key={l} className="absolute right-0 flex translate-y-1/2 items-center gap-1" style={{ bottom: `${(k / (LEVELS.length - 1)) * 100}%` }}>
            <span
              className="text-[10px] font-bold sm:text-[12px]"
              style={{ color: on ? C.yellow : k <= reached ? C.text : C.dim, textShadow: SHADOW, transition: "color .3s" }}
            >
              {l}
            </span>
            <svg viewBox="0 0 10 10" className="hidden size-3.5 sm:block" shapeRendering="crispEdges">
              {ICONS[k].map(([x, y, w, h, f], i) => (
                <rect key={i} x={x} y={y} width={w} height={h} fill={f} />
              ))}
            </svg>
            <span className="h-[2px] w-[12px]" style={{ background: on ? C.yellow : C.mute }} />
          </div>
        );
      })}
      {/* ngengat kecil di rel */}
      <div className="absolute right-[-7px] translate-y-1/2" style={{ bottom: `${pct}%`, transition: `bottom ${ease}` }}>
        <svg viewBox="-9 -9 18 18" className="size-[22px]" shapeRendering="crispEdges">
          <MothSprite />
        </svg>
      </div>
      <p className="absolute right-0 -bottom-[26px] text-[12px] font-black tabular-nums" style={{ color: C.yellow, textShadow: SHADOW }}>
        {score}
      </p>
    </div>
  );
}

type Px = [number, number, number, number, string, number?];

const ICONS: Px[][] = [
  // Taman
  [[1, 6, 1, 3, "#5fbf6a"], [3, 5, 1, 4, "#5fbf6a"], [6, 6, 1, 3, "#5fbf6a"], [8, 5, 1, 4, "#5fbf6a"], [4, 3, 2, 2, "#ff8fb1"], [0, 9, 10, 1, "#3d8a4a"]],
  // Atap
  [[4, 1, 2, 1, "#d8664f"], [3, 2, 4, 1, "#d8664f"], [2, 3, 6, 1, "#d8664f"], [1, 4, 8, 1, "#a84634"], [2, 5, 6, 5, "#c9b48a"], [4, 7, 2, 3, "#6a2f2a"]],
  // Pohon
  [[4, 0, 2, 2, "#2f8a5a"], [3, 2, 4, 2, "#2f8a5a"], [2, 4, 6, 2, "#256e48"], [1, 6, 8, 2, "#256e48"], [4, 8, 2, 2, "#6b4a33"]],
  // Puncak
  [[4, 1, 2, 2, "#e8eefc"], [3, 3, 4, 2, "#8f9cc6"], [2, 5, 6, 2, "#5d6aa0"], [1, 7, 8, 2, "#5d6aa0"], [0, 9, 10, 1, "#46528a"]],
  // Awan
  [[3, 3, 3, 2, "#e8eefc"], [1, 5, 8, 2, "#e8eefc"], [2, 7, 7, 1, "#a9b5da"]],
  // Aurora
  [[0, 2, 2, 3, "#5cf2b4"], [2, 3, 2, 4, "#5cf2b4"], [4, 2, 2, 3, "#36c98f"], [6, 3, 2, 4, "#8a6cff"], [8, 2, 2, 3, "#8a6cff"]],
  // Angkasa
  [[4, 1, 2, 8, "#ffe9a8"], [1, 4, 8, 2, "#ffe9a8"], [4, 4, 2, 2, "#ffffff"]],
  // Orbit
  [[3, 4, 4, 2, "#d7dbe6"], [0, 3, 3, 4, "#4d6ee0"], [7, 3, 3, 4, "#4d6ee0"], [4, 1, 1, 3, "#d7dbe6"], [4, 6, 2, 1, "#9aa0b4"]],
  // Bulan
  [[3, 1, 4, 1, "#f3e6b0"], [2, 2, 6, 6, "#f3e6b0"], [1, 3, 8, 4, "#f3e6b0"], [3, 8, 4, 1, "#f3e6b0"], [3, 3, 2, 2, "#d6c48a"], [6, 5, 1, 1, "#d6c48a"]],
];

function MothSprite() {
  return (
    <g>
      <g className="ms-wing">
        <rect x={-8} y={-4} width={7} height={2} fill="#efe4c6" />
        <rect x={-9} y={-2} width={8} height={2} fill="#efe4c6" />
        <rect x={-7} y={0} width={6} height={2} fill="#d9caa2" />
        <rect x={-6} y={2} width={4} height={2} fill="#c3b28a" />
        <rect x={-6} y={-2} width={2} height={2} fill="#8f7c5a" />
        <rect x={1} y={-4} width={7} height={2} fill="#efe4c6" />
        <rect x={1} y={-2} width={8} height={2} fill="#efe4c6" />
        <rect x={1} y={0} width={6} height={2} fill="#d9caa2" />
        <rect x={2} y={2} width={4} height={2} fill="#c3b28a" />
        <rect x={4} y={-2} width={2} height={2} fill="#8f7c5a" />
      </g>
      <rect x={-1} y={-4} width={2} height={8} fill="#5a4a37" />
      <rect x={-1} y={-6} width={2} height={2} fill="#3e3326" />
      <rect x={-3} y={-8} width={1} height={2} fill="#3e3326" />
      <rect x={2} y={-8} width={1} height={2} fill="#3e3326" />
      <rect x={-2} y={-7} width={1} height={1} fill="#3e3326" />
      <rect x={1} y={-7} width={1} height={1} fill="#3e3326" />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Adegan piksel: kota bersalju di bawah, langit sampai Bulan di atas.  */
/* Satuan 1 = satu piksel seni. Layar 240×180; dunia y -560..180.       */
/* ------------------------------------------------------------------ */

const VIEW_W = 240;
const VIEW_H = 180;
const SKY_TOP = -560;
/** Posisi y dunia untuk tiap tingkat (Taman .. Bulan). */
const LEVEL_Y = [146, 104, 58, 12, -92, -192, -292, -392, -488];
const MOTH_X = 120;

function altY(alt: number): number {
  const k = Math.max(0, Math.min(LEVEL_Y.length - 1, alt));
  const i = Math.min(LEVEL_Y.length - 2, Math.floor(k));
  return LEVEL_Y[i] + (LEVEL_Y[i + 1] - LEVEL_Y[i]) * (k - i);
}

/** Geser kamera: ngengat sekitar 40% dari atas layar, tidak turun di bawah tanah. */
const camFor = (y: number) => -Math.min(0, Math.max(SKY_TOP, y - 72));

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SNOW = "#dbe3f4";
const SNOW_SH = "#9fabcf";
const LIGHTS = ["#ff6b6b", "#ffd166", "#5cf2b4", "#6fa8ff"];

function pixelDisc(px: Px[], cx: number, cy: number, r: number, fill: string) {
  for (let dy = -r; dy < r; dy++) {
    const h = Math.round(Math.sqrt(r * r - (dy + 0.5) * (dy + 0.5)));
    px.push([cx - h, cy + dy, h * 2, 1, fill]);
  }
}

function pine(px: Px[], rnd: () => number, cx: number, top: number, bottom: number, maxHalf: number, lit = false) {
  const body = bottom - top - 6;
  px.push([cx - 2, top + body, 4, 6, "#33241c"]);
  const tiers = 4;
  const step = body / (tiers + 0.3);
  for (let t = 0; t < tiers; t++) {
    const y0 = Math.round(top + t * step);
    const rows = Math.max(3, Math.round((step * 1.5) / 2));
    const wMax = Math.round(maxHalf * (0.4 + (0.6 * (t + 1)) / tiers));
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * 2;
      if (y > top + body - 2) break;
      const half = Math.max(1, Math.round((wMax * (r + 1)) / rows));
      px.push([cx - half, y, half * 2, 2, "#1d4a3a"]);
      px.push([cx + Math.ceil(half * 0.25), y, half - Math.ceil(half * 0.25), 2, "#15372b"]);
      if (r === 0) px.push([cx - half, y, half * 2, 2, SNOW]);
      else if (r % 2 === 0) px.push([cx - half, y, Math.min(half, 2 + Math.floor(rnd() * 3)), 1, SNOW]);
      if (r === rows - 1) px.push([cx - half, y + 1, Math.max(2, half - 2), 1, SNOW_SH]);
      if (lit && r % 2 === 1 && half > 2) px.push([cx - half + 1 + Math.floor(rnd() * (half * 2 - 2)), y, 1, 1, LIGHTS[Math.floor(rnd() * 4)]]);
    }
  }
  if (lit) {
    px.push([cx - 1, top - 3, 2, 3, "#ffd166"]);
    px.push([cx - 2, top - 2, 4, 1, "#ffd166"]);
  }
}

function house(
  px: Px[],
  rnd: () => number,
  x0: number,
  w: number,
  wallTop: number,
  apex: number,
  c: { wall: string; plank: string; roof: string; roofLo: string; door: string },
) {
  const cx = x0 + w / 2;
  const over = 4;
  // atap bertingkat 2 piksel
  for (let y = apex; y < wallTop; y += 2) {
    const t = (y - apex + 2) / (wallTop - apex);
    const half = Math.round(t * (w / 2 + over));
    px.push([cx - half, y, half * 2, 2, ((y - apex) / 2) % 3 === 2 ? c.roofLo : c.roof]);
    if (y - apex < 6) px.push([cx - half, y, half * 2, 2, SNOW]);
    else if (((y - apex) / 2) % 2 === 1) {
      px.push([cx - half, y, 2, 1, SNOW]);
      px.push([cx + half - 2, y, 2, 1, SNOW_SH]);
    }
  }
  // dinding papan
  px.push([x0, wallTop, w, 150 - wallTop, c.wall]);
  for (let y = wallTop + 3; y < 150; y += 3) px.push([x0, y, w, 1, c.plank]);
  // lis atap bersalju + lampu hias
  px.push([cx - w / 2 - over, wallTop - 2, w + over * 2, 2, SNOW]);
  px.push([x0, wallTop, w, 1, "#16131f"]);
  for (let x = x0 + 2, i = 0; x < x0 + w - 1; x += 4, i++) px.push([x, wallTop + 1, 1, 1, LIGHTS[i % 4]]);
  // jendela hangat
  const rowsY = 150 - wallTop >= 32 ? [wallTop + 6, 150 - 17] : [150 - 17];
  const doorX = Math.round(cx - 3);
  for (const wy of rowsY) {
    for (const wx of [x0 + 5, x0 + w - 14]) {
      if (wy === 150 - 17 && Math.abs(wx + 4 - cx) < 8) continue;
      const lit = rnd() > 0.15;
      px.push([wx, wy, 9, 9, "#21160f"]);
      px.push([wx + 1, wy + 1, 7, 7, lit ? "#f2bf57" : "#26304f"]);
      px.push([wx + 4, wy + 1, 1, 7, lit ? "#b77d2c" : "#171d33"]);
      px.push([wx + 1, wy + 4, 7, 1, lit ? "#b77d2c" : "#171d33"]);
      if (lit) px.push([wx + 1, wy + 1, 2, 1, "#ffe5a6"]);
      px.push([wx - 1, wy + 9, 11, 1, SNOW]);
    }
  }
  // pintu
  px.push([doorX - 1, 135, 8, 15, "#1a1410"]);
  px.push([doorX, 136, 6, 14, c.door]);
  px.push([doorX + 4, 143, 1, 1, "#ffd166"]);
  px.push([doorX + 1, 137, 4, 3, "#f2bf57", 0.8]);
}

function mountain(px: Px[], rnd: () => number, cx: number, peak: number, base: number, slope: number) {
  for (let y = peak; y < base; y += 2) {
    const half = Math.max(1, Math.round((y - peak + 2) * slope));
    px.push([cx - half, y, half * 2, 2, "#121838"]);
    px.push([cx, y, half, 2, "#0e1330"]);
    // salju puncak: penuh di atas, lalu menipis bergerigi
    const d = y - peak;
    if (d < 20) {
      const l = d < 10 ? half : Math.max(0, half - 2 - Math.floor(rnd() * (d - 6)));
      const r = d < 10 ? half : Math.max(0, Math.round(half * 0.6) - Math.floor(rnd() * (d - 6)));
      if (l > 0) px.push([cx - l, y, l, 2, "#a3b0d8"]);
      if (r > 0) px.push([cx, y, r, 2, "#6f7cab"]);
    }
  }
}

function cloud(px: Px[], x: number, y: number, w: number) {
  px.push([x + 6, y - 4, w - 16, 4, "#3a4580"]);
  px.push([x + 12, y - 7, Math.max(6, w - 30), 3, "#4a5794"]);
  px.push([x, y, w, 6, "#2c3668"]);
  px.push([x + 2, y + 6, w - 6, 2, "#202a57"]);
  px.push([x + 6, y - 4, w - 20, 1, "#5d6aa8"]);
}

const SKY: Px[] = (() => {
  const px: Px[] = [];
  const rnd = mulberry(7);
  // langit: pita warna bertingkat, makin gelap ke atas
  const bands: [number, string][] = [
    [SKY_TOP, "#04051a"],
    [-420, "#070a22"],
    [-320, "#0a0f2c"],
    [-220, "#0d1434"],
    [-120, "#111a3e"],
    [-20, "#152046"],
    [70, "#1b2752"],
  ];
  bands.forEach(([y, f], i) => px.push([0, y, VIEW_W, (bands[i + 1]?.[0] ?? VIEW_H) - y, f]));
  // dither di tiap batas pita
  for (let i = 1; i < bands.length; i++) {
    const [y, f] = bands[i];
    for (let x = 0; x < VIEW_W; x += 4) {
      px.push([x, y - 2, 2, 2, f]);
      px.push([x + 2, y - 4, 2, 2, f]);
    }
  }
  // bintang, lebih rapat di atas
  for (let i = 0; i < 170; i++) {
    const y = Math.round(SKY_TOP + 640 * rnd() ** 1.6);
    const x = Math.floor(rnd() * VIEW_W);
    const big = rnd() > 0.9;
    px.push([x, y, big ? 2 : 1, big ? 2 : 1, rnd() > 0.7 ? "#ffe9b0" : rnd() > 0.5 ? "#cdd6ff" : "#ffffff", 0.45 + rnd() * 0.55]);
  }
  return px;
})();

const WORLD: Px[] = (() => {
  const px: Px[] = [];
  const rnd = mulberry(11);
  // Angkasa: planet bercincin + bintang jatuh
  pixelDisc(px, 192, -300, 7, "#c97b5a");
  pixelDisc(px, 191, -301, 5, "#e09572");
  px.push([180, -299, 24, 1, "#e8c88f"]);
  px.push([182, -298, 20, 1, "#b48d5c"]);
  for (let i = 0; i < 9; i++) px.push([46 + i * 3, -318 + i * 2, 3, 1, "#ffffff", 1 - i * 0.1]);
  // Orbit: lintasan bertitik + satelit
  for (let x = 0; x < VIEW_W; x += 6) px.push([x, Math.round(-400 + (x - 120) ** 2 / 700), 2, 1, "#4b5590"]);
  px.push([64, -396, 8, 5, "#d7dbe6"]);
  px.push([65, -395, 6, 1, "#ffffff"]);
  px.push([50, -397, 12, 7, "#3456c8"]);
  px.push([74, -397, 12, 7, "#3456c8"]);
  for (const x of [53, 56, 59, 77, 80, 83]) px.push([x, -397, 1, 7, "#1d3384"]);
  px.push([62, -394, 2, 1, "#9aa0b4"]);
  px.push([72, -394, 2, 1, "#9aa0b4"]);
  px.push([67, -401, 1, 5, "#9aa0b4"]);
  px.push([66, -402, 3, 1, "#ff6b6b"]);
  // Awan
  cloud(px, 8, -86, 64);
  cloud(px, 150, -104, 80);
  cloud(px, 96, -66, 46);
  cloud(px, 190, -54, 40);
  // awan tipis di langit kota
  px.push([150, 48, 54, 2, "#25305e"]);
  px.push([160, 46, 30, 2, "#2c3768"]);
  px.push([20, 18, 40, 2, "#222c58"]);
  // pegunungan jauh
  mountain(px, rnd, 40, 8, 132, 1.25);
  mountain(px, rnd, 205, 18, 132, 1.1);
  mountain(px, rnd, 128, 46, 132, 1.4);
  // deretan pohon jauh
  for (let x = -4; x < VIEW_W + 6; x += 7) {
    const t = 108 + Math.floor(rnd() * 12);
    for (let y = t, h = 1; y < 148; y += 2, h = Math.min(h + 1, 5)) px.push([x - h, y, h * 2, 2, "#0f1834"]);
  }
  // pohon pinus besar
  pine(px, rnd, 26, 44, 148, 20);
  pine(px, rnd, 182, 38, 148, 22);
  pine(px, rnd, 234, 56, 148, 16);
  pine(px, rnd, 113, 84, 148, 14, true);
  // lampu jalan
  for (let i = 0; i < 9; i++) px.push([128 - 3 - i * 2, 113 + i * 4, 6 + i * 4, 4, "#ffd98a", 0.07]);
  px.push([127, 110, 2, 40, "#2b2a35"]);
  px.push([124, 108, 8, 2, "#3a3946"]);
  px.push([125, 110, 6, 2, "#ffe7a3"]);
  px.push([126, 106, 4, 2, SNOW]);
  // rumah
  house(px, rnd, 0, 48, 112, 88, { wall: "#7a3b36", plank: "#64302c", roof: "#3a3f55", roofLo: "#2c3044", door: "#2a3b55" });
  house(px, rnd, 58, 42, 118, 100, { wall: "#8e93a6", plank: "#767b8e", roof: "#3b3346", roofLo: "#2c2636", door: "#7a2630" });
  house(px, rnd, 142, 46, 112, 90, { wall: "#4b5f86", plank: "#3e4f72", roof: "#2e3448", roofLo: "#232838", door: "#8a2b2b" });
  house(px, rnd, 198, 46, 114, 92, { wall: "#b59a5c", plank: "#9b834c", roof: "#6e3a2c", roofLo: "#5a2e23", door: "#2f4a35" });
  // tanah bersalju
  px.push([0, 147, VIEW_W, 13, "#c9d3ea"]);
  for (let x = 0; x < VIEW_W; x += 5) {
    const h = 1 + Math.floor(rnd() * 3);
    px.push([x, 147 - h, 3 + Math.floor(rnd() * 5), h, SNOW]);
  }
  px.push([0, 158, VIEW_W, 2, SNOW_SH]);
  // pagar kecil
  for (let x = 102; x < 140; x += 4) px.push([x, 141, 2, 8, "#c7cbd9"]);
  px.push([101, 143, 40, 1, "#a2a7ba"]);
  // jalan
  px.push([0, 160, VIEW_W, 20, "#1b1d29"]);
  px.push([0, 160, VIEW_W, 2, "#3b4054"]);
  for (let x = 2; x < VIEW_W; x += 16) px.push([x, 170, 9, 2, "#c49a3e"]);
  for (let x = 0; x < VIEW_W; x += 3) if (rnd() > 0.6) px.push([x, 162, 2, 1, "#5a6078"]);
  return px;
})();

const FLAKES = (() => {
  const rnd = mulberry(31);
  return Array.from({ length: 48 }, () => ({
    x: Math.floor(rnd() * VIEW_W),
    y: Math.floor(rnd() * VIEW_H),
    s: rnd() > 0.8 ? 2 : 1,
    dur: 6 + rnd() * 7,
    delay: -rnd() * 13,
    o: 0.5 + rnd() * 0.5,
  }));
})();

const AURORA = (() => {
  const px: Px[] = [];
  for (let x = 0; x < VIEW_W; x += 2) {
    const y0 = Math.round(-214 + 7 * Math.sin(x / 23) + 3 * Math.sin(x / 9));
    const h = Math.round(22 + 9 * Math.sin(x / 17 + 1) + 4 * Math.sin(x / 6));
    const o = 0.55 + 0.45 * Math.abs(Math.sin(x / 11));
    px.push([x, y0, 2, 2, "#8cffd0", 0.8 * o]);
    px.push([x, y0 + 2, 2, Math.round(h * 0.5), "#36c98f", 0.42 * o]);
    px.push([x, y0 + 2 + Math.round(h * 0.5), 2, Math.round(h * 0.5), "#6a4cff", 0.16 * o]);
  }
  return px;
})();

const SKY_EL = SKY.filter((r) => r[2] > 0 && r[3] > 0).map(([x, y, w, h, f, o], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} opacity={o} />);
const WORLD_EL = WORLD.filter((r) => r[2] > 0 && r[3] > 0).map(([x, y, w, h, f, o], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} opacity={o} />);
const AURORA_EL = AURORA.map(([x, y, w, h, f, o], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} opacity={o} />);
const MOON_EL = (() => {
  const px: Px[] = [];
  pixelDisc(px, 0, 0, 10, "#f3e6b0");
  px.push([-5, -4, 4, 3, "#d9c891"], [2, 2, 3, 3, "#d9c891"], [-2, 5, 2, 2, "#d9c891"], [4, -6, 2, 2, "#d9c891"]);
  return px.map(([x, y, w, h, f], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} />);
})();

function Scene({ alt, ms, reduce, flying }: { alt: number; ms: number; reduce: boolean; flying: boolean }) {
  const mothY = altY(alt);
  const cam = camFor(mothY);
  const camMax = -(SKY_TOP + 0);
  const ease = `transform ${ms}ms cubic-bezier(.3,.75,.25,1)`;
  // Bulan berparalaks: jauh dan kecil di langit kota, besar saat ngengat sampai.
  const moonY = 28 + cam * 0.07;
  const moonS = 1 + (cam / camMax) * 1.6;
  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      className="absolute inset-0 size-full"
      aria-hidden
    >
      <g style={{ transform: `translateY(${cam}px)`, transition: ease }}>{SKY_EL}</g>
      <g style={{ transform: `translate(160px, ${moonY}px) scale(${moonS})`, transition: ease }}>{MOON_EL}</g>
      <g style={{ transform: `translateY(${cam}px)`, transition: ease }}>
        <g className={reduce ? undefined : "ms-aurora"}>{AURORA_EL}</g>
        {WORLD_EL}
        <g style={{ transform: `translate(${MOTH_X}px, ${mothY}px)`, transition: ease }}>
          <g className={reduce ? undefined : flying ? "ms-bob ms-fast" : "ms-bob"}>
            <MothSprite />
          </g>
        </g>
      </g>
      <g>
        {FLAKES.map((f, i) => (
          <rect
            key={i}
            x={f.x}
            y={reduce ? f.y : -4}
            width={f.s}
            height={f.s}
            fill="#e8eefc"
            opacity={f.o}
            className={reduce ? undefined : "ms-flake"}
            style={reduce ? undefined : { animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` }}
          />
        ))}
      </g>
    </svg>
  );
}

const CSS = `
@keyframes ms-fall { from { transform: translate(0, 0); } 50% { transform: translate(3px, 92px); } to { transform: translate(-1px, 188px); } }
@keyframes ms-flap { 0%, 100% { transform: scaleX(1); } 50% { transform: scaleX(0.35); } }
@keyframes ms-bobk { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
@keyframes ms-aur { 0%, 100% { opacity: 0.75; } 50% { opacity: 1; } }
@keyframes ms-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.ms-flake { animation: ms-fall linear infinite; }
.ms-bob { animation: ms-bobk 1.4s steps(2) infinite; }
.ms-bob .ms-wing { animation: ms-flap 0.5s steps(2) infinite; }
.ms-fast .ms-wing { animation-duration: 0.16s; }
.ms-aurora { animation: ms-aur 4s ease-in-out infinite; }
.ms-card { animation: ms-in 0.22s ease-out; transition: opacity 0.18s, transform 0.18s; }
.ms-card-out { opacity: 0; transform: translateY(8px); pointer-events: none; }
.ms-btn { transition: transform 0.08s; }
.ms-btn:active:not(:disabled) { transform: translateY(2px); }
.ms-btn:focus-visible, .ms-field:focus-within { outline: 2px solid #ffffff; outline-offset: 3px; }
.ms-go { background: ${C.yellow}; color: #1b1440; box-shadow: 0 0 0 2px ${C.ink}, inset 0 -4px 0 ${C.yellowLo}; }
.ms-go:hover:not(:disabled) { background: #ffdb85; }
.ms-go:disabled { opacity: 0.6; }
@media (prefers-reduced-motion: reduce) {
  .ms-card { animation: none; transition: none; }
}
`;

"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { BANDS, FACTS, TRIES, fmt, judge, parseGuess, pickFact, roundPoints, type Band, type Judge } from "@/lib/mothshot";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const POINTS_KEY = "mothshot-points";
const WINS_KEY = "mothshot-wins";
const PLAYED_KEY = "mothshot-played";
const SEEN_KEY = "mothshot-seen";

const BAND_CLASS: Record<Band, string> = {
  hit: "bg-emerald-500 text-white",
  hot: "bg-red-500 text-white",
  warm: "bg-orange-400 text-[#11161c]",
  cool: "bg-amber-200 text-[#11161c]",
  cold: "bg-sky-400 text-[#11161c]",
  frozen: "bg-indigo-500 text-white",
};
const BAND_INFO = Object.fromEntries(BANDS.map((b) => [b.band, b])) as Record<Band, (typeof BANDS)[number]>;

const svg = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

type Guess = { n: number } & Judge;

function readSeen(): number[] {
  try {
    const v: unknown = JSON.parse(store.get(SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < FACTS.length) : [];
  } catch {
    return [];
  }
}

export default function Mothshot() {
  // Soal diacak setelah mount supaya SSR tidak beda dengan klien.
  const [idx, setIdx] = useState<number | null>(null);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(false);
  const [help, setHelp] = useState(false);
  const [points, setPoints] = useState(0);
  const [wins, setWins] = useState(0);
  const [played, setPlayed] = useState(0);
  const [gain, setGain] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const start = useCallback((focus: boolean) => {
    let seen = readSeen();
    if (seen.length >= FACTS.length) seen = [];
    const i = pickFact(seen);
    store.set(SEEN_KEY, JSON.stringify([...seen, i]));
    setPoints(Number(store.get(POINTS_KEY)) || 0);
    setWins(Number(store.get(WINS_KEY)) || 0);
    setPlayed(Number(store.get(PLAYED_KEY)) || 0);
    setIdx(i);
    setGuesses([]);
    setText("");
    setMsg("");
    setGain(0);
    if (focus) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start(false);
  }, [start]);

  const fact = idx === null ? null : FACTS[idx];
  const won = guesses.some((g) => g.dir === "hit");
  const over = won || guesses.length >= TRIES;

  // Ronde selesai: fokus ke tombol "Soal berikutnya" supaya Enter langsung lanjut.
  useEffect(() => {
    if (over) nextRef.current?.focus({ preventScroll: true });
  }, [over]);

  const submit = () => {
    if (!fact || over) return;
    const n = parseGuess(text);
    if (n === null) {
      setMsg("Masukkan angka lebih dari 0");
      setShake(true);
      return;
    }
    if (guesses.some((g) => g.n === n)) {
      setMsg("Angka itu sudah ditebak");
      setShake(true);
      return;
    }
    const g: Guess = { n, ...judge(n, fact.a) };
    const next = [...guesses, g];
    setGuesses(next);
    setText("");
    setMsg("");
    const hit = g.dir === "hit";
    if (!hit && next.length < TRIES) return;

    const p = roundPoints(hit, next.length, Math.max(...next.map((x) => x.close)));
    const total = points + p;
    const w = wins + (hit ? 1 : 0);
    setGain(p);
    setPoints(total);
    setWins(w);
    setPlayed(played + 1);
    store.set(POINTS_KEY, String(total));
    store.set(WINS_KEY, String(w));
    store.set(PLAYED_KEY, String(played + 1));
    if (p > 0) reportScore("mothshot", total);
    if (hit) void fire(false, () => {});
  };

  if (!fact) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Memuat…</div>;

  const last = guesses.at(-1);
  const best = guesses.reduce((m, g) => Math.max(m, g.close), 0);


  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--line)] pb-2">
        <IconBtn label="Cara main" pressed={help} onClick={() => setHelp((h) => !h)}>
          <svg {...svg} className="size-5">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
          </svg>
        </IconBtn>
        <div className="text-center font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Mothshot</div>
        <IconBtn label="Soal lain" onClick={() => start(true)}>
          <svg {...svg} className="size-5">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </IconBtn>
      </div>

      <div className="text-xs text-[var(--dim)]">
        <span className="font-semibold tabular-nums text-[var(--fg)]">{fmt(points)}</span> poin ·{" "}
        <span className="font-semibold tabular-nums text-[var(--fg)]">
          {wins}/{played}
        </span>{" "}
        menang
      </div>

      {help && (
        <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <p className="mb-1 text-[var(--fg)]">Tebak angkanya dalam {TRIES} kali.</p>
          <p>
            Setelah tiap tebakan, panah menunjukkan apakah jawabannya lebih tinggi (↑) atau lebih rendah (↓), dan warnanya
            menunjukkan selisihnya: {BANDS.map((b) => `${b.label} ${b.range}`).join(", ")}. Ngengat terbang mendekati
            lampu saat tebakanmu makin dekat. Kena (selisih ≤5%) di tebakan pertama = 100 poin, berkurang 15 tiap tebakan
            tambahan; gagal tetap dapat sedikit poin dari tebakan terdekat. Titik untuk ribuan, koma untuk desimal.
          </p>
        </div>
      )}

      <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-center">
        <p className="text-base leading-snug font-semibold text-balance text-[var(--fg)]">{fact.q}</p>
        <p className="mt-1 text-xs text-[var(--dim)]">Jawab dalam {fact.unit}</p>
      </div>

      {/* Ngengat terbang ke posisi tebakan terakhir; lampu makin terang sesuai tebakan terdekat. */}
      <Flight close={last?.close ?? 0} glow={won ? 1 : best} won={won} />

      <ol className="flex w-full flex-col gap-1.5" aria-label="Tebakan">
        {Array.from({ length: TRIES }, (_, i) => {
          const g = guesses[i];
          if (!g)
            return (
              <li
                key={i}
                className="h-10 rounded-lg border border-dashed border-[var(--line)]"
                aria-label={`Tebakan ${i + 1} kosong`}
              />
            );
          const b = BAND_INFO[g.band];
          return (
            <li
              key={i}
              className="furdle-pop grid h-10 grid-cols-[1.5rem_1fr_auto_auto] items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 text-sm"
            >
              <span className="text-xs tabular-nums text-[var(--dim)]">{i + 1}</span>
              <span className="truncate font-semibold tabular-nums text-[var(--fg)]">
                {fmt(g.n)} <span className="text-xs font-normal text-[var(--dim)]">{fact.unit}</span>
              </span>
              <span
                className="grid size-7 place-content-center rounded-md bg-[var(--bg)] text-[var(--fg)]"
                aria-label={g.dir === "up" ? "Jawabannya lebih tinggi" : g.dir === "down" ? "Jawabannya lebih rendah" : "Tepat"}
              >
                <svg {...svg} strokeWidth={2.4} className="size-4">
                  {g.dir === "up" ? (
                    <path d="M12 19V5M6 11l6-6 6 6" />
                  ) : g.dir === "down" ? (
                    <path d="M12 5v14M6 13l6 6 6-6" />
                  ) : (
                    <path d="M5 12.5 10 17l9-10" />
                  )}
                </svg>
              </span>
              <span className={"min-w-[5.5rem] rounded-md px-2 py-1 text-center text-xs font-bold " + BAND_CLASS[g.band]}>
                {b.label} <span className="font-normal opacity-80">{b.range}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {over ? (
        <div className="flex w-full flex-col items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-center">
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">{won ? "Kena!" : "Kesempatan habis"}</p>
          <p className="font-display text-2xl text-[var(--fg)] tabular-nums">
            {fmt(fact.a)} <span className="text-base">{fact.unit}</span>
          </p>
          <p className="text-xs leading-relaxed text-[var(--dim)]">{fact.note}</p>
          <p className="text-sm font-semibold text-[var(--accent)]">+{gain} poin</p>
          <button
            ref={nextRef}
            type="button"
            onClick={() => start(true)}
            className="rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            Soal berikutnya
          </button>
        </div>
      ) : (
        <form
          className={"flex w-full items-stretch gap-2 " + (shake ? "furdle-shake" : "")}
          onAnimationEnd={() => setShake(false)}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 focus-within:border-[var(--accent)]">
            <span className="sr-only">Tebakanmu</span>
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value.replace(/[^\d.,\s]/g, ""));
                setMsg("");
              }}
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="go"
              maxLength={18}
              placeholder={`Tebakan ${guesses.length + 1} dari ${TRIES}`}
              className="h-11 min-w-0 flex-1 bg-transparent text-base font-semibold tabular-nums text-[var(--fg)] outline-none placeholder:font-normal placeholder:text-[var(--dim)]"
            />
            <span className="shrink-0 text-xs text-[var(--dim)]">{fact.unit}</span>
          </label>
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-40"
            disabled={!text.trim()}
          >
            Tebak
          </button>
        </form>
      )}

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {msg ||
          (!over && last
            ? `${last.dir === "up" ? "Lebih tinggi" : "Lebih rendah"} dari ${fmt(last.n)} · sisa ${TRIES - guesses.length} tebakan`
            : "")}
      </p>
    </div>
  );
}

/** Jalur ngengat menuju lampu. close 0..1: 0 = jauh di kiri, 1 = tepat di samping lampu. */
function Flight({ close, glow, won }: { close: number; glow: number; won: boolean }) {
  const gid = "ms-glow-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <div
      className="relative h-24 w-full overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)]"
      role="img"
      aria-label={won ? "Ngengat sampai di lampu" : `Ngengat ${Math.round(close * 100)}% menuju lampu`}
    >
      {/* Lampu gantung di kanan, cahayanya membesar sesuai tebakan terdekat. */}
      <svg viewBox="0 0 100 96" className="absolute top-0 right-0 h-full" aria-hidden>
        <defs>
          <radialGradient id={gid}>
            <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#fde68a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle
          cx="62"
          cy="56"
          r={22 + glow * 26}
          fill={`url(#${gid})`}
          opacity={0.35 + glow * 0.65}
          style={{ transition: "r 600ms ease, opacity 600ms ease" }}
        />
        <line x1="62" y1="0" x2="62" y2="34" stroke="var(--dim)" strokeWidth="1.5" />
        <path d="M54 34h16l-2 8H56Z" fill="var(--dim)" />
        <circle cx="62" cy="52" r="11" fill="#fcd34d" stroke="#f59e0b" strokeWidth="1.5" />
        <path d="M58 52q4-6 8 0" fill="none" stroke="#b45309" strokeWidth="1.2" />
      </svg>
      <div
        className="absolute top-1/2 transition-[left] duration-700 ease-out motion-reduce:transition-none"
        // Bohlam berada 38px dari tepi kanan; di close = 1 ngengat berhenti tepat di sebelahnya.
        style={{ left: `calc(28px + (100% - 88px) * ${close})`, transform: "translate(-50%, -50%)" }}
      >
        <Moth />
      </div>
    </div>
  );
}

function Moth() {
  return (
    <svg viewBox="-20 -16 40 32" className="h-9 w-11 text-[var(--fg)]" aria-hidden>
      <g>
        <animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0;0 2;0 0" dur="1.6s" repeatCount="indefinite" />
        <g opacity="0.85">
          <animateTransform attributeName="transform" type="scale" values="1 1;0.35 1;1 1" dur="0.28s" repeatCount="indefinite" />
          <path d="M0 -2C-6 -14 -18 -14 -17 -5C-16 1 -7 1 0 0Z" fill="currentColor" opacity="0.75" />
          <path d="M0 -2C6 -14 18 -14 17 -5C16 1 7 1 0 0Z" fill="currentColor" opacity="0.75" />
          <path d="M0 1C-5 3 -12 9 -9 12C-6 14 -2 8 0 3Z" fill="currentColor" opacity="0.55" />
          <path d="M0 1C5 3 12 9 9 12C6 14 2 8 0 3Z" fill="currentColor" opacity="0.55" />
        </g>
        <ellipse cx="0" cy="1" rx="2" ry="7" fill="currentColor" />
        <path d="M-1 -6Q-4 -12 -7 -12M1 -6Q4 -12 7 -12" fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function IconBtn({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className="grid size-9 place-content-center rounded-full text-[var(--dim)] transition-colors hover:bg-[var(--card)] hover:text-[var(--fg)] aria-pressed:text-[var(--accent)]"
    >
      {children}
    </button>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import type { Mark } from "@/lib/games";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { HINT_PENALTY, LEN, MAX_HINTS, checkGuess, fmtTime, makePuzzle, type Check, type Puzzle } from "@/lib/unwordle";

const WINS_KEY = "unwordle-wins";
const BEST_KEY = "unwordle-best";
const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

const MARK_CLASS: Record<Mark, string> = {
  hit: "bg-[var(--accent)] text-[var(--bg)]",
  near: "bg-amber-400 text-[#11161c]",
  miss: "bg-[var(--dim)] text-[var(--bg)]",
};

const REASON: Record<Exclude<Check, "ok">, string> = {
  short: "Kurang huruf",
  unknown: "Tidak ada di daftar kata",
  answer: "Jawabannya tidak boleh dipakai",
  used: "Kata sudah dipakai di baris lain",
  pattern: "Warnanya tidak cocok dengan pola",
};

const svg = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export default function Unwordle() {
  // Teka-teki dibuat setelah mount supaya SSR tidak beda dengan klien.
  const [pz, setPz] = useState<Puzzle | null>(null);
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const [fills, setFills] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [cur, setCur] = useState("");
  const [hints, setHints] = useState<Record<number, number[]>>({});
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(false);
  // Waktu: akumulasi ms + titik mulai segmen berjalan (null = dijeda / selesai).
  const [acc, setAcc] = useState(0);
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);
  const req = useRef(0);

  // Teka-teki dari seed tiket (server membuatnya ulang). Tiket diminta tepat saat ronde dimulai karena
  // waktu papan peringkat dihitung server sejak tiket dibuat; teka-teki lama tetap tampil sampai tiba.
  const start = useCallback(() => {
    const id = ++req.current;
    void getTicket("unwordle").then((tk) => {
      if (id !== req.current) return;
      const p = makePuzzle(rng(tk.seed));
      const t = Date.now();
      setWins(Number(store.get(WINS_KEY)) || 0);
      setBest(Number(store.get(BEST_KEY)) || 0);
      setTicket(tk);
      setPz(p);
      setFills(p.patterns.map(() => ""));
      setActive(0);
      setCur("");
      setHints({});
      setMsg("");
      setAcc(0);
      setSince(t);
      setNow(t);
    });
  }, []);

  // Ronde & statistik localStorage baru dibaca setelah mount (SSR aman).
  useEffect(() => {
    start();
  }, [start]);

  const done = fills.length > 0 && fills.every(Boolean);
  const paused = !done && since === null && !!pz;

  useEffect(() => {
    if (since === null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [since]);

  const hintCount = Object.values(hints).reduce((s, a) => s + a.length, 0);
  const seconds = Math.floor((acc + (since !== null ? Math.max(0, now - since) : 0)) / 1000) + hintCount * HINT_PENALTY;

  const reject = useCallback((reason: Exclude<Check, "ok">) => {
    setMsg(REASON[reason]);
    setShake((n) => n + 1);
  }, []);

  const commit = useCallback(
    (word: string) => {
      if (!pz || done || paused) return;
      const used = fills.filter((f, i) => f && i !== active);
      const res = checkGuess(word, pz.answer, pz.patterns[active], used);
      if (res !== "ok") return reject(res);

      const next = fills.map((f, i) => (i === active ? word : f));
      setFills(next);
      setCur("");
      setMsg("");
      // Lanjut ke baris kosong berikutnya (ke bawah, lalu memutar ke atas).
      const n = next.length;
      const to = Array.from({ length: n }, (_, k) => (active + 1 + k) % n).find((i) => !next[i]);
      if (to !== undefined) return setActive(to);

      const t = Date.now();
      const total = Math.floor((acc + (since !== null ? t - since : 0)) / 1000) + hintCount * HINT_PENALTY;
      setAcc((a) => a + (since !== null ? t - since : 0));
      setSince(null);
      setNow(t);
      const w = wins + 1;
      const b = best ? Math.min(best, total) : total;
      setWins(w);
      setBest(b);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      // Server memeriksa isian; waktu papan = jam server sejak tiket + penalti petunjuk.
      if (ticket) void submitRun(ticket, { fills: next, hints: hintCount });
      void fire(false, () => {});
    },
    [acc, active, best, done, fills, hintCount, paused, pz, reject, since, ticket, wins],
  );

  const type = useCallback(
    (ch: string) => {
      if (!pz || done || paused) return;
      setMsg("");
      if (cur.length >= LEN) return;
      const w = cur + ch;
      setCur(w);
      // Baris penuh langsung diperiksa; kalau salah hurufnya tetap tinggal untuk dihapus.
      if (w.length === LEN) commit(w);
    },
    [commit, cur, done, paused, pz],
  );

  const back = useCallback(() => {
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, []);

  const select = useCallback(
    (r: number) => {
      if (done || paused || fills[r]) return;
      setActive(r);
      setCur("");
      setMsg("");
    },
    [done, fills, paused],
  );

  const moveRow = useCallback(
    (dir: 1 | -1) => {
      const n = fills.length;
      for (let k = 1; k < n; k++) {
        const r = (active + dir * k + n * k) % n;
        if (!fills[r]) return select(r);
      }
    },
    [active, fills, select],
  );

  const hint = () => {
    if (!pz || done || paused || hintCount >= MAX_HINTS) return;
    const word = pz.hidden[active];
    const have = hints[active] ?? [];
    const left = [...word].map((_, i) => i).filter((i) => !have.includes(i) && cur[i] !== word[i]);
    if (!left.length) return setMsg("Baris ini sudah cukup terbuka");
    const i = left[Math.floor(Math.random() * left.length)];
    setHints({ ...hints, [active]: [...have, i] });
    setMsg(`Petunjuk: +${HINT_PENALTY} detik`);
  };

  const togglePause = () => {
    if (done || !pz) return;
    const t = Date.now();
    if (since === null) setSince(t);
    else {
      setAcc((a) => a + (t - since));
      setSince(null);
    }
    setNow(t);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        e.preventDefault();
        return commit(cur);
      }
      if (e.key === "Backspace") return back();
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        return moveRow(e.key === "ArrowUp" ? -1 : 1);
      }
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, commit, cur, moveRow, type]);

  if (!pz) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Memuat…</div>;

  const inAnswer = new Set(pz.answer);
  const tile =
    "relative grid aspect-square place-content-center rounded-md text-[length:calc(min(80vw,340px)/5*0.48)] font-bold uppercase ";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--line)] pb-2">
        <IconBtn label="Cara main" pressed={help} onClick={() => setHelp((h) => !h)}>
          <svg {...svg} className="size-5">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
          </svg>
        </IconBtn>
        <div className="text-center font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Unwordle</div>
        <IconBtn label="Teka-teki baru" onClick={start}>
          <svg {...svg} className="size-5">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </IconBtn>
      </div>

      <div className="text-xs text-[var(--dim)]">
        <span className="font-semibold text-[var(--fg)]">{wins}</span> menang · Tercepat{" "}
        <span className="font-semibold tabular-nums text-[var(--fg)]">{best ? fmtTime(best) : "--:--"}</span>
      </div>

      {help && (
        <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <p className="mb-1 text-[var(--fg)]">Wordle terbalik: jawabannya sudah ada di baris bawah.</p>
          <p>
            Isi tiap baris di atasnya dengan kata {LEN} huruf yang, bila ditebak, menghasilkan persis pola warna baris itu.
            Kata harus ada di kamus, tidak boleh jawabannya, dan tidak boleh dipakai dua kali. Klik baris (atau ↑/↓) untuk
            memilih. Petunjuk membuka satu huruf, +{HINT_PENALTY} detik.
          </p>
        </div>
      )}

      <div className="relative flex w-[min(80vw,340px)] flex-col gap-1.5">
        {pz.patterns.map((pat, r) => {
          const filled = fills[r];
          const isActive = !done && !paused && r === active;
          const word = filled || (isActive ? cur : "");
          const ghosts = isActive ? (hints[r] ?? []) : [];
          return (
            <div
              key={isActive ? `${r}-${shake}` : r}
              role="button"
              tabIndex={filled || done ? -1 : 0}
              aria-label={`Baris ${r + 1}${filled ? `: ${filled}` : ""}`}
              onClick={() => select(r)}
              onKeyDown={(e) => (e.key === " " ? (e.preventDefault(), select(r)) : undefined)}
              className={
                "grid grid-cols-5 gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] " +
                (filled || done ? "" : "cursor-pointer ") +
                (isActive && shake ? "furdle-shake" : "")
              }
            >
              {pat.map((m, i) => {
                const ghost = !word[i] && ghosts.includes(i);
                const caret = isActive && i === Math.min(cur.length, LEN - 1) && !filled;
                return (
                  <span
                    key={i}
                    className={
                      tile +
                      (paused ? "bg-[var(--line)] text-transparent" : MARK_CLASS[m]) +
                      (word[i] && !filled ? " furdle-pop" : "") +
                      (caret ? " outline-2 outline-offset-[-3px] outline-dashed outline-[var(--fg)]" : "") +
                      (!isActive && !filled && !done && !paused ? " opacity-80" : "")
                    }
                  >
                    {paused ? "" : (word[i] ?? (ghost ? <span className="opacity-50">{pz.hidden[r][i]}</span> : ""))}
                  </span>
                );
              })}
            </div>
          );
        })}
        <div className="grid grid-cols-5 gap-1.5" aria-label={`Jawaban: ${pz.answer}`}>
          {[...pz.answer].map((ch, i) => (
            <span key={i} className={tile + (paused ? "bg-[var(--line)] text-transparent" : MARK_CLASS.hit)}>
              {paused ? "" : ch}
            </span>
          ))}
        </div>
        {paused && (
          <button
            type="button"
            onClick={togglePause}
            className="absolute inset-0 grid place-content-center rounded-lg font-display text-sm uppercase tracking-[0.2em] text-[var(--fg)]"
          >
            Dijeda · lanjutkan
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 text-base tabular-nums text-[var(--fg)]">
        {fmtTime(seconds)}
        {!done && (
          <button
            type="button"
            onClick={togglePause}
            aria-label={paused ? "Lanjutkan" : "Jeda"}
            className="grid size-7 place-content-center rounded-full border border-[var(--fg)] text-[var(--fg)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <svg {...svg} className="size-3.5">
              {paused ? <path d="M8 5v14l11-7L8 5Z" /> : <path d="M9 6v12M15 6v12" />}
            </svg>
          </button>
        )}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {done ? (
          <>
            Selesai dalam {fmtTime(seconds)}!{" "}
            <button type="button" onClick={start} className="text-[var(--accent)] underline underline-offset-4">
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="flex w-full flex-col gap-1.5">
        {KEY_ROWS.map((row, ri) => (
          <div key={row} className="flex justify-center gap-1.5">
            {ri === 2 && (
              <Key wide label={`Petunjuk, sisa ${MAX_HINTS - hintCount}`} onPress={hint} disabled={done || hintCount >= MAX_HINTS}>
                <svg {...svg} className="size-5">
                  <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.3.3.5.7.5 1.1v1h6v-1c0-.4.2-.8.5-1.1A6 6 0 0 0 12 3Z" />
                </svg>
                <span className="text-[10px]">{MAX_HINTS - hintCount}</span>
              </Key>
            )}
            {[...row].map((ch) => (
              <Key key={ch} hit={inAnswer.has(ch)} onPress={() => type(ch)}>
                {ch}
              </Key>
            ))}
            {ri === 2 && (
              <Key wide label="Hapus" onPress={back}>
                <svg {...svg} className="size-6">
                  <path d="M8 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8l-6-7 6-7ZM12 9l6 6M18 9l-6 6" />
                </svg>
              </Key>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Key({
  children,
  hit,
  wide,
  label,
  disabled,
  onPress,
}: {
  children: React.ReactNode;
  hit?: boolean;
  wide?: boolean;
  label?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      disabled={disabled}
      className={
        "flex h-12 min-w-0 flex-1 items-center justify-center gap-1 rounded-md text-sm font-bold uppercase transition-colors disabled:opacity-40 " +
        (wide ? "max-w-[76px] flex-[1.5] " : "max-w-[44px] ") +
        (hit ? MARK_CLASS.hit : "border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] active:bg-[var(--line)]")
      }
    >
      {children}
    </button>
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

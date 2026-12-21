"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import type { Mark } from "@/lib/games";
import { LEN, ROWS, checkEquation, type Check } from "@/lib/numberle";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import type { GuessFeedback } from "@/lib/runs/guess";
import { verifier } from "@/lib/runs/games/numberle";
import { store } from "@/lib/storage";
import { playStep, stepError } from "@/lib/wordplay";

const WINS_KEY = "numberle-wins";
const BEST_KEY = "numberle-best";
const RANK: Record<Mark, number> = { miss: 0, near: 1, hit: 2 };

const MARK_CLASS: Record<Mark, string> = {
  hit: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  near: "border-transparent bg-amber-400 text-[#11161c]",
  miss: "border-transparent bg-[var(--dim)] text-[var(--bg)]",
};

const REASON: Record<Exclude<Check, "ok">, string> = {
  short: `Isi ${LEN} karakter dulu`,
  eq: "Harus ada tepat satu tanda =",
  syntax: "Bentuknya tidak sah (contoh: 12+34=46)",
  zero: "Bilangan tidak boleh diawali angka 0",
  false: "Persamaannya tidak benar",
};

/** Tampilan simbol: * dan / ditulis sebagai × dan ÷. */
const show = (ch: string) => (ch === "*" ? "×" : ch === "/" ? "÷" : ch);

const svg = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const BOARD_W = "min(92vw,440px)";

export default function Numberle() {
  // Persamaan TIDAK ada di klien: tiap tebakan dinilai server (ronde tersegel) atau, kalau offline, oleh
  // spec yang sama dengan seed lokal (lib/wordplay.ts). Jawaban baru diketahui saat ronde selesai.
  const [answer, setAnswer] = useState("");
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const [rows, setRows] = useState<string[]>([]);
  const [marks, setMarks] = useState<Mark[][]>([]);
  const [won, setWon] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(false);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);
  const req = useRef(0);
  const sending = useRef(false);

  const start = useCallback(() => {
    const id = ++req.current;
    sending.current = false;
    setWins(Number(store.get(WINS_KEY)) || 0);
    setBest(Number(store.get(BEST_KEY)) || 0);
    setTicket(null);
    setAnswer("");
    setRows([]);
    setMarks([]);
    setWon(false);
    setOver(false);
    setBusy(false);
    setCur("");
    setMsg("");
    void getTicket("numberle").then((t) => {
      if (id === req.current) setTicket(t);
    });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start();
  }, [start]);

  const type = useCallback(
    (ch: string) => {
      // Boleh mengetik selama soal masih dimuat (tiket biasanya datang sekejap).
      if (over || busy) return;
      setMsg("");
      setCur((c) => (c.length >= LEN ? c : c + ch));
    },
    [busy, over],
  );

  const back = useCallback(() => {
    if (over || busy) return;
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, [busy, over]);

  const enter = useCallback(async () => {
    if (over || busy || sending.current) return;
    const res = checkEquation(cur);
    if (res !== "ok") {
      setMsg(REASON[res]);
      setShake((n) => n + 1);
      return;
    }
    if (!ticket) return setMsg("Memuat soal…");
    const eq = cur;
    const id = req.current;
    sending.current = true;
    setBusy(true);
    const r = await playStep(ticket, verifier.sealed!, "", rows, eq);
    if (id !== req.current) return;
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setMsg(stepError(r.reason));
      setShake((n) => n + 1);
      return;
    }
    const fb = r.feedback as GuessFeedback<Mark[]>;
    const next = [...rows, eq];
    setRows(next);
    setMarks([...marks, fb.f]);
    setCur("");
    if (fb.done) {
      setOver(true);
      setAnswer(typeof fb.answer === "string" ? fb.answer : "");
    }
    if (fb.won) {
      const w = wins + 1;
      const b = best ? Math.min(best, next.length) : next.length;
      setWon(true);
      setWins(w);
      setBest(b);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      void submitRun(ticket, {});
      setMsg(["Jenius!", "Luar biasa!", "Hebat!", "Mantap!", "Bagus!", "Nyaris!"][next.length - 1]);
      void fire(false, () => {});
    } else if (fb.done) {
      setMsg("Kesempatan habis");
    }
  }, [best, busy, cur, marks, over, rows, ticket, wins]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        e.preventDefault();
        return void enter();
      }
      if (e.key === "Backspace") return back();
      const k = e.key === "x" || e.key === "X" ? "*" : e.key === ":" ? "/" : e.key;
      if (k.length === 1 && "0123456789+-*/=".includes(k)) {
        e.preventDefault();
        type(k);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, enter, type]);

  const keyMark = new Map<string, Mark>();
  rows.forEach((r, ri) =>
    [...r].forEach((ch, i) => {
      const m = marks[ri][i];
      const prev = keyMark.get(ch);
      if (!prev || RANK[m] > RANK[prev]) keyMark.set(ch, m);
    }),
  );
  const tileFont = `calc(${BOARD_W} / ${LEN} * 0.5)`;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--line)] pb-2">
        <IconBtn label="Cara main" pressed={help} onClick={() => setHelp((h) => !h)}>
          <svg {...svg} className="size-5">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
          </svg>
        </IconBtn>
        <div className="text-center font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Numberle</div>
        <IconBtn label="Persamaan baru" onClick={start}>
          <svg {...svg} className="size-5">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </IconBtn>
      </div>

      <div className="text-xs text-[var(--dim)]">
        <span className="font-semibold text-[var(--fg)]">{wins}</span> menang · Tercepat{" "}
        <span className="font-semibold tabular-nums text-[var(--fg)]">{best ? `${best} tebakan` : "–"}</span>
      </div>

      {help && (
        <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <p className="mb-1 text-[var(--fg)]">Tebak persamaan tersembunyi dalam {ROWS} kali.</p>
          <p>
            Tiap tebakan harus persamaan {LEN} karakter yang benar, mis. <b className="text-[var(--fg)]">12+34=46</b>. Pakai
            angka dan + − × ÷, tepat satu =, ruas kanan berupa satu bilangan. Kali/bagi dihitung lebih dulu. Hijau: tepat
            di posisinya; kuning: ada tapi di posisi lain; abu-abu: tidak ada. Papan tik: × bisa diketik <b>x</b> atau{" "}
            <b>*</b>, ÷ dengan <b>/</b>.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-[5px]" style={{ width: BOARD_W }} role="grid" aria-label="Papan tebakan">
        {Array.from({ length: ROWS }, (_, r) => {
          const done = r < rows.length;
          const isCur = r === rows.length && !over;
          const text = done ? rows[r] : isCur ? cur : "";
          const fresh = done && r === rows.length - 1;
          return (
            <div
              key={isCur ? `c${shake}` : r}
              role="row"
              className={"grid grid-cols-8 gap-[5px] " + (isCur && shake ? "furdle-shake" : "")}
            >
              {Array.from({ length: LEN }, (_, i) => {
                const ch = text[i] ?? "";
                return (
                  <span
                    key={done ? `d${i}` : i}
                    role="gridcell"
                    aria-label={ch ? `${show(ch)}${done ? `, ${LABEL[marks[r][i]]}` : ""}` : "kosong"}
                    style={{ fontSize: tileFont, animationDelay: fresh ? `${i * 110}ms` : undefined }}
                    className={
                      "grid aspect-square place-content-center rounded-md border-2 font-bold tabular-nums " +
                      (done
                        ? MARK_CLASS[marks[r][i]] + (fresh ? " furdle-flip" : "")
                        : ch
                          ? "furdle-pop border-[var(--fg)] text-[var(--fg)]"
                          : isCur && i === cur.length
                            ? "border-dashed border-[var(--dim)]"
                            : "border-[var(--line)]")
                    }
                  >
                    {show(ch)}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {msg}
        {over && (
          <>
            {!won && answer && (
              <>
                {" "}
                · Jawabannya <b className="tabular-nums text-[var(--fg)]">{[...answer].map(show).join("")}</b>
              </>
            )}{" "}
            <button type="button" onClick={start} className="text-[var(--accent)] underline underline-offset-4">
              Main lagi
            </button>
          </>
        )}
      </p>

      <div className="flex flex-col gap-1.5" style={{ width: BOARD_W }}>
        <div className="flex gap-1">
          {[..."1234567890"].map((ch) => (
            <Key key={ch} mark={keyMark.get(ch)} onPress={() => type(ch)} disabled={over}>
              {ch}
            </Key>
          ))}
        </div>
        <div className="flex gap-1">
          <Key wide label="Enter" onPress={() => void enter()} disabled={over || busy}>
            Enter
          </Key>
          {[..."+-*/="].map((ch) => (
            <Key key={ch} mark={keyMark.get(ch)} onPress={() => type(ch)} disabled={over} label={OP_LABEL[ch]}>
              {ch === "-" ? "−" : show(ch)}
            </Key>
          ))}
          <Key wide label="Hapus" onPress={back} disabled={over}>
            <svg {...svg} className="size-6">
              <path d="M8 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8l-6-7 6-7ZM12 9l6 6M18 9l-6 6" />
            </svg>
          </Key>
        </div>
      </div>
    </div>
  );
}

const LABEL: Record<Mark, string> = { hit: "tepat", near: "salah posisi", miss: "tidak ada" };
const OP_LABEL: Record<string, string> = { "+": "Tambah", "-": "Kurang", "*": "Kali", "/": "Bagi", "=": "Sama dengan" };

function Key({
  children,
  mark,
  wide,
  label,
  disabled,
  onPress,
}: {
  children: React.ReactNode;
  mark?: Mark;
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
        "flex h-12 min-w-0 items-center justify-center rounded-md border text-base font-bold transition-colors disabled:opacity-50 " +
        (wide ? "flex-[1.6] text-xs uppercase tracking-wider " : "flex-1 ") +
        (mark ? MARK_CLASS[mark] : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] active:bg-[var(--line)]")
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

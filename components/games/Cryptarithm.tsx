"use client";

// Cryptarithm: ganti tiap huruf dengan satu angka 0–9 supaya penjumlahan
// bersusunnya benar. Pemain memilih huruf, lalu menekan angka. Setiap huruf
// hanya boleh satu angka dan angka 0 tidak boleh di depan.
//
// Solusi dihitung oleh lib/cryptarithm.ts; tombol petunjuk membuka satu huruf.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import {
  PUZZLES,
  checkAssignment,
  lettersOf,
  solve,
  type Assignment,
  type Puzzle,
} from "@/lib/cryptarithm";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const SOLVED_KEY = "cryptarithm-solved";
const MAX_HINTS = 2;

const MESSAGE: Record<Exclude<ReturnType<typeof checkAssignment>, "ok" | "wrong">, string> = {
  missing: "Masih ada huruf yang belum dapat angka.",
  repeat: "Tiap huruf harus angka berbeda — tidak boleh kembar.",
  "leading-zero": "Angka 0 tidak boleh jadi digit pertama sebuah bilangan.",
};

export default function Cryptarithm() {
  const [order, setOrder] = useState<number[] | null>(null);
  const [pi, setPi] = useState(0);
  const [assign, setAssign] = useState<Assignment>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [solved, setSolved] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [hints, setHints] = useState(0);
  const [won, setWon] = useState(false);
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(false);
  // Papan peringkat: satu tiket per soal, diambil di latar saat soal tampil (soal tidak menunggu).
  const ticket = useRef<Promise<RunTicket> | null>(null);

  const shuffle = useCallback(() => {
    const idx = [...PUZZLES.keys()];
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx;
  }, []);

  useEffect(() => {
    // Daftar acak dan skor lokal baru ada di klien; render pertama harus sama
    // dengan SSR.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSolved(Number(store.get(SOLVED_KEY)) || 0);
    setOrder(shuffle());
    ticket.current = getTicket("cryptarithm");
  }, [shuffle]);

  const puzzle: Puzzle | null = order ? PUZZLES[order[pi]] : null;
  const letters = useMemo(() => (puzzle ? lettersOf(puzzle) : []), [puzzle]);
  const solution = useMemo(() => (puzzle ? solve(puzzle, 1)[0] : undefined), [puzzle]);

  const reset = () => {
    ticket.current = getTicket("cryptarithm");
    setAssign({});
    setSelected(null);
    setWrong(0);
    setHints(0);
    setWon(false);
    setMsg("");
  };

  const nextPuzzle = () => {
    if (!order) return;
    if (pi + 1 >= order.length) {
      setOrder(shuffle());
      setPi(0);
    } else {
      setPi((n) => n + 1);
    }
    reset();
  };

  const pickLetter = (ch: string) => {
    if (won) return;
    setSelected(ch);
    setMsg("");
  };

  const place = useCallback(
    (d: number) => {
      if (!puzzle || won) return;
      const target = selected ?? letters.find((l) => assign[l] === undefined);
      if (!target) {
        setMsg("Pilih huruf dulu.");
        return;
      }
      // Angka yang sudah dipakai huruf lain dipindahkan ke huruf ini.
      const next: Assignment = { ...assign };
      for (const [k, v] of Object.entries(next)) if (v === d && k !== target) delete next[k];
      next[target] = d;
      setAssign(next);
      setSelected(letters.find((l) => next[l] === undefined) ?? null);
      setMsg("");
    },
    [assign, letters, puzzle, selected, won],
  );

  const clear = useCallback(() => {
    if (won || !selected) return;
    setAssign((a) => {
      const n = { ...a };
      delete n[selected];
      return n;
    });
    setMsg("");
  }, [selected, won]);

  const check = useCallback(() => {
    if (!puzzle || won) return;
    const res = checkAssignment(puzzle, assign);
    if (res === "ok") {
      setWon(true);
      setMsg("Benar! Persamaannya pas.");
      const s = solved + 1;
      setSolved(s);
      store.set(SOLVED_KEY, String(s));
      // Server memeriksa ulang pemetaannya; tiap soal dihitung sekali per pemain.
      const t = ticket.current;
      const data = { puzzle: order![pi], assign };
      ticket.current = null;
      if (t) void t.then((tk) => submitRun(tk, data));
      void fire(false, () => {});
      return;
    }
    if (res === "wrong") {
      setWrong((n) => n + 1);
      setMsg("Belum tepat. Coba periksa lagi penjumlahannya.");
      setShake((n) => n + 1);
      return;
    }
    setMsg(MESSAGE[res]);
  }, [assign, order, pi, puzzle, solved, won]);

  const hint = () => {
    if (!puzzle || !solution || won) return;
    if (hints >= MAX_HINTS) {
      setMsg("Petunjuk untuk soal ini sudah habis.");
      return;
    }
    const candidates = letters.filter((l) => solution[l] !== undefined && assign[l] !== solution[l]);
    if (!candidates.length) {
      setMsg("Semua huruf sudah sesuai solusi.");
      return;
    }
    const ch = candidates[Math.floor(Math.random() * candidates.length)];
    const d = solution[ch];
    const next: Assignment = { ...assign };
    for (const [k, v] of Object.entries(next)) if (v === d && k !== ch) delete next[k];
    next[ch] = d;
    setAssign(next);
    setSelected(null);
    setHints((n) => n + 1);
    setMsg(`Petunjuk: ${ch} = ${d}.`);
  };

  useEffect(() => {
    if (!puzzle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        place(Number(e.key));
      } else if (e.key === "Enter") {
        e.preventDefault();
        check();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        clear();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [check, clear, place, puzzle]);

  if (!puzzle) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Menyiapkan teka-teki…</div>;

  const sel = selected ?? null;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--line)] pb-2">
        <IconBtn label="Cara main" pressed={help} onClick={() => setHelp((h) => !h)}>
          <svg {...SVG} className="size-5">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
          </svg>
        </IconBtn>
        <div className="text-center font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">
          Cryptarithm
        </div>
        <IconBtn label="Teka-teki berikutnya" onClick={nextPuzzle}>
          <svg {...SVG} className="size-5">
            <path d="M20 11a8 8 0 1 0 -2.3 5.7M20 4v7h-7" />
          </svg>
        </IconBtn>
      </div>

      <div className="text-xs text-[var(--dim)]">
        <span className="font-semibold text-[var(--fg)]">{solved}</span> terpecahkan · salah di soal ini{" "}
        <span className="font-semibold tabular-nums text-[var(--fg)]">{wrong}</span>
      </div>

      {help && (
        <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <p className="mb-1 text-[var(--fg)]">Setiap huruf mewakili satu angka 0–9; huruf berbeda, angka berbeda.</p>
          <p>
            Susun penjumlahan bersusunnya supaya benar. Angka 0 tidak boleh jadi digit pertama. Klik huruf di
            persamaan, lalu tekan angka di papan bawah. Papan tik juga bisa: <b className="text-[var(--fg)]">0–9</b>,{" "}
            <b className="text-[var(--fg)]">Enter</b> untuk memeriksa, <b className="text-[var(--fg)]">Backspace</b>{" "}
            untuk menghapus. Dua petunjuk tersedia per soal.
          </p>
        </div>
      )}

      <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-sm">
        <div className={"flex flex-col items-end gap-1 " + (shake ? "furdle-shake" : "")} key={shake}>
          {puzzle.words.map((w, i) => (
            <div key={i} className="flex items-center gap-1">
              <span className="w-3 text-right text-sm font-bold text-[var(--dim)]">{i ? "+" : ""}</span>
              <Cells text={w} assign={assign} selected={sel} onPick={pickLetter} />
            </div>
          ))}
          <div className="flex items-center gap-1 border-t-2 border-[var(--fg)] pt-1">
            <span className="w-3" />
            <Cells text={puzzle.result} assign={assign} selected={sel} onPick={pickLetter} />
          </div>
        </div>
      </div>

      <div className="flex w-full flex-wrap items-center justify-center gap-1.5">
        {letters.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => pickLetter(ch)}
            aria-pressed={sel === ch}
            className={
              "flex min-w-9 flex-col items-center rounded-lg border px-1.5 py-0.5 text-xs transition-colors " +
              (sel === ch
                ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                : "border-[var(--line)] text-[var(--dim)] hover:border-[var(--accent)] hover:text-[var(--fg)]")
            }
          >
            <span className="font-bold">{ch}</span>
            <span className="tabular-nums">{assign[ch] ?? "–"}</span>
          </button>
        ))}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {msg}
      </p>

      <div className="flex w-full gap-1">
        {[..."0123456789"].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => place(Number(d))}
            disabled={won}
            className="h-11 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--card)] font-display text-sm tabular-nums text-[var(--fg)] transition-colors hover:border-[var(--accent)] active:bg-[var(--line)] disabled:opacity-50"
          >
            {d}
          </button>
        ))}
      </div>

      <div className="flex w-full gap-2">
        <button
          type="button"
          onClick={clear}
          disabled={won || !sel || assign[sel] === undefined}
          className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
        >
          Hapus
        </button>
        <button
          type="button"
          onClick={hint}
          disabled={won || hints >= MAX_HINTS}
          className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
        >
          Petunjuk {MAX_HINTS - hints}
        </button>
        {won ? (
          <button
            type="button"
            onClick={nextPuzzle}
            className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            Teka-teki berikutnya
          </button>
        ) : (
          <button
            type="button"
            onClick={check}
            className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            Periksa
          </button>
        )}
      </div>

      <button type="button" onClick={nextPuzzle} className="text-[0.7rem] text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]">
        Lewati soal ini
      </button>
    </div>
  );
}

/** Satu baris bilangan: tiap huruf satu tombol; sudah diisi -> tampil angkanya. */
function Cells({
  text,
  assign,
  selected,
  onPick,
}: {
  text: string;
  assign: Assignment;
  selected: string | null;
  onPick: (ch: string) => void;
}) {
  return (
    <div className="flex gap-1">
      {[...text].map((ch, i) => {
        const v = assign[ch];
        return (
          <button
            key={i}
            type="button"
            onClick={() => onPick(ch)}
            aria-label={`Huruf ${ch}${v !== undefined ? `, angka ${v}` : ", belum diisi"}`}
            aria-pressed={selected === ch}
            className={
              "grid size-8 place-content-center rounded-md border text-base font-bold tabular-nums transition-colors sm:size-9 " +
              (selected === ch
                ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                : v !== undefined
                  ? "border-transparent bg-[var(--accent)]/15 text-[var(--accent)]"
                  : "border-[var(--line)] text-[var(--fg)]")
            }
          >
            {v !== undefined ? v : ch}
          </button>
        );
      })}
    </div>
  );
}

const SVG = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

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

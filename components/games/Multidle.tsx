"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { MARK_RANK, scoreGuess, type Mark } from "@/lib/games";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import { ANSWERS, WORDS } from "@/lib/words";

// Dordle / Quordle / Octordle / Sedecordle: satu tebakan dinilai di banyak papan sekaligus.
const MODES = [
  { name: "Dordle", boards: 2, rows: 7 },
  { name: "Quordle", boards: 4, rows: 9 },
  { name: "Octordle", boards: 8, rows: 13 },
  { name: "Sedecordle", boards: 16, rows: 21 },
] as const;
const LEN = 5;
const MODE_KEY = "multidle-mode";
const winKey = (b: number) => `multidle-wins-${b}`;

const dict = new Set<string>(WORDS[LEN]);

function pickAnswers(n: number): string[] {
  const pool = ANSWERS[LEN];
  const out = new Set<string>();
  // Batasi percobaan: kalau daftar jawaban < n (tidak mungkin), jangan loop selamanya.
  for (let k = 0; out.size < n && k < 1000; k++) out.add(pool[Math.floor(Math.random() * pool.length)]);
  return [...out];
}

const CLASS: Record<Mark, string> = {
  hit: "bg-[var(--accent)] text-[var(--bg)]",
  near: "bg-amber-400 text-[#11161c]",
  miss: "bg-[var(--dim)] text-[var(--bg)]",
};

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

export default function Multidle() {
  const [mode, setMode] = useState(0);
  const [answers, setAnswers] = useState<string[]>(() => pickAnswers(MODES[0].boards));
  const [guesses, setGuesses] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);

  const { boards, rows, name } = MODES[mode];
  // Papan selesai di tebakan ke-berapa (-1 = belum).
  const solvedAt = answers.map((a) => guesses.indexOf(a));
  const allSolved = solvedAt.every((s) => s >= 0);
  const lost = !allSolved && guesses.length >= rows;
  const done = allSolved || lost;

  const start = useCallback((m: number) => {
    setMode(m);
    setAnswers(pickAnswers(MODES[m].boards));
    setGuesses([]);
    setCur("");
    setMsg("");
    setWins(Number(store.get(winKey(MODES[m].boards))) || 0);
    store.set(MODE_KEY, String(m));
  }, []);

  useEffect(() => {
    const m = Number(store.get(MODE_KEY));
    start(Number.isInteger(m) && m >= 0 && m < MODES.length ? m : 0);
  }, [start]);

  const submit = useCallback(() => {
    if (done) return;
    if (cur.length < LEN) return setMsg("Kurang huruf");
    if (!dict.has(cur)) return setMsg("Tidak ada di daftar kata");
    if (guesses.includes(cur)) return setMsg("Sudah pernah ditebak");
    const next = [...guesses, cur];
    setGuesses(next);
    setCur("");
    setMsg("");
    if (answers.every((a) => next.includes(a))) {
      void fire(false, () => {});
      const w = (Number(store.get(winKey(boards))) || 0) + 1;
      store.set(winKey(boards), String(w));
      // Peringkat = total menang semua mode; seri = tebakan ekstra di atas jumlah papan.
      const total = MODES.reduce((s, m) => s + (Number(store.get(winKey(m.boards))) || 0), 0);
      reportScore("multidle", total, Math.max(0, next.length - boards));
      setWins(w);
    }
  }, [answers, boards, cur, done, guesses]);

  const type = useCallback(
    (ch: string) => {
      if (done) return;
      setMsg("");
      setCur((c) => (c.length < LEN ? c + ch : c));
    },
    [done],
  );
  const back = useCallback(() => setCur((c) => c.slice(0, -1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") return submit();
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, submit, type]);

  // Warna tombol: penilaian terbaik di papan mana pun yang belum selesai.
  const keyMark: Record<string, Mark> = {};
  answers.forEach((a, b) => {
    guesses.slice(0, solvedAt[b] >= 0 ? solvedAt[b] + 1 : undefined).forEach((g) => {
      const marks = scoreGuess(g, a);
      for (let i = 0; i < LEN; i++) {
        const p = keyMark[g[i]];
        if (!p || MARK_RANK[marks[i]] > MARK_RANK[p]) keyMark[g[i]] = marks[i];
      }
    });
  });

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">{name}</div>
          <div className="text-xs text-[var(--dim)]">
            Tebak {boards} kata sekaligus, {rows} percobaan
          </div>
        </div>
        <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
          <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">Menang</div>
          <div className="font-display text-sm tabular-nums text-[var(--fg)]">{wins}</div>
        </div>
      </div>

      <div className="flex overflow-hidden self-start rounded-lg border border-[var(--line)]">
        {MODES.map((m, i) => (
          <button
            key={m.name}
            type="button"
            onClick={() => start(i)}
            aria-pressed={i === mode}
            className={
              "px-3 py-1 text-xs transition-colors " +
              (i === mode ? "bg-[var(--accent)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
            }
          >
            {m.name}
          </button>
        ))}
      </div>

      <div className={"grid gap-x-3 gap-y-3 " + (boards <= 4 ? "grid-cols-2" : "grid-cols-4")}>
        {answers.map((a, b) => (
          <div key={a} className="flex flex-col gap-[3px]" aria-label={`Papan ${b + 1}`}>
            {Array.from({ length: rows }, (_, r) => {
              // Setelah papan selesai, tebakan berikutnya tidak dihitung di papan ini.
              const closed = solvedAt[b] >= 0 && r > solvedAt[b];
              const g = closed ? undefined : guesses[r];
              const active = !closed && r === guesses.length && !done;
              const word = g ?? (active ? cur : "");
              const marks = g ? scoreGuess(g, a) : null;
              return (
                <div key={r} className="grid grid-cols-5 gap-[3px]">
                  {Array.from({ length: LEN }, (_, i) => (
                    <span
                      key={i}
                      className={
                        "grid aspect-square place-content-center rounded-[3px] border font-semibold uppercase " +
                        (boards >= 8 ? "text-[9px] " : boards === 4 ? "text-xs " : "text-base ") +
                        (marks
                          ? `border-transparent ${CLASS[marks[i]]}`
                          : closed
                            ? "border-transparent bg-[var(--card)] opacity-40"
                            : "border-[var(--line)] text-[var(--fg)]")
                      }
                    >
                      {word[i] ?? (lost && r === guesses.length && solvedAt[b] < 0 ? a[i] : "")}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {done ? (
          <>
            {allSolved ? "Semua tertebak! " : `Jawaban: ${answers.filter((_, b) => solvedAt[b] < 0).join(", ").toUpperCase()}. `}
            <button onClick={() => start(mode)} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="flex flex-col gap-1.5">
        {KEY_ROWS.map((row, i) => (
          <div key={row} className="flex justify-center gap-1">
            {i === 2 && <Key wide label="↵" onPress={submit} />}
            {[...row].map((ch) => (
              <Key key={ch} label={ch} mark={keyMark[ch]} onPress={() => type(ch)} />
            ))}
            {i === 2 && <Key wide label="⌫" onPress={back} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Key({ label, mark, wide, onPress }: { label: string; mark?: Mark; wide?: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={
        "h-10 rounded-md text-[13px] font-medium uppercase transition-colors " +
        (wide ? "w-[13%] " : "w-[8.6%] ") +
        (mark ? CLASS[mark] : "border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] active:bg-[var(--line)]")
      }
    >
      {label}
    </button>
  );
}

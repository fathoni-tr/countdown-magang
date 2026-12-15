"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { MAX_HINTS, MAX_WRONG, PHRASES, isSolved, pickHintLetter, pickPhrase, wrongOf } from "@/lib/phrazle";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const WINS_KEY = "phrazle-wins";
const KEY_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

export default function Phrazle() {
  // Indeks diisi setelah mount supaya SSR tidak beda dengan klien.
  const [idx, setIdx] = useState<number | null>(null);
  const [guessed, setGuessed] = useState<string[]>([]);
  const [hints, setHints] = useState(0);
  const [wins, setWins] = useState(0);

  const start = useCallback(() => {
    setIdx(pickPhrase());
    setGuessed([]);
    setHints(0);
  }, []);

  useEffect(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    start();
  }, [start]);

  const phrase = idx === null ? null : PHRASES[idx];
  const text = phrase?.text ?? "";
  const wrong = wrongOf(text, guessed).length;
  const won = !!phrase && isSolved(text, guessed);
  const lost = wrong >= MAX_WRONG;
  const done = won || lost;

  const guess = useCallback(
    (ch: string) => {
      if (!phrase || done || guessed.includes(ch)) return;
      const next = [...guessed, ch];
      setGuessed(next);
      if (isSolved(text, next)) {
        const n = wins + 1;
        setWins(n);
        store.set(WINS_KEY, String(n));
        reportScore("phrazle", n, wrongOf(text, next).length);
        void fire(false, () => {});
      }
    },
    [done, guessed, phrase, text, wins],
  );

  const hint = () => {
    if (!phrase || done || hints >= MAX_HINTS) return;
    const l = pickHintLetter(text, guessed);
    if (!l) return;
    // Bantuan membuka huruf tanpa dihitung salah; bisa langsung menyelesaikan frasa.
    setHints(hints + 1);
    guess(l);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[a-zA-Z]$/.test(e.key)) guess(e.key.toUpperCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guess]);

  if (!phrase) return <div className="w-[min(94vw,460px)] text-sm text-[var(--dim)]">Memuat…</div>;

  const hintsLeft = MAX_HINTS - hints;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Phrazle</div>
          <div className="text-xs text-[var(--dim)]">Tebak frasa, maksimal {MAX_WRONG} kali salah</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1 text-center">
          <div className="text-sm font-semibold tabular-nums text-[var(--fg)]">{wins}</div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--dim)]">Menang</div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="rounded-full border border-[var(--line)] px-3 py-1 text-[var(--accent)]">{phrase.hint}</span>
        <span className="flex items-center gap-1 text-[var(--dim)]" aria-label={`Sisa kesempatan ${MAX_WRONG - wrong}`}>
          Sisa
          {Array.from({ length: MAX_WRONG }, (_, i) => (
            <span
              key={i}
              className={"size-2.5 rounded-full " + (i < MAX_WRONG - wrong ? "bg-[var(--accent)]" : "bg-[var(--line)]")}
            />
          ))}
        </span>
      </div>

      {/* Tiap kata satu kelompok agar baris putus di antara kata, bukan di tengah kata. */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
        {text.split(" ").map((word, wi) => (
          <div key={wi} className="flex gap-1">
            {word.split("").map((ch, ci) => {
              const open = guessed.includes(ch);
              const missed = !open && lost;
              return (
                <span
                  key={ci}
                  className={
                    "flex h-9 w-7 items-center justify-center rounded border-b-2 text-base font-bold " +
                    (open
                      ? "border-[var(--accent)] text-[var(--fg)]"
                      : missed
                        ? "border-[var(--dim)] text-rose-400"
                        : "border-[var(--line)] text-transparent")
                  }
                >
                  {open || lost ? ch : "_"}
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex min-h-5 items-center justify-between text-xs">
        <span className="text-[var(--accent)]" aria-live="polite">
          {won && "Benar! Frasa terpecahkan."}
          {lost && "Kesempatan habis. Ini jawabannya."}
        </span>
        <button
          type="button"
          onClick={hint}
          disabled={done || hintsLeft === 0}
          className="rounded-lg border border-[var(--line)] px-3 py-1 text-[var(--fg)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
        >
          Bantuan · {hintsLeft}
        </button>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        {KEY_ROWS.map((row) => (
          <div key={row} className="flex gap-1">
            {row.split("").map((k) => {
              const used = guessed.includes(k);
              const hit = used && text.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => guess(k)}
                  disabled={used || done}
                  className={
                    "h-10 w-[8.4vw] max-w-9 rounded-md border text-sm font-semibold transition-colors " +
                    (hit
                      ? "border-transparent bg-[var(--accent)] text-[var(--bg)]"
                      : used
                        ? "border-transparent bg-[var(--dim)] text-[var(--bg)] opacity-50"
                        : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)]")
                  }
                >
                  {k}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {done && (
        <button
          type="button"
          onClick={start}
          className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--bg)]"
        >
          Main lagi
        </button>
      )}
    </div>
  );
}

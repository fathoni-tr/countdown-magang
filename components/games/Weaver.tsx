"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import { checkStep, makePair, shortestPath, weaverGraph, type Pair } from "@/lib/weaver";

const WINS_KEY = "weaver-wins";
const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

const MESSAGES = {
  short: "Kurang huruf",
  unknown: "Tidak ada di daftar kata",
  same: "Kata harus berbeda",
  far: "Ubah tepat satu huruf",
} as const;

export default function Weaver() {
  // Pasangan awal dibuat setelah mount agar hasil acak tidak beda dengan server.
  const [pair, setPair] = useState<Pair | null>(null);
  const [ladder, setLadder] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);
  const [gaveUp, setGaveUp] = useState<string[] | null>(null);

  const start = useCallback(() => {
    const p = makePair();
    setPair(p);
    setLadder([p.start]);
    setCur("");
    setMsg("");
    setGaveUp(null);
  }, []);

  useEffect(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    start();
  }, [start]);

  const won = !!pair && ladder[ladder.length - 1] === pair.target;
  const done = won || !!gaveUp;
  const steps = ladder.length - 1;

  const submit = useCallback(() => {
    if (!pair || done) return;
    const r = checkStep(weaverGraph(), ladder[ladder.length - 1], cur);
    if (r !== "ok") return setMsg(MESSAGES[r]);
    setLadder((l) => [...l, cur]);
    setCur("");
    setMsg("");
    if (cur === pair.target) {
      void fire(false, () => {});
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      reportScore("weaver", w, ladder.length);
    }
  }, [cur, done, ladder, pair, wins]);

  const type = useCallback(
    (ch: string) => {
      if (done) return;
      setMsg("");
      setCur((c) => (c.length < 4 ? c + ch : c));
    },
    [done],
  );

  const back = useCallback(() => {
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, []);

  // Batalkan langkah terakhir (bukan kata awal).
  const undo = () => {
    if (done || ladder.length < 2) return;
    setLadder((l) => l.slice(0, -1));
    setCur("");
    setMsg("");
  };

  const giveUp = () => {
    if (!pair || done) return;
    setGaveUp(shortestPath(weaverGraph(), ladder[ladder.length - 1], pair.target));
  };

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

  if (!pair) return <div className="w-[min(94vw,460px)] py-10 text-center text-xs text-[var(--dim)]">Memuat…</div>;

  const last = ladder[ladder.length - 1];

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Weaver</div>
          <div className="text-xs text-[var(--dim)]">Ubah satu huruf per langkah sampai ke kata tujuan</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Par" value={pair.par} />
          <Stat label="Langkah" value={steps} />
          <Stat label="Menang" value={wins} />
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        {ladder.map((w, i) => (
          <Word key={i} word={w} prev={i > 0 ? ladder[i - 1] : null} tone={i === 0 ? "start" : w === pair.target ? "win" : "plain"} />
        ))}
        {!done && <Word word={cur.padEnd(4)} prev={last} tone="input" />}
        {gaveUp && (
          <>
            <div className="text-[0.65rem] uppercase tracking-wider text-[var(--dim)]">Jalur terpendek</div>
            {gaveUp.slice(1).map((w, i) => (
              <Word key={`g${i}`} word={w} prev={i === 0 ? last : gaveUp[i]} tone="hint" />
            ))}
          </>
        )}
        {!won && (
          <>
            <div className="text-[var(--dim)]" aria-hidden>⋮</div>
            <Word word={pair.target} prev={null} tone="goal" />
          </>
        )}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {done ? (
          <>
            {won ? (steps <= pair.par ? "Sempurna! Sesuai par. " : `Selesai dalam ${steps} langkah (par ${pair.par}). `) : "Menyerah. "}
            <button onClick={start} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="flex justify-center gap-2">
        <button type="button" onClick={undo} disabled={done || ladder.length < 2} className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-40">
          Batalkan langkah
        </button>
        <button type="button" onClick={giveUp} disabled={done} className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-40">
          Menyerah
        </button>
        <button type="button" onClick={start} className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] hover:border-[var(--accent)]">
          Ganti soal
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {KEY_ROWS.map((row, i) => (
          <div key={row} className="flex justify-center gap-1">
            {i === 2 && <Key wide label="↵" onPress={submit} />}
            {[...row].map((ch) => (
              <Key key={ch} label={ch} onPress={() => type(ch)} />
            ))}
            {i === 2 && <Key wide label="⌫" onPress={back} />}
          </div>
        ))}
      </div>
    </div>
  );
}

type Tone = "start" | "plain" | "win" | "input" | "goal" | "hint";

const TONE: Record<Tone, string> = {
  start: "border-[var(--dim)] bg-[var(--card)] text-[var(--fg)]",
  plain: "border-[var(--line)] bg-[var(--card)] text-[var(--fg)]",
  win: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  input: "border-[var(--dim)] text-[var(--fg)]",
  goal: "border-dashed border-[var(--accent)] text-[var(--accent)]",
  hint: "border-dashed border-[var(--line)] text-[var(--dim)]",
};

// Satu kata; huruf yang berubah dari kata sebelumnya diberi warna aksen.
function Word({ word, prev, tone }: { word: string; prev: string | null; tone: Tone }) {
  return (
    <div className="flex gap-1.5">
      {Array.from({ length: 4 }, (_, i) => {
        const ch = word[i]?.trim() ?? "";
        const changed = prev !== null && ch !== "" && ch !== prev[i];
        return (
          <span
            key={i}
            className={
              "grid size-12 place-content-center rounded-md border-2 text-2xl font-semibold uppercase " +
              TONE[tone] +
              (changed && tone !== "win" ? " !border-[var(--accent)] !text-[var(--accent)]" : "")
            }
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

function Key({ label, wide, onPress }: { label: string; wide?: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={
        "h-11 rounded-md border border-[var(--line)] bg-[var(--card)] text-sm font-medium uppercase text-[var(--fg)] active:bg-[var(--line)] " +
        (wide ? "w-[13%] text-base" : "w-[8.6%]")
      }
    >
      {label}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-12 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

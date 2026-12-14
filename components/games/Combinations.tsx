"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import { ROUND_SECONDS, makeRound, scoreWord, shuffled, type Round } from "@/lib/combinations";

const BEST_KEY = "combinations-best";

export default function Combinations() {
  const [round, setRound] = useState<Round | null>(null);
  const [tiles, setTiles] = useState<string[]>([]);
  // Indeks ubin yang sedang dipakai, urut sesuai ketikan.
  const [sel, setSel] = useState<number[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [msg, setMsg] = useState("");
  const [left, setLeft] = useState(ROUND_SECONDS);
  const [phase, setPhase] = useState<"idle" | "play" | "done">("idle");
  const endAt = useRef(0);

  const prepare = useCallback(() => {
    const r = makeRound();
    setRound(r);
    setTiles(r.tiles);
    setSel([]);
    setFound([]);
    setScore(0);
    setMsg("");
    setLeft(ROUND_SECONDS);
    setPhase("idle");
  }, []);

  useEffect(() => {
    setBest(Number(store.get(BEST_KEY)) || 0);
    prepare();
  }, [prepare]);

  const begin = () => {
    endAt.current = Date.now() + ROUND_SECONDS * 1000;
    setLeft(ROUND_SECONDS);
    setPhase("play");
  };

  const scoreRef = useRef(0);
  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  // Waktu habis: simpan rekor dan kirim ke papan skor.
  const finish = useCallback(() => {
    const s = scoreRef.current;
    setPhase("done");
    setSel([]);
    if (s > (Number(store.get(BEST_KEY)) || 0)) {
      setBest(s);
      store.set(BEST_KEY, String(s));
    }
    if (s > 0) reportScore("combinations", s);
  }, []);

  // Hitung mundur; selesai saat waktu habis.
  useEffect(() => {
    if (phase !== "play") return;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) finish();
    }, 250);
    return () => clearInterval(id);
  }, [phase, finish]);
  const word = sel.map((i) => tiles[i]).join("");

  const submit = useCallback(() => {
    if (!round || phase !== "play") return;
    const w = word;
    setSel([]);
    if (w.length < 4) return setMsg("Minimal 4 huruf");
    if (found.includes(w)) return setMsg("Sudah ditemukan");
    if (!round.words.includes(w)) return setMsg("Tidak ada di daftar kata");
    const pts = scoreWord(w);
    setFound([...found, w]);
    setScore((s) => s + pts);
    setMsg(w.length === 6 ? `Semua huruf terpakai! +${pts}` : `Bagus! +${pts}`);
    if (w.length === 6) void fire(false, () => {});
  }, [found, phase, round, word]);

  const tap = useCallback(
    (i: number) => {
      if (phase !== "play") return;
      setMsg("");
      setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
    },
    [phase],
  );
  const back = useCallback(() => setSel((s) => s.slice(0, -1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || phase !== "play") return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") return submit();
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) {
        const ch = e.key.toLowerCase();
        const i = tiles.findIndex((t, k) => t === ch && !sel.includes(k));
        if (i >= 0) tap(i);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, phase, sel, submit, tap, tiles]);

  const shuffle = () => {
    // Acak posisi ubin; pilihan dikosongkan agar indeks tidak kacau.
    setTiles((t) => shuffled(t));
    setSel([]);
  };

  const full = round?.base;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Combinations</div>
          <div className="text-xs text-[var(--dim)]">Gabungkan huruf jadi kata</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Waktu" value={`${left}s`} />
          <Stat label="Skor" value={String(score)} />
          <Stat label="Terbaik" value={String(best)} />
        </div>
      </div>

      <div className="flex h-9 items-center justify-center font-display text-2xl uppercase tracking-widest text-[var(--fg)]">
        {word || <span className="text-sm normal-case tracking-normal text-[var(--dim)]">{msg || "Ketuk huruf untuk menyusun kata"}</span>}
      </div>
      {word && <p className="-mt-2 text-center text-xs text-[var(--dim)]">{msg}</p>}

      <div className="grid grid-cols-6 gap-2">
        {tiles.map((t, i) => {
          const on = sel.includes(i);
          return (
            <button
              key={i}
              type="button"
              disabled={phase !== "play"}
              onClick={() => tap(i)}
              className={
                "flex aspect-square items-center justify-center rounded-xl border font-display text-2xl uppercase transition-transform active:scale-90 " +
                (on
                  ? "border-[var(--line)] bg-transparent text-[var(--dim)] opacity-40"
                  : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)]")
              }
            >
              {t}
            </button>
          );
        })}
      </div>

      {phase === "idle" && (
        <button type="button" onClick={begin} className="rounded-lg bg-[var(--accent)] px-4 py-3 font-medium text-[var(--bg)]">
          Mulai ({ROUND_SECONDS} detik)
        </button>
      )}
      {phase === "play" && (
        <div className="flex justify-center gap-2 text-xs">
          <button type="button" onClick={back} className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)]">
            Hapus
          </button>
          <button type="button" onClick={shuffle} className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)]">
            Acak
          </button>
          <button type="button" onClick={submit} className="rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-[var(--bg)]">
            Masuk
          </button>
        </div>
      )}
      {phase === "done" && (
        <div className="rounded-lg border border-[var(--line)] p-3 text-center text-sm text-[var(--fg)]">
          Waktu habis! Skor {score} · {found.length}/{round?.words.length ?? 0} kata
          <div className="mt-1 text-xs uppercase text-[var(--dim)]">Kata penuh: {full}</div>
        </div>
      )}

      <div className="max-h-24 overflow-y-auto rounded-lg border border-[var(--line)] p-2 text-xs uppercase text-[var(--fg)]">
        {found.length ? found.join(" · ") : <span className="normal-case text-[var(--dim)]">Belum ada kata</span>}
      </div>

      <p className="text-center text-xs text-[var(--dim)]">
        4 huruf = 1 poin · 5 = 2 · 6 = 4 + bonus 5
        {" · "}
        <button onClick={prepare} className="underline underline-offset-4 hover:text-[var(--fg)]">
          Ronde baru
        </button>
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-12 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}



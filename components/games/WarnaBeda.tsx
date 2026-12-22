"use client";

// Warna Beda: sembilan kotak, delapan berwarna sama dan satu sedikit berbeda.
// Tiap jawaban benar menaikkan level, dan selisih warna kotak yang beda
// menyusut terus sampai hampir tidak kelihatan. Salah = sesi selesai.
//
// Warna dan posisi kotak dibuat di lib/kotakwarna.ts (murni, ada tesnya), jadi
// komponen ini hanya mengurus level, skor, dan tampilan.
import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { boardSeed, CELLS, makeKotak, MAX_RUN_LEVEL, type KotakFeedback } from "@/lib/kotakwarna";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";

const BEST_KEY = "warnabeda-best";
const NEXT_DELAY = 380;

type Phase = "start" | "playing" | "over";
/** Papan yang tampil. odd = null: ronde tersegel, jawabannya masih di server. */
type Board = { level: number; colors: string[]; odd: number | null };

/** Ronde tersegel: papan tiap level dari server, kotak yang beda dinilai server. */
const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;
const isColors = (c: unknown): c is string[] => Array.isArray(c) && c.length === CELLS && c.every((x) => typeof x === "string");
const localBoard = (seed: number, level: number): Board => {
  const k = makeKotak(boardSeed(seed, level), level);
  return { level: k.level, colors: k.colors, odd: k.odd };
};

export default function WarnaBeda() {
  const [phase, setPhase] = useState<Phase>("start");
  const [board, setBoard] = useState<Board>(() => localBoard(1, 1));
  const [level, setLevel] = useState(1);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [locked, setLocked] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [starting, setStarting] = useState(false);

  const bestRef = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tiket sesi. Tersegel: papan + penilaian dari server. Offline (token null): papan level L =
  // makeKotak(boardSeed(seed lokal, L), L), tidak dikirim ke papan peringkat.
  const ticket = useRef<RunTicket | null>(null);
  const gen = useRef(0);

  useEffect(() => {
    const b = Math.max(0, Math.floor(Number(store.get(BEST_KEY))) || 0);
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const startGame = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const g = ++gen.current;
    setStarting(true);
    const t = await getTicket("warnabeda");
    if (g !== gen.current) return;
    setStarting(false);
    const v = (isSealed(t) ? t.view : null) as { c?: unknown } | null;
    if (v && isColors(v.c)) {
      ticket.current = t;
      setBoard({ level: 1, colors: v.c, odd: null });
    } else {
      ticket.current = { ...t, token: null };
      setBoard(localBoard(t.seed, 1));
    }
    setLevel(1);
    setPicked(null);
    setRevealed(false);
    setLocked(false);
    setNewBest(false);
    setErr(null);
    setPhase("playing");
  }, []);

  const finish = useCallback((lv: number) => {
    setPhase("over");
    setRevealed(true);
    if (lv > bestRef.current) {
      bestRef.current = lv;
      setBest(lv);
      setNewBest(true);
      store.set(BEST_KEY, String(lv));
      void fire(false, () => {});
    }
    // Server menilai dari pilihan di dalam token tersegel; data klien diabaikan.
    const t = ticket.current;
    if (isSealed(t) && lv <= MAX_RUN_LEVEL) void submitRun(t, {});
    ticket.current = null;
  }, []);

  /** Lanjut ke papan berikutnya setelah jeda NEXT_DELAY (pacing sebenarnya dijaga jam server). */
  const advance = (next: Board) => {
    timer.current = setTimeout(
      () => {
        setLevel(next.level);
        setBoard(next);
        setPicked(null);
        setLocked(false);
      },
      NEXT_DELAY,
    );
  };

  const pick = (i: number) => {
    if (phase !== "playing" || locked) return;
    setPicked(i);
    setLocked(true);
    setErr(null);
    const t = ticket.current;
    if (!isSealed(t)) {
      if (i !== board.odd) finish(level);
      else advance(localBoard(t?.seed ?? 0, level + 1));
      return;
    }
    // Tersegel: benar/salah + papan berikutnya hanya dari server. Gagal = pilihan tidak dihitung.
    const g = gen.current;

    void stepRun(t, i).then((res) => {
      if (g !== gen.current) return;
      const fb = res.ok ? (res.feedback as KotakFeedback | null) : null;
      if (!res.ok || (fb?.ok !== 0 && fb?.ok !== 1)) {
        setErr(stepError(res.ok ? "bad-reply" : res.reason));
        setPicked(null);
        setLocked(false);
        return;
      }
      if (fb.ok === 0) {
        setBoard((b) => ({ ...b, odd: fb.odd }));
        finish(level);
        return;
      }
      setBoard((b) => ({ ...b, odd: i }));
      if (res.done || !isColors(fb.c)) finish(level);
      else advance({ level: fb.lv ?? level + 1, colors: fb.c, odd: null });
    });
  };

  const cellState = (i: number) =>
    phase === "over" && revealed && i === board.odd
      ? "ring-4 ring-emerald-500 ring-offset-2 ring-offset-[var(--bg)]"
      : picked === i
        ? board.odd === null
          ? "ring-2 ring-[var(--accent)]"
          : i === board.odd
            ? "ring-2 ring-emerald-500"
            : "ring-2 ring-red-500"
        : "";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Warna Beda</div>
          <div className="text-xs text-[var(--dim)]">Sembilan kotak, satu warnanya beda</div>
        </div>
        <div className="flex items-center gap-2">
          <Stat label="Level" value={String(level)} />
          <Stat label="Terbaik" value={best > 0 ? String(best) : "–"} />
        </div>
      </div>

      <div className="relative w-full">
        <div
          className="grid aspect-square w-full grid-cols-3 gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-sm sm:gap-3 sm:p-3"
          role="group"
          aria-label="Sembilan kotak warna"
        >
          {Array.from({ length: CELLS }, (_, i) => (
            <button
              key={`${board.level}-${i}`}
              type="button"
              onClick={() => pick(i)}
              disabled={phase !== "playing" || locked}
              aria-label={`Kotak ${i + 1}`}
              className={
                "aspect-square rounded-xl shadow-inner transition-transform duration-150 active:scale-95 disabled:cursor-default " +
                cellState(i)
              }
              style={{ backgroundColor: board.colors[i] }}
            />
          ))}
        </div>

        {phase === "start" && (
          <div className="absolute inset-0 grid place-content-center gap-3 rounded-2xl bg-[var(--card)]/85 p-6 text-center backdrop-blur-sm">
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Warna Beda</p>
            <p className="mx-auto max-w-xs text-xs leading-relaxed text-[var(--dim)]">
              Pilih satu kotak yang warnanya berbeda dari delapan lainnya. Tiap level benar, selisih warnanya
              dipersempit — makin lama makin mirip semua.
            </p>
            <button
              type="button"
              onClick={startGame}
              disabled={starting}
              className="justify-self-center rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
            >
              Mulai
            </button>
          </div>
        )}

      </div>

      {phase === "over" && (
        <div className="flex w-full flex-col items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 text-center">
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">Sesi selesai</p>
          <p className="font-display text-3xl tabular-nums text-[var(--fg)]">Level {level}</p>
          <p className="text-xs leading-relaxed text-[var(--dim)]">
            Kotak yang berbeda disorot hijau.
            {newBest ? " Rekor baru!" : ` Terbaikmu level ${best}.`}
          </p>
          <button
            type="button"
            onClick={startGame}
              disabled={starting}
            className="mt-1 rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            Main lagi
          </button>
        </div>
      )}

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {phase === "playing"
          ? err
            ? err
            : locked && picked !== null && board.odd === null
              ? "Memeriksa…"
              : locked && picked !== null && picked !== board.odd
                ? "Bukan itu — yang berbeda disorot."
                : locked
                  ? "Benar! Lanjut ke level berikutnya…"
                  : "Kotak mana yang warnanya berbeda?"
          : "Sembilan kotak, satu warna beda."}
      </p>

      <div className="flex w-full items-center justify-between text-xs text-[var(--dim)]">
        <span>Salah satu = sesi selesai</span>
        <button
          type="button"
          onClick={startGame}
              disabled={starting}
          className="underline underline-offset-4 hover:text-[var(--fg)]"
        >
          Ulang dari level 1
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

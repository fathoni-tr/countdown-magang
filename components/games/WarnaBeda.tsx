"use client";

// Warna Beda: sembilan kotak, delapan berwarna sama dan satu sedikit berbeda.
// Tiap jawaban benar menaikkan level, dan selisih warna kotak yang beda
// menyusut terus sampai hampir tidak kelihatan. Salah = sesi selesai.
//
// Warna dan posisi kotak dibuat di lib/kotakwarna.ts (murni, ada tesnya), jadi
// komponen ini hanya mengurus level, skor, dan tampilan.
import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { boardSeed, CELLS, makeKotak, type Kotak } from "@/lib/kotakwarna";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const BEST_KEY = "warnabeda-best";
const NEXT_DELAY = 380;
/** Level tertinggi yang masih dikirim ke papan peringkat (plafon papan). */
const MAX_RUN_LEVEL = 200;

type Phase = "start" | "playing" | "over";

export default function WarnaBeda() {
  const [phase, setPhase] = useState<Phase>("start");
  const [board, setBoard] = useState<Kotak>(() => makeKotak(1, 1));
  const [level, setLevel] = useState(1);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [locked, setLocked] = useState(false);

  const [starting, setStarting] = useState(false);

  const bestRef = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tiket sesi: papan level L = makeKotak(boardSeed(seed, L), L). picks = kotak yang dipilih tiap level.
  const ticket = useRef<RunTicket | null>(null);
  const picks = useRef<number[]>([]);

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
    setStarting(true);
    const t = await getTicket("warnabeda");
    setStarting(false);
    ticket.current = t;
    picks.current = [];
    setBoard(makeKotak(boardSeed(t.seed, 1), 1));
    setLevel(1);
    setPicked(null);
    setRevealed(false);
    setLocked(false);
    setNewBest(false);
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
    const t = ticket.current;
    if (t && lv <= MAX_RUN_LEVEL) void submitRun(t, { picks: picks.current.slice() });
  }, []);

  const pick = (i: number) => {
    if (phase !== "playing" || locked) return;
    picks.current.push(i);
    setPicked(i);
    if (i !== board.odd) {
      setLocked(true);
      finish(level);
      return;
    }

    setLocked(true);
    const nextLevel = level + 1;
    timer.current = setTimeout(() => {
      setLevel(nextLevel);
      setBoard(makeKotak(boardSeed(ticket.current?.seed ?? 0, nextLevel), nextLevel));
      setPicked(null);
      setLocked(false);
    }, NEXT_DELAY);
  };

  const cellState = (i: number) =>
    phase === "over" && revealed && i === board.odd
      ? "ring-4 ring-emerald-500 ring-offset-2 ring-offset-[var(--bg)]"
      : picked === i
        ? i === board.odd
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
          ? locked && picked !== null && picked !== board.odd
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

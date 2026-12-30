"use client";

// Bagian yang sama di kedua mode Globle (Dunia & Indonesia): alur ronde, judul, tombol zoom, dan panel tebakan.
import { useMemo, type ReactNode } from "react";
import QuestionTimer from "./QuestionTimer";
import { useGuessRun } from "@/lib/geo/useGuessRun";
import { GIVE_UP, addGuess, isGlobleF, kmLabel, type Guess } from "@/lib/globle";
import type { Verifier } from "@/lib/runs/types";

export const GREEN = "#22a55a";

type Place = { code: string; name: string; sub?: string };
type Places<T> = ReadonlyMap<string, T>;

/**
 * Ronde tersegel: jarak batas dihitung server; jawaban hanya dari umpan balik terakhir (menang/menyerah).
 * `focus` = arahkan peta ke tempat yang baru ditebak / jawabannya. `opt` = pilihan ronde (kode provinsi).
 */
export function useGloble<T extends Place>(id: string, verifier: Verifier, places: Places<T>, noun: string, focus: (c: T) => void, opt?: string) {
  const run = useGuessRun(id, verifier, isGlobleF, undefined, opt);
  const { turns, setMsg } = run;
  const order = useMemo(() => turns.map((t) => t.g).filter((g) => g !== GIVE_UP), [turns]); // urutan kronologis
  // Terurut terdekat.
  const guesses = useMemo(
    () => turns.reduce<Guess[]>((l, t) => (t.g === GIVE_UP || t.fb.f === null ? l : addGuess(l, t.g, t.fb.f)), []),
    [turns],
  );
  const exclude = useMemo(() => new Set(order), [order]);
  const locked = !run.ready || run.over || run.busy || run.dead;

  const guess = (c: T) => {
    if (locked) return;
    if (exclude.has(c.code)) return setMsg(`${c.name} sudah ditebak`);
    void run.guess(c.code).then((fb) => {
      if (!fb) return;
      focus(c);
      if (fb.won) return setMsg(`Benar! ${c.name} ketemu dalam ${order.length + 1} tebakan.`);
      const km = fb.f ?? 0;
      setMsg(km < 1 ? `${c.name} berbatasan dengan ${noun} misteri!` : `${c.name}: ${kmLabel(km, false)} dari ${noun} misteri`);
    });
  };

  const giveUp = (timeout = false) => {
    if (locked) return;
    void run.guess(GIVE_UP).then((fb) => {
      const t = typeof fb?.answer === "string" ? places.get(fb.answer) : undefined;
      if (!t) return;
      setMsg(`${timeout ? "Waktu habis! " : ""}Jawabannya: ${t.name}`);
      focus(t);
    });
  };

  return { run, order, guesses, exclude, locked, guess, giveUp };
}

type Game<T extends Place> = ReturnType<typeof useGloble<T>>;

export function GlobleHeader({ sub, run }: { sub: string; run: Game<Place>["run"] }) {
  return (
    <div className="flex w-full items-center justify-between gap-2 text-left">
      <div>
        <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Globle</div>
        <div className="text-xs text-[var(--dim)]">{sub}</div>
      </div>
      <div className="text-right text-xs text-[var(--dim)]">
        Menang <b className="font-display text-sm text-[var(--fg)]">{run.wins}</b>
        {run.best > 0 && (
          <>
            {" · "}Terbaik <b className="font-display text-sm text-[var(--fg)]">{run.best}</b>
          </>
        )}
      </div>
    </div>
  );
}

/** Waktu per tebakan; habis = ronde selesai dan jawabannya dibuka. `loading` = peta belum tampil. Tinggi tetap supaya peta tidak bergeser. */
export function GlobleTimer<T extends Place>({ game, loading }: { game: Game<T>; loading: boolean }) {
  const { ready, over, dead, busy, askedAt } = game.run;
  return (
    <div className="h-5 w-full">
      {ready && !over && !dead && <QuestionTimer key={askedAt} since={askedAt} paused={busy || loading} onExpire={() => game.giveUp(true)} />}
    </div>
  );
}

const btn = "rounded-lg border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)]";

export function MapButtons({ zoomBy }: { zoomBy: (f: number) => void }) {
  return (
    <div className="absolute bottom-3 right-3 flex flex-col gap-1">
      <button type="button" onClick={() => zoomBy(1.4)} aria-label="Perbesar" className={`${btn} h-8 w-8 text-lg leading-none`}>
        +
      </button>
      <button type="button" onClick={() => zoomBy(1 / 1.4)} aria-label="Perkecil" className={`${btn} h-8 w-8 text-lg leading-none`}>
        −
      </button>
    </div>
  );
}

const primary = "mt-1 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]";

/** Hasil / input (children), pesan, daftar tebakan terdekat dulu, dan tombol menyerah. */
export function GloblePanel<T extends Place>({
  game,
  places,
  noun,
  color,
  onFocus,
  className = "",
  next,
  children,
}: {
  game: Game<T>;
  places: Places<T>;
  noun: string;
  color: (km: number) => string;
  onFocus: (c: T) => void;
  className?: string;
  /** Langkah setelah ronde selesai, menggantikan "Main lagi" sebagai tombol utama. `only` = tanpa "Main lagi". */
  next?: { text: string; go: () => void; only?: boolean };
  children: ReactNode;
}) {
  const { run, order, guesses } = game;
  const { ready, over, won, busy, dead, msg, answer } = run;
  const target = answer ? places.get(answer) : undefined;
  const latest = order[order.length - 1];

  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      {over && target ? (
        <div className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          <div className="text-sm text-[var(--dim)]">{won ? `Ketemu dalam ${order.length} tebakan!` : "Jawabannya:"}</div>
          <div className="font-display text-xl text-[var(--fg)]">{target.name}</div>
          {target.sub && <div className="text-xs text-[var(--dim)]">{target.sub}</div>}
          {next && (
            <button type="button" onClick={next.go} className={primary}>
              {next.text}
            </button>
          )}
          {!next?.only && (
            <button
              type="button"
              onClick={() => void run.newGame()}
              className={next ? "mt-1 text-sm text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]" : primary}
            >
              Main lagi
            </button>
          )}
        </div>
      ) : (
        children
      )}

      <p className="min-h-5 text-sm text-[var(--dim)]" aria-live="polite">
        {msg ||
          (busy
            ? "Menilai tebakan…"
            : ready && !over
              ? order.length
                ? `${order.length} tebakan`
                : `Tebak ${noun} mana saja untuk mulai`
              : !ready
                ? "Menyiapkan soal…"
                : "")}
      </p>
      {(dead || run.failed) && (
        <button type="button" onClick={() => void run.newGame()} className="self-start text-sm text-[var(--accent)] underline underline-offset-4">
          Mulai ronde baru
        </button>
      )}

      {guesses.length > 0 && (
        <ol className="flex max-h-72 flex-col gap-1 overflow-auto pr-1 text-left" aria-label="Tebakan, terdekat di atas">
          {guesses.map((g) => {
            const c = places.get(g.code)!;
            const hit = g.code === answer;
            return (
              <li key={g.code}>
                <button
                  type="button"
                  onClick={() => onFocus(c)}
                  title={`Tunjukkan ${noun} ini di peta`}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${
                    g.code === latest ? "border-[var(--accent)]" : "border-[var(--line)]"
                  } bg-[var(--card)] text-[var(--fg)]`}
                >
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-[var(--line)]" style={{ background: hit ? GREEN : color(g.km) }} />
                  <span className="min-w-0 flex-1 truncate text-left">{c.name}</span>
                  <span className="shrink-0 tabular-nums text-[var(--dim)]">{kmLabel(g.km, hit)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {!over && ready && (
        <button type="button" onClick={() => game.giveUp()} disabled={busy || dead} className={`${btn} self-start px-3 py-1.5 text-xs text-[var(--dim)]`}>
          Menyerah
        </button>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CountryInput from "./CountryInput";
import { fire } from "@/lib/confetti";
import { byCode, type Country } from "@/lib/geo/countries";
import { direction8, flagUrl, guessRow } from "@/lib/geo/guess";
import { MAX_GUESSES, TILES, flagleFromSeed, isOver, isWon, parseFlagle, revealed, type FlagleState } from "@/lib/flagle";
import { savedTicket } from "@/lib/geo/run";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const WINS_KEY = "flagle-wins";
const BEST_KEY = "flagle-best";
const GAME_KEY = "flagle-game";
const GREEN = "#22a55a";
const GAME = "flagle";

const km = (n: number) => `${Math.round(n).toLocaleString("id-ID")} km`;

/** Bendera dengan cadangan kode negara bila gambar gagal dimuat. */
function Flag({ code, name, plain }: { code: string; name: string; plain: boolean }) {
  const [bad, setBad] = useState(false);
  if (bad) {
    return (
      <div
        className="absolute inset-0 flex items-center justify-center bg-[var(--card)] font-display text-4xl tracking-[0.3em] text-[var(--dim)]"
        role="img"
        aria-label={plain ? `Bendera ${name}` : "Bendera negara misteri"}
      >
        {code}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={flagUrl(code, 640)}
      alt={plain ? `Bendera ${name}` : "Bendera negara misteri"}
      width={640}
      height={427}
      draggable={false}
      onError={() => setBad(true)}
      className="absolute inset-0 h-full w-full select-none object-contain"
    />
  );
}

export default function Flagle() {
  const [game, setGame] = useState<FlagleState | null>(null);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  // Tiket ronde: soal = flagleFromSeed(ticket.seed) supaya server bisa memeriksa tebakan.
  const ticket = useRef<RunTicket>(localTicket(GAME));
  const req = useRef(0);

  const target = game ? byCode.get(game.code) ?? null : null;
  const won = !!game && isWon(game);
  const over = !!game && isOver(game);
  const exclude = useMemo(() => new Set(game?.guesses ?? []), [game]);
  const open = useMemo(() => (game ? revealed(game) : new Set<number>()), [game]);

  const start = useCallback(async () => {
    const id = ++req.current;
    setWins(Number(store.get(WINS_KEY)) || 0);
    const rawBest = store.get(BEST_KEY);
    setBest(rawBest === null ? null : Number(rawBest) || null);
    setMsg("");
    const raw = store.get(GAME_KEY);
    const saved = parseFlagle(raw);
    // Permainan yang sudah selesai tidak dipulihkan, supaya skor tidak dihitung dua kali.
    if (saved && !isOver(saved)) {
      // Tiket hanya dipakai lagi kalau cocok dengan soalnya; kalau tidak, ronde ini tidak dikirim.
      const t = savedTicket(raw, GAME);
      ticket.current = t && flagleFromSeed(t.seed).code === saved.code ? t : localTicket(GAME);
      setGame(saved);
      return;
    }
    // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
    setGame(null);
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    setGame(flagleFromSeed(t.seed));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start();
  }, [start]);

  const guess = (c: Country) => {
    if (!game || !target || over) return;
    if (game.guesses.includes(c.code)) return setMsg(`${c.name} sudah ditebak`);
    const next: FlagleState = { ...game, guesses: [...game.guesses, c.code] };
    setGame(next);
    if (c.code === game.code) {
      const w = wins + 1;
      const b = best === null ? next.guesses.length : Math.min(best, next.guesses.length);
      setWins(w);
      setBest(b);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      store.set(GAME_KEY, "");
      void submitRun(ticket.current, { guesses: next.guesses });
      setMsg(`Benar! Ketemu dalam ${next.guesses.length} tebakan.`);
      void fire(false, () => {});
    } else if (next.guesses.length >= MAX_GUESSES) {
      store.set(GAME_KEY, "");
      setMsg(`Kesempatan habis. Jawabannya ${target.name}.`);
    } else {
      store.set(GAME_KEY, JSON.stringify({ ...next, ticket: ticket.current }));
      setMsg("");
    }
  };

  const rows = target ? game?.guesses.map((g) => ({ c: byCode.get(g)!, ...guessRow(byCode.get(g)!, target) })) ?? [] : [];
  const hint = !over && (game?.guesses.length ?? 0) >= 3;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Flagle</div>
          <div className="text-xs text-[var(--dim)]">Tebak negara dari bendera yang masih tertutup</div>
        </div>
        <div className="shrink-0 text-right text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
          {best !== null && (
            <>
              {" · "}Terbaik <b className="font-display text-sm text-[var(--fg)]">{best}</b> tebakan
            </>
          )}
        </div>
      </div>

      <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-sm">
        <div className="relative aspect-[3/2] w-full overflow-hidden rounded-xl bg-[var(--bg)]">
          {target ? <Flag key={target.code} code={target.code} name={target.name} plain={over} /> : null}
          {target ? (
            <div className="absolute inset-0 grid grid-cols-2 grid-rows-3" aria-hidden>
              {Array.from({ length: TILES }, (_, i) =>
                open.has(i) ? (
                  <div key={i} />
                ) : (
                  <div key={i} className="flex items-center justify-center border border-[var(--line)] bg-[var(--card)]">
                    <span className="select-none font-display text-xl text-[var(--dim)] opacity-70">?</span>
                  </div>
                ),
              )}
            </div>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-[var(--dim)]">Memuat bendera…</div>
          )}
        </div>

        {hint && target && (
          <div className="mt-2 rounded-lg border border-dashed border-[var(--line)] px-3 py-1.5 text-center text-xs text-[var(--dim)]">
            Petunjuk: negara ini ada di <b className="text-[var(--fg)]">{target.region}</b>
          </div>
        )}
      </div>

      <div className="grid w-full gap-1.5" aria-label="Daftar tebakan">
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const r = rows[i];
          if (!r) return <div key={i} className="h-9 rounded-lg border border-dashed border-[var(--line)]" />;
          const hit = r.km === 0;
          const cell = "flex h-9 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums";
          const tone = hit ? "border-transparent text-white" : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)]";
          const bg = hit ? { background: GREEN } : undefined;
          return (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.5rem_3.25rem] gap-1.5">
              <div className={`${cell} ${tone} justify-start truncate px-3`} style={bg}>
                <span className="truncate">{r.c.name}</span>
              </div>
              <div className={`${cell} ${tone}`} style={bg}>
                {km(r.km)}
              </div>
              <div className={`${cell} ${tone}`} style={bg} aria-label={hit ? "Tepat" : `Arah ${direction8(r.deg)}`} title={hit ? "Tepat" : direction8(r.deg)}>
                {hit ? (
                  <span aria-hidden>🎉</span>
                ) : (
                  <svg viewBox="0 0 24 24" className="h-5 w-5" style={{ transform: `rotate(${r.deg}deg)` }} aria-hidden>
                    <path d="M12 3 5 11h4.5v10h5V11H19Z" fill="currentColor" />
                  </svg>
                )}
              </div>
              <div className={`${cell} ${tone}`} style={bg}>
                {r.pct}%
              </div>
            </div>
          );
        })}
      </div>

      {over && target ? (
        <div className="flex w-full flex-col items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          <div className="text-sm text-[var(--dim)]">{won ? `Benar! ${game?.guesses.length} tebakan.` : "Jawabannya:"}</div>
          <div className="font-display text-xl text-[var(--fg)]">{target.name}</div>
          <div className="text-xs text-[var(--dim)]">
            Ibu kota {target.capital} · {target.region}
          </div>
          <button
            type="button"
            onClick={() => void start()}
            className="mt-1 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
          >
            Main lagi
          </button>
        </div>
      ) : (
        <CountryInput onPick={guess} exclude={exclude} disabled={!target} onError={setMsg} placeholder="Ketik nama negara…" />
      )}

      <p className="min-h-5 text-center text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (target && !over ? `Tebakan ${(game?.guesses.length ?? 0) + 1} dari ${MAX_GUESSES}` : "")}
      </p>
    </div>
  );
}

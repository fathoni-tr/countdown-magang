"use client";

import { useMemo } from "react";
import CountryInput from "./CountryInput";
import { byCode, type Country } from "@/lib/geo/countries";
import { direction8 } from "@/lib/geo/map";
import { useGuessRun } from "@/lib/geo/useGuessRun";
import { MAX_GUESSES, SIL_H as H, SIL_W as W, WORLDLE, isRow, isSilhouette } from "@/lib/worldle";

const GREEN = "#22a55a";
const GAME = "worldle";

const km = (n: number) => `${Math.round(n).toLocaleString("id-ID")} km`;

export default function Worldle() {
  // Ronde tersegel: siluet (view) & umpan balik dari server; jawaban hanya dari umpan balik terakhir.
  const run = useGuessRun(GAME, WORLDLE, isRow, isSilhouette);
  const { ready, failed, turns, over, won, wins, best, msg, setMsg, busy, dead } = run;
  const silhouette = ready && isSilhouette(run.view) ? run.view : null;
  const target = run.answer ? byCode.get(run.answer) ?? null : null;
  const exclude = useMemo(() => new Set(turns.map((t) => t.g)), [turns]);

  const guess = (c: Country) => {
    if (!ready || over || busy) return;
    if (exclude.has(c.code)) return setMsg(`${c.name} sudah ditebak`);
    void run.guess(c.code).then((fb) => {
      if (!fb) return;
      if (fb.won) setMsg(`Benar! Ketemu dalam ${turns.length + 1} tebakan.`);
      else if (fb.done) setMsg("Kesempatan habis.");
    });
  };

  const rows = turns.map((t) => ({ c: byCode.get(t.g)!, hit: t.fb.won, ...t.fb.f }));

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Worldle</div>
          <div className="text-xs text-[var(--dim)]">Tebak negara dari siluetnya</div>
        </div>
        <div className="text-right text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
          {best > 0 && (
            <>
              {" · "}Terbaik <b className="font-display text-sm text-[var(--fg)]">{best}</b>
            </>
          )}
        </div>
      </div>

      <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-sm">
        <svg viewBox={`0 0 ${W} ${H}`} className="aspect-[3/2] w-full" role="img" aria-label="Siluet negara misteri">
          {silhouette ? (
            <path d={silhouette} fill={won ? GREEN : "var(--fg)"} stroke={won ? GREEN : "var(--fg)"} strokeWidth={0.6} strokeLinejoin="round" />
          ) : (
            <text x={W / 2} y={H / 2} textAnchor="middle" dominantBaseline="middle" fontSize={13} fill="var(--dim)">
              {failed ? "Gagal memuat soal. Coba muat ulang." : "Menyiapkan soal…"}
            </text>
          )}
        </svg>
      </div>

      <div className="grid w-full gap-1.5" aria-label="Daftar tebakan">
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const r = rows[i];
          if (!r) {
            return <div key={i} className="h-9 rounded-lg border border-dashed border-[var(--line)]" />;
          }
          const hit = r.hit;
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
          <div className="text-sm text-[var(--dim)]">{won ? "Kamu benar!" : "Jawabannya:"}</div>
          <div className="font-display text-xl text-[var(--fg)]">{target.name}</div>
          <div className="text-xs text-[var(--dim)]">
            Ibu kota {target.capital} · {target.region}
          </div>
          <button
            type="button"
            onClick={() => void run.newGame()}
            className="mt-1 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
          >
            Main lagi
          </button>
        </div>
      ) : (
        <CountryInput onPick={guess} exclude={exclude} disabled={!ready || busy || dead} onError={setMsg} />
      )}

      <p className="min-h-5 text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (busy ? "Menilai tebakan…" : ready && !over ? `Tebakan ${turns.length + 1} dari ${MAX_GUESSES}` : "")}
      </p>
      {(dead || failed) && (
        <button type="button" onClick={() => void run.newGame()} className="text-sm text-[var(--accent)] underline underline-offset-4">
          Mulai ronde baru
        </button>
      )}
    </div>
  );
}

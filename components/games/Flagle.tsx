"use client";

import { useMemo, useState } from "react";
import CountryInput from "./CountryInput";
import { byCode, type Country } from "@/lib/geo/countries";
import { direction8, flagUrl } from "@/lib/geo/guess";
import { useGuessRun } from "@/lib/geo/useGuessRun";
import { FLAGLE, MAX_GUESSES, TILES, flagleFromSeed, isFlagleF } from "@/lib/flagle";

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
  // Ronde tersegel: ubin terbuka (potongan gambar) & umpan balik dari server; bendera utuh baru tampil
  // setelah ronde selesai (jawaban dari umpan balik terakhir). Tiket lokal: bendera dari seed lokal.
  const run = useGuessRun(GAME, FLAGLE, isFlagleF);
  const { ready, turns, over, won, wins, best, msg, setMsg, busy, dead } = run;
  const target = run.answer ? byCode.get(run.answer) ?? null : null;
  const localCode = run.local !== null ? flagleFromSeed(run.local).code : null;
  // Bendera utuh di bawah ubin: setelah selesai, atau selama main offline (soal dari seed lokal).
  const flag = target ?? (localCode ? byCode.get(localCode) ?? null : null);
  const exclude = useMemo(() => new Set(turns.map((t) => t.g)), [turns]);
  const tiles = useMemo(() => {
    const m = new Map<number, string | null>();
    for (const t of turns) if (t.fb.f.tile !== undefined) m.set(t.fb.f.tile, t.fb.f.src ?? null);
    return m;
  }, [turns]);
  const hint = over ? undefined : [...turns].reverse().find((t) => t.fb.f.hint)?.fb.f.hint;

  const guess = (c: Country) => {
    if (!ready || over || busy) return;
    if (exclude.has(c.code)) return setMsg(`${c.name} sudah ditebak`);
    void run.guess(c.code).then((fb) => {
      if (!fb) return;
      const name = typeof fb.answer === "string" ? byCode.get(fb.answer)?.name : "";
      if (fb.won) setMsg(`Benar! Ketemu dalam ${turns.length + 1} tebakan.`);
      else if (fb.done) setMsg(`Kesempatan habis. Jawabannya ${name}.`);
    });
  };

  const rows = turns.map((t) => ({ c: byCode.get(t.g)!, hit: t.fb.won, ...t.fb.f }));

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Flagle</div>
          <div className="text-xs text-[var(--dim)]">Tebak negara dari bendera yang masih tertutup</div>
        </div>
        <div className="shrink-0 text-right text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
          {best > 0 && (
            <>
              {" · "}Terbaik <b className="font-display text-sm text-[var(--fg)]">{best}</b> tebakan
            </>
          )}
        </div>
      </div>

      <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-sm">
        <div className="relative aspect-[3/2] w-full overflow-hidden rounded-xl bg-[var(--bg)]">
          {ready ? (
            <>
              {flag && <Flag key={flag.code} code={flag.code} name={flag.name} plain={over} />}
              {!over && (
                <div className="absolute inset-0 grid grid-cols-2 grid-rows-3" aria-hidden>
                  {Array.from({ length: TILES }, (_, i) => {
                    const src = tiles.get(i);
                    if (src === undefined)
                      return (
                        <div key={i} className="flex items-center justify-center border border-[var(--line)] bg-[var(--card)]">
                          <span className="select-none font-display text-xl text-[var(--dim)] opacity-70">?</span>
                        </div>
                      );
                    // Tiket lokal: bendera utuh sudah di bawah. Tersegel: potongan dari server (null = gagal dimuat).
                    if (flag) return <div key={i} />;
                    return src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={i} src={src} alt="" draggable={false} className="h-full w-full select-none object-fill" />
                    ) : (
                      <div key={i} className="flex items-center justify-center text-xs text-[var(--dim)]">
                        gagal dimuat
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-[var(--dim)]">
              {run.failed ? "Gagal memuat soal. Coba muat ulang." : "Memuat bendera…"}
            </div>
          )}
        </div>

        {hint && (
          <div className="mt-2 rounded-lg border border-dashed border-[var(--line)] px-3 py-1.5 text-center text-xs text-[var(--dim)]">
            Petunjuk: negara ini ada di <b className="text-[var(--fg)]">{hint}</b>
          </div>
        )}
      </div>

      <div className="grid w-full gap-1.5" aria-label="Daftar tebakan">
        {Array.from({ length: MAX_GUESSES }, (_, i) => {
          const r = rows[i];
          if (!r) return <div key={i} className="h-9 rounded-lg border border-dashed border-[var(--line)]" />;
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
          <div className="text-sm text-[var(--dim)]">{won ? `Benar! ${turns.length} tebakan.` : "Jawabannya:"}</div>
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
        <CountryInput onPick={guess} exclude={exclude} disabled={!ready || busy || dead} onError={setMsg} placeholder="Ketik nama negara…" />
      )}

      <p className="min-h-5 text-center text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (busy ? "Menilai tebakan…" : ready && !over ? `Tebakan ${turns.length + 1} dari ${MAX_GUESSES}` : "")}
      </p>
      {(dead || run.failed) && (
        <button type="button" onClick={() => void run.newGame()} className="text-sm text-[var(--accent)] underline underline-offset-4">
          Mulai ronde baru
        </button>
      )}
    </div>
  );
}

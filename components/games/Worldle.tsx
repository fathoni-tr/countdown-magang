"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoCentroid, geoMercator, geoPath } from "d3-geo";
import CountryInput from "./CountryInput";
import { fire } from "@/lib/confetti";
import { byCode, type Country } from "@/lib/geo/countries";
import { direction8, loadWorld, mainShape, type World } from "@/lib/geo/map";
import { savedTicket } from "@/lib/geo/run";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { MAX_GUESSES, parseSaved, rowFor, worldleAnswer } from "@/lib/worldle";

const WINS_KEY = "worldle-wins";
const BEST_KEY = "worldle-best";
const GAME_KEY = "worldle-game";
const W = 300;
const H = 200;
const GREEN = "#22a55a";
const GAME = "worldle";

const km = (n: number) => `${Math.round(n).toLocaleString("id-ID")} km`;

export default function Worldle() {
  const [world, setWorld] = useState<World | null>(null);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);
  const [msg, setMsg] = useState("");
  // Tiket ronde: soal = worldleAnswer(ticket.seed) supaya server bisa memeriksa tebakan.
  const ticket = useRef<RunTicket>(localTicket(GAME));
  const req = useRef(0);

  const target = code ? byCode.get(code) ?? null : null;
  const won = !!code && guesses.includes(code);
  const over = won || guesses.length >= MAX_GUESSES;
  const exclude = useMemo(() => new Set(guesses), [guesses]);

  const save = (c: string, g: string[]) => store.set(GAME_KEY, JSON.stringify({ code: c, guesses: g, ticket: ticket.current }));

  // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
  const newGame = useCallback(async () => {
    const id = ++req.current;
    setCode(null);
    setGuesses([]);
    setMsg("");
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    const c = worldleAnswer(t.seed);
    setCode(c);
    save(c, []);
  }, []);

  // Peta dimuat setelah mount (chunk terpisah); soal dibuat di klien.
  useEffect(() => {
    let alive = true;
    loadWorld()
      .then((w) => {
        if (!alive) return;
        setWorld(w);
        setWins(Number(store.get(WINS_KEY)) || 0);
        setBest(Number(store.get(BEST_KEY)) || 0);
        const raw = store.get(GAME_KEY);
        const saved = parseSaved(raw, (c) => byCode.has(c));
        if (saved && w.shapes.has(saved.code) && saved.guesses.length <= MAX_GUESSES) {
          // Tiket hanya dipakai lagi kalau cocok dengan soalnya; kalau tidak, ronde ini tidak dikirim.
          const t = savedTicket(raw, GAME);
          ticket.current = t && worldleAnswer(t.seed) === saved.code ? t : localTicket(GAME);
          setCode(saved.code);
          setGuesses(saved.guesses);
        } else void newGame();
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [newGame]);

  // Siluet: bentuk utama negara, diproyeksikan Mercator dengan meridian tengah di negara itu.
  const silhouette = useMemo(() => {
    const shape = world && code ? world.shapes.get(code) : null;
    if (!shape) return null;
    const s = mainShape(shape);
    const proj = geoMercator()
      .rotate([-geoCentroid(s)[0], 0])
      .fitExtent([[14, 14], [W - 14, H - 14]], s);
    return geoPath(proj)(s);
  }, [world, code]);

  const guess = (c: Country) => {
    if (!target || over) return;
    if (guesses.includes(c.code)) return setMsg(`${c.name} sudah ditebak`);
    const next = [...guesses, c.code];
    setGuesses(next);
    save(target.code, next);
    if (c.code === target.code) {
      const w = wins + 1;
      const b = best ? Math.min(best, next.length) : next.length;
      setWins(w);
      setBest(b);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      void submitRun(ticket.current, { guesses: next });
      setMsg(`Benar! Ketemu dalam ${next.length} tebakan.`);
      void fire(false, () => {});
    } else if (next.length >= MAX_GUESSES) {
      setMsg("Kesempatan habis.");
    } else {
      setMsg("");
    }
  };

  const rows = target ? guesses.map((g) => ({ c: byCode.get(g)!, ...rowFor(byCode.get(g)!, target) })) : [];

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
              {failed ? "Gagal memuat peta. Coba muat ulang." : world ? "Menyiapkan soal…" : "Memuat peta…"}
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
          <div className="text-sm text-[var(--dim)]">{won ? "Kamu benar!" : "Jawabannya:"}</div>
          <div className="font-display text-xl text-[var(--fg)]">{target.name}</div>
          <div className="text-xs text-[var(--dim)]">
            Ibu kota {target.capital} · {target.region}
          </div>
          <button
            type="button"
            onClick={() => void newGame()}
            className="mt-1 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
          >
            Main lagi
          </button>
        </div>
      ) : (
        <CountryInput onPick={guess} exclude={exclude} disabled={!target} onError={setMsg} />
      )}

      <p className="min-h-5 text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (target && !over ? `Tebakan ${guesses.length + 1} dari ${MAX_GUESSES}` : "")}
      </p>
    </div>
  );
}

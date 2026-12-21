"use client";

// Townle: tebak kota misteri dalam 6 tebakan. Tiap baris menunjukkan jarak,
// arah, populasi (lebih besar/kecil), negara, dan benua.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import type { City } from "@/lib/geo/cities";
import { cityByName } from "@/lib/geo/cities";
import { savedTicket } from "@/lib/geo/run";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  HINT_AFTER,
  MAX_GUESSES,
  cityRow,
  countryNameOf,
  findCity,
  fmtKm,
  hintOpen,
  parseSaved,
  searchCities,
  townleAnswer,
  type CityRow,
} from "@/lib/townle";

const WINS_KEY = "townle-wins";
const BEST_KEY = "townle-best";
const GAME_KEY = "townle-game";
const GREEN = "#22a55a";
const GAME = "townle";

/** Input autocomplete nama kota (khusus Townle). */
function CityInput({
  onPick,
  exclude,
  disabled,
  onError,
}: {
  onPick: (c: City) => void;
  exclude: Set<string>;
  disabled?: boolean;
  onError: (msg: string) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const list = useMemo(() => searchCities(q, 6, exclude), [q, exclude]);
  const show = open && !disabled && list.length > 0;

  const pick = (c: City) => {
    setQ("");
    setOpen(false);
    setHi(0);
    onPick(c);
    inputRef.current?.focus();
  };

  const submit = () => {
    if (disabled || !q.trim()) return;
    const exact = findCity(q);
    if (exact && exclude.has(exact.name)) return onError(`${exact.name} sudah ditebak`);
    const c = show ? list[Math.min(hi, list.length - 1)] : exact;
    if (c) return pick(c);
    onError("Kota tidak ada di daftar");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!list.length) return;
      e.preventDefault();
      setOpen(true);
      const d = e.key === "ArrowDown" ? 1 : -1;
      setHi((h) => (h + d + list.length) % list.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <form
      className="relative flex w-full gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        ref={inputRef}
        value={q}
        disabled={disabled}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
        placeholder="Ketik nama kota…"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-label="Nama kota"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={show ? `${id}-${hi}` : undefined}
        className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2.5 text-base text-[var(--fg)] outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)] disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={disabled || !q.trim()}
        className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
      >
        Tebak
      </button>
      {show && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--card)] py-1 text-left shadow-lg"
        >
          {list.map((c, i) => (
            <li
              key={c.name}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === hi}
              // mousedown: input belum blur saat klik, jadi pilihan tetap terdaftar.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c);
              }}
              onMouseEnter={() => setHi(i)}
              className={`cursor-pointer px-3 py-2 text-sm text-[var(--fg)] ${i === hi ? "bg-[color-mix(in_oklab,var(--accent)_16%,transparent)]" : ""}`}
            >
              {c.name}
              <span className="ml-2 text-xs text-[var(--dim)]">{countryNameOf(c)}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Keping kecil: titik berwarna + teks netral (kontras aman di dua tema). */
function Chip({ tone, children }: { tone: "ok" | "no" | "info"; children: React.ReactNode }) {
  const dot = tone === "ok" ? GREEN : tone === "no" ? "#94a3b8" : "#e9b52c";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-[11px] text-[var(--fg)]">
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />
      {children}
    </span>
  );
}

function Row({ row }: { row: CityRow }) {
  const hit = row.km === 0;
  return (
    <li
      className={`rounded-xl border px-2.5 py-2 ${hit ? "border-transparent text-white" : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)]"}`}
      style={hit ? { background: GREEN } : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{row.city.name}</div>
          <div className={`truncate text-[11px] ${hit ? "text-white/80" : "text-[var(--dim)]"}`}>{row.countryName}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
          <span className={hit ? "font-semibold" : ""}>{hit ? "Tepat!" : fmtKm(row.km)}</span>
          {hit ? (
            <span aria-hidden>🎉</span>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" style={{ transform: `rotate(${row.deg}deg)` }} aria-hidden>
              <path d="M12 3 5 11h4.5v10h5V11H19Z" fill="currentColor" />
            </svg>
          )}
          <span className={hit ? "text-white/80" : "text-[var(--dim)]"}>{row.pct}%</span>
        </div>
      </div>
      {!hit && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          <Chip tone={row.sameCountry ? "ok" : "no"}>Negara {row.sameCountry ? "sama" : "beda"}</Chip>
          <Chip tone={row.sameContinent ? "ok" : "no"}>Benua {row.sameContinent ? "sama" : "beda"}</Chip>
          <Chip tone="info">
            {row.pop === "naik" ? "Populasi lebih besar ↑" : row.pop === "turun" ? "Populasi lebih kecil ↓" : "Populasi sama"}
          </Chip>
        </div>
      )}
    </li>
  );
}

export default function Townle() {
  const [code, setCode] = useState<string | null>(null);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);
  const [hint, setHint] = useState(false);
  const [msg, setMsg] = useState("");
  // Tiket ronde: soal = townleAnswer(ticket.seed) supaya server bisa memeriksa tebakan.
  const ticket = useRef<RunTicket>(localTicket(GAME));
  const req = useRef(0);

  const target = code ? cityByName.get(code) ?? null : null;
  const won = !!code && guesses.includes(code);
  const over = won || guesses.length >= MAX_GUESSES;
  const exclude = useMemo(() => new Set(guesses), [guesses]);

  const save = (name: string, list: string[]) => store.set(GAME_KEY, JSON.stringify({ name, guesses: list, ticket: ticket.current }));

  // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
  const newGame = useCallback(async () => {
    const id = ++req.current;
    setCode(null);
    setGuesses([]);
    setHint(false);
    setMsg("");
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    const name = townleAnswer(t.seed);
    setCode(name);
    save(name, []);
  }, []);

  const start = useCallback(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    setBest(Number(store.get(BEST_KEY)) || 0);
    const raw = store.get(GAME_KEY);
    const saved = parseSaved(raw);
    if (saved) {
      // Tiket hanya dipakai lagi kalau cocok dengan soalnya; kalau tidak, ronde ini tidak dikirim.
      const t = savedTicket(raw, GAME);
      ticket.current = t && townleAnswer(t.seed) === saved.name ? t : localTicket(GAME);
      setCode(saved.name);
      setGuesses(saved.guesses);
    } else void newGame();
  }, [newGame]);

  // Soal dipilih setelah mount: Math.random saat render = hydration mismatch.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start();
  }, [start]);

  const guess = (c: City) => {
    if (!target || over) return;
    if (guesses.includes(c.name)) return setMsg(`${c.name} sudah ditebak`);
    const next = [...guesses, c.name];
    setGuesses(next);
    save(target.name, next);
    if (c.name === target.name) {
      const w = wins + 1;
      const b = best ? Math.min(best, next.length) : next.length;
      setWins(w);
      setBest(b);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      void submitRun(ticket.current, { guesses: next });
      setMsg(`Benar! ${target.name} ketemu dalam ${next.length} tebakan.`);
      void fire(false, () => {});
    } else if (next.length >= MAX_GUESSES) {
      setMsg("Kesempatan habis.");
    } else {
      setMsg("");
    }
  };

  const rows = target ? guesses.map((g) => cityRow(cityByName.get(g)!, target)) : [];
  const canHint = target && !over && hintOpen(guesses, target.name);
  const hintCountry = target ? countryNameOf(target) : "";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Townle</div>
          <div className="text-xs text-[var(--dim)]">Tebak kota misteri dalam {MAX_GUESSES} kali</div>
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

      {over && target ? (
        <div className="flex w-full flex-col items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          <div className="text-sm text-[var(--dim)]">{won ? `Ketemu dalam ${guesses.length} tebakan!` : "Kotanya adalah:"}</div>
          <div className="font-display text-xl text-[var(--fg)]">{target.name}</div>
          <div className="text-xs text-[var(--dim)]">
            {countryNameOf(target)} · {Math.round(target.population).toLocaleString("id-ID")} jiwa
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
        <CityInput onPick={guess} exclude={exclude} disabled={!target} onError={setMsg} />
      )}

      <p className="min-h-5 w-full text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (target && !over ? `Tebakan ${guesses.length + 1} dari ${MAX_GUESSES}` : !code ? "Menyiapkan soal…" : "")}
      </p>

      {canHint && (
        <div className="w-full rounded-xl border border-dashed border-[var(--line)] px-3 py-2 text-sm text-[var(--fg)]">
          {hint ? (
            <span>
              Petunjuk: negaranya <b>{hintCountry}</b>.
            </span>
          ) : (
            <button type="button" onClick={() => setHint(true)} className="text-[var(--accent)] underline underline-offset-4">
              Buka petunjuk (negara)
            </button>
          )}
        </div>
      )}

      <ol className="flex w-full flex-col gap-1.5" aria-label="Tebakan">
        {rows.map((r) => (
          <Row key={r.city.name} row={r} />
        ))}
        {Array.from({ length: MAX_GUESSES - rows.length }, (_, i) => (
          <li key={`empty-${i}`} className="h-11 rounded-xl border border-dashed border-[var(--line)] opacity-50" aria-hidden />
        ))}
      </ol>

      <p className="text-center text-[11px] text-[var(--dim)]">
        Panah menunjuk arah kota misteri dari kota tebakanmu. Petunjuk negara terbuka setelah {HINT_AFTER} tebakan salah.
      </p>
    </div>
  );
}

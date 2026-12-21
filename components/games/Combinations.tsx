"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { ROUND_SECONDS, makeRound, maxScore, scoreWord, shuffled, type Round } from "@/lib/combinations";

const BEST_KEY = "combinations-best";
const HINTS = 3;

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
  const [hints, setHints] = useState(HINTS);
  const [showWords, setShowWords] = useState(false);
  const [tab, setTab] = useState<"order" | "length">("length");
  const endAt = useRef(0);
  // Tiket ronde ini: ubin dibuat dari seed server, kata yang ditemukan dikirim saat waktu habis.
  const ticket = useRef<RunTicket | null>(null);
  const foundRef = useRef<string[]>([]);
  const gen = useRef(0);

  const prepare = useCallback(async () => {
    const g = ++gen.current;
    setRound(null);
    setTiles([]);
    setPhase("idle");
    const t = await getTicket("combinations");
    if (g !== gen.current) return;
    const r = makeRound(rng(t.seed));
    ticket.current = t;
    foundRef.current = [];
    setRound(r);
    setTiles(r.tiles);
    setSel([]);
    setFound([]);
    setScore(0);
    setMsg("");
    setLeft(ROUND_SECONDS);
    setPhase("idle");
    setHints(HINTS);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(Number(store.get(BEST_KEY)) || 0);
    void prepare();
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
    if (s > 0 && ticket.current) void submitRun(ticket.current, { words: foundRef.current });
    ticket.current = null;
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
    const next = [...found, w];
    setFound(next);
    foundRef.current = next;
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

  // Petunjuk: huruf awal + panjang satu kata yang belum ditemukan.
  const hint = () => {
    if (!round || phase !== "play" || !hints) return;
    const rest = round.words.filter((w) => !found.includes(w));
    if (!rest.length) return;
    const w = rest[Math.floor(Math.random() * rest.length)];
    setHints(hints - 1);
    setMsg(`Petunjuk: ${w[0].toUpperCase()}${" _".repeat(w.length - 1)} (${w.length} huruf)`);
  };

  const words = round?.words ?? [];
  const lengths = [4, 5, 6].filter((n) => words.some((w) => w.length === n));
  const playing = phase === "play";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-6 md:w-[min(96vw,980px)] md:flex-row md:items-start">
      {/* Kolom kiri: skor, ubin, tombol */}
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3">
        <div className="flex items-baseline justify-between text-left">
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Combinations</div>
          <div className="flex gap-3 text-xs text-[var(--dim)]">
            <span className={"tabular-nums " + (playing && left <= 10 ? "font-bold text-[var(--accent)]" : "")}>â± {left}s</span>
            <span>Terbaik {best}</span>
          </div>
        </div>

        <ScoreBar
          value={showWords ? found.length : score}
          max={showWords ? words.length : maxScore(words)}
          unit={showWords ? "kata" : "poin"}
          onToggle={() => setShowWords((v) => !v)}
        />

        <div className="flex h-10 items-center justify-center font-display text-2xl uppercase tracking-widest text-[var(--fg)]">
          {word || (
            <span className="text-sm normal-case tracking-normal text-[var(--dim)]">
              {msg || (phase === "idle" ? "Tekan Mulai, lalu ketuk huruf" : "Ketuk huruf untuk menyusun kata")}
            </span>
          )}
        </div>
        {word && msg && <p className="-mt-2 text-center text-xs text-[var(--dim)]">{msg}</p>}

        <div className="grid grid-cols-3 gap-2">
          {tiles.map((t, i) => {
            const on = sel.includes(i);
            return (
              <button
                key={i}
                type="button"
                disabled={!playing}
                onClick={() => tap(i)}
                className={
                  "flex h-20 items-center justify-center rounded-lg border-2 border-b-4 text-4xl font-bold uppercase transition-transform active:scale-95 sm:h-24 " +
                  (on
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)]") +
                  (phase === "idle" ? " opacity-60" : "")
                }
              >
                {t}
              </button>
            );
          })}
        </div>

        {phase === "idle" ? (
          <button
            type="button"
            onClick={begin}
            disabled={!round}
            className="h-12 rounded-full bg-[var(--accent)] px-4 font-semibold text-[var(--bg)] disabled:opacity-40"
          >
            Mulai ({ROUND_SECONDS} detik)
          </button>
        ) : phase === "play" ? (
          <div className="flex items-center gap-3">
            <RoundBtn label={`Petunjuk (sisa ${hints})`} onClick={hint} disabled={!hints} badge={hints}>
              <IconBulb />
            </RoundBtn>
            <RoundBtn label="Hapus huruf" onClick={back} disabled={!sel.length}>
              <IconBack />
            </RoundBtn>
            <RoundBtn label="Acak" onClick={shuffle}>
              <IconShuffle />
            </RoundBtn>
            <button
              type="button"
              onClick={submit}
              disabled={!sel.length}
              className="h-12 flex-1 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--bg)] transition-opacity disabled:opacity-40"
            >
              Kirim
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--line)] p-3 text-center text-sm text-[var(--fg)]">
            Waktu habis! Skor {score} Â· {found.length}/{words.length} kata
            <div className="mt-1 text-xs uppercase text-[var(--dim)]">Kata penuh: {round?.base}</div>
          </div>
        )}

        <p className="text-center text-xs text-[var(--dim)]">
          4 huruf = 1 poin Â· 5 = 2 Â· 6 = 4 + bonus 5
          {" Â· "}
          <button onClick={() => void prepare()} className="underline underline-offset-4 hover:text-[var(--fg)]">
            Ronde baru
          </button>
        </p>
      </div>

      {/* Kolom kanan: daftar kata */}
      <div className="w-full border-[var(--line)] text-left md:max-w-[420px] md:border-l md:pl-6">
        <Tabs tab={tab} setTab={setTab} />
        <div className="flex items-center justify-between border-b border-[var(--line)] py-2 text-sm text-[var(--dim)]">
          <span>Kata ditemukan</span>
          <span className="font-bold tabular-nums text-[var(--fg)]">
            {found.length} / {words.length}
          </span>
        </div>
        <div className="max-h-[60vh] overflow-y-auto py-2">
          {tab === "order" ? (
            found.length ? (
              <WordList words={found} />
            ) : (
              <p className="py-1 text-sm italic text-[var(--dim)]">Belum ada kata</p>
            )
          ) : (
            lengths.map((n) => {
              const all = words.filter((w) => w.length === n);
              const got = found.filter((w) => w.length === n);
              // Setelah waktu habis, kata yang terlewat ditampilkan redup.
              const missed = phase === "done" ? all.filter((w) => !got.includes(w)) : [];
              const rest = all.length - got.length;
              return (
                <div key={n} className="py-1.5">
                  <div className="text-xs">
                    <span className="font-bold uppercase tracking-wider text-[var(--dim)]">
                      {n}-huruf{n === 6 ? " Â· semua ubin" : ""}
                    </span>{" "}
                    <span className="tabular-nums text-[var(--dim)]">
                      {got.length}/{all.length}
                    </span>
                  </div>
                  {(got.length > 0 || missed.length > 0) && <WordList words={[...got].sort()} missed={missed} />}
                  {rest > 0 && phase !== "done" && (
                    <p className="mt-0.5 text-sm italic text-[var(--dim)] opacity-70">{rest} kata lagi</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function WordList({ words, missed = [] }: { words: string[]; missed?: string[] }) {
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium uppercase">
      {words.map((w) => (
        <span key={w} className="text-[var(--fg)]">
          {w}
        </span>
      ))}
      {missed.map((w) => (
        <span key={w} className="text-[var(--dim)] line-through opacity-60">
          {w}
        </span>
      ))}
    </div>
  );
}

function Tabs({ tab, setTab }: { tab: "order" | "length"; setTab: (t: "order" | "length") => void }) {
  const opts = [
    ["order", "Urutan"],
    ["length", "Panjang"],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-1" role="tablist">
      {opts.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={tab === k}
          onClick={() => setTab(k)}
          className={
            "rounded-md py-2 text-xs font-bold uppercase tracking-wider transition-colors " +
            (tab === k ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
          }
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Skor kiri, maksimum kanan; bar 4 segmen dengan bintang di 25/50/75% dan piala di ujung.
// Ketuk untuk beralih antara poin dan jumlah kata.
function ScoreBar({ value, max, unit, onToggle }: { value: number; max: number; unit: string; onToggle: () => void }) {
  const pct = max ? Math.min(1, value / max) : 0;
  return (
    <button type="button" onClick={onToggle} title="Ketuk untuk ganti poin / kata" className="block w-full text-left">
      <div className="flex items-end justify-between">
        <span className="font-display text-xl tabular-nums text-[var(--accent)]">{value}</span>
        <span className="text-sm tabular-nums text-[var(--dim)]">
          {max} {unit}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-1" aria-label={`Progres ${value} dari ${max} ${unit}`}>
        {[0, 1, 2, 3].map((k) => {
          const fill = Math.max(0, Math.min(1, pct * 4 - k));
          const reached = pct >= (k + 1) / 4;
          return (
            <div key={k} className="flex flex-1 items-center gap-1">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]">
                <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${fill * 100}%` }} />
              </div>
              <span className={reached ? "text-[var(--accent)]" : "text-[var(--line)]"}>{k < 3 ? <IconStar /> : <IconTrophy />}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 text-center text-[0.65rem] text-[var(--dim)]">Ketuk untuk ganti poin / kata</div>
    </button>
  );
}

function RoundBtn({
  label,
  onClick,
  disabled,
  badge,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="relative flex size-12 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--fg)] transition-colors hover:bg-[var(--card)] disabled:opacity-40"
    >
      {children}
      {badge !== undefined && <span className="absolute right-1.5 top-0.5 text-[0.65rem] font-bold">{badge}</span>}
    </button>
  );
}

const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function IconBulb() {
  return (
    <svg {...svg}>
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3Z" />
    </svg>
  );
}
function IconBack() {
  return (
    <svg {...svg}>
      <path d="M9 6h11v12H9l-5-6 5-6ZM12.5 9.5l5 5M17.5 9.5l-5 5" />
    </svg>
  );
}
function IconShuffle() {
  return (
    <svg {...svg}>
      <path d="M3 7h3.5c2 0 3 1 4.5 3.5S14 17 16.5 17H21M3 17h3.5c1.4 0 2.3-.5 3-1.4M13.5 8.4c.7-.9 1.6-1.4 3-1.4H21M18 4l3 3-3 3M18 14l3 3-3 3" />
    </svg>
  );
}
function IconStar() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
      <path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8L12 2Z" />
    </svg>
  );
}
function IconTrophy() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 15v3h4v3H7v-3h4v-3a5 5 0 0 1-3.7-3H7a4 4 0 0 1-4-4V5h3V3Zm0 4H5v1a2 2 0 0 0 1 1.7V7Zm12 0v2.7A2 2 0 0 0 19 8V7h-1Z" />
    </svg>
  );
}

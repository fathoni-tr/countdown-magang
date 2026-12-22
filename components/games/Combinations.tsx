"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";
import { CO_RULES, HINTS, ROUND_SECONDS, combView, makeRound, maxFromLens, scoreWord, shuffled, type CombView, type Round } from "@/lib/combinations";
import { END, findStep, HINT, type FindFeedback } from "@/lib/wordfind";

const BEST_KEY = "combinations-best";

/**
 * Satu ronde, tiket diambil saat "Mulai" (umur tiket = waktu main, diperiksa server). Online (t.token +
 * sealed): daftar kata hanya di server, tiap kata dinilai lewat stepRun, dibuka saat waktu habis (END).
 * Offline (token null): ronde dari seed lokal, dinilai di klien dengan aturan yang sama, tidak dikirim.
 */
type Run = { t: RunTicket; view: CombView; local: Round | null; moves: string[]; found: string[]; over: boolean; ended: boolean };

const isView = (v: unknown): v is CombView => {
  const x = v as CombView;
  return typeof v === "object" && v !== null && typeof x.tiles === "string" && x.tiles.length === 6 && Array.isArray(x.lens) && x.lens.length === 3 && x.lens.every(Number.isInteger);
};

const points = (ws: readonly string[]) => ws.reduce((s, w) => s + scoreWord(w), 0);

export default function Combinations() {
  const [tiles, setTiles] = useState<string[]>([]);
  const [lens, setLens] = useState<number[]>([0, 0, 0]);
  // Indeks ubin yang sedang dipakai, urut sesuai ketikan.
  const [sel, setSel] = useState<number[]>([]);
  const [found, setFound] = useState<string[]>([]);
  // Daftar kata lengkap, baru ada setelah ronde selesai.
  const [reveal, setReveal] = useState<string[] | null>(null);
  const [best, setBest] = useState(0);
  const [msg, setMsg] = useState("");
  const [left, setLeft] = useState(ROUND_SECONDS);
  const [phase, setPhase] = useState<"idle" | "load" | "play" | "done">("idle");
  const [hints, setHints] = useState(HINTS);
  const [showWords, setShowWords] = useState(false);
  const [tab, setTab] = useState<"order" | "length">("length");
  const endAt = useRef(0);
  const run = useRef<Run | null>(null);
  const gen = useRef(0);
  // Langkah dikirim berurutan (server menunggu jeda minimum antar-kata); kata dalam antrean tidak dikirim dua kali.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(new Set<string>());

  // Ronde baru: ubin belum tampil sampai "Mulai".
  const prepare = useCallback(() => {
    ++gen.current;
    run.current = null;
    pending.current = new Set();
    setTiles([]);
    setLens([0, 0, 0]);
    setSel([]);
    setFound([]);
    setReveal(null);
    setMsg("");
    setLeft(ROUND_SECONDS);
    setPhase("idle");
    setHints(HINTS);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(Number(store.get(BEST_KEY)) || 0);
  }, []);

  const begin = async () => {
    const g = ++gen.current;
    setPhase("load");
    const t = await getTicket("combinations");
    if (g !== gen.current) return;
    let r: Run;
    if (t.sealed && t.token && isView(t.view)) r = { t, view: t.view, local: null, moves: [], found: [], over: false, ended: false };
    else {
      // Offline / server menolak: ronde lokal, tidak masuk papan peringkat.
      t.token = null;
      const rd = makeRound(rng(t.seed));
      r = { t, view: combView(rd), local: rd, moves: [], found: [], over: false, ended: false };
    }
    run.current = r;
    setTiles([...r.view.tiles]);
    setLens(r.view.lens);
    endAt.current = Date.now() + ROUND_SECONDS * 1000;
    setLeft(ROUND_SECONDS);
    setPhase("play");
  };

  /** Nilai satu langkah (antre): online lewat server, offline di klien. bad = pesan bila ditolak. */
  const play = useCallback((move: string, then: (fb: FindFeedback) => void, bad: string) => {
    const r = run.current;
    if (!r) return;
    queue.current = queue.current.then(async () => {
      if (run.current !== r || r.over) return;
      let fb: FindFeedback | null;
      if (r.t.token) {
        const res = await stepRun(r.t, move);
        if (run.current !== r) return; // ronde sudah diganti
        if (!res.ok) return void (bad && setMsg(res.reason === "bad-move" ? bad : stepError(res.reason)));
        fb = res.feedback as FindFeedback;
      } else fb = findStep(r.local!.words, r.moves, move, CO_RULES, Math.floor(Math.random() * 2 ** 32));
      if (!fb) return void (bad && setMsg(bad));
      r.moves.push(move);
      if (fb.k === "end" || (fb.k === "word" && fb.done)) r.over = true;
      then(fb);
    });
  }, []);

  // Waktu habis / semua kata ketemu: buka daftar kata (END) lalu kirim ke papan skor.
  const finish = useCallback(() => {
    const r = run.current;
    setPhase("done");
    setSel([]);
    if (!r || r.ended) return;
    r.ended = true;
    play(END, (fb) => fb.k === "end" && setReveal(fb.all), "");
    // Server menilai dari langkah di dalam token (data klien diabaikan).
    queue.current = queue.current.then(() => {
      if (r.t.token && points(r.found) > 0) void submitRun(r.t, {});
    });
  }, [play]);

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
    const r = run.current;
    if (!r || phase !== "play") return;
    const w = word;
    setSel([]);
    if (w.length < 4) return setMsg("Minimal 4 huruf");
    if (r.found.includes(w) || pending.current.has(w)) return setMsg("Sudah ditemukan");
    const q = pending.current;
    q.add(w);
    play(
      w,
      (fb) => {
        if (fb.k !== "word") return;
        r.found = [...r.found, fb.word];
        setFound(r.found);
        const pts = scoreWord(fb.word);
        setMsg(fb.word.length === 6 ? `Semua huruf terpakai! +${pts}` : `Bagus! +${pts}`);
        if (fb.word.length === 6) void fire(false, () => {});
        const s = points(r.found);
        if (s > (Number(store.get(BEST_KEY)) || 0)) {
          setBest(s);
          store.set(BEST_KEY, String(s));
        }
        if (fb.done) {
          setReveal(fb.all ?? null);
          finish();
        }
      },
      "Tidak ada di daftar kata",
    );
    // Selesai (diterima atau ditolak): kata boleh dicoba lagi bila ditolak.
    queue.current = queue.current.then(() => void q.delete(w));
  }, [finish, phase, play, word]);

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

  // Petunjuk dari server (online) / ronde lokal: huruf awal + panjang satu kata yang belum ditemukan.
  const hint = () => {
    if (phase !== "play" || !hints) return;
    play(
      HINT,
      (fb) => {
        if (fb.k !== "hint") return;
        setHints((h) => Math.max(0, h - 1));
        setMsg(`Petunjuk: ${fb.p.toUpperCase()}${" _".repeat(fb.n - 1)} (${fb.n} huruf)`);
      },
      "Petunjuk habis",
    );
  };

  // Jumlah kata per panjang dari view (daftar katanya hanya di server sampai ronde selesai).
  const lenOf = (n: number) => lens[n - 4] ?? 0;
  const totalWords = lens.reduce((a, b) => a + b, 0);
  const score = points(found);
  const lengths = [4, 5, 6].filter((n) => lenOf(n) > 0);
  const playing = phase === "play";
  const full = (reveal ?? []).filter((w) => w.length === 6);

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-6 md:w-[min(96vw,980px)] md:flex-row md:items-start">
      {/* Kolom kiri: skor, ubin, tombol */}
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3">
        <div className="flex items-baseline justify-between text-left">
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Combinations</div>
          <div className="flex gap-3 text-xs text-[var(--dim)]">
            <span className={"tabular-nums " + (playing && left <= 10 ? "font-bold text-[var(--accent)]" : "")}>⏱ {left}s</span>
            <span>Terbaik {best}</span>
          </div>
        </div>

        <ScoreBar
          value={showWords ? found.length : score}
          max={showWords ? totalWords : maxFromLens(lens)}
          unit={showWords ? "kata" : "poin"}
          onToggle={() => setShowWords((v) => !v)}
        />

        <div className="flex h-10 items-center justify-center font-display text-2xl uppercase tracking-widest text-[var(--fg)]">
          {word || (
            <span className="text-sm normal-case tracking-normal text-[var(--dim)]">
              {msg || (phase === "idle" || phase === "load" ? "Tekan Mulai, lalu ketuk huruf" : "Ketuk huruf untuk menyusun kata")}
            </span>
          )}
        </div>
        {word && msg && <p className="-mt-2 text-center text-xs text-[var(--dim)]">{msg}</p>}

        <div className="grid grid-cols-3 gap-2">
          {/* Sebelum Mulai ubin belum ada (tiket diambil saat Mulai): tampilkan ubin kosong. */}
          {(tiles.length ? tiles : Array<string>(6).fill("")).map((t, i) => {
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
                  (phase === "idle" || phase === "load" ? " opacity-60" : "")
                }
              >
                {t}
              </button>
            );
          })}
        </div>

        {phase === "idle" || phase === "load" ? (
          <button
            type="button"
            onClick={() => void begin()}
            disabled={phase === "load"}
            className="h-12 rounded-full bg-[var(--accent)] px-4 font-semibold text-[var(--bg)] disabled:opacity-40"
          >
            {phase === "load" ? "Memuat…" : `Mulai (${ROUND_SECONDS} detik)`}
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
            {found.length === totalWords && totalWords > 0 ? "Semua kata ketemu!" : "Waktu habis!"} Skor {score} · {found.length}/{totalWords} kata
            {full.length > 0 && <div className="mt-1 text-xs uppercase text-[var(--dim)]">Kata penuh: {full.join(", ")}</div>}
          </div>
        )}

        <p className="text-center text-xs text-[var(--dim)]">
          4 huruf = 1 poin · 5 = 2 · 6 = 4 + bonus 5
          {" · "}
          <button onClick={prepare} className="underline underline-offset-4 hover:text-[var(--fg)]">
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
            {found.length} / {totalWords}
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
              const all = lenOf(n);
              const got = found.filter((w) => w.length === n);
              // Setelah ronde selesai, kata yang terlewat (dari server) ditampilkan redup.
              const missed = phase === "done" && reveal ? reveal.filter((w) => w.length === n && !got.includes(w)) : [];
              const rest = all - got.length;
              return (
                <div key={n} className="py-1.5">
                  <div className="text-xs">
                    <span className="font-bold uppercase tracking-wider text-[var(--dim)]">
                      {n}-huruf{n === 6 ? " · semua ubin" : ""}
                    </span>{" "}
                    <span className="tabular-nums text-[var(--dim)]">
                      {got.length}/{all}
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

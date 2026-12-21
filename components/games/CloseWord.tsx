"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { HINT, MAX_DRAWS, MAX_HINTS, classify, hintWord, loadData, pickSecret, type Data } from "@/lib/closeword";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

const WINS_KEY = "closeword-wins";
const SEEN_KEY = "closeword-seen";
const SEEN_MAX = 20;

/**
 * Pilih kata yang tidak termasuk kata-kata terakhir yang sudah keluar, dengan mengundi ulang dari
 * deretan acak tiket. `draws` (jumlah undian) ikut dikirim supaya server bisa membuat ulang rahasianya.
 */
function pickFresh(d: Data, rand: () => number): { secret: string; draws: number } {
  let seen: string[] = [];
  try {
    const v = JSON.parse(store.get(SEEN_KEY) ?? "[]");
    if (Array.isArray(v)) seen = v.filter((x) => typeof x === "string");
  } catch {}
  let s = pickSecret(d, rand);
  let draws = 1;
  for (; draws < MAX_DRAWS && seen.includes(s); draws++) s = pickSecret(d, rand);
  store.set(SEEN_KEY, JSON.stringify([...seen.filter((x) => x !== s), s].slice(-SEEN_MAX)));
  return { secret: s, draws };
}

type Guess = { word: string; rank: number; far: boolean; hint?: boolean };
/** Tiket ronde + jumlah undian rahasianya (untuk dikirim ke /api/run). */
type Run = { ticket: RunTicket; draws: number };

export default function CloseWord() {
  const [data, setData] = useState<Data | null>(null);
  const [secret, setSecret] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [last, setLast] = useState("");
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [hints, setHints] = useState(0);
  const [over, setOver] = useState<"" | "win" | "give">("");
  const [wins, setWins] = useState(0);
  const [help, setHelp] = useState(true);
  const req = useRef(0);

  const start = useCallback((d: Data) => {
    const id = ++req.current;
    setSecret("");
    setRun(null);
    setGuesses([]);
    setLast("");
    setCur("");
    setMsg("");
    setHints(0);
    setOver("");
    void getTicket("closeword").then((ticket) => {
      if (id !== req.current) return;
      const p = pickFresh(d, rng(ticket.seed));
      setSecret(p.secret);
      setRun({ ticket, draws: p.draws });
    });
  }, []);

  useEffect(() => {
    let dead = false;
    loadData()
      .then((d) => {
        if (dead) return;
        setWins(Number(store.get(WINS_KEY)) || 0);
        setData(d);
        start(d);
      })
      .catch(() => !dead && setMsg("Gagal memuat data"));
    return () => {
      dead = true;
    };
  }, [start]);

  const win = useCallback((moves: string[]) => {
    const n = wins + 1;
    setWins(n);
    store.set(WINS_KEY, String(n));
    // Server memutar ulang tebakan & petunjuk; skor = menang, seri = jumlah tebakan.
    if (run) void submitRun(run.ticket, { draws: run.draws, moves });
    setOver("win");
    void fire(false, () => {});
  }, [run, wins]);

  const submit = useCallback(() => {
    if (!data || over) return;
    if (!secret) return setMsg("Memuat soal…");
    const w = cur.trim().toLowerCase();
    setCur("");
    if (!w) return;
    if (guesses.some((g) => g.word === w)) return setMsg("Sudah ditebak");
    const v = classify(data, secret, w);
    if (v.kind === "unknown") return setMsg("Tidak dikenal");
    setMsg("");
    setLast(w);
    setGuesses((g) => [...g, { word: w, rank: v.rank, far: v.kind === "far" }]);
    if (v.kind === "rank" && v.rank === 1) win([...guesses.map((g) => (g.hint ? HINT : g.word)), w]);
  }, [cur, data, guesses, over, secret, win]);

  const hint = () => {
    if (!data || !secret || over || hints >= MAX_HINTS) return;
    const list = data.lists[secret];
    const best = guesses.reduce((m, g) => Math.min(m, g.rank), list.length + 2);
    const h = hintWord(list, best, new Set(guesses.map((g) => g.word)), secret);
    if (!h) return setMsg("Tidak ada petunjuk lagi");
    setHints(hints + 1);
    setLast(h.word);
    setGuesses((g) => [...g, { word: h.word, rank: h.rank, far: false, hint: true }]);
  };

  const give = () => {
    if (over) return;
    setOver("give");
  };

  const sorted = [...guesses].sort((a, b) => a.rank - b.rank);
  const maxRank = data && secret ? data.lists[secret].length + 1 : 1;
  const best = guesses.reduce((m, g) => (g.far ? m : Math.min(m, g.rank)), Infinity);
  const today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const iconBtn =
    "grid h-9 w-9 place-items-center rounded-full text-[var(--fg)] transition hover:bg-[var(--card)] disabled:opacity-40";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-4">
      {/* Header: ikon kiri, judul tengah, ikon kanan */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-[var(--line)] pb-3">
        <div className="flex gap-1">
          <button type="button" aria-label="Cara bermain" aria-pressed={help} onClick={() => setHelp((h) => !h)} className={iconBtn}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" /></svg>
          </button>
          <button type="button" aria-label="Kata baru" disabled={!data} onClick={() => data && start(data)} className={iconBtn}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>
        <div className="text-center">
          <div className="font-display text-2xl text-[var(--fg)]">CloseWord</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-[var(--dim)]">Tebak kata rahasia</div>
        </div>
        <div className="flex justify-end">
          <div className="text-center" title="Total menang">
            <div className="text-sm font-semibold tabular-nums text-[var(--fg)]">{wins}</div>
            <div className="text-[9px] uppercase tracking-wider text-[var(--dim)]">Menang</div>
          </div>
        </div>
      </div>

      <div className="text-center text-sm">
        <b className="text-[var(--fg)]">Permainan #{wins + 1}</b> <span className="ml-2 text-[var(--dim)]">{today}</span>
      </div>

      {!data ? (
        <p className="text-center text-sm text-[var(--dim)]">{msg || "Memuat..."}</p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="flex gap-2"
          >
            <input
              value={cur}
              onChange={(e) => {
                setCur(e.target.value);
                setMsg("");
              }}
              disabled={!!over}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-label="Tebakan"
              placeholder="Ketik sebuah kata..."
              className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-[var(--line)] bg-[var(--card)] px-5 text-lg text-[var(--fg)] outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)] disabled:opacity-60"
            />
            <button
              type="submit"
              aria-label="Kirim"
              disabled={!!over}
              className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--fg)] text-[var(--bg)] transition hover:opacity-90 disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </form>
          <p className="-my-2 h-4 text-center text-xs text-[var(--dim)]" aria-live="polite">{msg}</p>

          {/* Baris statistik */}
          <div className="flex items-start justify-center gap-10 border-y border-[var(--line)] py-4">
            <Stat value={guesses.length} label="Tebakan" />
            <Stat value={best === Infinity ? "\u2014" : best} label="Terbaik" />
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={hint}
                disabled={!!over || hints >= MAX_HINTS}
                className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-4 py-1.5 text-sm font-semibold text-[var(--fg)] transition hover:border-[var(--accent)] disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" /></svg>
                Petunjuk
              </button>
              <div className="text-[11px] uppercase tracking-wider text-[var(--dim)]">{MAX_HINTS - hints} tersisa</div>
            </div>
          </div>

          {over && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 text-center text-sm text-[var(--fg)]">
              {over === "win" ? "Benar! Kata rahasianya " : "Kata rahasianya "}
              <b className="uppercase">{secret}</b>
              {over === "win" && ` (${guesses.length} tebakan)`}
            </div>
          )}

          {sorted.length > 0 && (
            <div className="flex max-h-[340px] flex-col gap-1.5 overflow-y-auto">
              {sorted.map((g) => (
                <Row key={g.word} g={g} max={maxRank} latest={g.word === last} />
              ))}
            </div>
          )}

          {(help || sorted.length === 0) && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
              <div className="mb-4 text-center font-display text-lg text-[var(--fg)]">Cara bermain</div>
              <ol className="flex flex-col gap-3 text-sm text-[var(--dim)]">
                {[
                  <>Ketik kata bahasa Inggris apa saja lalu kirim tebakanmu</>,
                  <>Setiap tebakan diberi peringkat menurut kedekatan maknanya dengan kata rahasia</>,
                  <>
                    Peringkat makin kecil = makin dekat. <b className="text-[var(--fg)]">Peringkat 1</b> berarti kamu menemukannya! Lewat peringkat {maxRank - 1} = jauh.
                  </>,
                ].map((t, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--fg)] text-xs font-bold text-[var(--bg)]">{i + 1}</span>
                    <span className="pt-0.5">{t}</span>
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex flex-col gap-1.5 border-t border-[var(--line)] pt-4" aria-hidden>
                <Row g={{ word: "wave", rank: 3, far: false }} max={10000} latest={false} />
                <Row g={{ word: "summer", rank: 380, far: false }} max={10000} latest={false} />
                <Row g={{ word: "pen", rank: 8204, far: false }} max={10000} latest={false} />
              </div>
            </div>
          )}

          <div className="flex justify-center gap-2 text-xs">
            <button
              type="button"
              onClick={give}
              disabled={!!over}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-[var(--fg)] disabled:opacity-40"
            >
              Menyerah
            </button>
            <button
              type="button"
              onClick={() => start(data)}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-[var(--fg)]"
            >
              Main lagi
            </button>
          </div>

          {/* Atribusi wajib lisensi CC BY-SA 3.0 untuk vektor kata yang dipakai menyusun peringkat. */}
          <p className="text-center text-[0.65rem] text-[var(--dim)]">
            Kedekatan makna dari{" "}
            <a href="https://fasttext.cc/docs/en/crawl-vectors.html" target="_blank" rel="noreferrer" className="underline underline-offset-2">
              fastText
            </a>{" "}
            (CC BY-SA 3.0)
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="text-2xl font-bold leading-8 tabular-nums text-[var(--fg)]">{value}</div>
      <div className="text-[11px] uppercase tracking-wider text-[var(--dim)]">{label}</div>
    </div>
  );
}

function Row({ g, max, latest }: { g: Guess; max: number; latest: boolean }) {
  const color = g.far
    ? "#6b7280"
    : g.rank <= 50
      ? "#22c55e"
      : g.rank <= 300
        ? "#eab308"
        : "#c2410c";
  // Lebar bar: makin dekat makin panjang (skala log).
  const pct = g.far ? 6 : Math.max(6, 100 * (1 - Math.log(g.rank) / Math.log(Math.max(max, 2))));
  return (
    <div
      className={`relative h-10 shrink-0 overflow-hidden rounded-lg bg-[var(--line)] text-sm font-semibold text-[var(--fg)] ${
        latest ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      <div className="absolute inset-y-0 left-0 rounded-lg opacity-70" style={{ width: `${pct}%`, background: color }} />
      <div className="relative flex h-full items-center justify-between gap-2 px-3.5">
        <span className="truncate">
          {g.word}
          {g.hint && <span className="ml-1 text-[10px] font-normal text-[var(--dim)]">(petunjuk)</span>}
        </span>
        <span className="tabular-nums text-[var(--dim)]">{g.far ? "jauh" : g.rank}</span>
      </div>
    </div>
  );
}

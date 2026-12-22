"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { GIVE_UP, HINT, MAX_HINTS, SEALED, SKIP_MAX, getData, type Data, type Feedback } from "@/lib/closeword";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { playStep, stepError } from "@/lib/wordplay";

const WINS_KEY = "closeword-wins";
const SEEN_KEY = "closeword-seen";

/** Rahasia yang baru keluar di perangkat ini; dikirim bersama langkah pertama supaya server mengundi ulang. */
function seenList(): string[] {
  try {
    const v = JSON.parse(store.get(SEEN_KEY) ?? "[]");
    if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && /^[a-z]{1,16}$/.test(x)).slice(-SKIP_MAX);
  } catch {}
  return [];
}

/** Catat rahasia yang baru dibuka (akhir ronde). */
function markSeen(s: string) {
  store.set(SEEN_KEY, JSON.stringify([...seenList().filter((x) => x !== s), s].slice(-SKIP_MAX)));
}

type Guess = { word: string; rank: number; far: boolean; hint?: boolean };

export default function CloseWord() {
  // Rahasia TIDAK ada di klien: tiap tebakan / petunjuk / menyerah dinilai server (ronde tersegel) atau,
  // kalau offline, oleh SEALED dengan seed lokal (lib/wordplay.ts). Rahasia baru diketahui di akhir.
  const [data, setData] = useState<Data | null>(null);
  const [secret, setSecret] = useState("");
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  /** Langkah yang sudah diterima (langkah pertama dibungkus { skip, m }), untuk penilaian lokal offline. */
  const [moves, setMoves] = useState<unknown[]>([]);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState("");
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [hints, setHints] = useState(0);
  const [over, setOver] = useState<"" | "win" | "give">("");
  const [wins, setWins] = useState(0);
  const [help, setHelp] = useState(true);
  const req = useRef(0);
  const sending = useRef(false);

  const start = useCallback(() => {
    const id = ++req.current;
    sending.current = false;
    setSecret("");
    setTicket(null);
    setGuesses([]);
    setMoves([]);
    setBusy(false);
    setLast("");
    setCur("");
    setMsg("");
    setHints(0);
    setOver("");
    void getTicket("closeword").then((t) => {
      if (id === req.current) setTicket(t);
    });
  }, []);

  useEffect(() => {
    let dead = false;
    getData()
      .then((d) => {
        if (dead) return;
        setWins(Number(store.get(WINS_KEY)) || 0);
        setData(d);
        start();
      })
      .catch(() => !dead && setMsg("Gagal memuat data"));
    return () => {
      dead = true;
    };
  }, [start]);

  /** Kirim satu langkah; null = gagal (pesan sudah tampil, state ronde tidak berubah). */
  const send = useCallback(
    async (m: string, onBad?: string): Promise<Feedback | null> => {
      if (!ticket || sending.current) return null;
      // Langkah pertama membawa daftar rahasia yang baru keluar (undi ulang di server).
      const move = moves.length ? m : { skip: seenList(), m };
      const id = req.current;
      sending.current = true;
      setBusy(true);
      const r = await playStep(ticket, SEALED, "", moves, move);
      if (id !== req.current) return null;
      sending.current = false;
      setBusy(false);
      if (!r.ok) {
        setMsg(r.reason === "bad-move" && onBad ? onBad : stepError(r.reason));
        return null;
      }
      setMoves([...moves, move]);
      const fb = r.feedback as Feedback;
      if (fb.done && fb.answer) {
        setSecret(fb.answer);
        markSeen(fb.answer);
      }
      return fb;
    },
    [moves, ticket],
  );

  const submit = useCallback(async () => {
    if (!data || over || busy) return;
    if (!ticket) return setMsg("Memuat soal…");
    const w = cur.trim().toLowerCase();
    if (!w) return setCur("");
    if (guesses.some((g) => g.word === w)) {
      setCur("");
      return setMsg("Sudah ditebak");
    }
    if (!data.vocab.has(w)) {
      setCur("");
      return setMsg("Tidak dikenal");
    }
    const fb = await send(w, "Tidak dikenal");
    if (!fb || fb.rank === undefined) return;
    setCur("");
    setMsg("");
    setLast(w);
    setGuesses((g) => [...g, { word: w, rank: fb.rank!, far: !!fb.far }]);
    if (fb.won) {
      const n = wins + 1;
      setWins(n);
      store.set(WINS_KEY, String(n));
      // Server sudah menilai tiap langkah; skor = menang, seri = jumlah tebakan.
      void submitRun(ticket, {});
      setOver("win");
      void fire(false, () => {});
    }
  }, [busy, cur, data, guesses, over, send, ticket, wins]);

  const hint = async () => {
    if (!data || !ticket || over || busy || hints >= MAX_HINTS) return;
    const fb = await send(HINT, "Tidak ada petunjuk lagi");
    if (!fb?.w || fb.rank === undefined) return;
    setHints(hints + 1);
    setLast(fb.w);
    setGuesses((g) => [...g, { word: fb.w!, rank: fb.rank!, far: false, hint: true }]);
  };

  // Menyerah juga dinilai server (ronde selesai, rahasia dibuka).
  const give = async () => {
    if (over || busy || !ticket) return;
    const fb = await send(GIVE_UP);
    if (fb?.done) setOver("give");
  };

  const sorted = [...guesses].sort((a, b) => a.rank - b.rank);
  // Semua daftar rahasia sepanjang 1000 (tests/test-closeword.ts), jadi tidak perlu tahu rahasianya.
  const maxRank = data ? (Object.values(data.lists)[0]?.length ?? 0) + 1 : 1;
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
          <button type="button" aria-label="Kata baru" disabled={!data} onClick={start} className={iconBtn}>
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
              void submit();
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
              readOnly={busy}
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
                onClick={() => void hint()}
                disabled={!!over || busy || hints >= MAX_HINTS}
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
              onClick={() => void give()}
              disabled={!!over || busy}
              className="rounded-full border border-[var(--line)] px-4 py-2 text-[var(--fg)] disabled:opacity-40"
            >
              Menyerah
            </button>
            <button
              type="button"
              onClick={start}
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

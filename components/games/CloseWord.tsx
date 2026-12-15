"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import { classify, hintWord, loadData, pickSecret, type Data } from "@/lib/closeword";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const WINS_KEY = "closeword-wins";
const MAX_HINTS = 3;

type Guess = { word: string; rank: number; far: boolean; hint?: boolean };

export default function CloseWord() {
  const [data, setData] = useState<Data | null>(null);
  const [secret, setSecret] = useState("");
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [last, setLast] = useState("");
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [hints, setHints] = useState(0);
  const [over, setOver] = useState<"" | "win" | "give">("");
  const [wins, setWins] = useState(0);

  const start = useCallback((d: Data) => {
    setSecret(pickSecret(d));
    setGuesses([]);
    setLast("");
    setCur("");
    setMsg("");
    setHints(0);
    setOver("");
  }, []);

  useEffect(() => {
    setWins(Number(store.get(WINS_KEY)) || 0);
    let dead = false;
    loadData()
      .then((d) => {
        if (dead) return;
        setData(d);
        start(d);
      })
      .catch(() => !dead && setMsg("Gagal memuat data"));
    return () => {
      dead = true;
    };
  }, [start]);

  const win = useCallback((tries: number) => {
    const n = wins + 1;
    setWins(n);
    store.set(WINS_KEY, String(n));
    reportScore("closeword", n, tries);
    setOver("win");
    void fire(false, () => {});
  }, [wins]);

  const submit = useCallback(() => {
    if (!data || over) return;
    const w = cur.trim().toLowerCase();
    setCur("");
    if (!w) return;
    if (guesses.some((g) => g.word === w)) return setMsg("Sudah ditebak");
    const v = classify(data, secret, w);
    if (v.kind === "unknown") return setMsg("Tidak dikenal");
    setMsg("");
    setLast(w);
    setGuesses((g) => [...g, { word: w, rank: v.rank, far: v.kind === "far" }]);
    if (v.kind === "rank" && v.rank === 1) win(guesses.length + 1);
  }, [cur, data, guesses, over, secret, win]);

  const hint = () => {
    if (!data || over || hints >= MAX_HINTS) return;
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

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">CloseWord</div>
          <div className="text-xs text-[var(--dim)]">Tebak kata rahasia lewat kedekatan makna</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1 text-center">
          <div className="text-[10px] uppercase text-[var(--dim)]">Menang</div>
          <div className="text-sm font-medium text-[var(--fg)]">{wins}</div>
        </div>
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
              placeholder="Ketik tebakan"
              className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--fg)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={!!over}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--bg)] disabled:opacity-50"
            >
              Tebak
            </button>
          </form>
          <p className="h-4 text-center text-xs text-[var(--dim)]">{msg}</p>

          {over && (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-center text-sm text-[var(--fg)]">
              {over === "win" ? "Benar! Kata rahasianya " : "Kata rahasianya "}
              <b className="uppercase">{secret}</b>
              {over === "win" && ` (${guesses.length} tebakan)`}
            </div>
          )}

          <div className="flex max-h-[320px] flex-col gap-1 overflow-y-auto">
            {sorted.length === 0 && <p className="text-center text-xs text-[var(--dim)]">Belum ada tebakan. Peringkat 1 = kata rahasia; lewat peringkat {maxRank} = jauh.</p>}
            {sorted.map((g) => (
              <Row key={g.word} g={g} max={maxRank} latest={g.word === last} />
            ))}
          </div>

          <div className="flex justify-center gap-2 text-xs">
            <button
              type="button"
              onClick={hint}
              disabled={!!over || hints >= MAX_HINTS}
              className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)] disabled:opacity-50"
            >
              Petunjuk ({MAX_HINTS - hints})
            </button>
            <button
              type="button"
              onClick={give}
              disabled={!!over}
              className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)] disabled:opacity-50"
            >
              Menyerah
            </button>
            <button
              type="button"
              onClick={() => start(data)}
              className="rounded-lg border border-[var(--line)] px-4 py-2 text-[var(--fg)]"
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

function Row({ g, max, latest }: { g: Guess; max: number; latest: boolean }) {
  const color = g.far
    ? "#6b7280"
    : g.rank <= 50
      ? "#22c55e"
      : g.rank <= 300
        ? "#eab308"
        : "#f97316";
  // Lebar bar: makin dekat makin panjang (skala log).
  const pct = g.far ? 4 : Math.max(4, 100 * (1 - Math.log(g.rank) / Math.log(Math.max(max, 2))));
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-md border px-3 py-1.5 text-sm text-[var(--fg)] ${
        latest ? "border-[var(--accent)]" : "border-[var(--line)]"
      }`}
    >
      <div className="absolute inset-y-0 left-0 opacity-30" style={{ width: `${pct}%`, background: color }} />
      <div className="relative flex justify-between gap-2">
        <span>
          {g.word}
          {g.hint && <span className="ml-1 text-[10px] text-[var(--dim)]">(petunjuk)</span>}
        </span>
        <span className="tabular-nums" style={{ color }}>
          {g.far ? "jauh" : g.rank}
        </span>
      </div>
    </div>
  );
}

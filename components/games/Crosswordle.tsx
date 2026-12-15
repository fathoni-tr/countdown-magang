"use client";

import { useCallback, useEffect, useState } from "react";
import { fire } from "@/lib/confetti";
import {
  LINES, MAX_GUESSES, N, allSolved, applyGuess, generateSquare, isRow, isWord, lineCells, lineDone,
  lineName, startHints, type Guess, type Solved, type Square,
} from "@/lib/crosswordle";
import type { Mark } from "@/lib/games";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const WINS_KEY = "crosswordle-wins";

const MARK_CLASS: Record<Mark, string> = {
  hit: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  near: "border-transparent bg-amber-400 text-[#11161c]",
  miss: "border-transparent bg-[var(--dim)] text-[var(--bg)]",
};

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

type Round = { sq: Square; solved: Solved; guesses: Guess[] };

const fresh = (): Round => ({ sq: generateSquare(), solved: startHints(), guesses: [] });

export default function Crosswordle() {
  // Dibuat setelah mount supaya hasil acak tidak beda antara server dan klien.
  const [round, setRound] = useState<Round | null>(null);
  const [line, setLine] = useState(0);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setRound(fresh());
      setWins(Number(store.get(WINS_KEY)) || 0);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const won = !!round && allSolved(round.solved);
  const lost = !!round && !won && round.guesses.length >= MAX_GUESSES;
  const done = won || lost || !round;

  const again = () => {
    setRound(fresh());
    setLine(0);
    setCur("");
    setMsg("");
  };

  // Pilih garis: kalau sudah selesai, tidak bisa dipilih.
  const pick = useCallback(
    (l: number) => {
      if (!round) return;
      setLine(l);
      setCur("");
      setMsg(lineDone(round.solved, l) ? "Garis ini sudah selesai" : "");
    },
    [round],
  );

  // Ketuk sel: pilih baris sel itu; ketuk lagi di garis yang sama = ganti ke kolom.
  const tapCell = (r: number, c: number) => {
    const inLine = lineCells(line).some(([rr, cc]) => rr === r && cc === c);
    pick(inLine ? (isRow(line) ? N + c : r) : r);
  };

  const submit = useCallback(() => {
    if (!round || done) return;
    if (lineDone(round.solved, line)) return setMsg("Garis ini sudah selesai");
    if (cur.length < N) return setMsg("Kurang huruf");
    if (!isWord(cur)) return setMsg("Tidak ada di daftar kata");
    const res = applyGuess(round.sq, round.solved, line, cur);
    setRound({ ...round, solved: res.solved, guesses: [...round.guesses, res.guess] });
    setCur("");
    setMsg("");
    if (allSolved(res.solved)) {
      void fire(false, () => {});
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      reportScore("crosswordle", w, round.guesses.length + 1);
    }
  }, [cur, done, line, round, wins]);

  const type = useCallback(
    (ch: string) => {
      if (done) return;
      setMsg("");
      setCur((c) => (c.length < N ? c + ch : c));
    },
    [done],
  );
  const back = useCallback(() => {
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") return submit();
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, submit, type]);

  if (!round) return <div className="h-80 w-[min(94vw,460px)]" />;

  const active = new Map<string, number>(); // "r,c" -> indeks huruf di garis aktif
  lineCells(line).forEach(([r, c], i) => active.set(`${r},${c}`, i));
  const left = MAX_GUESSES - round.guesses.length;
  const hdr = "grid place-content-center rounded-md text-xs transition-colors ";

  return (
    <div className="flex w-[min(94vw,460px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Crosswordle</div>
          <div className="text-xs text-[var(--dim)]">Setiap baris &amp; kolom adalah kata {N} huruf</div>
        </div>
        <div className="flex gap-2 text-center text-xs">
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1">
            <div className="tabular-nums text-[var(--fg)]">{left}</div>
            <div className="text-[var(--dim)]">Sisa</div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1">
            <div className="tabular-nums text-[var(--fg)]">{wins}</div>
            <div className="text-[var(--dim)]">Menang</div>
          </div>
        </div>
      </div>

      {/* Grid + header: kolom 0 = penanda baris, baris 0 = penanda kolom */}
      <div className="grid grid-cols-[2rem_repeat(4,1fr)] gap-1.5">
        <span />
        {Array.from({ length: N }, (_, c) => (
          <button
            key={c}
            type="button"
            onClick={() => pick(N + c)}
            aria-label={`Kolom ${c + 1}`}
            aria-pressed={line === N + c}
            className={
              hdr + "h-7 " +
              (line === N + c ? "bg-[var(--accent)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
            }
          >
            ↓{c + 1}
          </button>
        ))}
        {Array.from({ length: N }, (_, r) => (
          <Row key={r} r={r} />
        ))}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {won ? (
          <>
            Selesai dalam {round.guesses.length} tebakan!{" "}
            <button onClick={again} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : lost ? (
          <>
            Tebakan habis.{" "}
            <button onClick={again} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : (
          msg || `Garis aktif: ${isRow(line) ? "baris" : "kolom"} ${(line % N) + 1}`
        )}
      </p>

      {round.guesses.length > 0 && (
        <div className="grid max-h-32 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--card)] p-2">
          {Array.from({ length: LINES }, (_, l) => l).map((l) => {
            const gs = round.guesses.filter((g) => g.line === l);
            if (!gs.length) return null;
            return (
              <div key={l} className="flex items-start gap-1.5">
                <span className="w-5 pt-0.5 text-[10px] tabular-nums text-[var(--dim)]">{lineName(l)}</span>
                <div className="flex flex-col gap-0.5">
                  {gs.map((g, i) => (
                    <div key={i} className="flex gap-0.5">
                      {[...g.word].map((ch, j) => (
                        <span
                          key={j}
                          className={"grid size-5 place-content-center rounded border text-[11px] font-semibold uppercase " + MARK_CLASS[g.marks[j]]}
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        {KEY_ROWS.map((row, i) => (
          <div key={row} className="flex justify-center gap-1">
            {i === 2 && <Key wide label="↵" onPress={submit} />}
            {[...row].map((ch) => (
              <Key key={ch} label={ch} onPress={() => type(ch)} />
            ))}
            {i === 2 && <Key wide label="⌫" onPress={back} />}
          </div>
        ))}
      </div>
    </div>
  );

  function Row({ r }: { r: number }) {
    return (
      <>
        <button
          type="button"
          onClick={() => pick(r)}
          aria-label={`Baris ${r + 1}`}
          aria-pressed={line === r}
          className={
            hdr + "w-8 " +
            (line === r ? "bg-[var(--accent)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
          }
        >
          →{r + 1}
        </button>
        {Array.from({ length: N }, (_, c) => {
          const solvedCell = round!.solved[r][c];
          const idx = active.get(`${r},${c}`);
          const typed = !solvedCell && idx !== undefined ? cur[idx] : undefined;
          // Pada garis aktif, sel yang belum selesai menampilkan huruf yang diketik.
          return (
            <button
              key={c}
              type="button"
              onClick={() => tapCell(r, c)}
              aria-label={`Sel baris ${r + 1} kolom ${c + 1}`}
              className={
                "grid aspect-square place-content-center rounded-md border-2 text-2xl font-semibold uppercase transition-colors sm:text-3xl " +
                (solvedCell
                  ? "border-transparent bg-[var(--accent)] text-[var(--bg)] "
                  : "bg-[var(--card)] text-[var(--fg)] " +
                    (idx !== undefined ? "border-[var(--accent)] " : "border-[var(--line)] "))
              }
            >
              {solvedCell ? round!.sq[r][c] : typed ?? (done && lost ? round!.sq[r][c] : "")}
            </button>
          );
        })}
      </>
    );
  }
}

function Key({ label, wide, onPress }: { label: string; wide?: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={
        "h-11 rounded-md border border-[var(--line)] bg-[var(--card)] text-sm font-medium uppercase text-[var(--fg)] transition-colors hover:border-[var(--accent)] active:scale-95 " +
        (wide ? "flex-[1.5] px-1" : "flex-1")
      }
    >
      {label}
    </button>
  );
}

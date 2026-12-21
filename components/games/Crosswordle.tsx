"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import {
  LINES, MAX_GUESSES, N, SEALED, allSolved, emptySolved, isRow, isWord, lineCells, lineDone,
  type Feedback, type Guess, type Solved, type Square, type View,
} from "@/lib/crosswordle";
import type { Mark } from "@/lib/games";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { playStep, stepError, viewOf } from "@/lib/wordplay";

const WINS_KEY = "crosswordle-wins";

const MARK_CLASS: Record<Mark, string> = {
  hit: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  near: "border-transparent bg-amber-400 text-[#11161c]",
  miss: "border-transparent bg-[var(--dim)] text-[var(--bg)]",
};

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

/**
 * Ronde aktif. Kotak jawaban TIDAK ada di klien: `letters` hanya berisi sel yang sudah terbuka (petunjuk
 * awal dari view + huruf hijau dari umpan balik). Tiap tebakan dinilai server (ronde tersegel) atau, kalau
 * offline, oleh SEALED dengan seed lokal (lib/wordplay.ts). Kotak lengkap (`answer`) hanya saat selesai.
 */
type Round = { ticket: RunTicket; letters: string[][]; solved: Solved; guesses: Guess[]; answer?: Square };

function fresh(ticket: RunTicket, view: View): Round {
  const letters = Array.from({ length: N }, () => Array<string>(N).fill(""));
  const solved = emptySolved();
  for (const [r, c, ch] of view.hints) {
    letters[r][c] = ch;
    solved[r][c] = true;
  }
  return { ticket, letters, solved, guesses: [] };
}

export default function Crosswordle() {
  // Dibuat setelah mount supaya hasil acak tidak beda antara server dan klien.
  const [round, setRound] = useState<Round | null>(null);
  const [line, setLine] = useState(0);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);
  const [busy, setBusy] = useState(false);
  const req = useRef(0);
  const sending = useRef(false);

  // Ronde baru menunggu tiket (biasanya sekejap); sementara itu papan lama tetap tampil.
  const again = useCallback(() => {
    const id = ++req.current;
    void getTicket("crosswordle").then(async (t) => {
      const view = (await viewOf(t, SEALED)) as View | undefined;
      if (id !== req.current || !view) return;
      sending.current = false;
      setBusy(false);
      setRound(fresh(t, view));
      setLine(0);
      setCur("");
      setMsg("");
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      again();
      setWins(Number(store.get(WINS_KEY)) || 0);
    }, 0);
    return () => clearTimeout(t);
  }, [again]);

  const won = !!round && allSolved(round.solved);
  const lost = !!round && !won && round.guesses.length >= MAX_GUESSES;
  const done = won || lost || !round;

  // Pilih garis: kalau sudah selesai, tidak bisa dipilih.
  const pick = useCallback(
    (l: number) => {
      if (!round) return;
      setLine(l);
      setCur("");
      setMsg(lineDone(round.solved, l) ? "Soal ini sudah selesai" : "");
    },
    [round],
  );

  // Ketuk sel: pilih baris sel itu; ketuk lagi di garis yang sama = ganti ke kolom.
  const tapCell = (r: number, c: number) => {
    const inLine = lineCells(line).some(([rr, cc]) => rr === r && cc === c);
    pick(inLine ? (isRow(line) ? N + c : r) : r);
  };

  const submit = useCallback(async () => {
    if (!round || done || busy || sending.current) return;
    if (lineDone(round.solved, line)) return setMsg("Soal ini sudah selesai");
    if (cur.length < N) return setMsg("Kurang huruf");
    if (!isWord(cur)) return setMsg("Tidak ada di daftar kata");
    const word = cur;
    const id = req.current;
    sending.current = true;
    setBusy(true);
    const moves = round.guesses.map((g) => [g.line, g.word]);
    const r = await playStep(round.ticket, SEALED, "", moves, [line, word]);
    if (id !== req.current) return;
    sending.current = false;
    setBusy(false);
    if (!r.ok) return setMsg(stepError(r.reason));
    const fb = r.feedback as Feedback;
    // Huruf hijau membuka sel bersama (silang), sama dengan applyGuess di server.
    const solved = round.solved.map((row) => row.slice());
    const letters = round.letters.map((row) => row.slice());
    lineCells(line).forEach(([rr, cc], i) => {
      if (fb.f[i] !== "hit") return;
      solved[rr][cc] = true;
      letters[rr][cc] = word[i];
    });
    const guesses = [...round.guesses, { line, word, marks: fb.f }];
    setRound({ ...round, solved, letters, guesses, ...(fb.answer ? { answer: fb.answer } : {}) });
    setCur("");
    setMsg("");
    if (fb.won) {
      void fire(false, () => {});
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      // Server sudah menilai tiap tebakan; skor = menang, seri = jumlah tebakan.
      void submitRun(round.ticket, {});
    }
  }, [busy, cur, done, line, round, wins]);

  const type = useCallback(
    (ch: string) => {
      if (done || busy) return;
      setMsg("");
      setCur((c) => (c.length < N ? c + ch : c));
    },
    [busy, done],
  );
  const back = useCallback(() => {
    if (busy) return;
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, [busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") return void submit();
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, submit, type]);

  if (!round) return <div className="h-80 w-[min(96vw,900px)]" />;

  const cells = lineCells(line);
  const active = new Map<string, number>(); // "r,c" -> indeks huruf di garis aktif
  cells.forEach(([r, c], i) => active.set(`${r},${c}`, i));
  const [curR, curC] = cells[Math.min(cur.length, N - 1)];
  const left = MAX_GUESSES - round.guesses.length;
  const lineGuesses = round.guesses.filter((g) => g.line === line);
  const thisDone = lineDone(round.solved, line);
  // Baris kosong di panel tebakan: minimal 5 baris, tapi tidak melebihi sisa tebakan.
  const blanks = Math.max(0, Math.min(left - (thisDone ? 0 : 1), 5 - lineGuesses.length - (thisDone ? 0 : 1)));
  // Status huruf untuk keyboard, hanya dari tebakan soal aktif (huruf abu di satu soal bisa ada di soal lain).
  const keyMark = new Map<string, Mark>();
  const rank: Record<Mark, number> = { miss: 0, near: 1, hit: 2 };
  for (const g of lineGuesses)
    [...g.word].forEach((ch, i) => {
      const m = g.marks[i];
      const prev = keyMark.get(ch);
      if (!prev || rank[m] > rank[prev]) keyMark.set(ch, m);
    });

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-4 md:w-[min(96vw,900px)]">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Crosswordle</div>
          <div className="text-xs text-[var(--dim)]">Setiap mendatar &amp; menurun adalah kata {N} huruf</div>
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

      <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-0">
        {/* Panel kiri: grid TTS + pemilih nomor */}
        <div className="flex flex-col items-center gap-4 md:flex-1 md:pr-6">
          <div className="grid w-full max-w-[400px] grid-cols-4 border border-[var(--line)] bg-[var(--line)] gap-px">
            {Array.from({ length: N * N }, (_, i) => {
              const r = Math.floor(i / N);
              const c = i % N;
              const solvedCell = round.solved[r][c];
              const idx = active.get(`${r},${c}`);
              const typed = !solvedCell && idx !== undefined ? cur[idx] : undefined;
              const isCur = !done && r === curR && c === curC;
              const num = clueNumber(r, c);
              const bg = isCur
                ? "bg-[color-mix(in_srgb,var(--accent)_45%,var(--card))]"
                : idx !== undefined
                  ? "bg-[color-mix(in_srgb,var(--accent)_18%,var(--card))]"
                  : "bg-[var(--card)]";
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => tapCell(r, c)}
                  aria-label={`Sel baris ${r + 1} kolom ${c + 1}`}
                  className={
                    "relative grid aspect-square place-content-center text-3xl font-semibold uppercase transition-colors sm:text-4xl " +
                    bg + (solvedCell ? " text-[var(--accent)]" : " text-[var(--fg)]")
                  }
                >
                  {num > 0 && (
                    <span className="absolute left-1 top-0.5 text-[10px] font-medium tabular-nums text-[var(--dim)]">{num}</span>
                  )}
                  {solvedCell ? round.letters[r][c] : typed ?? (lost ? (round.answer?.[r][c] ?? "") : "")}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Pilih soal">
            {Array.from({ length: LINES }, (_, l) => {
              const on = line === l;
              const fin = lineDone(round.solved, l);
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => pick(l)}
                  aria-pressed={on}
                  aria-label={`${lineNumber(l)} ${isRow(l) ? "mendatar" : "menurun"}`}
                  className={
                    "relative h-10 min-w-11 overflow-hidden rounded-md px-2 text-sm font-semibold tabular-nums transition-colors " +
                    (on
                      ? "bg-[var(--accent)] text-[var(--bg)]"
                      : fin
                        ? "border border-[var(--line)] text-[var(--dim)] line-through"
                        : "border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)]")
                  }
                >
                  {lineNumber(l)}
                  <span className="ml-0.5 text-xs">{isRow(l) ? "→" : "↓"}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Panel kanan: tebakan untuk soal aktif + keyboard */}
        <div className="flex flex-col items-center gap-4 border-t border-[var(--line)] pt-5 md:flex-1 md:border-l md:border-t-0 md:pl-6 md:pt-0">
          <div className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">
            {lineNumber(line)} {isRow(line) ? "Mendatar" : "Menurun"}
          </div>
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {lineGuesses.map((g, i) => (
              <div key={i} className="flex gap-1">
                {[...g.word].map((ch, j) => (
                  <span key={j} className={"grid size-10 place-content-center rounded border-2 text-base font-bold uppercase " + MARK_CLASS[g.marks[j]]}>
                    {ch}
                  </span>
                ))}
              </div>
            ))}
            {!thisDone && !won && !lost && (
              <div className="flex gap-1">
                {cells.map(([r, c], j) => {
                  const ch = round.solved[r][c] ? round.letters[r][c] : cur[j];
                  return (
                    <span
                      key={j}
                      className={
                        "grid size-10 place-content-center rounded border-2 bg-[var(--card)] text-base font-bold uppercase text-[var(--fg)] " +
                        (ch ? "border-[var(--dim)]" : "border-[var(--line)]")
                      }
                    >
                      {cur[j] ?? ""}
                    </span>
                  );
                })}
              </div>
            )}
            {Array.from({ length: blanks }, (_, i) => (
              <div key={`b${i}`} className="flex gap-1">
                {Array.from({ length: N }, (_, j) => (
                  <span key={j} className="size-10 rounded border-2 border-[var(--line)]" />
                ))}
              </div>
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
              msg || (thisDone ? "Soal ini sudah selesai — pilih nomor lain" : "Ketik tebakan lalu tekan Enter")
            )}
          </p>

          <div className="flex w-full max-w-[420px] flex-col gap-1.5">
            {KEY_ROWS.map((row, i) => (
              <div key={row} className={"flex justify-center gap-1 " + (i === 1 ? "px-[5%]" : "")}>
                {i === 2 && <Key wide label="Enter" onPress={() => void submit()} />}
                {[...row].map((ch) => (
                  <Key key={ch} label={ch} mark={keyMark.get(ch)} onPress={() => type(ch)} />
                ))}
                {i === 2 && <Key wide label="⌫" aria="Hapus" onPress={back} />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Nomor TTS: sel baris atas dan kolom kiri bernomor 1..7 (grid penuh tanpa blok). */
function clueNumber(r: number, c: number): number {
  if (r === 0) return c + 1;
  if (c === 0) return N + r;
  return 0;
}

/** Nomor soal: mendatar baris r berawal di (r,0), menurun kolom k berawal di (0,k). */
const lineNumber = (l: number) => (isRow(l) ? clueNumber(l, 0) : clueNumber(0, l - N));

function Key({ label, wide, mark, aria, onPress }: { label: string; wide?: boolean; mark?: Mark; aria?: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={aria}
      className={
        "h-12 rounded-md border text-xs font-semibold uppercase transition-colors active:scale-95 " +
        (mark ? MARK_CLASS[mark] : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)] ") +
        (wide ? " flex-[1.6] px-1 text-[11px]" : " flex-1")
      }
    >
      {label}
    </button>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { fire } from "@/lib/confetti";
import { MARK_RANK, type Mark } from "@/lib/games";
import { GIVE_UP, LENS, MODES, SEALED, isWord, optOf, type Feedback, type MultiLen } from "@/lib/multidle";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { playStep, stepError } from "@/lib/wordplay";

// Dordle / Quordle / Octordle / Sedecordle: satu tebakan dinilai di banyak papan sekaligus (lib/multidle.ts).
const MODE_KEY = "multidle-mode";
const LEN_KEY = "multidle-len";
const winKey = (b: number, len: MultiLen) => `multidle-wins-${b}${len === 5 ? "" : `-${len}`}`;

/**
 * Ronde aktif. Jawaban TIDAK ada di klien: tiap tebakan dinilai server (ronde tersegel) atau, kalau offline,
 * oleh SEALED dengan seed lokal (lib/wordplay.ts). Jawaban baru diketahui saat ronde selesai.
 */
type Round = { opt: string; ticket: RunTicket };

const CLASS: Record<Mark, string> = {
  hit: "bg-[var(--accent)] text-[var(--bg)]",
  near: "bg-amber-400 text-[#11161c]",
  miss: "bg-[var(--dim)] text-[var(--bg)]",
};
// Segmen tombol keyboard: hanya warna latar, label tetap di atas.
const SEG: Record<Mark, string> = {
  hit: "bg-[var(--accent)]",
  near: "bg-amber-400",
  miss: "bg-[var(--dim)] opacity-60",
};

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

// Ukuran per mode: jumlah kolom papan, tinggi baris, dan susunan segmen tombol (kolom x baris).
const LAYOUT: Record<number, { width: string; cols: string; strip: string; slim: string; input: string; text: string; seg: [number, number] }> = {
  2: { width: "w-[min(94vw,520px)]", cols: "grid-cols-2", strip: "h-7", slim: "h-4", input: "h-12", text: "text-sm", seg: [2, 1] },
  4: { width: "w-[min(96vw,1100px)]", cols: "grid-cols-2 md:grid-cols-4", strip: "h-6", slim: "h-3.5", input: "h-11", text: "text-xs", seg: [2, 2] },
  8: { width: "w-[min(96vw,1100px)]", cols: "grid-cols-2 md:grid-cols-4", strip: "h-5", slim: "h-3", input: "h-10", text: "text-[11px]", seg: [4, 2] },
  16: { width: "w-[min(96vw,1100px)]", cols: "grid-cols-4 lg:grid-cols-8", strip: "h-4", slim: "h-2.5", input: "h-7", text: "text-[9px]", seg: [4, 4] },
};

export default function Multidle() {
  const [mode, setMode] = useState(0);
  const [len, setLen] = useState<MultiLen>(5);
  const [round, setRound] = useState<Round | null>(null);
  const [guesses, setGuesses] = useState<string[]>([]);
  /** Warna tiap tebakan di tiap papan: marks[tebakan][papan] (dari umpan balik). */
  const [marks, setMarks] = useState<Mark[][][]>([]);
  /** Jawaban, hanya setelah ronde selesai. */
  const [answers, setAnswers] = useState<string[] | null>(null);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"" | "stats" | "info">("");
  const req = useRef(0);
  const sending = useRef(false);

  const { boards, rows, name } = MODES[mode];
  const L = LAYOUT[boards];
  // 16 papan x 7 huruf: di layar kecil 3 papan sebaris supaya hurufnya tetap terbaca.
  const boardCols = boards === 16 && len === 7 ? "grid-cols-3 sm:grid-cols-4 lg:grid-cols-8" : L.cols;
  const cells = { gridTemplateColumns: `repeat(${len}, minmax(0, 1fr))` };
  // Papan selesai di tebakan ke-berapa (-1 = belum): baris yang semuanya hijau.
  const solvedAt = Array.from({ length: boards }, (_, b) => marks.findIndex((g) => g[b]?.every((m) => m === "hit")));
  const allSolved = solvedAt.every((s) => s >= 0);
  const lost = !allSolved && (gaveUp || guesses.length >= rows);
  const done = allSolved || lost;

  const start = useCallback((m: number, n: MultiLen) => {
    const id = ++req.current;
    sending.current = false;
    setMode(m);
    setLen(n);
    setRound(null);
    setGuesses([]);
    setMarks([]);
    setAnswers(null);
    setCur("");
    setMsg("");
    setGaveUp(false);
    setBusy(false);
    setWins(Number(store.get(winKey(MODES[m].boards, n))) || 0);
    store.set(MODE_KEY, String(m));
    store.set(LEN_KEY, String(n));
    const opt = optOf(m, n);
    void getTicket("multidle", 4000, opt).then((ticket) => {
      if (id === req.current) setRound({ opt, ticket });
    });
  }, []);

  useEffect(() => {
    const m = Number(store.get(MODE_KEY));
    const n = LENS.find((x) => String(x) === store.get(LEN_KEY)) ?? 5;
    // localStorage baru boleh dibaca setelah mount (hindari hydration mismatch).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start(Number.isInteger(m) && m >= 0 && m < MODES.length ? m : 0, n);
  }, [start]);

  /** Kirim satu langkah; null = gagal (pesan sudah tampil, state ronde tidak berubah). */
  const send = async (move: string): Promise<Feedback | null> => {
    if (!round || sending.current) return null;
    const id = req.current;
    sending.current = true;
    setBusy(true);
    const moves: string[] = [...guesses];
    const r = await playStep(round.ticket, SEALED, round.opt, moves, move);
    if (id !== req.current) return null;
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setMsg(stepError(r.reason));
      return null;
    }
    const fb = r.feedback as Feedback;
    if (fb.answers) setAnswers(fb.answers);
    return fb;
  };

  // Tanpa useCallback: React Compiler yang memoisasi.
  const submit = async () => {
    if (done || busy) return;
    if (cur.length < len) return setMsg("Kurang huruf");
    if (!isWord(cur, len)) return setMsg("Tidak ada di daftar kata");
    if (guesses.includes(cur)) return setMsg("Sudah pernah ditebak");
    if (!round) return setMsg("Memuat soal…");
    const word = cur;
    const fb = await send(word);
    if (!fb?.f) return;
    setGuesses([...guesses, word]);
    setMarks([...marks, fb.f]);
    setCur("");
    setMsg("");
    if (fb.won) {
      void fire(false, () => {});
      // Papan peringkat: server menilai tiap tebakan; skor = menang, seri = tebakan ekstra.
      void submitRun(round.ticket, {});
      const w = (Number(store.get(winKey(boards, len))) || 0) + 1;
      store.set(winKey(boards, len), String(w));
      setWins(w);
    }
  };

  // Menyerah juga dinilai server (ronde selesai, jawaban dibuka).
  const giveUp = async () => {
    if (done || busy || !round) return;
    const fb = await send(GIVE_UP);
    if (fb?.done) setGaveUp(true);
  };

  const type = (ch: string) => {
    if (done || busy) return;
    setMsg("");
    setCur((c) => (c.length < len ? c + ch : c));
  };
  const back = () => !busy && setCur((c) => c.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      // Jangan bajak Enter/Spasi saat fokus di tombol (mis. pill mode) agar tetap bisa dipakai lewat keyboard.
      if (e.key === "Enter" && e.target instanceof HTMLButtonElement && !e.target.dataset.key) return;
      if (e.key === "Enter") {
        e.preventDefault();
        return void submit();
      }
      if (e.key === "Backspace") return void back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Sengaja tanpa daftar dependensi: listener dipasang ulang tiap render agar selalu memakai state terbaru.
  });

  // Status tiap huruf per papan: penilaian terbaik sampai papan itu selesai.
  const boardMarks: Record<string, Mark>[] = [];
  for (let b = 0; b < boards; b++) {
    const km: Record<string, Mark> = {};
    const upto = solvedAt[b] >= 0 ? solvedAt[b] + 1 : guesses.length;
    for (let r = 0; r < upto; r++) {
      const g = guesses[r];
      const gm = marks[r][b];
      for (let i = 0; i < len; i++) {
        const p = km[g[i]];
        if (!p || MARK_RANK[gm[i]] > MARK_RANK[p]) km[g[i]] = gm[i];
      }
    }
    boardMarks.push(km);
  }
  const solvedCount = solvedAt.filter((s) => s >= 0).length;

  const pill = "rounded-md px-2.5 py-1 text-xs font-medium transition-colors";
  const iconBtn =
    "grid h-8 w-8 place-content-center rounded-md border border-[var(--line)] bg-[var(--card)] text-[var(--dim)] transition-colors hover:text-[var(--fg)] aria-pressed:text-[var(--accent)]";

  return (
    <div className={"flex flex-col gap-3 " + L.width}>
      {/* Baris atas: pill mode + menyerah di kiri, tombol ikon di kanan. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-display text-base uppercase tracking-[0.16em] text-[var(--fg)]">{name}</span>
          {MODES.map((m, i) => (
            <button
              key={m.name}
              type="button"
              onClick={() => start(i, len)}
              aria-pressed={i === mode}
              title={m.name}
              className={
                pill +
                " " +
                (i === mode
                  ? "bg-[var(--accent)] text-[var(--bg)]"
                  : "bg-[var(--card)] text-[var(--dim)] hover:text-[var(--fg)]")
              }
            >
              {m.boards}
            </button>
          ))}
          <span role="group" aria-label="Panjang kata" className="flex gap-1.5 border-l border-[var(--line)] pl-1.5">
            {LENS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => start(mode, n)}
                aria-pressed={n === len}
                className={pill + " " + (n === len ? "bg-[var(--accent)] text-[var(--bg)]" : "bg-[var(--card)] text-[var(--dim)] hover:text-[var(--fg)]")}
              >
                {n} huruf
              </button>
            ))}
          </span>
          <button
            type="button"
            onClick={() => void giveUp()}
            disabled={done || busy || !round}
            className={pill + " bg-[var(--card)] text-[var(--dim)] hover:text-[var(--fg)] disabled:opacity-40"}
          >
            Menyerah
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="mr-1 text-xs tabular-nums text-[var(--dim)]">
            {solvedCount}/{boards} · {guesses.length}/{rows}
          </span>
          <button
            type="button"
            aria-label="Statistik"
            aria-pressed={panel === "stats"}
            onClick={() => setPanel((p) => (p === "stats" ? "" : "stats"))}
            className={iconBtn}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
              <rect x="2" y="8" width="3" height="6" rx="0.5" />
              <rect x="6.5" y="3" width="3" height="11" rx="0.5" />
              <rect x="11" y="6" width="3" height="8" rx="0.5" />
            </svg>
          </button>
          <button type="button" aria-label="Main baru" onClick={() => start(mode, len)} className={iconBtn}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5V5h-2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Cara main"
            aria-pressed={panel === "info"}
            onClick={() => setPanel((p) => (p === "info" ? "" : "info"))}
            className={iconBtn}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
              <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm.9 10.6H7.1V7h1.8v4.6ZM8 5.9a1.05 1.05 0 1 1 0-2.1 1.05 1.05 0 0 1 0 2.1Z" />
            </svg>
          </button>
        </div>
      </div>

      {panel === "stats" && (
        <div className="grid grid-cols-4 gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          {MODES.map((m) => (
            <div key={m.name}>
              <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{m.name}</div>
              <div className="font-display text-sm tabular-nums text-[var(--fg)]">
                {m.boards === boards ? wins : Number(store.get(winKey(m.boards, len))) || 0}
              </div>
            </div>
          ))}
        </div>
      )}
      {panel === "info" && (
        <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <div className="mb-1 font-display text-sm uppercase tracking-wider text-[var(--fg)]">Cara main</div>
          Tebak {boards} kata {len} huruf sekaligus dalam {rows} percobaan. Setiap tebakan dinilai di semua papan:{" "}
          <span className="font-semibold text-[var(--accent)]">hijau</span> = posisi benar,{" "}
          <span className="font-semibold text-amber-500">kuning</span> = ada di posisi lain, abu-abu = tidak ada. Tiap tombol
          keyboard terbagi per papan, jadi kamu bisa melihat status huruf itu di masing-masing papan.
        </div>
      )}

      <div className={"grid gap-x-3 gap-y-4 sm:gap-x-5 " + boardCols}>
        {Array.from({ length: boards }, (_, b) => {
          const a = answers?.[b] ?? "";
          const end = solvedAt[b] >= 0 ? solvedAt[b] + 1 : guesses.length;
          const shown = guesses.slice(0, end);
          const solved = solvedAt[b] >= 0;
          // Baris input hanya muncul untuk papan yang masih main (atau untuk membuka jawaban saat kalah).
          const showInput = !solved && (guesses.length < rows || lost);
          const remaining = rows - shown.length - (showInput ? 1 : 0);
          return (
            <div
              key={b}
              aria-label={`Papan ${b + 1}${solved ? ", selesai" : ""}`}
              className={"flex flex-col gap-[3px] transition-opacity " + (solved && !done ? "opacity-60" : "")}
            >
              {shown.map((g, r) => {
                const gm = marks[r][b];
                return (
                  <div key={r} className="grid gap-[3px]" style={cells}>
                    {gm.map((m, i) => (
                      <span
                        key={i}
                        className={`grid place-content-center rounded-[3px] font-display uppercase leading-none ${L.strip} ${L.text} ${CLASS[m]}`}
                      >
                        {g[i]}
                      </span>
                    ))}
                  </div>
                );
              })}
              {showInput && (
                <div className="my-[2px] grid gap-[3px]" style={cells}>
                  {Array.from({ length: len }, (_, i) => {
                    const reveal = lost;
                    const ch = reveal ? a[i] : cur[i];
                    return (
                      <span
                        key={i}
                        className={
                          `grid place-content-center rounded-[4px] border font-display uppercase ${L.input} ` +
                          (boards >= 16 ? "text-[11px] " : boards >= 8 ? "text-sm " : "text-lg ") +
                          (reveal
                            ? "border-[var(--line)] bg-[var(--card)] text-[var(--dim)]"
                            : ch
                              ? "border-[var(--dim)] bg-[var(--card)] text-[var(--fg)]"
                              : "border-[var(--line)] bg-[var(--card)]")
                        }
                      >
                        {ch ?? ""}
                      </span>
                    );
                  })}
                </div>
              )}
              {Array.from({ length: Math.max(0, remaining) }, (_, r) => (
                <div key={`e${r}`} className={"grid gap-[3px] " + (solved ? "opacity-40" : "")} style={cells}>
                  {Array.from({ length: len }, (_, i) => (
                    <span key={i} className={`rounded-[3px] border border-[var(--line)] bg-[var(--card)] ${L.slim}`} />
                  ))}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {done ? (
          <>
            {allSolved
              ? `Semua tertebak dalam ${guesses.length} tebakan! `
              : answers
                ? `Jawaban: ${answers.filter((_, b) => solvedAt[b] < 0).join(", ").toUpperCase()}. `
                : ""}
            <button onClick={() => start(mode, len)} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-1.5">
        {KEY_ROWS.map((row, i) => (
          <div key={row} className="flex justify-center gap-1 sm:gap-1.5">
            {i === 2 && (
              <KeyButton wide label="Hapus" onPress={back}>
                <svg viewBox="0 0 24 16" className="h-4 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M7 1h15v14H7L1 8Z" strokeLinejoin="round" />
                  <path d="m11 5 6 6m0-6-6 6" strokeLinecap="round" />
                </svg>
              </KeyButton>
            )}
            {[...row].map((ch) => (
              <KeyButton
                key={ch}
                label={ch}
                marks={boardMarks.map((km) => km[ch] ?? null)}
                solved={solvedAt.map((s) => s >= 0)}
                seg={L.seg}
                onPress={() => type(ch)}
              >
                {ch}
              </KeyButton>
            ))}
            {i === 2 && (
              <KeyButton wide label="Enter" onPress={() => void submit()}>
                Enter
              </KeyButton>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function KeyButton({
  label,
  marks,
  solved,
  seg,
  wide,
  onPress,
  children,
}: {
  label: string;
  marks?: (Mark | null)[];
  solved?: boolean[];
  seg?: [number, number];
  wide?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  // Huruf yang sudah pasti tidak ada di semua papan yang masih main: redupkan seluruh tombol.
  const live = marks?.filter((_, b) => !solved?.[b]) ?? [];
  const dead = live.length > 0 && live.every((m) => m === "miss");
  const anyMark = marks?.some(Boolean);
  return (
    <button
      type="button"
      data-key={label}
      aria-label={label}
      onClick={onPress}
      className={
        "relative grid h-12 place-content-center overflow-hidden rounded-md bg-[var(--card)] text-[13px] font-semibold uppercase text-[var(--fg)] ring-1 ring-[var(--line)] transition-colors active:bg-[var(--line)] sm:h-14 sm:text-base " +
        (wide ? "min-w-0 max-w-[110px] flex-[1.6] px-1 text-[11px] normal-case sm:text-sm " : "min-w-0 max-w-[66px] flex-1 ") +
        (dead ? "opacity-40" : "")
      }
    >
      {marks && seg && anyMark && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 grid"
          style={{ gridTemplateColumns: `repeat(${seg[0]}, 1fr)`, gridTemplateRows: `repeat(${seg[1]}, 1fr)` }}
        >
          {marks.map((m, b) => (
            <span key={b} className={m && !solved?.[b] ? SEG[m] : ""} />
          ))}
        </span>
      )}
      <span className="relative drop-shadow-[0_0_2px_var(--card)]">{children}</span>
    </button>
  );
}

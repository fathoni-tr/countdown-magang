"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { HINT, SEALED, isWord, type Feedback } from "@/lib/furdle";
import { MARK_RANK, MAX_HINTS, ROWS, type Mark } from "@/lib/games";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { playStep, stepError } from "@/lib/wordplay";
import { LENGTHS, type Len } from "@/lib/words";

const LEN_KEY = "furdle-len";
const streakKey = (n: Len) => `furdle-streak-${n}`;
const bestKey = (n: Len) => `furdle-best-${n}`;

/**
 * Ronde aktif. Jawaban TIDAK ada di klien: tiap tebakan / bantuan dinilai server (ronde tersegel) atau,
 * kalau offline, oleh SEALED dengan seed lokal (lib/wordplay.ts). Jawaban baru diketahui saat selesai.
 */
type Round = { len: Len; ticket: RunTicket };
type Row = { word: string; marks: Mark[] };

const MARK_CLASS: Record<Mark, string> = {
  hit: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  near: "border-transparent bg-amber-400 text-[#11161c]",
  miss: "border-transparent bg-[var(--dim)] text-[var(--bg)]",
};

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

const Bulb = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="size-4" aria-hidden>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.3.3.5.7.5 1.1v1h6v-1c0-.4.2-.8.5-1.1A6 6 0 0 0 12 3Z" />
  </svg>
);

export default function Furdle() {
  const [len, setLen] = useState<Len>(5);
  const [round, setRound] = useState<Round | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  /** Langkah yang sudah diterima (kata / HINT), untuk penilaian lokal saat offline. */
  const [moves, setMoves] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  /** Huruf hasil bantuan: posisi -> huruf (dari umpan balik). */
  const [revealed, setRevealed] = useState<[number, string][]>([]);
  const [won, setWon] = useState(false);
  const [done, setDone] = useState(false);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const req = useRef(0);
  const sending = useRef(false);

  const start = useCallback((n: Len) => {
    const id = ++req.current;
    sending.current = false;
    setLen(n);
    setRound(null);
    setRows([]);
    setMoves([]);
    setCur("");
    setMsg("");
    setRevealed([]);
    setWon(false);
    setDone(false);
    setAnswer("");
    setBusy(false);
    store.set(LEN_KEY, String(n));
    void getTicket("furdle", 4000, String(n)).then((ticket) => {
      // Hanya ronde yang terakhir diminta; klik ganti panjang yang cepat tidak saling timpa.
      if (id === req.current) setRound({ len: n, ticket });
    });
  }, []);

  // Panjang kata yang terakhir dipakai diingat antar kunjungan.
  useEffect(() => {
    const saved = Number(store.get(LEN_KEY)) as Len;
    // localStorage baru boleh dibaca setelah mount (hindari hydration mismatch).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start(LENGTHS.includes(saved) ? saved : 5);
  }, [start]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStreak(Number(store.get(streakKey(len))) || 0);
    setBest(Number(store.get(bestKey(len))) || 0);
  }, [len]);

  const reject = useCallback((text: string) => {
    setMsg(text);
    setShake((n) => n + 1);
  }, []);

  /** Kirim satu langkah; null = gagal (pesan sudah tampil, state ronde tidak berubah). */
  const send = useCallback(
    async (move: string): Promise<Feedback | null> => {
      if (!round || sending.current) return null;
      const id = req.current;
      sending.current = true;
      setBusy(true);
      const r = await playStep(round.ticket, SEALED, String(round.len), moves, move);
      if (id !== req.current) return null;
      sending.current = false;
      setBusy(false);
      if (!r.ok) {
        reject(stepError(r.reason));
        return null;
      }
      setMoves([...moves, move]);
      return r.feedback as Feedback;
    },
    [moves, reject, round],
  );

  const finish = useCallback(
    (fb: Feedback) => {
      if (!fb.done) return;
      setDone(true);
      setAnswer(fb.answer ?? "");
      if (fb.won) {
        setWon(true);
        void fire(false, () => {});
        // Papan peringkat menghitung menang yang dinilai server; beruntun tetap statistik lokal.
        if (round) void submitRun(round.ticket, {});
        const s = streak + 1;
        setStreak(s);
        store.set(streakKey(len), String(s));
        if (s > best) {
          setBest(s);
          store.set(bestKey(len), String(s));
        }
      } else {
        setStreak(0);
        store.set(streakKey(len), "0");
      }
    },
    [best, len, round, streak],
  );

  const submit = useCallback(async () => {
    if (done || busy) return;
    if (cur.length < len) return reject("Kurang huruf");
    if (!isWord(len, cur)) return reject("Tidak ada di daftar kata");
    if (!round) return setMsg("Memuat soal…");
    const word = cur;
    const fb = await send(word);
    if (!fb?.f) return;
    setRows((r) => [...r, { word, marks: fb.f! }]);
    setCur("");
    setMsg("");
    finish(fb);
  }, [busy, cur, done, finish, len, reject, round, send]);

  const type = useCallback(
    (ch: string) => {
      if (done || busy) return;
      setMsg("");
      setCur((c) => (c.length < len ? c + ch : c));
    },
    [busy, done, len],
  );

  const back = useCallback(() => {
    if (busy) return;
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, [busy]);

  const hint = async () => {
    if (done || busy || !round || revealed.length >= MAX_HINTS) return;
    // Posisi yang masih bisa dibuka: belum dibuka dan belum pernah hijau.
    const known = Array.from({ length: len }, (_, i) => revealed.some(([j]) => j === i) || rows.some((r) => r.marks[i] === "hit"));
    if (known.every(Boolean)) return reject("Semua huruf sudah ketahuan");
    const fb = await send(HINT);
    if (!fb?.hint) return;
    setRevealed((v) => [...v, fb.hint!]);
    setMsg("");
  };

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

  // Warna tiap huruf di papan tik: ambil penilaian terbaik yang pernah didapat.
  const keyMark = useMemo(() => {
    const m: Record<string, Mark> = {};
    for (const { word, marks } of rows) {
      for (let i = 0; i < word.length; i++) {
        const prev = m[word[i]];
        if (!prev || MARK_RANK[marks[i]] > MARK_RANK[prev]) m[word[i]] = marks[i];
      }
    }
    return m;
  }, [rows]);

  const hintsLeft = MAX_HINTS - revealed.length;

  return (
    // Lebar papan dan ukuran huruf (ikut jumlah kolom) diatur .furdle di
    // globals.css; --cols dipakai grid tiap baris.
    <div className="furdle flex flex-col gap-3" style={{ "--cols": len, "--fit": Math.max(6, len) } as React.CSSProperties}>
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Furdle</div>
          <div className="text-xs text-[var(--dim)]">
            Tebak kata {len} huruf, {ROWS} percobaan
          </div>
        </div>
        <div className="flex gap-2">
          <Stat label="Beruntun" value={streak} />
          <Stat label="Terbaik" value={best} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        {/* Ganti panjang kata = ronde baru, termasuk beruntun & terbaik yang
            dicatat terpisah per panjang. */}
        <div className="flex overflow-hidden rounded-lg border border-[var(--line)]">
          {LENGTHS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => start(n)}
              aria-pressed={n === len}
              className={
                "px-3 py-1 text-xs tabular-nums transition-colors " +
                (n === len
                  ? "bg-[var(--accent)] text-[var(--bg)]"
                  : "text-[var(--dim)] hover:text-[var(--fg)]")
              }
            >
              {n}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void hint()}
          disabled={done || busy || !round || hintsLeft === 0}
          className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
        >
          <Bulb />
          Bantuan · {hintsLeft}
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {Array.from({ length: ROWS }, (_, r) => {
          const submitted = r < rows.length;
          const active = !submitted && r === rows.length;
          const word = submitted ? rows[r].word : active ? cur : "";
          const marks = submitted ? rows[r].marks : null;
          return (
            <div
              // Baris aktif di-remount tiap `shake` naik supaya animasi goyang
              // jalan lagi; tanpa itu animasi hanya main sekali.
              key={active ? `${r}-${shake}` : r}
              className={"furdle-row" + (active && shake ? " furdle-shake" : "")}
            >
              {Array.from({ length: len }, (_, i) => {
                // Huruf hasil bantuan muncul samar bergaris putus-putus di sel
                // yang masih kosong, jadi terbaca sebagai petunjuk, bukan
                // tebakan yang sudah dikirim.
                const hintCh = revealed.find(([j]) => j === i)?.[1];
                const isHint = !submitted && !word[i] && hintCh !== undefined;
                return (
                  <span
                    key={i}
                    className={
                      "grid aspect-square place-content-center rounded-md border-2 text-[length:var(--letter)] font-semibold uppercase " +
                      (marks
                        ? `furdle-flip ${MARK_CLASS[marks[i]]}`
                        : isHint
                          ? "border-dashed border-[var(--accent)] text-[var(--accent)] opacity-60"
                          : word[i]
                            ? "furdle-pop border-[var(--dim)] text-[var(--fg)]"
                            : "border-[var(--line)] text-[var(--fg)]")
                    }
                    style={marks ? { animationDelay: `${i * 90}ms` } : undefined}
                  >
                    {word[i] ?? (isHint ? hintCh : "")}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]">
        {done ? (
          <>
            {won ? "Tepat! " : answer ? `Jawabannya ${answer.toUpperCase()}. ` : ""}
            <button
              onClick={() => start(len)}
              className="underline underline-offset-4 hover:text-[var(--fg)]"
            >
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="flex flex-col gap-1.5">
        {KEY_ROWS.map((row, i) => (
          <div key={row} className="furdle-keys">
            {i === 2 && <Key wide label="↵" onPress={() => void submit()} />}
            {[...row].map((ch) => (
              <Key key={ch} label={ch} mark={keyMark[ch]} onPress={() => type(ch)} />
            ))}
            {i === 2 && <Key wide label="⌫" onPress={back} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Key({
  label,
  mark,
  wide,
  onPress,
}: {
  label: string;
  mark?: Mark;
  wide?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={
        "furdle-key h-[44px] rounded-md text-[14px] font-medium uppercase transition-colors " +
        (wide ? "furdle-key-wide text-[17px] " : "") +
        (mark
          ? MARK_CLASS[mark]
          : "border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] active:bg-[var(--line)]")
      }
    >
      {label}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

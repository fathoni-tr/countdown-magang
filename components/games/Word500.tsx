"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { isWord } from "@/lib/furdle";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { ROWS, SEALED, keyMarks, nextMark, type Counts, type Feedback, type Guessmark } from "@/lib/word500";
import { playStep, stepError } from "@/lib/wordplay";
import { LENGTHS, type Len } from "@/lib/words";

const LEN_KEY = "word500-len";
const streakKey = (n: Len) => `word500-streak-${n}`;
const bestKey = (n: Len) => `word500-best-${n}`;
const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

// Indeks = Guessmark: tanpa tanda, hijau, kuning, merah.
const MARK_CLASS = ["", "border-transparent bg-emerald-600 text-white", "border-transparent bg-[#bf9b0b] text-white", "border-transparent bg-red-600 text-white"];
const MARK_NAME = ["belum ditandai", "ditandai hijau", "ditandai kuning", "ditandai merah"];
const BOX_NAME = ["hijau", "kuning", "merah"];
const CELL = "grid aspect-square place-content-center rounded-md border-2 text-[length:var(--letter)] font-semibold uppercase ";

type Row = { word: string; counts: Counts };

export default function Word500() {
  const [len, setLen] = useState<Len>(5);
  const [ticket, setTicket] = useState<RunTicket | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  /** Dugaan warna per kotak, per baris. */
  const [marks, setMarks] = useState<Guessmark[][]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  const [end, setEnd] = useState<{ won: boolean; answer: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const req = useRef(0);
  const sending = useRef(false);

  const start = useCallback((n: Len) => {
    const id = ++req.current;
    sending.current = false;
    setLen(n);
    store.set(LEN_KEY, String(n));
    setStreak(Number(store.get(streakKey(n))) || 0);
    setBest(Number(store.get(bestKey(n))) || 0);
    setTicket(null);
    setRows([]);
    setMarks([]);
    setCur("");
    setMsg("");
    setEnd(null);
    setBusy(false);
    void getTicket("word500", 4000, String(n)).then((t) => {
      if (id === req.current) setTicket(t);
    });
  }, []);

  useEffect(() => {
    // Tiket & localStorage baru dibaca setelah mount (SSR aman).
    const saved = Number(store.get(LEN_KEY)) as Len;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start(LENGTHS.includes(saved) ? saved : 5);
  }, [start]);

  const reject = useCallback((text: string) => {
    setMsg(text);
    setShake((n) => n + 1);
  }, []);

  const submit = useCallback(async () => {
    if (end || sending.current) return;
    if (cur.length < len) return reject("Kurang huruf");
    if (!isWord(len, cur)) return reject("Tidak ada di daftar kata");
    if (!ticket) return setMsg("Memuat soal…");
    const id = req.current;
    const word = cur;
    sending.current = true;
    setBusy(true);
    const r = await playStep(ticket, SEALED, String(len), rows.map((x) => x.word), word);
    if (id !== req.current) return;
    sending.current = false;
    setBusy(false);
    if (!r.ok) return reject(stepError(r.reason));
    const fb = r.feedback as Feedback;
    setRows([...rows, { word, counts: fb.c }]);
    setCur("");
    setMsg("");
    if (!fb.done) return;
    setEnd({ won: fb.won, answer: fb.answer ?? "" });
    const s = fb.won ? streak + 1 : 0;
    setStreak(s);
    store.set(streakKey(len), String(s));
    if (s > best) {
      setBest(s);
      store.set(bestKey(len), String(s));
    }
    if (fb.won) {
      void fire(false, () => {});
      void submitRun(ticket, {});
    }
  }, [best, cur, end, len, reject, rows, streak, ticket]);

  const type = useCallback(
    (ch: string) => {
      if (end || sending.current) return;
      setMsg("");
      setCur((c) => (c.length < len ? c + ch : c));
    },
    [end, len],
  );

  const back = useCallback(() => {
    if (sending.current) return;
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, []);

  const toggle = (r: number, i: number) =>
    setMarks((all) => {
      const next = Array.from({ length: ROWS }, (_, k) => all[k] ?? (Array(len).fill(0) as Guessmark[]));
      next[r] = next[r].map((m, j) => (j === i ? nextMark(m) : m));
      return next;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        // Isian kosong: biarkan Enter mengaktifkan tombol yang sedang fokus (tandai kotak, dll.).
        if (!cur) return;
        e.preventDefault();
        return void submit();
      }
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, cur, submit, type]);

  const letterMark = useMemo(() => keyMarks(rows.map((r) => r.word), marks), [rows, marks]);

  return (
    // Tampilan memakai kelas .furdle (globals.css). Selnya dikunci ke 6 huruf + 3 kotak angka, jadi
    // kotaknya sama besar di mode 4-6; mode 7 huruf sedikit lebih kecil supaya muat.
    <div
      className="furdle flex flex-col gap-3"
      style={{ "--furdle-gap": "5px", "--fit": Math.max(6, len) + 3, "--cell": "calc((var(--furdle-w) - var(--furdle-gap) * var(--fit)) / var(--fit))" } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Word500</div>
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
        {/* Ganti panjang kata = ronde baru; beruntun & terbaik dicatat terpisah per panjang. */}
        <div className="flex overflow-hidden rounded-lg border border-[var(--line)]" role="group" aria-label="Panjang kata">
          {LENGTHS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => start(n)}
              aria-pressed={n === len}
              className={
                "px-3 py-1 text-xs tabular-nums transition-colors " +
                (n === len ? "bg-[var(--accent)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
              }
            >
              {n}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => start(len)}
          className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs text-[var(--fg)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          Kata baru
        </button>
      </div>

      <p className="text-center text-xs text-[var(--dim)]">
        Angka = jumlah huruf <b className="text-emerald-600">tepat</b>, <b className="text-[#bf9b0b]">salah posisi</b>, dan{" "}
        <b className="text-red-600">tidak ada</b>. Ketuk huruf untuk menandai dugaanmu.
      </p>

      <div className="flex flex-col gap-[var(--furdle-gap)]">
        {Array.from({ length: ROWS }, (_, r) => {
          const row = rows[r];
          const active = !end && r === rows.length;
          const word = row?.word ?? (active ? cur : "");
          return (
            <div
              // Kunci berubah saat baris dikirim (animasi balik) dan tiap `shake` naik (animasi goyang).
              key={active ? `${r}-${shake}` : r}
              className={"furdle-row" + (active && shake ? " furdle-shake" : "")}
              // Kolom 0px = jarak ekstra antara huruf dan angka.
              style={{ gridTemplateColumns: `repeat(${len}, var(--cell)) 0px repeat(3, var(--cell))` }}
            >
              {Array.from({ length: len }, (_, i) => {
                const ch = word[i] ?? "";
                if (!row)
                  return (
                    <span key={i} className={CELL + (ch ? "furdle-pop border-[var(--dim)] text-[var(--fg)]" : "border-[var(--line)]")}>
                      {ch}
                    </span>
                  );
                const mark = marks[r]?.[i] ?? 0;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => toggle(r, i)}
                    aria-label={`${ch}, ${MARK_NAME[mark]}`}
                    className={CELL + "furdle-flip transition-colors " + (mark ? MARK_CLASS[mark] : "border-[var(--dim)] text-[var(--fg)]")}
                    style={{ animationDelay: `${i * 90}ms` }}
                  >
                    {ch}
                  </button>
                );
              })}
              <span />
              {BOX_NAME.map((name, k) => (
                <span
                  key={name}
                  role={row ? "img" : undefined}
                  aria-label={row ? `${row.counts[k]} ${name}` : undefined}
                  className={CELL + "tabular-nums " + MARK_CLASS[k + 1] + (row ? " furdle-flip" : "")}
                  style={row ? { animationDelay: `${(len + k) * 90}ms` } : undefined}
                >
                  {row?.counts[k]}
                </span>
              ))}
            </div>
          );
        })}
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {end ? (
          <>
            {end.won ? "Tepat! " : end.answer ? `Jawabannya ${end.answer.toUpperCase()}. ` : ""}
            <button type="button" onClick={() => start(len)} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="flex flex-col gap-1.5">
        {KEY_ROWS.map((keys, i) => (
          <div key={keys} className="furdle-keys">
            {i === 2 && <Key wide label="↵" name="Kirim" disabled={!!end || busy} onPress={() => void submit()} />}
            {[...keys].map((ch) => (
              <Key key={ch} label={ch} mark={letterMark[ch]} onPress={() => type(ch)} />
            ))}
            {i === 2 && <Key wide label="⌫" name="Hapus" onPress={back} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Key({ label, name, mark = 0, wide, disabled, onPress }: { label: string; name?: string; mark?: Guessmark; wide?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={name}
      disabled={disabled}
      className={
        "furdle-key h-[44px] rounded-md text-[14px] font-medium uppercase transition-colors disabled:opacity-40 " +
        (wide ? "furdle-key-wide text-[17px] " : "") +
        (mark ? MARK_CLASS[mark] : "border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] active:bg-[var(--line)]")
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

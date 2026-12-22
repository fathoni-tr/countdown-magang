"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import { checkStep, guidePath, makePair, weaverGraph, type Pair } from "@/lib/weaver";

const WINS_KEY = "weaver-wins";
const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

const MESSAGES = {
  short: "Kurang huruf",
  unknown: "Tidak ada di daftar kata",
  same: "Kata harus berbeda",
  far: "Ubah tepat satu huruf",
} as const;

// Tepi bawah gelap = efek ubin/tombol timbul; berlaku untuk warna apa pun.
const RAISED = "shadow-[inset_0_-4px_0_rgb(0_0_0/0.22)]";
const PILL =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-bold transition-[opacity,transform] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-40 " +
  RAISED;

export default function Weaver() {
  // Pasangan awal dibuat setelah mount agar hasil acak tidak beda dengan server.
  const [pair, setPair] = useState<Pair | null>(null);
  const [ladder, setLadder] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);
  const [gaveUp, setGaveUp] = useState<string[] | null>(null);
  const [help, setHelp] = useState(false);

  // Tiket soal ini: soal dibuat dari seed server, tangga dikirim saat menang.
  const ticket = useRef<RunTicket | null>(null);
  const gen = useRef(0);

  const start = useCallback(async () => {
    const g = ++gen.current;
    setPair(null);
    const t = await getTicket("weaver");
    if (g !== gen.current) return;
    const p = makePair(weaverGraph(), rng(t.seed));
    ticket.current = t;
    setPair(p);
    setLadder([p.start]);
    setCur("");
    setMsg("");
    setGaveUp(null);
  }, []);

  useEffect(() => {
    // Baca localStorage & acak soal setelah mount agar tidak beda dengan render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWins(Number(store.get(WINS_KEY)) || 0);
    void start();
  }, [start]);

  const won = !!pair && ladder[ladder.length - 1] === pair.target;
  const done = won || !!gaveUp;
  const steps = ladder.length - 1;

  const submit = useCallback(() => {
    if (!pair || done) return;
    const r = checkStep(weaverGraph(), ladder[ladder.length - 1], cur);
    if (r !== "ok") return setMsg(MESSAGES[r]);
    setLadder((l) => [...l, cur]);
    setCur("");
    setMsg("");
    if (cur === pair.target) {
      void fire(false, () => {});
      const w = wins + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      if (ticket.current) void submitRun(ticket.current, { steps: [...ladder.slice(1), cur] });
      ticket.current = null;
    }
  }, [cur, done, ladder, pair, wins]);

  const type = useCallback(
    (ch: string) => {
      if (done) return;
      setMsg("");
      setCur((c) => (c.length < 4 ? c + ch : c));
    },
    [done],
  );

  const back = useCallback(() => {
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, []);

  // Batalkan langkah terakhir (bukan kata awal).
  const undo = () => {
    if (done || ladder.length < 2) return;
    setLadder((l) => l.slice(0, -1));
    setCur("");
    setMsg("");
  };

  // Petunjuk: isi baris aktif dengan langkah berikutnya di jalur terpendek.
  const hint = () => {
    if (!pair || done) return;
    const path = guidePath(ladder[ladder.length - 1], pair.target);
    if (!path || path.length < 2) return setMsg("Tidak ada jalur dari kata ini, coba batalkan langkah");
    setCur(path[1]);
    setMsg("Petunjuk diisi, tekan Kirim");
  };

  const giveUp = () => {
    if (!pair || done) return;
    setGaveUp(guidePath(ladder[ladder.length - 1], pair.target));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") {
        // Tanpa ini, Enter juga "mengklik" tombol yang terakhir diklik (mis. Ganti soal) dan isian hilang.
        if (cur) e.preventDefault();
        return submit();
      }
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, cur, submit, type]);

  if (!pair) return <div className="w-[min(94vw,480px)] py-10 text-center text-xs text-[var(--dim)]">Memuat…</div>;

  // Kata awal/akhir selalu tampil; baris tengah = langkah pemain.
  const middle = won ? ladder.slice(1, -1) : ladder.slice(1);

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-end gap-1.5">
        <IconBtn label="Cara main" onClick={() => setHelp((h) => !h)} pressed={help}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01" />
        </IconBtn>
        <IconBtn label="Menyerah" onClick={giveUp} disabled={done}>
          <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
        </IconBtn>
        <IconBtn label="Ganti soal" onClick={() => void start()}>
          <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />
        </IconBtn>
      </div>

      <div className="-mt-1 text-center">
        <div className="font-display text-2xl uppercase tracking-[0.12em] text-[var(--fg)]">Weaver</div>
        <div className="text-xs font-semibold text-[var(--dim)]">
          Optimal: <span className="tabular-nums">{pair.par}</span> · Langkah: <span className="tabular-nums">{steps}</span> · Menang:{" "}
          <span className="tabular-nums">{wins}</span>
        </div>
      </div>

      {help && (
        <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <div className="mb-1 font-display text-sm uppercase tracking-wider text-[var(--fg)]">Cara main</div>
          Ubah kata awal menjadi kata tujuan, satu huruf per langkah. Setiap langkah harus kata 4 huruf yang ada di daftar.{" "}
          <b className="text-emerald-500">Hijau</b> = huruf sudah sama dengan kata tujuan. Coba capai dalam {pair.par} langkah
          (optimal).
        </div>
      )}

      <div className="flex flex-col gap-1.5 rounded-3xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-sm sm:gap-2 sm:p-4">
        <Word word={pair.start} target={pair.target} tone="end" />
        {middle.map((w, i) => (
          <Word key={i} word={w} target={pair.target} tone="step" />
        ))}
        {!done && <Word word={cur} target={pair.target} tone="input" />}
        {gaveUp?.slice(1, -1).map((w, i) => (
          <Word key={`g${i}`} word={w} target={pair.target} tone="hint" />
        ))}
        <Word word={pair.target} target={pair.target} tone="end" />
      </div>

      <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
        {done ? (
          <>
            {won
              ? steps <= pair.par
                ? "Sempurna! Sesuai optimal. "
                : `Selesai dalam ${steps} langkah (optimal ${pair.par}). `
              : "Menyerah. Garis putus-putus = jalur terpendek. "}
            <button onClick={() => void start()} className="underline underline-offset-4 hover:text-[var(--fg)]">
              Main lagi
            </button>
          </>
        ) : (
          msg
        )}
      </p>

      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={undo}
          disabled={done || ladder.length < 2}
          aria-label="Batalkan langkah"
          title="Batalkan langkah"
          className={PILL + " size-11 !px-0 bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] text-[var(--fg)]"}
        >
          <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
          </svg>
        </button>
        <button
          type="button"
          onClick={hint}
          disabled={done}
          className={PILL + " bg-[color-mix(in_oklab,var(--accent)_22%,var(--card))] text-[var(--fg)]"}
        >
          <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />
          </svg>
          Petunjuk
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={done || cur.length < 4}
          className={PILL + " bg-[var(--accent)] text-[var(--bg)]"}
        >
          Kirim
        </button>
      </div>

      <div className="flex w-full flex-col gap-1.5">
        {KEY_ROWS.map((row, i) => (
          <div key={row} className="flex justify-center gap-1 sm:gap-1.5">
            {[...row].map((ch) => (
              <Key key={ch} label={ch} onPress={() => type(ch)} />
            ))}
            {i === 2 && (
              <Key wide label="Hapus" onPress={back}>
                <svg viewBox="0 0 24 24" className="mx-auto size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1ZM17 9l-6 6M11 9l6 6" />
                </svg>
              </Key>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

type Tone = "end" | "step" | "input" | "hint";

// Satu kata 4 huruf; huruf yang sudah sama dengan kata tujuan berwarna hijau.
function Word({ word, target, tone }: { word: string; target: string; tone: Tone }) {
  return (
    <div className="flex gap-1.5 sm:gap-2">
      {Array.from({ length: 4 }, (_, i) => {
        const ch = word[i] ?? "";
        let cls: string;
        if (tone === "input") {
          const focus = i === word.length;
          cls =
            (ch ? "bg-[color-mix(in_oklab,var(--fg)_14%,var(--card))] text-[var(--fg)] " : "bg-[color-mix(in_oklab,var(--fg)_7%,var(--card))] ") +
            (focus ? "ring-2 ring-inset ring-[var(--accent)]" : "");
        } else if (tone === "end") {
          cls = "bg-[var(--accent)] text-[var(--bg)] " + RAISED;
        } else if (tone === "hint") {
          cls = "border-2 border-dashed border-[var(--line)] text-[var(--dim)]";
        } else {
          cls =
            (ch === target[i]
              ? "bg-emerald-500 text-white "
              : "bg-[color-mix(in_oklab,var(--dim)_55%,var(--card))] text-[var(--card)] ") + RAISED;
        }
        return (
          <span
            key={i}
            className={"grid size-12 place-content-center rounded-xl pb-0.5 text-2xl font-extrabold uppercase sm:size-14 sm:text-3xl " + cls}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

function Key({ label, wide, onPress, children }: { label: string; wide?: boolean; onPress: () => void; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      className={
        "h-12 min-w-0 flex-1 rounded-lg pb-0.5 text-base font-bold uppercase text-[var(--fg)] transition-transform active:translate-y-px sm:h-14 sm:text-lg " +
        RAISED +
        " " +
        (wide
          ? "max-w-20 flex-[1.6] bg-[color-mix(in_oklab,var(--fg)_22%,var(--card))]"
          : "max-w-11 bg-[color-mix(in_oklab,var(--fg)_12%,var(--card))] hover:bg-[color-mix(in_oklab,var(--fg)_18%,var(--card))]")
      }
    >
      {children ?? label}
    </button>
  );
}

function IconBtn({
  label,
  onClick,
  pressed,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      className={
        "grid size-9 place-content-center rounded-full border text-[var(--fg)] transition-colors hover:border-[var(--accent)] disabled:opacity-40 " +
        (pressed ? "border-[var(--accent)]" : "border-[var(--line)]")
      }
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

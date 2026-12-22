"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { BEE_RULES, beeView, makeHive, type BeeView, type Hive } from "@/lib/spellbee";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";
import { findStep, HINT, type FindFeedback } from "@/lib/wordfind";

const BEST_KEY = "spellbee-best";

// Peringkat berdasarkan porsi kata yang sudah ditemukan; titik terakhir = semua kata.
const RANKS: [string, number][] = [
  ["Pemula", 0],
  ["Pelajar", 0.05],
  ["Lumayan", 0.1],
  ["Bagus", 0.2],
  ["Mantap", 0.3],
  ["Hebat", 0.45],
  ["Luar biasa", 0.6],
  ["Jenius", 0.8],
  ["Ratu Lebah", 1],
];

const need = (frac: number, total: number) => Math.ceil(frac * total);

/**
 * Satu sarang. Online (t.token + sealed): daftar kata hanya di server, tiap kata dinilai lewat stepRun.
 * Offline (token null): sarang dari seed lokal, dinilai di klien dengan aturan yang sama, tidak dikirim.
 */
type Run = { t: RunTicket; view: BeeView; local: Hive | null; moves: string[]; found: string[] };

const isView = (v: unknown): v is BeeView => {
  const x = v as BeeView;
  return typeof v === "object" && v !== null && typeof x.letters === "string" && x.letters.length === 6 && typeof x.center === "string" && Number.isInteger(x.total);
};

export default function SpellBee() {
  // null sampai tiket datang (sarang dibuat server dari seed rahasia, offline dari seed lokal).
  const [view, setView] = useState<BeeView | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState("");
  const [best, setBest] = useState(0);
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [outer, setOuter] = useState<string[]>([]);
  // Ronde sarang ini + jumlah kata yang sudah dikirim; papan peringkat menyimpan jumlah kata tertinggi per sarang.
  const run = useRef<Run | null>(null);
  const sent = useRef(0);
  const gen = useRef(0);
  // Langkah dikirim berurutan (server menunggu jeda minimum antar-kata); kata dalam antrean tidak dikirim dua kali.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(new Set<string>());

  // Kirim sarang ini bila katanya bertambah sejak kiriman terakhir (ganti sarang, semua ketemu, tab ditinggal).
  // Server menghitung kata dari langkah di dalam token (data klien diabaikan).
  const flush = useCallback(() => {
    const r = run.current;
    if (!r?.t.token || r.found.length <= sent.current) return;
    sent.current = r.found.length;
    void submitRun(r.t, {});
  }, []);

  const start = useCallback(async () => {
    flush();
    const g = ++gen.current;
    run.current = null;
    sent.current = 0;
    pending.current = new Set();
    setView(null);
    setFound([]);
    setCur("");
    setMsg("");
    setOpen(false);
    const t = await getTicket("spellbee");
    if (g !== gen.current) return;
    let r: Run;
    if (t.sealed && t.token && isView(t.view)) r = { t, view: t.view, local: null, moves: [], found: [] };
    else {
      // Offline / server menolak: sarang lokal, tidak masuk papan peringkat.
      t.token = null;
      const h = makeHive(rng(t.seed));
      r = { t, view: beeView(h), local: h, moves: [], found: [] };
    }
    run.current = r;
    setView(r.view);
    setOuter([...r.view.letters]);
  }, [flush]);

  useEffect(() => {
    // Baca localStorage & ambil sarang setelah mount agar tidak beda dengan render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(Number(store.get(BEST_KEY)) || 0);
    void start();
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush, start]);

  /** Nilai satu langkah (antre): online lewat server, offline di klien. Hasil = umpan balik atau pesan galat. */
  const play = useCallback((move: string, then: (fb: FindFeedback) => void, bad: string) => {
    const r = run.current;
    if (!r) return;
    queue.current = queue.current.then(async () => {
      if (run.current !== r) return;
      let fb: FindFeedback | null;
      if (r.t.token) {
        const res = await stepRun(r.t, move);
        if (run.current !== r) return; // sarang sudah diganti
        if (!res.ok) return setMsg(res.reason === "bad-move" ? bad : stepError(res.reason));
        fb = res.feedback as FindFeedback;
      } else fb = findStep(r.local!.words, r.moves, move, BEE_RULES, Math.floor(Math.random() * 2 ** 32));
      if (!fb) return setMsg(bad);
      r.moves.push(move);
      then(fb);
    });
  }, []);

  const submit = useCallback(() => {
    const r = run.current;
    if (!r) return;
    const w = cur;
    setCur("");
    if (w.length < 4) return setMsg("Minimal 4 huruf");
    if (!w.includes(r.view.center)) return setMsg(`Harus memuat huruf ${r.view.center.toUpperCase()}`);
    if (r.found.includes(w) || pending.current.has(w)) return setMsg("Sudah ditemukan");
    const p = pending.current;
    p.add(w);
    setMsg("");
    play(
      w,
      (fb) => {
        if (fb.k !== "word") return;
        r.found = [...r.found, fb.word];
        setFound(r.found);
        setMsg("Bagus!");
        const n = r.found.length;
        if (n > (Number(store.get(BEST_KEY)) || 0)) {
          setBest(n);
          store.set(BEST_KEY, String(n));
        }
        if (fb.done) {
          flush();
          void fire(false, () => {});
        }
      },
      "Tidak ada di daftar kata",
    );
    // Selesai (diterima atau ditolak): kata boleh dicoba lagi bila ditolak.
    queue.current = queue.current.then(() => void p.delete(w));
  }, [cur, flush, play]);

  const type = useCallback(
    (ch: string) => {
      if (!view || (ch !== view.center && !view.letters.includes(ch))) return;
      setMsg("");
      setCur((c) => (c.length < 12 ? c + ch : c));
    },
    [view],
  );
  const back = useCallback(() => setCur((c) => c.slice(0, -1)), []);

  const shuffle = () => setOuter((o) => [...o].sort(() => Math.random() - 0.5));

  // Petunjuk dari server (online) / sarang lokal: awalan 2 huruf + panjang kata yang belum ditemukan.
  const hint = () => {
    const r = run.current;
    if (!r) return;
    if (r.found.length >= r.view.total) return setMsg("Semua kata sudah ditemukan");
    play(HINT, (fb) => fb.k === "hint" && setMsg(`Petunjuk: diawali "${fb.p.toUpperCase()}", ${fb.n} huruf`), "Tidak ada petunjuk lagi");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") {
        // Enter pada tombol fokus (kecuali heksagon) tetap menjalankan tombol itu.
        if (e.target instanceof HTMLButtonElement) {
          if (!e.target.dataset.hex) return;
          e.preventDefault();
        }
        return submit();
      }
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, submit, type]);

  const total = view?.total ?? 0;
  const score = found.length;
  let rank = 0;
  for (let i = 0; i < RANKS.length; i++) if (total && score >= need(RANKS[i][1], total)) rank = i;
  const nextRank = RANKS[rank + 1];
  const toNext = nextRank ? need(nextRank[1], total) - score : 0;
  const sorted = [...found].sort();
  const last = RANKS.length - 1;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-4">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">SpellBee</div>
          <div className="text-xs text-[var(--dim)]">
            Susun kata dari 7 huruf · terbaik <span className="tabular-nums text-[var(--fg)]">{best}</span>
          </div>
        </div>
        <div className="flex gap-1.5">
          <IconBtn label="Sarang baru" onClick={() => void start()}>
            <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />
          </IconBtn>
          <IconBtn label="Cara main" onClick={() => setHelp((h) => !h)} pressed={help}>
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01" />
          </IconBtn>
        </div>
      </div>

      {help && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <div className="mb-1 font-display text-sm uppercase tracking-wider text-[var(--fg)]">Cara main</div>
          Bentuk kata minimal 4 huruf dari huruf di sarang. Huruf tengah wajib dipakai, huruf boleh diulang. Temukan
          sebanyak mungkin kata untuk naik peringkat.
        </div>
      )}

      {/* Peringkat + jalur kemajuan */}
      <div className="flex items-center gap-3">
        <div className="min-w-24 text-left leading-tight">
          <div className="text-sm font-semibold text-[var(--fg)]">{RANKS[rank][0]}</div>
          <div className="text-xs text-[var(--dim)]">
            {nextRank ? (
              <>
                <b className="tabular-nums text-[var(--fg)]">{toNext}</b> lagi ke {nextRank[0]}
              </>
            ) : (
              "Peringkat tertinggi!"
            )}
          </div>
        </div>
        <div className="relative mx-4 h-9 flex-1" aria-label={`Skor ${score} dari ${total}`}>
          <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-[var(--line)]" />
          <div
            className="absolute left-0 top-1/2 h-0.5 -translate-y-1/2 bg-[var(--accent)] transition-[width]"
            style={{ width: `${(rank / last) * 100}%` }}
          />
          {RANKS.map(([name], i) => {
            const pos = { left: `${(i / last) * 100}%` };
            if (i === rank)
              return (
                <span
                  key={name}
                  style={pos}
                  className="absolute top-1/2 grid h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 place-content-center rounded-full bg-[var(--accent)] px-1 text-sm tabular-nums text-[var(--bg)] transition-[left]"
                >
                  {score}
                </span>
              );
            if (i === last)
              return (
                <span
                  key={name}
                  style={pos}
                  className="absolute top-1/2 grid h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 place-content-center rounded-full bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] px-1 text-sm tabular-nums text-[var(--fg)]"
                >
                  {total}
                </span>
              );
            return (
              <span
                key={name}
                title={name}
                style={pos}
                className={
                  "absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full " +
                  (i < rank ? "bg-[var(--accent)]" : "bg-[var(--line)]")
                }
              />
            );
          })}
        </div>
      </div>

      {/* Daftar kata, bisa dibuka */}
      <div className="rounded-xl bg-[color-mix(in_oklab,var(--fg)_6%,var(--card))] text-left">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 px-4 py-2.5 text-sm"
        >
          <span className="min-w-0 flex-1 truncate">
            {open ? (
              <span className="text-[var(--fg)]">
                Kamu menemukan {score} kata
              </span>
            ) : found.length ? (
              <span className="uppercase text-[var(--fg)]">{[...found].reverse().join("  ")}</span>
            ) : (
              <span className="text-[var(--dim)]">Kata kamu …</span>
            )}
          </span>
          <svg
            viewBox="0 0 24 24"
            className={"size-4 shrink-0 fill-none stroke-[var(--dim)] stroke-2 transition-transform " + (open ? "rotate-180" : "")}
            aria-hidden
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {open && (
          <div className="max-h-48 overflow-y-auto border-t border-[var(--line)] px-4 py-3">
            {sorted.length ? (
              <ul className="columns-2 gap-4 text-sm uppercase text-[var(--fg)] sm:columns-3">
                {sorted.map((w) => (
                  <li key={w} className="break-inside-avoid border-b border-[var(--line)] py-1">
                    {w}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--dim)]">Belum ada kata</p>
            )}
          </div>
        )}
      </div>

      {/* Kata yang sedang diketik + kursor berkedip */}
      <div className="flex h-12 items-center justify-center font-display text-3xl uppercase tracking-widest" aria-live="polite">
        {view &&
          [...cur].map((ch, i) => (
            <span key={i} className={ch === view.center ? "text-[var(--accent)]" : "text-[var(--fg)]"}>
              {ch}
            </span>
          ))}
        <span className="ml-0.5 inline-block h-9 w-[3px] animate-pulse rounded-full bg-[var(--accent)]" aria-hidden />
      </div>
      <p className="-mt-3 min-h-4 text-center text-xs text-[var(--dim)]">{msg || (cur ? "" : "Ketik atau tekan huruf")}</p>

      {view && (
        // Heksagon ujung-atas: --hex = lebar sel, tinggi = lebar x 2/sqrt(3); --d = jarak pusat ke tetangga.
        <div
          className="relative mx-auto"
          style={
            {
              "--hex": "min(22vw, 100px)",
              "--d": "calc(var(--hex) + 6px)",
              width: "calc(var(--d) * 2 + var(--hex))",
              height: "calc(var(--d) * 1.732 + var(--hex) * 1.1547)",
            } as React.CSSProperties
          }
        >
          <Hex letter={view.center} center x={0} y={0} onPress={type} />
          {outer.map((l, i) => {
            const a = (Math.PI / 3) * i + Math.PI / 3;
            return <Hex key={l} letter={l} x={Math.cos(a)} y={Math.sin(a)} onPress={type} />;
          })}
        </div>
      )}

      <div className="flex items-center justify-center gap-3 text-sm font-semibold">
        <button
          type="button"
          onClick={back}
          className="h-12 rounded-full border border-[var(--line)] bg-[var(--card)] px-6 text-[var(--fg)] transition-colors hover:border-[var(--dim)]"
        >
          Hapus
        </button>
        <button
          type="button"
          onClick={hint}
          aria-label="Petunjuk"
          title="Petunjuk"
          className="grid size-12 place-content-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] transition-colors hover:border-[var(--dim)]"
        >
          <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" aria-hidden>
            <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={shuffle}
          aria-label="Acak"
          title="Acak"
          className="grid size-12 place-content-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] transition-colors hover:border-[var(--dim)]"
        >
          <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" aria-hidden>
            <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 3v5h5M4 13a8 8 0 0 0 14.3 4.9L20 16M20 21v-5h-5" />
          </svg>
        </button>
        <button
          type="button"
          onClick={submit}
          className="h-12 rounded-full bg-[var(--fg)] px-7 text-[var(--bg)] transition-opacity hover:opacity-85"
        >
          Kirim
        </button>
      </div>
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={
        "grid size-9 place-content-center rounded-lg border text-[var(--fg)] transition-colors hover:border-[var(--accent)] " +
        (pressed ? "border-[var(--accent)]" : "border-[var(--line)]")
      }
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

function Hex({
  letter,
  center,
  x,
  y,
  onPress,
}: {
  letter: string;
  center?: boolean;
  x: number;
  y: number;
  onPress: (l: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onPress(letter)}
      data-hex
      aria-label={`Huruf ${letter.toUpperCase()}`}
      style={{
        // x, y = arah satuan; dikali jarak tetangga --d dari wadah.
        left: `calc(50% + var(--d) * ${x.toFixed(4)} - var(--hex) / 2)`,
        top: `calc(50% + var(--d) * ${y.toFixed(4)} - var(--hex) * 0.57735)`,
        width: "var(--hex)",
        height: "calc(var(--hex) * 1.1547)",
        clipPath: "polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)",
      }}
      className={
        "absolute text-[length:calc(var(--hex)*0.24)] font-bold uppercase transition-transform focus-visible:outline-none focus-visible:brightness-90 active:scale-90 " +
        (center
          ? "bg-[var(--accent)] text-[var(--bg)]"
          : "bg-[color-mix(in_oklab,var(--fg)_9%,var(--card))] text-[var(--fg)] hover:bg-[color-mix(in_oklab,var(--fg)_14%,var(--card))]")
      }
    >
      {letter}
    </button>
  );
}

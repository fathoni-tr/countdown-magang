"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  closeOpen,
  deal,
  flip,
  hiddenDeal,
  isMismatch,
  isWon,
  revealTap,
  SIZES,
  sizeOf,
  type MemFeedback,
  type MemSize,
  type MemState,
} from "@/lib/memory";
import { fire } from "@/lib/confetti";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";

const SIZE_KEY = "memory-size";
const BEST_KEY = "memory-best-"; // + id ukuran -> "langkah,detik"
const WINS_KEY = "memory-wins"; // menang di semua ukuran
/** Lama pasangan salah tetap terbuka sebelum ditutup otomatis. */
const MISMATCH_MS = 850;
/** Jarak antar-ketukan yang dikirim ke server; sedikit di atas minStepMs verifier (250 ms). */
const STEP_GAP_MS = 270;

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

/** Ronde tersegel: gambar kartu hanya dari server, tidak pernah dari seed lokal. */
const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;

/** Ketukan yang tidak mengubah papan (kartu cocok / sedang terbuka setelah pasangan salah ditutup). */
function noOp(s: MemState, i: number): boolean {
  const c = isMismatch(s) ? closeOpen(s) : s;
  return !c.cards[i] || c.cards[i].matched || c.open.includes(i);
}

function stepError(reason: string): string {
  return reason === "network" || reason === "unavailable" || reason === "slow-down" || reason === "too-fast" || reason === "503"
    ? "Koneksi ke server terputus, kartu belum dibuka. Ketuk lagi."
    : "Ronde ini ditolak server. Tekan Kocok ulang untuk main lagi.";
}

type Best = { moves: number; secs: number } | null;
function readBest(id: string): Best {
  const [m, s] = (store.get(BEST_KEY + id) ?? "").split(",").map(Number);
  return m > 0 ? { moves: m, secs: s || 0 } : null;
}

type Run = {
  size: MemSize;
  /** Tiket masih diminta; ketukan masuk antrean dulu supaya ronde tidak kehilangan peringkat. */
  waiting: boolean;
  ticket: RunTicket | null;
  /** Ketukan yang menunggu tiket / giliran dikirim ke server (urut). */
  queue: number[];
  busy: boolean;
  lastAt: number;
};
const freshRun = (size: MemSize): Run => ({ size, waiting: true, ticket: null, queue: [], busy: false, lastAt: -Infinity });

export default function MemoryGame() {
  const [size, setSize] = useState<MemSize>(() => sizeOf(store.get(SIZE_KEY)));
  const [st, setSt] = useState<MemState>(() => hiddenDeal(sizeOf(store.get(SIZE_KEY))));
  const [best, setBest] = useState<Best>(() => readBest(sizeOf(store.get(SIZE_KEY)).id));
  const [ms, setMs] = useState(0);
  const [running, setRunning] = useState(false);
  const [record, setRecord] = useState(false);
  const [focus, setFocus] = useState(0);
  const [popped, setPopped] = useState<number[]>([]);
  // Ronde tersegel: kartu yang sudah diketuk tapi gambarnya belum datang dari server.
  const [pending, setPending] = useState<number[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  // Cermin state untuk kode async (balasan server datang setelah render lain).
  const stRef = useRef(st);
  const msRef = useRef(0);
  // Ronde berjalan. Tiap kocokan = objek baru, jadi tiket / balasan server untuk kocokan lama diabaikan.
  const run = useRef<Run>(freshRun(size));
  const won = isWon(st);
  const secs = Math.floor(ms / 1000);

  const put = useCallback((n: MemState) => {
    stRef.current = n;
    setSt(n);
  }, []);

  // Pasangan salah ditutup sendiri setelah sebentar (ketuk kartu lain menutupnya lebih cepat).
  useEffect(() => {
    if (!isMismatch(st)) return;
    const t = setTimeout(() => put(closeOpen(stRef.current)), MISMATCH_MS);
    return () => clearTimeout(t);
  }, [st, put]);

  // Timer hanya berjalan saat tab terlihat.
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      if (document.visibilityState === "visible") {
        msRef.current += now - last;
        setMs(msRef.current);
      }
      last = now;
    }, 250);
    return () => clearInterval(id);
  }, [running]);

  const finish = (n: MemState) => {
    const r = run.current;
    setRunning(false);
    const t = Math.max(1, Math.floor(msRef.current / 1000));
    const best = readBest(r.size.id);
    const isRecord = !best || n.moves < best.moves || (n.moves === best.moves && t < best.secs);
    if (isRecord) {
      store.set(BEST_KEY + r.size.id, `${n.moves},${t}`);
      setBest({ moves: n.moves, secs: t });
    }
    setRecord(isRecord && !!best);
    void fire(false, () => {});
    const w = (Number(store.get(WINS_KEY)) || 0) + 1;
    store.set(WINS_KEY, String(w));
    // Server menilai dari ketukan di dalam token tersegel; tiket lokal (offline) tidak dikirim.
    if (isSealed(r.ticket)) void submitRun(r.ticket, {});
  };

  /** Papan berubah dari `prev` ke `n`: animasi pasangan baru + selesai kalau menang. */
  const after = (prev: MemState, n: MemState) => {
    const newly = n.cards.flatMap((c, k) => (c.matched && !prev.cards[k].matched ? [k] : []));
    if (newly.length) setPopped(newly);
    if (isWon(n)) finish(n);
  };

  /** Kirim antrean ketukan ke server satu per satu; gambar kartu baru tampil setelah balasan datang. */
  const pump = async (r: Run, tk: RunTicket) => {
    if (r.busy) return;
    r.busy = true;
    try {
      while (r.queue.length && run.current === r) {
        const i = r.queue[0];
        if (isWon(stRef.current) || noOp(stRef.current, i)) {
          r.queue.shift();
          setPending([...r.queue]);
          continue;
        }
        const wait = r.lastAt + STEP_GAP_MS - performance.now();
        if (wait > 0) await sleep(wait);
        // Dihitung dari waktu kirim, bukan balasan, supaya jeda jaringan tidak ditambah lagi.
        r.lastAt = performance.now();
        const res = await stepRun(tk, i);
        if (run.current !== r) return;
        r.queue.shift();
        const fb = res.ok ? (res.feedback as MemFeedback | null) : null;
        if (!res.ok || typeof fb?.f !== "number") {
          r.queue = [];
          setPending([]);
          setErr(stepError(res.ok ? "bad-reply" : res.reason));
          return;
        }
        const prev = stRef.current;
        const n = revealTap(prev, i, fb.f);
        put(n);
        setPending([...r.queue]);
        after(prev, n);
        if (isWon(n)) return;
      }
    } finally {
      r.busy = false;
    }
  };

  /** Main lokal (offline): flip() menutup pasangan salah yang masih terbuka lebih dulu. */
  const tapLocal = (i: number) => {
    const prev = stRef.current;
    const n = flip(prev, i);
    if (n === prev) return;
    put(n);
    after(prev, n);
  };

  /**
   * Ronde baru. Papan tertutup sampai tiket datang: tiket tersegel = kartu tanpa gambar (gambar datang dari server per
   * ketukan), tiket lokal (offline) = bagi ulang dari seed lokalnya. Ketukan sebelum tiket datang
   * menunggu di antrean, lalu dijalankan di papan yang baru.
   */
  const arm = (sz: MemSize) => {
    const r = freshRun(sz);
    run.current = r;
    void getTicket("memory", 4000, sz.id).then((t) => {
      if (run.current !== r) return;
      r.waiting = false;
      r.ticket = t;
      if (isSealed(t)) {
        void pump(r, t);
        return;
      }
      put(deal(sz, rng(t.seed)));
      const early = r.queue;
      r.queue = [];
      setPending([]);
      early.forEach(tapLocal);
    });
  };

  useEffect(() => arm(size), []); // eslint-disable-line react-hooks/exhaustive-deps

  const newGame = (sz: MemSize) => {
    arm(sz);
    put(hiddenDeal(sz));
    msRef.current = 0;
    setMs(0);
    setRunning(false);
    setRecord(false);
    setPopped([]);
    setPending([]);
    setErr(null);
    setBest(readBest(sz.id));
  };

  const pickSize = (sz: MemSize) => {
    if (sz.id === size.id) return;
    setSize(sz);
    store.set(SIZE_KEY, sz.id);
    setFocus(0);
    newGame(sz);
  };

  const tap = (i: number) => {
    if (won) return;
    const r = run.current;
    const tk = r.ticket;
    if (r.waiting || isSealed(tk)) {
      // Ketukan cepat masuk antrean dan dikirim berurutan; kartu berbalik begitu gambarnya diketahui.
      const s = stRef.current;
      if (s.cards[i]?.matched || r.queue.includes(i) || (!r.queue.length && noOp(s, i))) return;
      r.queue.push(i);
      setPending([...r.queue]);
      setErr(null);
      if (!running) setRunning(true);
      if (isSealed(tk)) void pump(r, tk);
      return;
    }
    if (!running) setRunning(true);
    tapLocal(i);
  };

  const onKey = (e: KeyboardEvent) => {
    const { cols } = size;
    const total = st.cards.length;
    const d: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols };
    let n: number;
    if (e.key in d) n = focus + d[e.key];
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = total - 1;
    else return;
    e.preventDefault();
    // Tidak membungkus: di tepi, fokus diam.
    if (n < 0 || n >= total) return;
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && Math.floor(n / cols) !== Math.floor(focus / cols)) return;
    setFocus(n);
    btns.current[n]?.focus();
  };

  const pairs = st.cards.length / 2;
  const found = st.cards.filter((c) => c.matched).length / 2;

  return (
    <div className="flex w-[min(94vw,520px)] flex-col gap-3">
      <style>{CSS}</style>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="text-left">
          <div className="text-left font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Memory</div>
          <div className="text-left text-xs text-[var(--dim)]">Buka dua kartu, cari pasangannya.</div>
        </div>
        <div role="radiogroup" aria-label="Ukuran papan" className="flex rounded-full border border-[var(--line)] p-0.5 text-xs">
          {SIZES.map((z) => (
            <button
              key={z.id}
              type="button"
              role="radio"
              aria-checked={size.id === z.id}
              onClick={() => pickSize(z)}
              className={
                "rounded-full px-3 py-1 tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent)] " +
                (size.id === z.id ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
              }
            >
              {z.cols}×{z.rows}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <Stat label="Langkah" value={st.moves} />
        <Stat label="Waktu" value={fmtTime(secs)} />
        <Stat label="Pasangan" value={`${found}/${pairs}`} />
        <Stat label="Rekor" value={best ? `${best.moves}` : "—"} sub={best ? fmtTime(best.secs) : undefined} />
      </div>

      <div
        role="grid"
        aria-label="Kartu memory"
        onKeyDown={onKey}
        className="mx-auto grid w-full gap-2"
        style={{ gridTemplateColumns: `repeat(${size.cols}, minmax(0, 1fr))`, maxWidth: size.cols === 4 ? 400 : 520 }}
      >
        {st.cards.map((c, i) => {
          // Kartu yang gambarnya belum datang dari server tetap tertutup (berdenyut), bukan terbuka kosong.
          const up = c.matched || st.open.includes(i) || (pending.includes(i) && c.face >= 0);
          const wait = pending.includes(i) && !up;
          const face = c.face >= 0 ? FACES[c.face] : null;
          return (
            <button
              key={`${size.id}-${i}`}
              ref={(el) => {
                btns.current[i] = el;
              }}
              type="button"
              role="gridcell"
              tabIndex={i === focus ? 0 : -1}
              onFocus={() => setFocus(i)}
              onClick={() => tap(i)}
              aria-label={`Kartu ${i + 1}, ${up ? (face?.name ?? "") + (c.matched ? ", cocok" : "") : wait ? "membuka" : "tertutup"}`}
              aria-disabled={c.matched || won}
              className="mem-card aspect-square rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
            >
              <span className={"mem-inner" + (up ? " mem-up" : wait ? " mem-wait" : "") + (c.matched && popped.includes(i) ? " mem-pop" : "")}>
                <span className="mem-face mem-back">
                  <CardBack />
                </span>
                <span className={"mem-face mem-front" + (c.matched ? " mem-matched" : "")}>
                  <svg viewBox="0 0 64 64" className="h-[78%] w-[78%]" aria-hidden>
                    {face?.art}
                  </svg>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
        <span role="status" aria-live="polite" className="text-left text-[var(--fg)]">
          {err && !won
            ? err
            : won
            ? `${record ? "Rekor baru! " : "Beres! "}${st.moves} langkah · ${fmtTime(secs)}`
            : st.moves === 0 && st.open.length === 0 && !pending.length
              ? "Ketuk kartu mana saja untuk mulai."
              : ""}
        </span>
        {won ? (
          <button
            type="button"
            onClick={() => newGame(size)}
            className="rounded-full bg-[var(--fg)] px-4 py-1.5 text-sm text-[var(--bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
          >
            Main lagi
          </button>
        ) : (
          <button
            type="button"
            onClick={() => newGame(size)}
            className="text-xs text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]"
          >
            Kocok ulang
          </button>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] px-2 py-1.5 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-base tabular-nums text-[var(--fg)]">
        {value}
        {sub && <span className="ml-1 font-sans text-[0.65rem] text-[var(--dim)]">{sub}</span>}
      </div>
    </div>
  );
}

/** Punggung kartu: motif kawung sederhana di atas warna aksen tema. */
function CardBack() {
  const petal = (rot: number) => (
    <ellipse cx="50" cy="31" rx="10" ry="15" transform={`rotate(${rot} 50 50)`} fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="3" />
  );
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="100" height="100" fill="var(--accent)" />
      <rect x="7" y="7" width="86" height="86" rx="9" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" />
      {[0, 90, 180, 270].map((r) => (
        <g key={r}>{petal(r)}</g>
      ))}
      {[45, 135, 225, 315].map((r) => (
        <circle key={r} cx="50" cy="19" r="2.6" transform={`rotate(${r} 50 50)`} fill="#fff" fillOpacity="0.45" />
      ))}
      <circle cx="50" cy="50" r="3" fill="#fff" fillOpacity="0.6" />
    </svg>
  );
}

/* ---------- Gambar kartu: 12 ilustrasi datar, viewBox 64x64 ---------- */

const INK = "#2b2a33";

/** Jari-jari rambut rambutan. */
const spikes = Array.from({ length: 18 }, (_, k) => {
  const a = (Math.PI * 2 * k) / 18;
  return [32 + Math.cos(a) * 15, 35 + Math.sin(a) * 15, 32 + Math.cos(a + 0.18) * 22, 35 + Math.sin(a + 0.18) * 22] as const;
});

const FACES: { name: string; art: ReactNode }[] = [
  {
    name: "Rambutan",
    art: (
      <>
        {spikes.map(([x1, y1, x2, y2], k) => (
          <path key={k} d={`M${x1.toFixed(1)} ${y1.toFixed(1)} Q${((x1 + x2) / 2 + 1).toFixed(1)} ${((y1 + y2) / 2 - 1).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`} stroke={k % 3 ? "#d23a3f" : "#7fa84a"} strokeWidth="2.6" strokeLinecap="round" fill="none" />
        ))}
        <circle cx="32" cy="35" r="16" fill="#e0474c" />
        <ellipse cx="26" cy="29" rx="5" ry="3.4" fill="#fff" opacity="0.35" transform="rotate(-30 26 29)" />
        <path d="M32 19 q1 -6 6 -8" stroke="#6b8f3a" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      </>
    ),
  },
  {
    name: "Manggis",
    art: (
      <>
        <circle cx="32" cy="37" r="19" fill="#6a2c63" />
        <ellipse cx="24" cy="31" rx="5.5" ry="3.5" fill="#fff" opacity="0.22" transform="rotate(-35 24 31)" />
        {[-60, -20, 20, 60].map((r) => (
          <ellipse key={r} cx="32" cy="15" rx="5" ry="8" fill="#4f9a4a" transform={`rotate(${r} 32 21)`} />
        ))}
        <circle cx="32" cy="20" r="4" fill="#3d7d3b" />
        <path d="M32 17 v-8" stroke="#5a4a2a" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Pisang",
    art: (
      <>
        <path d="M12 26 C14 46 34 56 54 44 C50 44 44 44 38 42 C26 38 20 32 17 24 Z" fill="#f4c83f" />
        <path d="M17 24 C20 32 26 38 38 42 C44 44 50 44 54 44 C48 47 40 47 33 45 C24 42 18 35 17 24 Z" fill="#dca82a" />
        <path d="M12 26 l1.5 -7 l4 1.5 l-0.5 4" fill="#7a5a2c" />
        <rect x="52.5" y="42" width="4.5" height="4" rx="1.6" fill="#4a3a22" />
      </>
    ),
  },
  {
    name: "Semangka",
    art: (
      <>
        <path d="M8 24 A24 24 0 0 0 56 24 Z" fill="#2f8f4e" />
        <path d="M11.5 24 A20.5 20.5 0 0 0 52.5 24 Z" fill="#cfe9a6" />
        <path d="M14 24 A18 18 0 0 0 50 24 Z" fill="#ec4d55" />
        {[[22, 30], [32, 34], [42, 30], [27, 38], [37, 38], [32, 28]].map(([x, y], k) => (
          <ellipse key={k} cx={x} cy={y} rx="1.4" ry="2.3" fill={INK} transform={`rotate(${(x - 32) * 2} ${x} ${y})`} />
        ))}
      </>
    ),
  },
  {
    name: "Ketupat",
    art: (
      <>
        <path d="M32 14 C30 8 24 6 19 7" stroke="#5f8f2e" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M32 14 C35 9 40 8 46 10" stroke="#7fae3e" strokeWidth="3" strokeLinecap="round" fill="none" />
        <g transform="rotate(45 32 36)">
          <rect x="18" y="22" width="28" height="28" rx="3" fill="#9cc653" />
          {[1, 2, 3].map((k) => (
            <g key={k} stroke="#6f9a33" strokeWidth="2.2">
              <line x1={18 + k * 7} y1="22" x2={18 + k * 7} y2="50" />
              <line x1="18" y1={22 + k * 7} x2="46" y2={22 + k * 7} />
            </g>
          ))}
          <rect x="25" y="29" width="7" height="7" fill="#c3e07f" />
          <rect x="32" y="36" width="7" height="7" fill="#c3e07f" />
        </g>
      </>
    ),
  },
  {
    name: "Layang-layang",
    art: (
      <>
        <path d="M32 50 q-4 4 0 7 q4 3 0 6" stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M30 55 l-4 -2 v4 Z M34 59 l4 -2 v4 Z" fill="#e94b3c" />
        <path d="M32 7 L32 30 L14 28 Z" fill="#e94b3c" />
        <path d="M32 7 L50 28 L32 30 Z" fill="#f5c23d" />
        <path d="M14 28 L32 30 L32 50 Z" fill="#3b82c4" />
        <path d="M50 28 L32 50 L32 30 Z" fill="#f2ead8" />
        <path d="M32 7 L32 50 M14 28 Q32 26 50 28" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Sate",
    art: (
      <>
        {[-6, 6].map((dx, s) => (
          <g key={s} transform={`translate(${dx} ${s * 4 - 2}) rotate(-35 32 32)`}>
            <line x1="8" y1="32" x2="58" y2="32" stroke="#d8b07a" strokeWidth="2.4" strokeLinecap="round" />
            {[18, 28, 38].map((x) => (
              <g key={x}>
                <rect x={x} y="26" width="9" height="12" rx="3.2" fill="#8f4a22" />
                <rect x={x + 1.5} y="27.5" width="3" height="9" rx="1.5" fill="#b8683a" />
              </g>
            ))}
          </g>
        ))}
        <ellipse cx="44" cy="52" rx="12" ry="5" fill="#c9852e" />
        <ellipse cx="44" cy="51" rx="9" ry="3" fill="#dda24a" />
      </>
    ),
  },
  {
    name: "Kopi",
    art: (
      <>
        <path d="M26 15 q-3 -4 0 -8 M33 15 q-3 -4 0 -8" stroke="#a99c90" strokeWidth="2" strokeLinecap="round" fill="none" />
        <ellipse cx="32" cy="52" rx="22" ry="5" fill="#d9cbb8" />
        <path d="M44 28 h4 a6 6 0 0 1 0 12 h-5" stroke="#e7dccd" strokeWidth="4" fill="none" />
        <path d="M14 22 h32 l-3 22 a5 5 0 0 1 -5 4 h-16 a5 5 0 0 1 -5 -4 Z" fill="#f2ebe0" />
        <path d="M15.2 31 h29.6 l-0.6 4.5 h-28.4 Z" fill="#c8553d" />
        <ellipse cx="30" cy="22" rx="16" ry="3.6" fill="#6b3e26" />
      </>
    ),
  },
  {
    name: "Kelapa muda",
    art: (
      <>
        <circle cx="32" cy="38" r="20" fill="#4f9a3c" />
        <ellipse cx="22" cy="40" rx="3.5" ry="9" fill="#fff" opacity="0.14" />
        <ellipse cx="32" cy="22" rx="13" ry="5" fill="#eaf2cf" />
        <ellipse cx="32" cy="22" rx="9" ry="3" fill="#cfe3a1" />
        <path d="M34 22 L42 5 h6" stroke="#e0484f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M37.2 15 l2.3 -5" stroke="#fff" strokeWidth="3" />
      </>
    ),
  },
  {
    name: "Jagung",
    art: (
      <>
        <ellipse cx="32" cy="28" rx="11" ry="20" fill="#f2c230" />
        {Array.from({ length: 6 }, (_, r) =>
          [-1, 0, 1].map((c) => (
            <circle key={`${r}${c}`} cx={32 + c * 6 + (r % 2) * 1.5 - 0.7} cy={13 + r * 5.6} r="1.9" fill="#f8dc72" />
          )),
        )}
        <path d="M32 58 C20 52 16 40 20 26 C24 38 28 46 32 50 Z" fill="#6fae45" />
        <path d="M32 58 C44 52 48 40 44 26 C40 38 36 46 32 50 Z" fill="#4f913a" />
        <path d="M30 58 h4 v4 h-4 Z" fill="#8a6a3a" />
      </>
    ),
  },
  {
    name: "Perahu pinisi",
    art: (
      <>
        <path d="M24 10 L24 40 L10 40 Z" fill="#f3e9d2" />
        <path d="M38 6 L38 40 L22 40 Z" transform="translate(4 0)" fill="#f7efdc" />
        <path d="M44 14 L44 40 L54 40 Z" fill="#f3e9d2" />
        <path d="M24 30 L14.6 30 M42 30 L28 30" stroke="#c8553d" strokeWidth="2.4" />
        <path d="M24 8 v34 M42 4 v38" stroke="#6b4a2e" strokeWidth="2" strokeLinecap="round" />
        <path d="M6 42 h52 l-6 9 h-38 Z" fill="#8a5a3c" />
        <path d="M8 45 h48" stroke="#5e3b24" strokeWidth="1.6" />
        <path d="M4 56 q5 -3 10 0 t10 0 t10 0 t10 0 t10 0 t10 0" stroke="#4a90c8" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: "Gasing",
    art: (
      <>
        <rect x="30" y="6" width="4" height="12" rx="2" fill="#7a5a3c" />
        <path d="M12 26 C12 18 22 16 32 16 C42 16 52 18 52 26 L34 54 a2.5 2.5 0 0 1 -4 0 Z" fill="#e2524a" />
        <path d="M12.6 27 h38.8 l-4.6 7 h-29.6 Z" fill="#f3c33c" />
        <path d="M20.6 39 h22.8 l-4 6 h-14.8 Z" fill="#3b7dc4" />
        <ellipse cx="32" cy="20" rx="16" ry="3.6" fill="#fff" opacity="0.2" />
        <path d="M32 54 v5" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      </>
    ),
  },
];

const CSS = `
.mem-card { perspective: 700px; padding: 0; background: none; border: 0; }
.mem-inner { position: relative; display: block; width: 100%; height: 100%; transform-style: preserve-3d; transition: transform 420ms cubic-bezier(.3,.75,.3,1); }
.mem-inner.mem-up { transform: rotateY(180deg); }
.mem-inner.mem-wait { transform: scale(.94); animation: mem-wait 700ms ease-in-out 150ms infinite alternate; }
@keyframes mem-wait { to { opacity: .6; } }
.mem-face { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 0.75rem; overflow: hidden; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
.mem-back { box-shadow: inset 0 -3px 0 rgba(0,0,0,.18); }
.mem-front { transform: rotateY(180deg); background: #fbf8f1; border: 1px solid var(--line); box-shadow: inset 0 -3px 0 rgba(0,0,0,.06); }
.mem-matched { border-color: var(--bb-2); box-shadow: inset 0 0 0 2px var(--bb-2); }
.mem-pop { animation: mem-pop 360ms cubic-bezier(.3,.7,.4,1.4) 380ms; }
@keyframes mem-pop { 0% { transform: rotateY(180deg) scale(1); } 45% { transform: rotateY(180deg) scale(1.09); } 100% { transform: rotateY(180deg) scale(1); } }
@media (hover: hover) {
  .mem-card[aria-disabled="false"]:hover .mem-inner:not(.mem-up):not(.mem-wait) { transform: translateY(-2px); }
}
@media (prefers-reduced-motion: reduce) {
  .mem-inner { transition-duration: 1ms; }
  .mem-pop, .mem-inner.mem-wait { animation: none; }
}
`;

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";
import { COLS, HINT, HINT_EVERY, MAX_PATH, ROWS, dailyPuzzle, isAdjacent, randomPuzzle, strandsStep, type Puzzle, type StrandsFeedback } from "@/lib/strands";
import { ymd } from "@/lib/time";
import { WORDS } from "@/lib/words";

const WINS_KEY = "strands-wins";
/** Tanggal (YYYY-MM-DD) terakhir papan harian diselesaikan; cegah menang ganda. */
const DAILY_KEY = "strands-daily-done";
/** Ronde berjalan per mode (lanjut setelah muat ulang): token tersegel/seed lokal, view, riwayat. */
const RUN_KEY = (m: Mode) => `strands-run-${m}`;
const SPAN_COLOR = "#f0b429";

type Mode = "daily" | "free";
const MODES: { id: Mode; label: string }[] = [
  { id: "daily", label: "Harian" },
  { id: "free", label: "Bebas" },
];

// Set kamus per panjang (4-6), dibuat sekali. Hanya untuk main offline; online server yang menilai.
let dict: Record<number, Set<string>> | null = null;
const inDict = (w: string): boolean => {
  if (w.length < 4 || w.length > 6) return false;
  dict ??= { 4: new Set(WORDS[4]), 5: new Set(WORDS[5]), 6: new Set(WORDS[6]) };
  return dict[w.length].has(w);
};

type Move = number[] | typeof HINT;
type View = { grid: string; theme: string; total: number };
type Hist = { m: Move; fb: StrandsFeedback }[];
/** token null = offline: papan dari seed lokal (Harian: dailyPuzzle publik), dinilai di klien, tidak masuk papan. */
type Saved = { token: string | null; seed: number; day?: string; view: View; hist: Hist };
type Run = { t: RunTicket; day?: string; local: Puzzle | null; view: View; hist: Hist };

const isView = (v: unknown): v is View => {
  const x = v as View;
  return typeof v === "object" && v !== null && typeof x.grid === "string" && x.grid.length === COLS * ROWS && typeof x.theme === "string" && Number.isInteger(x.total);
};

const doneOf = (h: Hist) => h.some((x) => x.fb.k === "theme" && x.fb.done);
const viewOf = (p: Puzzle): View => ({ grid: p.grid.join(""), theme: p.theme, total: p.words.length });
const localPuzzle = (seed: number, day?: string) => (day ? dailyPuzzle(day) : randomPuzzle(rng(seed)));

function loadRun(m: Mode): Saved | null {
  try {
    const s = JSON.parse(store.get(RUN_KEY(m)) || "null") as Saved | null;
    return s && isView(s.view) && Array.isArray(s.hist) && typeof s.seed === "number" ? s : null;
  } catch {
    return null;
  }
}

function saveRun(r: Run) {
  const s: Saved = { token: r.t.token, seed: r.t.seed, ...(r.day ? { day: r.day } : {}), view: r.view, hist: r.hist };
  // Bebas yang selesai tidak perlu dilanjutkan; Harian yang selesai disimpan untuk ditampilkan lagi hari itu.
  store.set(RUN_KEY(r.day ? "daily" : "free"), !r.day && doneOf(r.hist) ? "" : JSON.stringify(s));
}

export default function Strands() {
  // null sampai efek pertama / tiket datang (papan dibuat server dari seed rahasia).
  const [view, setView] = useState<View | null>(null);
  const [mode, setMode] = useState<Mode>("free");
  const [local, setLocal] = useState(false);
  const [hist, setHist] = useState<Hist>([]);
  const [path, setPath] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);

  const pathRef = useRef<number[]>([]);
  const drag = useRef({ active: false, moved: false, tapLast: false });
  const boardRef = useRef<HTMLDivElement>(null);
  // Ronde online TERSEGEL (lib/runs/games/strands.ts): tiap jalur & petunjuk dinilai server.
  const run = useRef<Run | null>(null);
  const busyRef = useRef(false);
  const gen = useRef(0);

  const setP = useCallback((p: number[]) => {
    pathRef.current = p;
    setPath(p);
  }, []);

  const begin = useCallback(
    (r: Run, m: Mode) => {
      run.current = r;
      busyRef.current = false;
      setBusy(false);
      setMode(m);
      setLocal(!r.t.token);
      setView(r.view);
      setHist(r.hist);
      setMsg(doneOf(r.hist) && m === "daily" ? "Papan harian sudah selesai. Coba mode Bebas!" : "");
      setP([]);
    },
    [setP],
  );

  /** resume = lanjutkan ronde tersimpan mode ini (Harian: hanya papan hari ini). */
  const start = useCallback(
    async (m: Mode, resume: boolean) => {
      const my = ++gen.current;
      const today = ymd(new Date());
      setWins(Number(store.get(WINS_KEY)) || 0);
      const s = resume || m === "daily" ? loadRun(m) : null;
      if (s && (m === "daily" ? s.day === today : !doneOf(s.hist))) {
        const t: RunTicket = { game: "strands", token: s.token, seed: s.seed, ...(s.token ? { sealed: true, view: s.view } : {}) };
        return begin({ t, day: s.day, local: s.token ? null : localPuzzle(s.seed, s.day), view: s.view, hist: s.hist }, m);
      }
      run.current = null;
      setMode(m);
      setView(null);
      setHist([]);
      setP([]);
      if (m === "daily" && store.get(DAILY_KEY) === today) return setMsg("Papan harian sudah selesai. Coba mode Bebas!");
      setMsg("");
      const day = m === "daily" ? today : undefined;
      const t = await getTicket("strands", 4000, day);
      // Mode/game baru dipilih lagi sebelum tiket datang: buang yang lama.
      if (my !== gen.current) return;
      let r: Run;
      if (t.sealed && t.token && isView(t.view)) r = { t, day, local: null, view: t.view, hist: [] };
      else {
        // Offline / server menolak: papan lokal, tidak dikirim ke papan peringkat.
        t.token = null;
        const p = localPuzzle(t.seed, day);
        r = { t, day, local: p, view: viewOf(p), hist: [] };
      }
      saveRun(r);
      begin(r, m);
    },
    [begin, setP],
  );

  useEffect(() => {
    // Papan diambil di klien (tiket + localStorage), bukan saat render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start("free", true);
  }, [start]);

  // Keadaan ronde dari riwayat umpan balik (jalur resmi kata hanya datang saat kata ketemu).
  const st = useMemo(() => {
    const found: { word: string; cells: number[]; span: boolean }[] = [];
    const extra: string[] = [];
    let hintsUsed = 0;
    let hintCells: number[] = [];
    for (const { fb } of hist) {
      if (fb.k === "theme") {
        found.push({ word: fb.word, cells: fb.cells, span: fb.span });
        if (hintCells.some((c) => fb.cells.includes(c))) hintCells = [];
      } else if (fb.k === "extra") extra.push(fb.word);
      else if (fb.k === "hint") {
        hintsUsed++;
        hintCells = fb.cells;
      }
    }
    return { found, extra, hintsUsed, hintCells };
  }, [hist]);
  const { found, extra, hintsUsed, hintCells } = st;
  const grid = useMemo(() => (view ? [...view.grid] : []), [view]);
  const total = view?.total ?? 0;
  const done = total > 0 && found.length === total;
  const hintsReady = Math.floor(extra.length / HINT_EVERY) - hintsUsed;

  /** Kirim satu langkah: online ke server (/api/run/step), offline dinilai lokal. null = gagal/ditolak. */
  const play = useCallback(async (move: Move): Promise<StrandsFeedback | null> => {
    const r = run.current;
    if (!r || busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    let fb: StrandsFeedback | null;
    if (r.t.token) {
      const res = await stepRun(r.t, move);
      if (run.current !== r) return null; // ronde sudah diganti
      if (!res.ok) {
        busyRef.current = false;
        setBusy(false);
        setMsg(stepError(res.reason));
        return null;
      }
      fb = res.feedback as StrandsFeedback;
    } else fb = strandsStep(r.local!, r.hist.map((h) => h.m), move, inDict);
    busyRef.current = false;
    setBusy(false);
    if (!fb) {
      setMsg("Langkah tidak sah");
      return null;
    }
    r.hist = [...r.hist, { m: move, fb }];
    setHist(r.hist);
    saveRun(r);
    if (fb.k === "theme" && fb.done) {
      const w = (Number(store.get(WINS_KEY)) || 0) + 1;
      setWins(w);
      store.set(WINS_KEY, String(w));
      if (r.day) store.set(DAILY_KEY, r.day);
      // Server menilai dari langkah di dalam token (data klien diabaikan).
      if (r.t.token) void submitRun(r.t, {});
      void fire(false, () => {});
    }
    return fb;
  }, []);

  const submit = useCallback(async () => {
    const p = pathRef.current;
    if (!view || p.length === 0 || done) return setP([]);
    const word = p.map((i) => grid[i]).join("");
    if (word.length < 4) {
      setP([]);
      return setMsg("Minimal 4 huruf");
    }
    if (busyRef.current) return setMsg("Tunggu sebentar…");
    setP([]);
    if (found.some((f) => f.word === word)) return setMsg("Sudah ditemukan");
    if (extra.includes(word)) return setMsg("Sudah dihitung");
    if (p.length > MAX_PATH) return setMsg("Bukan kata tema");
    setMsg("");
    const fb = await play(p);
    if (!fb) return;
    if (fb.k === "theme") setMsg(fb.done ? "Semua kata ketemu!" : fb.span ? "Spangram! Membentang dari sisi ke sisi" : "Kata tema!");
    else if (fb.k === "extra") setMsg((extra.length + 1) % HINT_EVERY === 0 ? "Petunjuk didapat!" : "Kata valid, tapi bukan tema");
    else if (fb.k === "none") setMsg("Bukan kata tema");
  }, [done, extra, found, grid, play, setP, view]);

  // Sel di bawah titik, hanya bila dekat pusat sel (hindari salah tangkap di sudut).
  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cell]");
    if (!el || !boardRef.current?.contains(el)) return null;
    const r = el.getBoundingClientRect();
    const dx = Math.abs(x - (r.left + r.width / 2));
    const dy = Math.abs(y - (r.top + r.height / 2));
    if (dx > r.width * 0.36 || dy > r.height * 0.36) return null;
    return Number(el.dataset.cell);
  };

  const onDown = (e: React.PointerEvent) => {
    if (!view || done) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { active: true, moved: false, tapLast: false };
    const p = pathRef.current;
    setMsg("");
    if (!p.length) return setP([c]);
    const last = p[p.length - 1];
    if (c === last) drag.current.tapLast = true;
    else if (p.includes(c)) setP(p.slice(0, p.indexOf(c) + 1));
    else if (isAdjacent(last, c)) setP([...p, c]);
    else setP([c]);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag.current.active) return;
    const c = cellAt(e.clientX, e.clientY);
    const p = pathRef.current;
    if (c === null || !p.length) return;
    const last = p[p.length - 1];
    if (c === last) return;
    if (p.length > 1 && c === p[p.length - 2]) {
      drag.current.moved = true;
      return setP(p.slice(0, -1));
    }
    if (!p.includes(c) && isAdjacent(last, c)) {
      drag.current.moved = true;
      setP([...p, c]);
    }
  };

  const onUp = () => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    // Seret lalu lepas = kirim; ketuk huruf terakhir lagi = kirim.
    if ((d.moved && pathRef.current.length > 1) || d.tapLast) void submit();
  };

  const hint = async () => {
    if (!view || hintsReady <= 0 || done || busyRef.current) return;
    setMsg("");
    const fb = await play(HINT);
    if (fb) setMsg("Petunjuk: huruf kata tema disorot");
  };

  // Peta sel -> kata yang sudah ketemu (nilai = spangram?).
  const foundCells = useMemo(() => {
    const m = new Map<number, boolean>();
    found.forEach((w) => w.cells.forEach((c) => m.set(c, w.span)));
    return m;
  }, [found]);

  const center = (i: number) => `${(i % COLS) + 0.5},${Math.floor(i / COLS) + 0.5}`;
  const cur = path.map((i) => grid[i]).join("");
  // Isi tombol Petunjuk: penuh bila ada petunjuk siap, selain itu sebagian sesuai kata lain.
  const meter = hintsReady > 0 ? 1 : (extra.length % HINT_EVERY) / HINT_EVERY;

  return (
    <div className="flex w-[min(94vw,460px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Strands</div>
        <div className="text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)] text-center">
        <div
          className="py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--fg)]"
          style={{ background: "color-mix(in oklab, var(--accent) 35%, var(--card))" }}
        >
          {mode === "daily" ? "Tema hari ini" : "Tema"}
          {local && " · latihan offline (tidak masuk papan)"}
        </div>
        <div className="px-3 py-2.5 text-base font-bold uppercase tracking-wide text-[var(--fg)]">{view?.theme ?? "…"}</div>
      </div>

      <p className="text-xs text-[var(--dim)]">
        <b className="text-[var(--fg)]">{found.length}</b> dari <b className="text-[var(--fg)]">{total}</b> kata tema ditemukan.
      </p>

      <div className="flex h-9 w-full items-center justify-center gap-2 text-center">
        {cur ? (
          <>
            <span className="font-display text-2xl uppercase tracking-widest text-[var(--fg)]">{cur}</span>
            <button
              type="button"
              onClick={() => setP([])}
              aria-label="Hapus pilihan"
              className="rounded-full border border-[var(--line)] px-2.5 py-0.5 text-xs text-[var(--dim)] hover:text-[var(--fg)]"
            >
              Hapus
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={path.length < 2 || busy}
              className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-xs font-medium text-[var(--bg)] disabled:opacity-40"
            >
              Kirim
            </button>
          </>
        ) : (
          <span className="text-sm text-[var(--dim)]">{busy ? "Menilai…" : msg || "Seret atau ketuk huruf bersebelahan"}</span>
        )}
      </div>

      <div
        ref={boardRef}
        className="relative aspect-[6/8] w-[min(100%,360px)] select-none touch-none"
        style={{ touchAction: "none" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {view && (
          <>
            {/* Garis penghubung di bawah huruf: kata yang ketemu dan pilihan aktif. */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="none">
              {found.map((w) => (
                  <polyline
                    key={w.word}
                    points={w.cells.map(center).join(" ")}
                    fill="none"
                    stroke={w.span ? SPAN_COLOR : "var(--accent)"}
                    strokeWidth={0.22}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              {path.length > 1 && (
                <polyline
                  points={path.map(center).join(" ")}
                  fill="none"
                  stroke="var(--fg)"
                  strokeOpacity={0.35}
                  strokeWidth={0.22}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>
            <div className="relative grid h-full w-full" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gridTemplateRows: `repeat(${ROWS}, 1fr)` }}>
              {grid.map((ch, i) => {
                const isSpan = foundCells.get(i);
                const isFound = isSpan !== undefined;
                const sel = path.includes(i);
                const hinted = hintCells.includes(i) && !isFound;
                let style: React.CSSProperties = { color: "var(--fg)" };
                if (isFound) style = { background: isSpan ? SPAN_COLOR : "var(--accent)", color: isSpan ? "#11161c" : "var(--bg)" };
                if (sel) style = { background: "color-mix(in oklab, var(--fg) 35%, var(--bg))", color: "var(--fg)" };
                return (
                  <div key={i} data-cell={i} className="flex items-center justify-center">
                    <span
                      className="pointer-events-none flex aspect-square w-[72%] items-center justify-center rounded-full text-2xl font-medium uppercase transition-colors sm:text-[1.7rem]"
                      style={{
                        ...style,
                        boxShadow: hinted ? "inset 0 0 0 2px var(--accent)" : undefined,
                      }}
                    >
                      {ch}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="flex w-full justify-center gap-3 pt-1 text-sm">
        <button
          type="button"
          onClick={() => void hint()}
          disabled={hintsReady <= 0 || done || busy}
          title={`Temukan ${HINT_EVERY} kata lain (bukan tema) untuk 1 petunjuk`}
          className="relative w-36 overflow-hidden rounded-full border border-[var(--line)] py-2.5 font-semibold text-[var(--fg)] disabled:text-[var(--dim)]"
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 transition-[width]"
            style={{ width: `${meter * 100}%`, background: "color-mix(in oklab, var(--accent) 30%, transparent)" }}
          />
          <span className="relative">Petunjuk{hintsReady > 1 ? ` ×${hintsReady}` : ""}</span>
        </button>
        <button
          type="button"
          onClick={() => void start("free", false)}
          className="w-36 rounded-full bg-[var(--fg)] py-2.5 font-semibold text-[var(--bg)]"
        >
          {done ? "Main lagi" : "Game baru"}
        </button>
      </div>
      <p className="-mt-1 text-[11px] text-[var(--dim)]">{extra.length} kata lain · tiap {HINT_EVERY} kata = 1 petunjuk</p>

      <div className="flex gap-2 text-sm" role="tablist" aria-label="Mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => void start(m.id, true)}
            className={`w-28 rounded-full border py-2 font-semibold ${
              mode === m.id ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]" : "border-[var(--line)] text-[var(--fg)]"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

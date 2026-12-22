"use client";

// Minesweeper gaya Google: bilah hijau tua di atas (tingkat, bendera, waktu),
// papan rumput kotak-kotak, tanah cokelat untuk sel terbuka, ranjau berwarna
// yang meletup satu per satu saat kalah. Tampilan sengaja tetap (tidak ikut
// tema) karena meniru Google.
//
// Input: klik buka, klik kanan / tekan-lama tandai, klik angka yang benderanya
// pas = chord. Di ponsel ada sakelar Gali/Bendera. Keyboard: panah, Enter/Spasi
// buka, F tandai. Di layar sempit papan diputar (baris <-> kolom) supaya sel
// tetap cukup besar, seperti versi seluler Google.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  LEVELS,
  MINE_COLORS,
  NUM_COLORS,
  applyFeedback,
  bestKey,
  chordMask,
  flagAll,
  flagCount,
  generate,
  hitMine,
  isBetter,
  levelOf,
  mineOrder,
  msChord,
  msEmpty,
  msFlag,
  msReveal,
  msWon,
  rng,
  sealedMove,
  type Level,
  type MineCell,
  type SealedFeedback,
} from "@/lib/minesweeper";
import { fire } from "@/lib/confetti";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const LEVEL_KEY = "mines-level";
const WINS_KEY = "mines-wins";
const LONG_PRESS_MS = 380;
/** Ukuran sel maksimum per tingkat (piksel CSS), seperti papan Google. */
const MAX_CELL: Record<Level["id"], number> = { mudah: 45, sedang: 30, sulit: 25 };
const MIN_CELL = 22;
/** Jarak antar-aksi yang dikirim ke server; sedikit di atas minStepMs verifier (100 ms). */
const STEP_GAP_MS = 115;

/** Ronde tersegel: ranjau hanya di server, papan klien diisi dari umpan balik langkah. */
const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

function stepError(reason: string): string {
  return reason === "network" || reason === "unavailable" || reason === "slow-down" || reason === "too-fast" || reason === "503"
    ? "Koneksi ke server terputus, sel belum dibuka. Klik lagi."
    : "Ronde ini ditolak server. Mulai ulang untuk main lagi.";
}

/** Aksi yang menunggu dikirim (ronde tersegel). chord = klik di angka yang sudah terbuka. */
type Act = { r: number; c: number; chord: boolean };
type Run = { round: number; ticket: RunTicket | null; queue: Act[]; busy: boolean; over: boolean; lastAt: number };
const freshRun = (round: number): Run => ({ round, ticket: null, queue: [], busy: false, over: false, lastAt: 0 });

type Status = "idle" | "play" | "won" | "lost";

type Clock = { acc: number; since: number | null };
const elapsed = (k: Clock) => k.acc + (k.since === null ? 0 : Date.now() - k.since);
/** Hentikan jam, kembalikan detik total. */
function stopClock(k: Clock): number {
  k.acc = elapsed(k);
  k.since = null;
  return Math.floor(k.acc / 1000);
}

const fmt = (s: number) => String(Math.min(999, s)).padStart(3, "0");

/** Campur warna hex dengan hitam (0..1) -- inti ranjau yang lebih gelap. */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v * (1 - k)).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

export default function Minesweeper() {
  const [level, setLevel] = useState<Level>(LEVELS[0]);
  const [grid, setGrid] = useState<MineCell[][] | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [order, setOrder] = useState<[number, number][]>([]);
  const [shown, setShown] = useState(0);
  const [overlay, setOverlay] = useState(false);
  const [secs, setSecs] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [mode, setMode] = useState<"dig" | "flag">("dig");
  const [width, setWidth] = useState(480);
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const [kbd, setKbd] = useState(false);
  // Klik pertama menunggu tiket (+ langkah pertama di server) sebentar: ranjau dipasang dari seed + sel itu.
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const wrap = useRef<HTMLDivElement>(null);
  // Ronde untuk papan peringkat: tiket + antrean aksi ke server. `round` naik tiap ronde baru supaya
  // tiket / balasan server yang terlambat untuk ronde lama diabaikan.
  const run = useRef<Run>(freshRun(0));
  // Cermin papan untuk kode async (balasan server datang setelah render lain).
  const gridRef = useRef<MineCell[][] | null>(null);
  // Timer: total ms yang sudah lewat + titik mulai segmen berjalan (null = jeda).
  const clock = useRef<Clock>({ acc: 0, since: null });
  const press = useRef<{ t: ReturnType<typeof setTimeout> | null; x: number; y: number; done: boolean; touch: boolean }>({
    t: null,
    x: 0,
    y: 0,
    done: false,
    touch: false,
  });

  // Level & rekor dari localStorage hanya setelah mount (render pertama = SSR).
  useEffect(() => {
    const lv = levelOf(store.get(LEVEL_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLevel(lv);
    setBest(Number(store.get(bestKey(lv.id))) || 0);
  }, []);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);


  // Detik berjalan; berhenti saat tab disembunyikan (papan juga tidak terlihat).
  useEffect(() => {
    if (status !== "play") return;
    const k = clock.current;
    const id = setInterval(() => setSecs(Math.floor(elapsed(k) / 1000)), 250);
    const vis = () => {
      if (document.hidden) stopClock(k);
      else if (k.since === null) k.since = Date.now();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [status]);

  useEffect(() => {
    if (status !== "won") return;
    const t = setTimeout(() => setOverlay(true), 700);
    return () => clearTimeout(t);
  }, [status]);

  // Kalah: ranjau meletup satu per satu, lalu panel hasil.
  useEffect(() => {
    if (status !== "lost") return;
    if (shown >= order.length) {
      const t = setTimeout(() => setOverlay(true), 650);
      return () => clearTimeout(t);
    }
    const step = Math.max(28, Math.min(140, 2200 / Math.max(1, order.length)));
    const t = setTimeout(() => setShown((s) => s + 1), shown === 1 ? 450 : step);
    return () => clearTimeout(t);
  }, [status, shown, order.length]);

  const put = useCallback((g: MineCell[][] | null) => {
    gridRef.current = g;
    setGrid(g);
  }, []);

  const reset = useCallback((lv: Level) => {
    run.current = freshRun(run.current.round + 1);
    setPending(false);
    setErr(null);
    put(null);
    setStatus("idle");
    setOrder([]);
    setShown(0);
    setOverlay(false);
    setSecs(0);
    setNewBest(false);
    clock.current = { acc: 0, since: null };
    setBest(Number(store.get(bestKey(lv.id))) || 0);
  }, [put]);

  const changeLevel = (id: string) => {
    const lv = levelOf(id);
    setLevel(lv);
    store.set(LEVEL_KEY, lv.id);
    setCursor([0, 0]);
    reset(lv);
  };

  const lose = (g: MineCell[][]) => {
    run.current.over = true;
    setSecs(stopClock(clock.current));
    const hit = hitMine(g) ?? [0, 0];
    const ord = mineOrder(g, hit[0], hit[1]);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    put(g);
    setOrder(ord);
    setShown(reduce ? ord.length : 1);
    setStatus("lost");
  };

  const win = (g: MineCell[][]) => {
    run.current.over = true;
    const t = stopClock(clock.current);
    setSecs(t);
    put(flagAll(g));
    setStatus("won");
    const prev = Number(store.get(bestKey(level.id))) || 0;
    if (isBetter(prev, t)) {
      store.set(bestKey(level.id), String(t));
      setBest(t);
      setNewBest(prev > 0);
    }
    const wins = (Number(store.get(WINS_KEY)) || 0) + 1;
    store.set(WINS_KEY, String(wins));
    // Server menilai dari aksi di dalam token tersegel; waktu papan peringkat = jam server sejak klik
    // pertama. Tiket lokal (offline) tidak dikirim.
    const tk = run.current.ticket;
    if (isSealed(tk)) void submitRun(tk, {});
    run.current.ticket = null;
    void fire(false, () => {});
  };

  /** Papan hasil umpan balik server: kalah / menang / lanjut. */
  const show = (res: { grid: MineCell[][]; dead: boolean; won: boolean }) => {
    if (res.dead) return lose(res.grid);
    if (res.won) return win(res.grid);
    put(res.grid);
  };

  /** Kirim antrean aksi ke server satu per satu; sel baru terbuka setelah balasan datang. */
  const pump = async (tk: RunTicket) => {
    const me = run.current;
    if (me.busy) return;
    me.busy = true;
    try {
      while (me.queue.length && run.current === me && !me.over) {
        const a = me.queue.shift()!;
        const g = gridRef.current;
        if (!g) break;
        // Aksi dihitung ulang dari papan TERKINI: sel bisa sudah terbuka / diberi bendera sejak diklik.
        const x = g[a.r][a.c];
        let mv: number;
        if (a.chord) {
          const mask = chordMask(g, a.r, a.c);
          if (mask === null) continue;
          mv = sealedMove(level, a.r, a.c, mask);
        } else {
          if (x.revealed || x.flagged) continue;
          mv = sealedMove(level, a.r, a.c);
        }
        const wait = me.lastAt + STEP_GAP_MS - performance.now();
        if (wait > 0) await sleep(wait);
        const res = await stepRun(tk, mv);
        if (run.current !== me) return;
        me.lastAt = performance.now();
        const fb = res.ok ? (res.feedback as SealedFeedback | null) : null;
        if (!res.ok || !Array.isArray(fb?.o)) {
          me.queue = [];
          setErr(stepError(res.ok ? "bad-reply" : res.reason));
          return;
        }
        show(applyFeedback(gridRef.current ?? g, fb));
      }
    } finally {
      me.busy = false;
    }
  };

  const dig = (r: number, c: number) => {
    if (status === "won" || status === "lost" || pending) return;
    const grid = gridRef.current;
    if (!grid) {
      const my = run.current.round;
      setPending(true);
      setErr(null);
      void getTicket("minesweeper", 2500, level.id).then(async (t) => {
        if (run.current.round !== my) return;
        if (isSealed(t)) {
          // Ranjau dipasang server saat langkah pertama ini; klien tidak pernah tahu seed-nya.
          const res = await stepRun(t, sealedMove(level, r, c));
          if (run.current.round !== my) return;
          setPending(false);
          const fb = res.ok ? (res.feedback as SealedFeedback | null) : null;
          if (!res.ok || !Array.isArray(fb?.o)) return setErr(stepError(res.ok ? "bad-reply" : res.reason));
          run.current.ticket = t;
          run.current.lastAt = performance.now();
          clock.current = { acc: 0, since: Date.now() };
          setStatus("play");
          return show(applyFeedback(msEmpty({ ...level }), fb));
        }
        // Offline / tanpa server: main lokal dari seed lokal, tidak masuk papan peringkat.
        setPending(false);
        run.current.ticket = t;
        const first = msReveal(generate(level, r, c, rng(t.seed)), r, c);
        clock.current = { acc: 0, since: Date.now() };
        setStatus("play");
        if (msWon(first.grid)) return win(first.grid);
        put(first.grid);
      });
      return;
    }
    const cell = grid[r][c];
    if (cell.flagged) return;
    const tk = run.current.ticket;
    if (isSealed(tk)) {
      if (cell.revealed && chordMask(grid, r, c) === null) return;
      const q = run.current.queue;
      if (q.some((a) => a.r === r && a.c === c)) return;
      q.push({ r, c, chord: cell.revealed });
      setErr(null);
      void pump(tk);
      return;
    }
    const res = cell.revealed ? msChord(grid, r, c) : msReveal(grid, r, c);
    if (res.grid === grid) return;
    if (res.dead) return lose(res.grid);
    if (msWon(res.grid)) return win(res.grid);
    put(res.grid);
  };

  const flag = (r: number, c: number) => {
    const grid = gridRef.current;
    if (!grid || status !== "play") return;
    if (grid[r][c].revealed) return dig(r, c); // tandai di angka = chord
    navigator.vibrate?.(12);
    // Bendera hanya di klien (juga di ronde tersegel); chord mengirim bendera tetangganya sebagai mask.
    put(msFlag(grid, r, c));
  };

  /* ---------- geometri ---------- */

  const swap = width < 440 && level.w > level.h;
  const cols = swap ? level.h : level.w;
  const rows = swap ? level.w : level.h;
  const cell = Math.max(MIN_CELL, Math.min(MAX_CELL[level.id], Math.floor(width / cols)));
  const boardW = cell * cols;
  const view = grid ?? msEmpty({ ...level });
  /** Koordinat tampilan -> koordinat model. */
  const toModel = (vr: number, vc: number): [number, number] => (swap ? [vc, vr] : [vr, vc]);
  const at = (vr: number, vc: number) => {
    if (vr < 0 || vc < 0 || vr >= rows || vc >= cols) return undefined;
    const [r, c] = toModel(vr, vc);
    return view[r][c];
  };

  const shownSet = new Set(order.slice(0, shown).map(([r, c]) => r * 100 + c));
  const animDone = status === "lost" && shown >= order.length;
  const flagsLeft = level.mines - (grid ? flagCount(grid) : 0);

  /* ---------- input ---------- */

  const cellFrom = (e: React.PointerEvent | React.MouseEvent): [number, number] | null => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-r]");
    return el ? [Number(el.dataset.r), Number(el.dataset.c)] : null;
  };

  const clearPress = () => {
    if (press.current.t) clearTimeout(press.current.t);
    press.current.t = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    setKbd(false);
    press.current.done = false;
    press.current.touch = e.pointerType !== "mouse";
    if (e.button !== 0 || e.pointerType === "mouse") return;
    const at0 = cellFrom(e);
    if (!at0) return;
    press.current.x = e.clientX;
    press.current.y = e.clientY;
    clearPress();
    press.current.t = setTimeout(() => {
      press.current.done = true;
      press.current.t = null;
      // Tekan-lama = kebalikan dari mode aktif.
      if (mode === "dig") flag(...at0);
      else dig(...at0);
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (press.current.t && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) clearPress();
  };

  const onClick = (e: React.MouseEvent) => {
    clearPress();
    if (press.current.done) {
      press.current.done = false;
      return;
    }
    if (status === "lost" && !animDone) {
      setShown(order.length); // klik saat animasi = lewati
      return;
    }
    const rc = cellFrom(e);
    if (!rc) return;
    if (mode === "flag" && grid && !grid[rc[0]][rc[1]].revealed) flag(...rc);
    else dig(...rc);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    // Sentuhan: tekan-lama sudah ditangani timer sendiri (iOS tidak kirim contextmenu).
    if (press.current.touch) return;
    const rc = cellFrom(e);
    if (rc) flag(...rc);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const mv = moves[e.key];
    if (mv) {
      e.preventDefault();
      setKbd(true);
      setCursor(([r, c]) => [Math.max(0, Math.min(rows - 1, r + mv[0])), Math.max(0, Math.min(cols - 1, c + mv[1]))]);
      return;
    }
    const [vr, vc] = [Math.min(cursor[0], rows - 1), Math.min(cursor[1], cols - 1)];
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setKbd(true);
      dig(...toModel(vr, vc));
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      setKbd(true);
      flag(...toModel(vr, vc));
    }
  };

  /* ---------- render ---------- */

  const edge = Math.max(1, Math.round(cell / 14));
  const cells: React.ReactNode[] = [];
  for (let vr = 0; vr < rows; vr++)
    for (let vc = 0; vc < cols; vc++) {
      const [r, c] = toModel(vr, vc);
      const x = view[r][c];
      const even = (r + c) % 2 === 0;
      const mineShown = x.mine && shownSet.has(r * 100 + c);
      const open = x.revealed && !x.mine;
      let bg = even ? "#aad751" : "#a2d149";
      let content: React.ReactNode = null;
      let shadow: string | undefined;
      if (mineShown) {
        const col = MINE_COLORS[(r * 7 + c * 13) % MINE_COLORS.length];
        bg = col;
        content = (
          <span
            className="msg-pop block rounded-full"
            style={{ width: cell * 0.56, height: cell * 0.56, background: shade(col, 0.38) }}
          />
        );
      } else if (open) {
        bg = even ? "#e5c29f" : "#d7b899";
        const s: string[] = [];
        // Garis hijau tua di sisi yang berbatasan dengan rumput.
        const up = at(vr - 1, vc), dn = at(vr + 1, vc), lf = at(vr, vc - 1), rt = at(vr, vc + 1);
        if (up && !up.revealed) s.push(`inset 0 ${edge}px 0 #87af3a`);
        if (dn && !dn.revealed) s.push(`inset 0 -${edge}px 0 #87af3a`);
        if (lf && !lf.revealed) s.push(`inset ${edge}px 0 0 #87af3a`);
        if (rt && !rt.revealed) s.push(`inset -${edge}px 0 0 #87af3a`);
        shadow = s.join(",") || undefined;
        if (x.adjacent)
          content = (
            <span style={{ color: NUM_COLORS[x.adjacent], fontSize: Math.round(cell * 0.6) }} className="font-bold">
              {x.adjacent}
            </span>
          );
      } else if (x.flagged) {
        const wrong = animDone && !x.mine;
        content = (
          <span className="msg-pop relative grid place-items-center">
            <FlagIcon size={cell * 0.62} />
            {wrong && (
              <svg viewBox="0 0 10 10" className="absolute" style={{ width: cell * 0.7, height: cell * 0.7 }} aria-hidden>
                <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="#1f2937" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            )}
          </span>
        );
      }
      const focus = kbd && cursor[0] === vr && cursor[1] === vc;
      cells.push(
        <div
          key={vr * cols + vc}
          data-r={r}
          data-c={c}
          className={"grid place-items-center " + (!open && !mineShown && !x.flagged && status !== "lost" && status !== "won" ? "msg-grass" : "")}
          style={{
            background: bg,
            boxShadow: focus ? `inset 0 0 0 2px #ffffff${shadow ? "," + shadow : ""}` : shadow,
          }}
        >
          {content}
        </div>,
      );
    }

  const resultText = status === "won" ? (newBest ? "Rekor baru!" : "Bersih semua!") : "Kena ranjau";

  return (
    <div ref={wrap} className="w-[min(94vw,560px)] select-none">
      <style>{`
        .msg-grass:hover { background: #bfe17d !important; }
        @keyframes msg-pop { 0% { transform: scale(.3); opacity: 0 } 70% { transform: scale(1.12); opacity: 1 } 100% { transform: scale(1) } }
        .msg-pop { animation: msg-pop .22s cubic-bezier(.2,.8,.3,1.2) both }
        @keyframes msg-in { from { opacity: 0; transform: translateY(8px) scale(.97) } to { opacity: 1; transform: none } }
        .msg-in { animation: msg-in .26s cubic-bezier(.2,.7,.2,1) both }
        @media (prefers-reduced-motion: reduce) { .msg-pop, .msg-in { animation: none } }
      `}</style>

      <div className="mx-auto overflow-hidden rounded-lg shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)]" style={{ maxWidth: boardW }}>
        {/* Bilah atas */}
        <div className="flex h-14 items-center justify-between gap-2 bg-[#4a752c] px-3 text-white">
          <label className="relative">
            <span className="sr-only">Tingkat kesulitan</span>
            <select
              value={level.id}
              onChange={(e) => changeLevel(e.target.value)}
              className="h-8 cursor-pointer appearance-none rounded-md bg-white pl-2.5 pr-7 text-[13px] font-semibold text-[#2b2b2b] outline-none focus-visible:ring-2 focus-visible:ring-[#f4c20d]"
            >
              {LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <svg viewBox="0 0 10 6" className="pointer-events-none absolute right-2.5 top-1/2 w-2.5 -translate-y-1/2" aria-hidden>
              <path d="M1 1l4 4 4-4" fill="none" stroke="#2b2b2b" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </label>

          <div className="flex items-center gap-4 text-[17px] font-bold tabular-nums">
            <span className="flex items-center gap-1.5" aria-label={`Sisa bendera ${flagsLeft}`}>
              <FlagIcon size={26} />
              {flagsLeft}
            </span>
            <span className="flex items-center gap-1.5" aria-label={`Waktu ${secs} detik`}>
              <ClockIcon size={24} />
              {fmt(secs)}
            </span>
          </div>

          <div className="flex rounded-full bg-[#3b5e22] p-0.5" role="group" aria-label="Mode ketuk">
            <ModeBtn on={mode === "dig"} label="Mode gali" onClick={() => setMode("dig")}>
              <ShovelIcon />
            </ModeBtn>
            <ModeBtn on={mode === "flag"} label="Mode bendera" onClick={() => setMode("flag")}>
              <FlagIcon size={18} />
            </ModeBtn>
          </div>
        </div>

        {/* Papan */}
        <div className="relative">
          <div className="overflow-x-auto" style={{ maxWidth: "100%" }}>
            <div
              role="group"
              aria-label={`Papan ${level.name}, ${cols} kali ${rows}. Panah untuk pindah, Enter buka, F tandai.`}
              tabIndex={0}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={clearPress}
              onPointerCancel={clearPress}
              onPointerLeave={clearPress}
              onClick={onClick}
              onContextMenu={onContextMenu}
              onKeyDown={onKeyDown}
              onBlur={() => setKbd(false)}
              aria-busy={pending}
              className={"grid outline-none [-webkit-touch-callout:none] [touch-action:manipulation] " + (pending ? "cursor-wait" : "cursor-pointer")}
              style={{
                width: boardW,
                gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
                gridAutoRows: `${cell}px`,
                fontFamily: 'Roboto, "Helvetica Neue", Arial, var(--font-sans), sans-serif',
              }}
            >
              {cells}
            </div>
          </div>

          {overlay && (status === "won" || status === "lost") && (
            <div className="absolute inset-0 grid place-items-center bg-black/30 p-4">
              <div role="alertdialog" aria-label={resultText} className="msg-in w-[min(100%,260px)] overflow-hidden rounded-xl shadow-2xl">
                <div className="bg-[#4dc1f9] px-5 pb-4 pt-5 text-white">
                  <p className="text-center text-sm font-bold uppercase tracking-[0.14em]">{resultText}</p>
                  <div className="mt-4 grid grid-cols-2 gap-2 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <ClockIcon size={40} />
                      <span className="text-2xl font-bold tabular-nums">{status === "won" ? fmt(secs) : "–––"}</span>
                      <span className="text-[11px] font-semibold opacity-85">Waktu</span>
                    </div>
                    <div className="flex flex-col items-center gap-1">
                      <TrophyIcon size={40} />
                      <span className="text-2xl font-bold tabular-nums">{best ? fmt(best) : "–––"}</span>
                      <span className="text-[11px] font-semibold opacity-85">Rekor {level.name}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  autoFocus
                  onClick={() => reset(level)}
                  className="flex h-12 w-full items-center justify-center gap-2 bg-[#4a752c] text-[15px] font-bold text-white outline-none transition-colors hover:bg-[#3f6526] focus-visible:bg-[#3f6526]"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
                    <path d="M19.8 4.2v3.6h-3.6" />
                  </svg>
                  Coba lagi
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {err && (
        <p role="alert" className="mt-2 text-center text-[12px] text-[#d32f2f]">
          {err}{" "}
          <button type="button" onClick={() => reset(level)} className="underline underline-offset-2">
            Mulai ulang
          </button>
        </p>
      )}
      <p className="mt-2 text-center text-[11px] text-[var(--dim)]">
        Klik kanan atau tahan untuk bendera · klik angka yang benderanya pas untuk membuka sekitarnya
      </p>
    </div>
  );
}

function ModeBtn({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={on}
      title={label}
      className={
        "grid h-8 w-9 place-items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#f4c20d] " +
        (on ? "bg-white/90" : "opacity-60 hover:opacity-100")
      }
    >
      {children}
    </button>
  );
}

function FlagIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="block">
      <path d="M7 3.2v17.6" stroke="#3a2b1e" strokeWidth="2" strokeLinecap="round" />
      <path d="M7.8 3.4l11 4.5-11 4.6z" fill="#f23607" />
      <path d="M7.8 3.4l11 4.5-11 1.3z" fill="#ff5a2e" opacity=".55" />
      <ellipse cx="7" cy="20.8" rx="4" ry="1.2" fill="#3a2b1e" opacity=".35" />
    </svg>
  );
}

function ClockIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="block">
      <rect x="10" y="1.2" width="4" height="2.6" rx=".8" fill="#e0a800" />
      <circle cx="12" cy="13.2" r="9" fill="#f4c20d" />
      <circle cx="12" cy="13.2" r="6.6" fill="#fff6d5" />
      <path d="M12 9v4.4l2.8 1.8" fill="none" stroke="#3a2b1e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TrophyIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="block">
      <path d="M5.5 5H3.2v1.6A3.6 3.6 0 0 0 6.8 10.2M18.5 5h2.3v1.6a3.6 3.6 0 0 1-3.6 3.6" fill="none" stroke="#e0a800" strokeWidth="1.8" />
      <path d="M6 3h12v5.5a6 6 0 0 1-12 0z" fill="#f4c20d" />
      <path d="M10.6 14.2h2.8v3.4h-2.8z" fill="#e0a800" />
      <rect x="7.5" y="17.6" width="9" height="3" rx=".8" fill="#f4c20d" />
    </svg>
  );
}

function ShovelIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden className="block">
      <path d="M15.5 3.5l5 5" stroke="#5b3a1e" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M18 6l-7.2 7.2" stroke="#7a5230" strokeWidth="2" strokeLinecap="round" />
      <path d="M10.6 10.2l3.2 3.2-3.6 3.6a3.4 3.4 0 0 1-4.8 0l-1.6-1.6 0 0a3.4 3.4 0 0 1 0-4.8z" fill="#8d99a6" />
      <path d="M4.6 16.4L3 21l4.6-1.6" fill="#8d99a6" />
    </svg>
  );
}

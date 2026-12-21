"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { MARK_RANK, type Mark } from "@/lib/games";
import { HINT, MAX_HINTS, PRACTICE, ROWS, phrazleStep, pickPhrase, wordLengths, type PhrazleFeedback } from "@/lib/phrazle";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";

const WINS_KEY = "phrazle-wins";
/** Ronde berjalan (lanjut setelah muat ulang): token tersegel/seed lokal, view, riwayat langkah. */
const RUN_KEY = "phrazle-run";
const KEY_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

const MARK_CLASS: Record<Mark, string> = {
  hit: "border-transparent bg-[var(--accent)] text-[var(--bg)]",
  near: "border-transparent bg-amber-400 text-[#11161c]",
  miss: "border-transparent bg-[var(--dim)] text-[var(--bg)]",
};

const ICON = "size-5";
const Bulb = ({ className = "size-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={className} aria-hidden>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.3.3.5.7.5 1.1v1h6v-1c0-.4.2-.8.5-1.1A6 6 0 0 0 12 3Z" />
  </svg>
);
const Help = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={ICON} aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
  </svg>
);
const Refresh = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={ICON} aria-hidden>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
  </svg>
);
const Backspace = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" className="size-6" aria-hidden>
    <path d="M8 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8l-6-7 6-7ZM12 9l6 6M18 9l-6 6" />
  </svg>
);

type View = { lens: number[]; cat: string };
type Hist = { m: string; fb: PhrazleFeedback }[];
/** token null = offline: frasa latihan dari seed lokal, dinilai di klien, tidak masuk papan. */
type Saved = { token: string | null; seed: number; view: View; hist: Hist };
type Run = { t: RunTicket; text: string | null; view: View; hist: Hist };

const isView = (v: unknown): v is View =>
  typeof v === "object" && v !== null && Array.isArray((v as View).lens) && (v as View).lens.every((n) => Number.isInteger(n) && n > 0) && typeof (v as View).cat === "string";

const isDone = (h: Hist) => h.some((x) => x.fb.k === "row" && x.fb.done);

function loadRun(): Saved | null {
  try {
    const s = JSON.parse(store.get(RUN_KEY) || "null") as Saved | null;
    if (!s || !isView(s.view) || !Array.isArray(s.hist) || typeof s.seed !== "number" || isDone(s.hist)) return null;
    return s;
  } catch {
    return null;
  }
}

function saveRun(r: Run) {
  const s: Saved = { token: r.t.token, seed: r.t.seed, view: r.view, hist: r.hist };
  store.set(RUN_KEY, isDone(r.hist) ? "" : JSON.stringify(s));
}

export default function Phrazle() {
  // Ronde diisi setelah mount supaya SSR tidak beda dengan klien.
  const [view, setView] = useState<View | null>(null);
  const [local, setLocal] = useState(false);
  const [hist, setHist] = useState<Hist>([]);
  const [cur, setCur] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  const [wins, setWins] = useState(0);
  const [help, setHelp] = useState(false);
  // Ronde online TERSEGEL: frasa dipilih & dinilai server (lib/runs/games/phrazle.ts); klien hanya
  // tahu bentuk frasa + kategori, jawabannya baru datang di umpan balik baris terakhir.
  const run = useRef<Run | null>(null);
  const busyRef = useRef(false);
  const gen = useRef(0);

  const begin = useCallback((r: Run) => {
    run.current = r;
    busyRef.current = false;
    setBusy(false);
    setView(r.view);
    setLocal(!r.t.token);
    setHist(r.hist);
    setCur("");
    setMsg("");
  }, []);

  const start = useCallback(
    async (resume: boolean) => {
      const my = ++gen.current;
      setWins(Number(store.get(WINS_KEY)) || 0);
      const s = resume ? loadRun() : null;
      if (s) {
        const t: RunTicket = { game: "phrazle", token: s.token, seed: s.seed, ...(s.token ? { sealed: true, view: s.view } : {}) };
        return begin({ t, text: s.token ? null : pickPhrase(PRACTICE, rng(s.seed)).text, view: s.view, hist: s.hist });
      }
      run.current = null;
      setView(null);
      const t = await getTicket("phrazle");
      // Tombol "Frasa baru" ditekan lagi sebelum tiket datang: tiket lama dibuang.
      if (my !== gen.current) return;
      let r: Run;
      if (t.sealed && t.token && isView(t.view)) r = { t, text: null, view: t.view, hist: [] };
      else {
        // Offline / server menolak: frasa latihan, tidak dikirim ke papan.
        t.token = null;
        const ph = pickPhrase(PRACTICE, rng(t.seed));
        r = { t, text: ph.text, view: { lens: wordLengths(ph.text), cat: ph.hint }, hist: [] };
      }
      saveRun(r);
      begin(r);
    },
    [begin],
  );

  // Ronde & statistik localStorage baru dibaca setelah mount (SSR aman).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start(true);
  }, [start]);

  const rows = useMemo(
    () => hist.flatMap((h) => (h.fb.k === "row" ? [{ g: h.m, ...h.fb }] : [])),
    [hist],
  );
  const revealed = useMemo(() => new Map(hist.flatMap((h) => (h.fb.k === "hint" ? [[h.fb.i, h.fb.ch] as const] : []))), [hist]);
  const last = rows[rows.length - 1];
  const won = !!last?.won;
  const done = !!last?.done;
  const lost = done && !won;
  const L = view ? view.lens.reduce((a, b) => a + b, 0) : 0;

  const reject = useCallback((t: string) => {
    setMsg(t);
    setShake((n) => n + 1);
  }, []);

  /** Kirim satu langkah: online ke server (/api/run/step), offline dinilai lokal. null = gagal/ditolak. */
  const play = useCallback(
    async (move: string): Promise<PhrazleFeedback | null> => {
      const r = run.current;
      if (!r || busyRef.current) return null;
      busyRef.current = true;
      setBusy(true);
      let fb: PhrazleFeedback | null;
      if (r.t.token) {
        const res = await stepRun(r.t, move);
        if (run.current !== r) return null; // ronde sudah diganti
        if (!res.ok) {
          busyRef.current = false;
          setBusy(false);
          reject(stepError(res.reason));
          return null;
        }
        fb = res.feedback as PhrazleFeedback;
      } else fb = phrazleStep(r.text!, r.t.seed, r.hist.map((h) => h.m), move);
      busyRef.current = false;
      setBusy(false);
      if (!fb) {
        reject("Langkah tidak sah");
        return null;
      }
      r.hist = [...r.hist, { m: move, fb }];
      setHist(r.hist);
      saveRun(r);
      if (fb.k === "row" && fb.done) {
        // Ronde selesai: server menilai dari langkah di dalam token (data klien diabaikan).
        if (r.t.token) void submitRun(r.t, {});
        if (fb.won) {
          const n = (Number(store.get(WINS_KEY)) || 0) + 1;
          setWins(n);
          store.set(WINS_KEY, String(n));
          void fire(false, () => {});
        }
      }
      return fb;
    },
    [reject],
  );

  const submit = useCallback(async () => {
    if (!view || done || busy) return;
    if (cur.length < L) return reject("Kurang huruf");
    setMsg("");
    if (await play(cur)) setCur("");
  }, [L, busy, cur, done, play, reject, view]);

  const type = useCallback(
    (ch: string) => {
      if (!view || done || busy) return;
      setMsg("");
      setCur((c) => (c.length < L ? c + ch : c));
    },
    [L, busy, done, view],
  );

  const back = useCallback(() => {
    if (busy) return;
    setMsg("");
    setCur((c) => c.slice(0, -1));
  }, [busy]);

  const hint = async () => {
    if (!view || done || busy || revealed.size >= MAX_HINTS) return;
    // Posisi yang masih bisa dibuka: belum pernah tepat & belum dibuka (tanpa tahu jawabannya).
    const open = Array.from({ length: L }, (_, i) => i).filter((i) => !revealed.has(i) && !rows.some((r) => r.f[i] === "hit"));
    if (!open.length) return reject("Semua huruf sudah ketahuan");
    setMsg("");
    await play(HINT);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        // Cegah Enter juga "mengeklik" tombol papan tik yang sedang fokus.
        e.preventDefault();
        return void submit();
      }
      if (e.key === "Backspace") return back();
      if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toUpperCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, submit, type]);

  // Warna papan tik: penilaian terbaik yang pernah didapat tiap huruf.
  const keyMark = useMemo(() => {
    const m: Record<string, Mark> = {};
    for (const { g, f } of rows) {
      for (let i = 0; i < g.length; i++) {
        const prev = m[g[i]];
        if (!prev || MARK_RANK[f[i]] > MARK_RANK[prev]) m[g[i]] = f[i];
      }
    }
    return m;
  }, [rows]);

  if (!view) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Memuat…</div>;

  const lens = view.lens;
  const n = lens.length;
  // Ukuran kotak menyesuaikan panjang frasa supaya satu baris muat sebaris di
  // layar lebar; di ponsel kotak berhenti di 22px dan kata turun ke baris baru.
  const tile = `clamp(22px, calc((min(96vw, 860px) - 24px - ${4 * (L - n)}px) / ${L + 0.6 * (n - 1)}), 48px)`;
  const hintsLeft = MAX_HINTS - revealed.size;

  const status = won
    ? `Hebat! Terpecahkan dalam ${rows.length} tebakan.`
    : lost
      ? `Jawabannya: ${last?.answer ?? ""}`
      : busy
        ? "Menilai…"
        : msg || (rows.length ? `Sisa ${ROWS - rows.length} tebakan` : "Mulai menebak!");

  return (
    <div className="flex w-[min(96vw,860px)] flex-col items-center gap-3" style={{ "--t": tile } as React.CSSProperties}>
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--line)] pb-2">
        <IconBtn label="Cara main" onClick={() => setHelp((h) => !h)} pressed={help}>
          <Help />
        </IconBtn>
        <div className="text-center">
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Phrazle</div>
          <div className="text-[11px] text-[var(--dim)]">
            {view.cat} · {local ? "Latihan offline (tidak masuk papan)" : `${wins} menang`}
          </div>
        </div>
        <IconBtn label="Frasa baru" onClick={() => void start(false)}>
          <Refresh />
        </IconBtn>
      </div>

      {help && (
        <div className="w-full max-w-[480px] rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <p className="mb-2 text-[var(--fg)]">Tebak seluruh frasa dalam {ROWS} kali. Ketik hurufnya lalu tekan ENTER.</p>
          <ul className="flex flex-col gap-1.5">
            <HelpRow mark="hit">huruf tepat di posisinya</HelpRow>
            <HelpRow mark="near">huruf ada di frasa, tapi di posisi lain</HelpRow>
            <HelpRow mark="miss">huruf tidak ada di frasa</HelpRow>
          </ul>
          <p className="mt-2">Tombol petunjuk membuka satu huruf (maks. {MAX_HINTS}).</p>
        </div>
      )}

      <p className="min-h-5 text-center text-xs font-medium text-[var(--fg)]" aria-live="polite">
        {status}
        {done && (
          <button type="button" onClick={() => void start(false)} className="ml-2 text-[var(--accent)] underline underline-offset-4">
            Main lagi
          </button>
        )}
      </p>

      <div className="flex w-full flex-col gap-1.5">
        {Array.from({ length: ROWS }, (_, r) => {
          const submitted = r < rows.length;
          const active = !done && r === rows.length;
          const word = submitted ? rows[r].g : active ? cur : "";
          const marks = submitted ? rows[r].f : null;
          let off = 0;
          return (
            <div
              // Remount baris aktif tiap `shake` naik supaya animasi goyang main lagi.
              key={active ? `${r}-${shake}` : r}
              aria-label={`Baris ${r + 1}`}
              className={
                "flex flex-wrap justify-center gap-x-[calc(var(--t)*0.6)] gap-y-1.5 rounded-xl px-2 py-1.5 transition-colors " +
                (active
                  ? "bg-[color-mix(in_oklab,var(--accent)_14%,transparent)]" + (shake ? " furdle-shake" : "")
                  : "")
              }
            >
              {lens.map((len, wi) => {
                const from = off;
                off += len;
                return (
                  <div key={wi} className="flex gap-1">
                    {Array.from({ length: len }, (_, k) => {
                      const i = from + k;
                      const isHint = !submitted && !word[i] && active && revealed.has(i);
                      return (
                        <span
                          key={i}
                          className={
                            "grid size-[var(--t)] place-content-center rounded-lg border-2 text-[length:calc(var(--t)*0.46)] font-bold uppercase " +
                            (marks
                              ? `furdle-flip ${MARK_CLASS[marks[i]]}`
                              : isHint
                                ? "border-dashed border-[var(--accent)] text-[var(--accent)] opacity-70"
                                : word[i]
                                  ? "furdle-pop border-[var(--dim)] text-[var(--fg)]"
                                  : "border-[var(--line)] text-[var(--fg)]")
                          }
                          style={marks ? { animationDelay: `${Math.min(i, 20) * 40}ms` } : undefined}
                        >
                          {word[i] ?? (isHint ? revealed.get(i) : "")}
                        </span>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="mt-1 flex w-[min(96vw,600px)] flex-col gap-1.5">
        {KEY_ROWS.map((row, ri) => (
          <div key={row} className="flex justify-center gap-1.5">
            {ri === 2 && (
              <Key wide onPress={() => void submit()} label="Kirim">
                ENTER
              </Key>
            )}
            {[...row].map((ch) => (
              <Key key={ch} mark={keyMark[ch]} onPress={() => type(ch)}>
                {ch}
              </Key>
            ))}
            {ri === 1 && (
              <button
                type="button"
                onClick={() => void hint()}
                disabled={done || busy || hintsLeft === 0}
                aria-label={`Petunjuk, sisa ${hintsLeft}`}
                className="flex h-12 max-w-[56px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg bg-[var(--accent)] text-[var(--bg)] shadow-[0_3px_0_color-mix(in_oklab,var(--accent)_60%,black)] transition-opacity disabled:opacity-40"
              >
                <Bulb />
                <span className="text-[8px] font-bold uppercase tracking-wide"><span className="hidden sm:inline">Petunjuk </span>{hintsLeft}</span>
              </button>
            )}
            {ri === 2 && (
              <Key wide onPress={back} label="Hapus">
                <Backspace />
              </Key>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Key({
  children,
  mark,
  wide,
  label,
  onPress,
}: {
  children: React.ReactNode;
  mark?: Mark;
  wide?: boolean;
  label?: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      className={
        "flex h-12 min-w-0 flex-1 items-center justify-center rounded-lg border text-xs font-bold uppercase transition-colors " +
        (wide ? "max-w-[84px] flex-[1.5] text-[10px] " : "max-w-[52px] ") +
        (mark
          ? MARK_CLASS[mark]
          : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--dim)] active:bg-[var(--line)]")
      }
    >
      {children}
    </button>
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
      className="grid size-9 place-content-center rounded-full text-[var(--dim)] transition-colors hover:bg-[var(--card)] hover:text-[var(--fg)] aria-pressed:text-[var(--accent)]"
    >
      {children}
    </button>
  );
}

function HelpRow({ mark, children }: { mark: Mark; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className={"grid size-6 place-content-center rounded-md border-2 text-[11px] font-bold " + MARK_CLASS[mark]}>A</span>
      {children}
    </li>
  );
}

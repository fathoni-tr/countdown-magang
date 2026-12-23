"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { COLORS, HINT, HINT_PENALTY, MAX_MISTAKES, MAX_USED_CHARS, PRACTICE, allWords, connectStep, encodeUsed, shuffle, type Color, type ConnectFeedback, type Group } from "@/lib/connect";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";

/** Nomor soal bank server yang sudah dimainkan (dikirim sebagai ?o= supaya server memilih soal baru). */
const USED_KEY = "connect-seen";
const WINS_KEY = "connect-wins";
/** Ronde berjalan (lanjut setelah muat ulang): token tersegel/seed lokal, view, riwayat langkah. */
const RUN_KEY = "connect-run";

const BAR: Record<Color, string> = {
  kuning: "bg-amber-300 text-[#11161c]",
  hijau: "bg-emerald-400 text-[#11161c]",
  biru: "bg-sky-400 text-[#11161c]",
  ungu: "bg-violet-400 text-[#11161c]",
};

// Ubin & tombol berbentuk pil, semua warna dari variabel tema.
const TILE_IDLE = "bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] text-[var(--fg)] hover:bg-[color-mix(in_oklab,var(--fg)_14%,var(--card))]";
const TILE_ON = "bg-[var(--fg)] text-[var(--bg)]";
const PILL =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:px-5";
const PILL_OUTLINE = PILL + " border border-[var(--fg)] text-[var(--fg)] hover:bg-[color-mix(in_oklab,var(--fg)_8%,transparent)] disabled:border-[var(--line)] disabled:text-[var(--dim)] disabled:hover:bg-transparent";

type Move = string[] | typeof HINT;
type View = { no: number; total: number; words: string[] };
type Hist = { m: Move; fb: ConnectFeedback }[];
/** token null = offline: soal latihan dari seed lokal, dinilai di klien, tidak masuk papan. */
type Saved = { token: string | null; seed: number; view: View; hist: Hist; at?: number };
/** at = saat soal tampil (jam klien); papan peringkat memakai jam server sejak tiket dibuat. */
type Run = { t: RunTicket; view: View; hist: Hist; at: number };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function readUsed(): number[] {
  try {
    const v = JSON.parse(store.get(USED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n >= 0 && n < 4 * MAX_USED_CHARS) : [];
  } catch {
    return [];
  }
}

const isView = (v: unknown): v is View => {
  const x = v as View;
  return typeof v === "object" && v !== null && Number.isInteger(x.no) && Number.isInteger(x.total) && Array.isArray(x.words) && x.words.length === 16 && x.words.every((w) => typeof w === "string");
};

const isDone = (h: Hist) => h.some((x) => x.fb.k !== "hint" && x.fb.done);

// Soal latihan offline dari seed lokal (bank publik, terpisah dari bank server).
const practiceOf = (seed: number) => PRACTICE[Math.floor(rng(seed)() * PRACTICE.length)]!;
const practiceView = (seed: number): View => {
  const r = rng(seed);
  const i = Math.floor(r() * PRACTICE.length);
  return { no: i + 1, total: PRACTICE.length, words: shuffle(allWords(PRACTICE[i]!), r) };
};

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
  const s: Saved = { token: r.t.token, seed: r.t.seed, view: r.view, hist: r.hist, at: r.at };
  store.set(RUN_KEY, isDone(r.hist) ? "" : JSON.stringify(s));
}

export default function Connect() {
  const [view, setView] = useState<View | null>(null);
  const [local, setLocal] = useState(false);
  const [hist, setHist] = useState<Hist>([]);
  const [tiles, setTiles] = useState<string[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [wins, setWins] = useState(0);
  /** Soal tampil pada `from`; `now` berdetak sampai ronde selesai. */
  const [clock, setClock] = useState({ from: 0, now: 0 });
  const [panel, setPanel] = useState<"help" | "stats" | null>(null);
  // Ronde online TERSEGEL: soal dipilih & dinilai server (lib/runs/games/connect.ts). Klien hanya
  // punya 16 kata; grup baru terlihat dari umpan balik (benar / kalah).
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
    setClock({ from: r.at, now: Date.now() });
    setTiles(r.view.words);
    setSel([]);
    setMsg("");
  }, []);

  // Ronde baru (atau lanjutkan ronde tersimpan).
  const start = useCallback(
    async (resume: boolean) => {
      const my = ++gen.current;
      setWins(Number(store.get(WINS_KEY)) || 0);
      const s = resume ? loadRun() : null;
      if (s) {
        const t: RunTicket = { game: "connect", token: s.token, seed: s.seed, ...(s.token ? { sealed: true, view: s.view } : {}) };
        return begin({ t, view: s.view, hist: s.hist, at: s.at ?? Date.now() });
      }
      run.current = null;
      setView(null);
      const used = readUsed();
      const t = await getTicket("connect", 4000, encodeUsed(used));
      if (my !== gen.current) return;
      let r: Run;
      if (t.sealed && t.token && isView(t.view)) {
        r = { t, view: t.view, hist: [], at: Date.now() };
        // Semua soal sudah keluar -> server memulai putaran baru; catat ulang dari soal ini.
        const i = t.view.no - 1;
        store.set(USED_KEY, JSON.stringify(used.length >= t.view.total ? [i] : [...new Set([...used, i])]));
      } else {
        // Offline / server menolak: soal latihan, tidak dikirim ke papan.
        t.token = null;
        r = { t, view: practiceView(t.seed), hist: [], at: Date.now() };
      }
      saveRun(r);
      begin(r);
    },
    [begin],
  );

  useEffect(() => {
    // Baca localStorage & ambil soal setelah mount agar tidak beda dengan render server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start(true);
  }, [start]);

  // Keadaan ronde dari riwayat umpan balik (tanpa pernah tahu grup yang belum terpecahkan).
  const st = useMemo(() => {
    const solved: Group[] = [];
    const hints: { color: Color; title: string }[] = [];
    const tried: string[] = [];
    let mistakes = 0;
    let answer: Group[] | null = null;
    for (const { m, fb } of hist) {
      if (fb.k === "hint") hints.push({ color: fb.color, title: fb.title });
      else {
        if (Array.isArray(m)) tried.push([...m].sort().join(" "));
        if (fb.k === "correct") solved.push({ color: fb.color, title: fb.title, words: fb.words });
        else {
          mistakes++;
          if (fb.answer) answer = fb.answer;
        }
      }
    }
    return { solved, hints, tried, mistakes, answer };
  }, [hist]);
  const solvedColors = st.solved.map((g) => g.color);
  const mistakes = st.mistakes;

  const won = st.solved.length === 4;
  const lost = !won && mistakes >= MAX_MISTAKES;
  const done = won || lost;
  const secs = Math.max(0, Math.floor((clock.now - clock.from) / 1000)) + st.hints.length * HINT_PENALTY;

  useEffect(() => {
    if (!view || done) return;
    const id = setInterval(() => setClock((c) => ({ ...c, now: Date.now() })), 500);
    return () => clearInterval(id);
  }, [view, done]);

  /** Kirim satu langkah: online ke server (/api/run/step), offline dinilai lokal. null = gagal/ditolak. */
  const play = async (move: Move): Promise<ConnectFeedback | null> => {
    const r = run.current;
    if (!r || busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    let fb: ConnectFeedback | null;
    if (r.t.token) {
      const res = await stepRun(r.t, move);
      if (run.current !== r) return null; // ronde sudah diganti
      if (!res.ok) {
        busyRef.current = false;
        setBusy(false);
        setMsg(stepError(res.reason));
        return null;
      }
      fb = res.feedback as ConnectFeedback;
    } else fb = connectStep(practiceOf(r.t.seed), r.hist.map((h) => h.m), move);
    busyRef.current = false;
    setBusy(false);
    if (!fb) {
      setMsg("Langkah tidak sah");
      return null;
    }
    r.hist = [...r.hist, { m: move, fb }];
    setHist(r.hist);
    saveRun(r);
    if (fb.k !== "hint" && fb.done) {
      // Ronde selesai (menang/kalah): server menilai dari langkah di token. Kalah tetap dikirim:
      // soal ini sudah "terpakai" untuk pemain ini di papan peringkat.
      if (r.t.token) void submitRun(r.t, {});
      if (fb.k === "correct") {
        const n = (Number(store.get(WINS_KEY)) || 0) + 1;
        setWins(n);
        store.set(WINS_KEY, String(n));
        void fire(false, () => {});
      }
    }
    return fb;
  };

  const toggle = (w: string) => {
    if (done || busy) return;
    setMsg("");
    setSel((s) => (s.includes(w) ? s.filter((x) => x !== w) : s.length < 4 ? [...s, w] : s));
  };

  const submit = async () => {
    if (!view || done || busy || sel.length !== 4) return;
    if (st.tried.includes([...sel].sort().join(" "))) return setMsg("Sudah dicoba");
    setMsg("");
    const fb = await play([...sel]);
    if (!fb) return;
    if (fb.k === "correct") setSel([]);
    else if (fb.k !== "hint") {
      setMsg(fb.done ? "" : fb.k === "oneaway" ? "Tinggal satu lagi!" : "Belum tepat");
      if (fb.done) setSel([]);
    }
  };

  if (!view) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Memuat…</div>;

  const no = view.no;
  const solvedWords = st.solved.flatMap((g) => g.words);
  const board = tiles.filter((w) => !solvedWords.includes(w));
  // Petunjuk: buka nama kategori termudah yang belum terpecahkan & belum dibuka (dinilai server).
  const nextHint = COLORS.find((c) => !solvedColors.includes(c) && !st.hints.some((h) => h.color === c));
  const hint = async () => {
    if (done || busy || !nextHint) return;
    setMsg("");
    await play(HINT);
  };
  const openHints = st.hints.filter((h) => !solvedColors.includes(h.color));

  // Saat kalah, semua grup ditampilkan (dari umpan balik terakhir); yang belum terpecahkan diberi tanda.
  const shown: Group[] = lost && st.answer ? [...st.solved, ...st.answer.filter((g) => !solvedColors.includes(g.color))] : st.solved;
  const failed = (c: Color) => lost && !solvedColors.includes(c);
  const left = MAX_MISTAKES - mistakes;

  return (
    <div className="flex w-[min(94vw,480px)] flex-col gap-3 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
        <div className="flex items-center gap-2.5">
          <span className="grid grid-cols-2 gap-0.5" aria-hidden>
            {COLORS.map((c) => (
              <span key={c} className={"size-2.5 rounded-[3px] " + BAR[c]} />
            ))}
          </span>
          <span className="font-display text-lg uppercase tracking-[0.14em] text-[var(--fg)]">Connect</span>
        </div>
        <div className="flex items-center rounded-full bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] p-1 text-[11px] font-bold uppercase tracking-wider">
          <span className="rounded-full bg-[var(--fg)] px-3 py-1 text-[var(--bg)]">{local ? "Latihan" : "Soal"} #{no}</span>
          <button type="button" onClick={() => void start(false)} className="rounded-full px-3 py-1 text-[var(--dim)] hover:text-[var(--fg)]">
            Soal baru
          </button>
        </div>
        <div className="flex gap-1">
          <IconBtn label="Cara main" pressed={panel === "help"} onClick={() => setPanel((p) => (p === "help" ? null : "help"))}>
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01" />
          </IconBtn>
          <IconBtn label="Statistik" pressed={panel === "stats"} onClick={() => setPanel((p) => (p === "stats" ? null : "stats"))}>
            <path d="M6 20V12M12 20V5M18 20v-6" />
          </IconBtn>
        </div>
      </div>

      <div className="flex justify-between gap-2 text-sm text-[var(--dim)]">
        <span>
        {local ? (
          <>Latihan offline #{no} dari {view.total} · tidak masuk papan peringkat</>
        ) : (
          <>
            Teka-teki #{no} dari {view.total} · Menang <span className="tabular-nums text-[var(--fg)]">{wins}</span>
          </>
        )}
        </span>
        <span className="font-display tabular-nums text-[var(--fg)]" aria-label="Waktu">{fmt(secs)}</span>
      </div>

      {panel === "help" && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-xs leading-relaxed text-[var(--dim)]">
          <div className="mb-1 font-display text-sm uppercase tracking-wider text-[var(--fg)]">Cara main</div>
          Pilih 4 kata yang punya kesamaan lalu tekan <b className="text-[var(--fg)]">Kirim</b>. Ada 4 kategori, dari{" "}
          <b className="text-amber-500">kuning</b> (termudah) sampai <b className="text-violet-500">ungu</b> (tersulit). Salah{" "}
          {MAX_MISTAKES} kali dan permainan berakhir. <b className="text-[var(--fg)]">Petunjuk</b> membuka nama satu kategori (+{HINT_PENALTY} detik).
          Papan peringkat diurutkan dari waktu tercepat.
        </div>
      )}
      {panel === "stats" && (
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          <Stat label="Menang" value={wins} />
          <Stat label="Salah" value={mistakes} />
          <Stat label="Petunjuk" value={st.hints.length} />
        </div>
      )}

      <div className="flex flex-col gap-1.5 sm:gap-2.5">
        {shown.map((g) => {
          const c = g.color;
          return (
            <div
              key={c}
              className={
                "flex min-h-16 flex-col items-center justify-center rounded-xl px-3 py-2 text-center sm:min-h-24 " +
                BAR[c] +
                (failed(c) ? " opacity-60" : "")
              }
            >
              <div className="text-sm font-extrabold uppercase tracking-wider">{g.title}</div>
              <div className="text-xs font-medium uppercase sm:text-sm">{g.words.join(", ")}</div>
            </div>
          );
        })}
        {!lost && (
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
            {board.map((w) => {
              const on = sel.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => toggle(w)}
                  aria-pressed={on}
                  disabled={done || busy}
                  className={
                    "flex min-h-16 items-center justify-center rounded-xl px-1 text-center text-[10px] font-extrabold uppercase leading-tight tracking-wide transition-[background-color,transform] [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:scale-95 min-[380px]:text-[11px] sm:min-h-24 sm:text-sm " +
                    (on ? TILE_ON : TILE_IDLE)
                  }
                >
                  {w}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex min-h-5 flex-col items-center gap-1 text-sm">
        {!done && (
          <span className="flex items-center gap-2 text-[var(--fg)]" aria-label={`Sisa kesempatan ${left}`}>
            Sisa kesalahan:
            <span className="flex gap-1.5" aria-hidden>
              {Array.from({ length: MAX_MISTAKES }, (_, i) => (
                <span
                  key={i}
                  className={"size-4 rounded-full transition-colors " + (i < left ? "bg-[color-mix(in_oklab,var(--fg)_70%,var(--card))]" : "bg-[var(--line)]")}
                />
              ))}
            </span>
          </span>
        )}
        {openHints.length > 0 && !done && (
          <span className="text-xs text-[var(--dim)]">
            Petunjuk:{" "}
            {openHints.map((h, i) => (
              <span key={h.color}>
                {i > 0 && ", "}
                <b className="text-[var(--fg)]">{h.title}</b>
              </span>
            ))}
          </span>
        )}
        <span className="text-xs font-semibold text-[var(--accent)]" aria-live="polite">
          {busy ? "Menilai…" : msg}
          {won && `Hebat, semua grup ketemu dalam ${fmt(secs)}!`}
          {lost && "Kesempatan habis. Ini jawabannya."}
        </span>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {done ? (
          <button type="button" onClick={() => void start(false)} className={PILL + " bg-[var(--fg)] px-8 text-[var(--bg)] hover:opacity-90"}>
            Main lagi
          </button>
        ) : (
          <>
            <button type="button" onClick={() => void hint()} disabled={!nextHint || busy} className={PILL_OUTLINE}>
              <svg viewBox="0 0 24 24" className="size-4 fill-amber-300 stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />
              </svg>
              Petunjuk
            </button>
            <button type="button" onClick={() => setTiles((t) => shuffle(t))} className={PILL_OUTLINE}>
              Acak
            </button>
            <button type="button" onClick={() => setSel([])} disabled={sel.length === 0} className={PILL_OUTLINE}>
              Batal pilih
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={sel.length !== 4 || busy}
              className={
                PILL +
                " bg-[var(--fg)] text-[var(--bg)] hover:opacity-90 disabled:bg-[color-mix(in_oklab,var(--fg)_8%,var(--card))] disabled:text-[var(--dim)] disabled:hover:opacity-100"
              }
            >
              Kirim
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="font-display text-xl tabular-nums text-[var(--fg)]">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-[var(--dim)]">{label}</div>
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
        "grid size-9 place-content-center rounded-full text-[var(--fg)] transition-colors hover:bg-[color-mix(in_oklab,var(--fg)_8%,transparent)] " +
        (pressed ? "bg-[color-mix(in_oklab,var(--fg)_10%,transparent)]" : "")
      }
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

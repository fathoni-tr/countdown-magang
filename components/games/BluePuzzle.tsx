"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  bitsHex,
  clampLevel,
  flip,
  gridSize,
  hexBoard,
  levelBoard,
  MAX_LEVEL,
  solved,
  type SealedFeedback,
} from "@/lib/bluepuzzle";
import { fire } from "@/lib/confetti";
import { getTicket, localTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";

const LEVEL_KEY = "bluepuzzle-level";
const BEST_KEY = "bluepuzzle-best";
/** Sesi papan peringkat yang sedang berjalan (token + level berikutnya + papannya), untuk lanjut setelah muat ulang. */
const SESSION_KEY = "bluepuzzle-session";
/** Sesi lama dibuang sebelum tiketnya kedaluwarsa di server (12 jam). */
const SESSION_MAX_AGE = 11.5 * 60 * 60 * 1000;

/** Papan oranye polos: tampil sebentar selagi tiket (papan level 1) diambil. */
const blank = (n: number) => Array.from({ length: n }, () => Array<boolean>(n).fill(false));
const randomSeed = () => Math.floor(Math.random() * 2 ** 32) >>> 0;

/**
 * Sesi tersegel: papan datang dari server, level harus urut mulai 1 dalam satu sesi. `level` = level
 * berikutnya yang dihitung papan peringkat, `board` = papannya (hex).
 */
type Session = { ticket: RunTicket; level: number; board: string; at: number };

const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;
const retryable = (reason: string) =>
  reason === "network" || reason === "unavailable" || reason === "slow-down" || reason === "too-fast" || reason === "503";

function loadSession(): Session | null {
  try {
    const v = JSON.parse(store.get(SESSION_KEY) || "null") as { token?: unknown; level?: unknown; board?: unknown; at?: unknown } | null;
    if (!v || typeof v.token !== "string" || typeof v.board !== "string" || typeof v.at !== "number") return null;
    if (typeof v.level !== "number" || !Number.isInteger(v.level) || v.level < 1 || v.level > MAX_LEVEL) return null;
    if (Date.now() - v.at > SESSION_MAX_AGE || !hexBoard(v.board, gridSize(v.level))) return null;
    return { ticket: { ...localTicket("bluepuzzle"), token: v.token, sealed: true }, level: v.level, board: v.board, at: v.at };
  } catch {
    return null;
  }
}

function saveSession(s: Session | null): void {
  store.set(SESSION_KEY, s ? JSON.stringify({ token: s.ticket.token, level: s.level, board: s.board, at: s.at }) : "");
}

export default function BluePuzzle() {
  const [level, setLevel] = useState(1);
  // Papan awal = kotak kosong yang pasti (tanpa acak), supaya HTML server sama
  // dengan klien; papan sebenarnya baru dipasang setelah mount di efek bawah.
  const [grid, setGrid] = useState<boolean[][]>(() => blank(gridSize(1)));
  const [ready, setReady] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [best, setBest] = useState(0);
  // Papan yang sedang dimainkan = papan sesi peringkat (bukan latihan).
  const [ranked, setRanked] = useState(false);
  // Level berikutnya di sesi peringkat (null = tidak ada sesi: offline / sesi sudah tamat).
  const [sessionLevel, setSessionLevel] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; retry?: boolean } | null>(null);
  const session = useRef<Session | null>(null);
  // Nomor permintaan sesi: balasan yang bukan dari permintaan terakhir dibuang. Tanpa ini sesi yang
  // tersimpan bisa berbeda dari papan yang tampil, dan server menolak jawaban yang sebenarnya benar.
  const req = useRef(0);
  // Klik bersih papan ini (sel yang diklik ganjil kali), dikirim ke server saat level selesai.
  const mask = useRef<boolean[]>([]);

  /** Papan untuk level lv: papan sesi kalau lv = level sesi berikutnya, selain itu latihan (acak lokal). */
  const newBoard = useCallback((lv: number) => {
    const n = gridSize(lv);
    setClicks(0);
    setMsg(null);
    mask.current = Array<boolean>(n * n).fill(false);
    const ss = session.current;
    const b = ss && ss.level === lv ? hexBoard(ss.board, n) : null;
    setRanked(!!b);
    setGrid(b ?? levelBoard(randomSeed(), lv));
    setReady(true);
  }, []);

  const adopt = useCallback((ss: Session | null) => {
    session.current = ss;
    saveSession(ss);
    setSessionLevel(ss?.level ?? null);
  }, []);

  /** Sesi baru dari level 1. null = offline / gagal (semua papan latihan); undefined = sudah digantikan permintaan lain. */
  const startSession = useCallback(async (): Promise<Session | null | undefined> => {
    const id = ++req.current;
    const t = await getTicket("bluepuzzle");
    if (id !== req.current) return undefined;
    const v = t.view as { lv?: unknown; b?: unknown } | undefined;
    if (!isSealed(t) || v?.lv !== 1 || !hexBoard(v.b, gridSize(1))) {
      adopt(null);
      return null;
    }
    const ss: Session = { ticket: t, level: 1, board: v.b as string, at: Date.now() };
    adopt(ss);
    return ss;
  }, [adopt]);

  useEffect(() => {
    const bst = Math.min(MAX_LEVEL, Math.max(0, Math.floor(Number(store.get(BEST_KEY))) || 0));
    setBest(bst); // eslint-disable-line react-hooks/set-state-in-effect
    const saved = loadSession();
    const enter = (ss: Session | null) => {
      // Dengan sesi: lanjut di level sesi. Tanpa sesi: level tersimpan, tidak melompati yang belum dibuka.
      const lv = ss ? ss.level : Math.min(clampLevel(store.get(LEVEL_KEY)), bst + 1);
      setLevel(lv);
      newBoard(lv);
    };
    if (saved) {
      adopt(saved);
      enter(saved);
      return;
    }
    const seq = req;
    void startSession().then((ss) => ss !== undefined && enter(ss));
    return () => {
      seq.current++;
    };
  }, [newBoard, startSession, adopt]);

  const won = useMemo(() => ready && solved(grid), [ready, grid]);

  /** Level sesi selesai: kirim klik bersihnya ke server; balasan = papan level berikutnya. */
  const sendLevel = useCallback(async () => {
    const ss = session.current;
    if (!ss) return;
    setSaving(true);
    setMsg(null);
    const res = await stepRun(ss.ticket, bitsHex(mask.current));
    setSaving(false);
    if (session.current !== ss) return;
    const fb = res.ok ? (res.feedback as SealedFeedback | null) : null;
    if (!res.ok || typeof fb?.lv !== "number") {
      if (res.ok || retryable(res.reason)) return setMsg({ text: "Level belum tersimpan di server (koneksi).", retry: true });
      setMsg({ text: "Sesi papan peringkat berakhir. Sesi baru dimulai: papan peringkat lanjut dari level 1." });
      setRanked(false);
      void startSession();
      return;
    }
    // Skor = jumlah level yang selesai di sesi ini, dihitung server dari token.
    void submitRun(ss.ticket, {});
    if (res.done || fb.end || typeof fb.b !== "string") {
      adopt(null);
      return;
    }
    adopt({ ...ss, level: fb.lv, board: fb.b });
  }, [startSession, adopt]);

  /** Papan baru saja selesai (dipanggil dari klik terakhir). */
  const onWin = () => {
    void fire(false, () => {});
    if (level > best) {
      setBest(level);
      store.set(BEST_KEY, String(level));
    }
    if (ranked) void sendLevel();
  };

  const handleClick = (r: number, c: number) => {
    if (won || !ready || saving) return;
    const i = r * grid.length + c;
    mask.current[i] = !mask.current[i];
    const g = flip(grid, r, c);
    setGrid(g);
    setClicks((k) => k + 1);
    if (solved(g)) onWin();
  };

  const restart = () => newBoard(level);

  // Level yang boleh dimainkan: semua yang sudah selesai + satu level berikutnya (+ level sesi).
  const maxLevel = Math.min(MAX_LEVEL, Math.max(best + 1, level, sessionLevel ?? 0));

  const goTo = (lv: number) => {
    if (lv < 1 || lv > maxLevel || saving) return;
    setLevel(lv);
    newBoard(lv);
    store.set(LEVEL_KEY, String(lv));
  };

  const note = !ready
    ? "Menyiapkan papan…"
    : ranked
      ? saving
        ? "Menyimpan level ke server…"
        : "Sesi peringkat: selesaikan level berurutan"
      : sessionLevel
        ? `Latihan · papan peringkat lanjut di level ${sessionLevel}`
        : "Latihan (tidak masuk papan peringkat)";

  const n = gridSize(level);

  return (
    <div className="bluepuzzle flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Blue Puzzle</div>
          <div className="text-xs text-[var(--dim)]">Jadikan semua kotak biru</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(level - 1)}
            disabled={level <= 1}
            aria-label="Level sebelumnya"
            className="px-1 text-[var(--dim)] hover:text-[var(--fg)] disabled:opacity-30"
          >
            ‹
          </button>
          <Stat label="Level" value={level} />
          <button
            type="button"
            onClick={() => goTo(level + 1)}
            disabled={level >= maxLevel || saving}
            aria-label="Level berikutnya"
            className="px-1 text-[var(--dim)] hover:text-[var(--fg)] disabled:opacity-30"
          >
            ›
          </button>
          <Stat label="Langkah" value={clicks} />
          <Stat label="Terbaik" value={best} />
        </div>
      </div>

      <div
        className="bluepuzzle-board"
        style={{ "--bp-n": n } as React.CSSProperties}
      >
        {grid.map((row, r) =>
          row.map((blue, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              onClick={() => handleClick(r, c)}
              aria-label={`Baris ${r + 1} kolom ${c + 1}`}
              className={"bluepuzzle-cell " + (blue ? "bluepuzzle-cell-blue" : "bluepuzzle-cell-orange")}
            />
          ))
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--dim)]">
        <span>{won ? "Level selesai!" : "Klik kotak untuk membalik warnanya"}</span>
        <div className="flex gap-3">
          {msg?.retry && (
            <button onClick={() => void sendLevel()} className="underline underline-offset-4 text-[var(--accent)] hover:text-[var(--fg)]">
              Kirim ulang
            </button>
          )}
          {!ranked && sessionLevel !== null && ready && !saving && (
            <button onClick={() => goTo(sessionLevel)} className="underline underline-offset-4 text-[var(--accent)] hover:text-[var(--fg)]">
              Lanjut peringkat (level {sessionLevel})
            </button>
          )}
          <button onClick={restart} disabled={saving} className="underline underline-offset-4 hover:text-[var(--fg)] disabled:opacity-40">
            Ulang
          </button>
          {won && !saving && !msg?.retry && (
            <button onClick={() => goTo(level + 1)} className="underline underline-offset-4 text-[var(--accent)] hover:text-[var(--fg)]">
              Level berikutnya
            </button>
          )}
        </div>
      </div>
      <div className="text-left text-[11px] text-[var(--dim)]" role="status" aria-live="polite">
        {msg ? msg.text : note}
      </div>
    </div>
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

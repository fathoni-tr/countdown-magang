// Hook bersama Worldle, Globle, Flagle, Townle: tiket, langkah (server atau lokal), simpan/pulihkan, dan
// statistik menang. Selama tiket tersegel, jawaban TIDAK pernah diturunkan di klien: hanya dari umpan balik
// terakhir (`answer` saat ronde selesai). Tiket lokal (offline) dinilai dengan verifier yang sama di klien.
import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "../confetti";
import { getTicket, submitRun, type RunTicket } from "../player";
import type { GuessFeedback } from "../runs/guess";
import type { Verifier } from "../runs/types";
import { store } from "../storage";
import { isFeedback, playStep, readTurns, savedTicket, stepError, ticketView, type Turn } from "./run";

const anyView = () => true;

/**
 * `isF`/`isView` harus fungsi tingkat modul (identitas tetap), dipakai memvalidasi balasan server dan
 * state tersimpan. Permainan yang sudah selesai tidak dipulihkan. `opt` = pilihan ronde (mis. kode provinsi);
 * ronde tersimpan dengan pilihan lain dibuang.
 */
export function useGuessRun<F>(game: string, verifier: Verifier, isF: (f: unknown) => f is F, isView: (v: unknown) => boolean = anyView, opt = "") {
  const key = `${game}-game`;
  const winsKey = `${game}-wins`;
  const bestKey = `${game}-best`;
  const ticket = useRef<RunTicket | null>(null);
  const busyRef = useRef(false);
  const req = useRef(0);
  // Seed hanya untuk tiket lokal (null selama tersegel): dipakai game yang menggambar soal sendiri offline.
  const [local, setLocal] = useState<number | null>(null);
  const [view, setView] = useState<unknown>(undefined);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [turns, setTurns] = useState<Turn<F>[]>([]);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [msg, setMsg] = useState("");
  // Kapan tebakan yang sekarang mulai ditunggu (ms epoch); ikut disimpan supaya refresh tidak mengulang timer.
  const [askedAt, setAskedAt] = useState(0);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);

  const last = turns.length ? turns[turns.length - 1].fb : null;
  const over = !!last?.done;
  const won = !!last?.won;
  const answer = over && typeof last?.answer === "string" ? last.answer : null;

  const use = useCallback((t: RunTicket, v: unknown, list: Turn<F>[], at: number) => {
    ticket.current = t;
    setLocal(t.sealed ? null : t.seed);
    setView(v);
    setTurns(list);
    setAskedAt(at);
    setReady(true);
  }, []);

  // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
  const newGame = useCallback(async () => {
    const id = ++req.current;
    ticket.current = null;
    busyRef.current = false;
    setReady(false);
    setFailed(false);
    setTurns([]);
    setMsg("");
    setDead(false);
    setBusy(false);
    const t = await getTicket(game, undefined, opt);
    let v: unknown;
    try {
      v = await ticketView(t, verifier.sealed!, opt);
    } catch {
      v = undefined;
    }
    if (id !== req.current) return;
    if (!isView(v)) return setFailed(true);
    const tk: RunTicket = { ...t, ...(v !== undefined ? { view: v } : {}) };
    const at = Date.now();
    use(tk, v, [], at);
    store.set(key, JSON.stringify({ ticket: tk, opt, moves: [], fbs: [], at }));
  }, [game, verifier, isView, key, use, opt]);

  // Pulihkan ronde yang belum selesai (tiket + riwayat umpan balik); tidak konsisten -> ronde baru.
  const start = useCallback(() => {
    setWins(Number(store.get(winsKey)) || 0);
    setBest(Number(store.get(bestKey)) || 0);
    const raw = store.get(key);
    const t = savedTicket(raw, game);
    let list: Turn<F>[] | null = null;
    let at = Date.now();
    try {
      const saved = JSON.parse(raw ?? "") as { opt?: unknown; at?: unknown } | null;
      list = t && (saved?.opt ?? "") === opt ? readTurns(saved, isF) : null;
      if (typeof saved?.at === "number") at = Math.min(at, saved.at);
    } catch {
      list = null;
    }
    if (t && list && isView(t.view)) use(t, t.view, list, at);
    else void newGame();
  }, [game, key, winsKey, bestKey, isF, isView, newGame, use, opt]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start();
  }, [start]);

  /** Kirim satu tebakan. Gagal -> pesan galat, state tidak maju. Hasil = umpan balik atau null. */
  const guess = useCallback(
    async (g: string): Promise<GuessFeedback<F> | null> => {
      const t = ticket.current;
      if (!t || busyRef.current || over || dead) return null;
      busyRef.current = true;
      setBusy(true);
      setMsg("");
      const r = await playStep(t, verifier.sealed!, turns.map((x) => x.g), g, opt);
      if (t !== ticket.current) return null;
      busyRef.current = false;
      setBusy(false);
      if (!r.ok || !isFeedback(r.feedback, isF)) {
        const e = stepError(r.ok ? "bad-reply" : r.reason);
        setMsg(e.msg);
        setDead(e.dead);
        return null;
      }
      const fb = r.feedback;
      const next = [...turns, { g, fb }];
      const at = Date.now();
      setTurns(next);
      setAskedAt(at);
      store.set(key, fb.done ? "" : JSON.stringify({ ticket: t, opt, moves: next.map((x) => x.g), fbs: next.map((x) => x.fb), at }));
      if (fb.won) {
        const w = wins + 1;
        const b = best ? Math.min(best, next.length) : next.length;
        setWins(w);
        setBest(b);
        store.set(winsKey, String(w));
        store.set(bestKey, String(b));
        // Ronde tersegel: server menilai dari langkah di token, data klien diabaikan.
        void submitRun(t, {});
        void fire(false, () => {});
      }
      return fb;
    },
    [over, dead, verifier, turns, isF, key, wins, best, winsKey, bestKey, opt],
  );

  return { ready, failed, view, local, turns, over, won, answer, busy, dead, msg, setMsg, askedAt, wins, best, guess, newGame };
}

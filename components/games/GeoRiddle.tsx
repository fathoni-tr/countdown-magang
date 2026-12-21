"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import CountryInput from "./CountryInput";
import { fire } from "@/lib/confetti";
import { byCode, type Country } from "@/lib/geo/countries";
import { playStep, savedTicket, stepError, ticketView } from "@/lib/geo/run";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { CELLS, GEORIDDLE, SPARE, isMove, isRiddle, isRiddleF, labelOf, type Move, type Riddle, type RiddleF } from "@/lib/georiddle";

const WINS_KEY = "georiddle-wins";
const BEST_KEY = "georiddle-best";
const GAME_KEY = "georiddle-game";
const GREEN = "#22a55a";
const GAME = "georiddle";

/** Baris 0..2 / kolom 0..2, indeks sel = baris * 3 + kolom. */
const rowOf = (cell: number) => Math.floor(cell / 3);
const colOf = (cell: number) => cell % 3;

type Turn = { m: Move; f: RiddleF };

/** Grid dari riwayat langkah + umpan balik server. null = riwayat tidak konsisten. */
function gridOf(turns: readonly Turn[]): { filled: (string | null)[]; wrongs: number } | null {
  const filled = Array<string | null>(CELLS).fill(null);
  let wrongs = 0;
  for (const { m, f } of turns) {
    if (filled[m[0]] !== null || filled.includes(m[1])) return null;
    if (f.ok) filled[m[0]] = m[1];
    else wrongs++;
  }
  return { filled, wrongs };
}

/** Ronde belum selesai dari localStorage ({ ticket, moves, fbs }); null bila rusak / tidak konsisten. */
function restore(raw: string | null): { ticket: RunTicket; turns: Turn[] } | null {
  const ticket = savedTicket(raw, GAME);
  if (!ticket || !isRiddle(ticket.view)) return null;
  try {
    const s = JSON.parse(raw ?? "") as { moves?: unknown; fbs?: unknown };
    if (!Array.isArray(s.moves) || !Array.isArray(s.fbs) || s.moves.length !== s.fbs.length) return null;
    const turns: Turn[] = [];
    for (let i = 0; i < s.moves.length; i++) {
      const m: unknown = s.moves[i];
      const f: unknown = s.fbs[i];
      if (!isMove(m) || !isRiddleF(f) || f.done) return null;
      turns.push({ m, f });
    }
    return gridOf(turns) ? { ticket, turns } : null;
  } catch {
    return null;
  }
}

export default function GeoRiddle() {
  const [riddle, setRiddle] = useState<Riddle | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sel, setSel] = useState(0);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [failed, setFailed] = useState(false);
  // Ronde tersegel: soal (view) & penilaian tiap isian dari server; tiket lokal dinilai GEORIDDLE di klien.
  const ticket = useRef<RunTicket | null>(null);
  const busyRef = useRef(false);
  const req = useRef(0);

  const grid = useMemo(() => gridOf(turns) ?? { filled: Array<string | null>(CELLS).fill(null), wrongs: 0 }, [turns]);
  const { filled, wrongs } = grid;
  const last = turns.length ? turns[turns.length - 1].f : null;
  const won = !!riddle && !!last?.won;
  const lost = !!riddle && !!last?.done && !last.won;
  const over = won || lost;
  const used = useMemo(() => new Set(filled.filter((c): c is string => c !== null)), [filled]);
  const solution = lost ? last?.solution ?? null : null;

  const save = (t: RunTicket, list: Turn[]) =>
    store.set(GAME_KEY, JSON.stringify({ ticket: t, moves: list.map((x) => x.m), fbs: list.map((x) => x.f) }));

  const start = useCallback(async (fresh = false) => {
    const id = ++req.current;
    busyRef.current = false;
    setBusy(false);
    setDead(false);
    setFailed(false);
    setMsg("");
    setWins(Number(store.get(WINS_KEY)) || 0);
    const rawBest = store.get(BEST_KEY);
    const parsedBest = rawBest === null ? NaN : Number(rawBest);
    setBest(Number.isFinite(parsedBest) && parsedBest >= 0 ? parsedBest : null);
    const saved = fresh ? null : restore(store.get(GAME_KEY));
    if (saved) {
      ticket.current = saved.ticket;
      setRiddle(saved.ticket.view as Riddle);
      setTurns(saved.turns);
      setSel(Math.max(0, gridOf(saved.turns)!.filled.findIndex((c) => c === null)));
      return;
    }
    // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
    ticket.current = null;
    setRiddle(null);
    setTurns([]);
    setSel(0);
    const t = await getTicket(GAME);
    let v: unknown;
    try {
      v = await ticketView(t, GEORIDDLE.sealed!);
    } catch {
      v = undefined;
    }
    if (id !== req.current) return;
    if (!isRiddle(v)) return setFailed(true);
    ticket.current = { ...t, view: v };
    setRiddle(v);
    save(ticket.current, []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start();
  }, [start]);

  const guess = async (c: Country) => {
    const t = ticket.current;
    if (!riddle || !t || over || dead || busyRef.current) return;
    const cell = filled[sel] === null ? sel : filled.findIndex((x) => x === null);
    if (cell < 0) return;
    if (used.has(c.code)) return setMsg(`${c.name} sudah dipakai di grid ini`);

    const move: Move = [cell, c.code];
    busyRef.current = true;
    setBusy(true);
    setMsg("");
    const r = await playStep(t, GEORIDDLE.sealed!, turns.map((x) => x.m), move);
    if (t !== ticket.current) return;
    busyRef.current = false;
    setBusy(false);
    if (!r.ok || !isRiddleF(r.feedback)) {
      const e = stepError(r.ok ? "bad-reply" : r.reason);
      setDead(e.dead);
      return setMsg(e.msg);
    }
    const f = r.feedback;
    const next = [...turns, { m: move, f }];
    setTurns(next);
    if (f.done) store.set(GAME_KEY, "");
    else save(t, next);

    if (!f.ok) {
      const nextWrongs = wrongs + 1;
      if (f.done) return setMsg(`Kesempatan habis. ${c.name} tidak memenuhi kriteria sel ini.`);
      const why = !f.rowOk && !f.colOk ? "kedua kriteria sel" : !f.rowOk ? "kriteria barisnya" : "kriteria kolomnya";
      const sisa = SPARE - nextWrongs;
      return setMsg(
        sisa > 0
          ? `Salah: ${c.name} tidak memenuhi ${why}. Sisa ${sisa} kesempatan.`
          : `Salah: ${c.name} tidak memenuhi ${why}. Cadangan habis, sisa sel harus benar semua.`,
      );
    }

    const grid2 = gridOf(next)!.filled;
    const nextSel = grid2.findIndex((x) => x === null);
    if (f.won) {
      const w = wins + 1;
      const b = best === null ? wrongs : Math.min(best, wrongs);
      setWins(w);
      setBest(b);
      setSel(0);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      // Ronde tersegel: server menilai dari langkah di token, data klien diabaikan.
      void submitRun(t, {});
      setMsg(wrongs === 0 ? "Selesai, sempurna tanpa salah!" : `Selesai dengan ${wrongs} tebakan salah.`);
      void fire(false, () => {});
    } else {
      setSel(Math.max(0, nextSel));
      setMsg("");
    }
  };

  const selected = filled[sel] === null ? sel : filled.findIndex((c) => c === null);

  return (
    <div className="flex w-[min(94vw,720px)] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Geo Riddle</div>
          <div className="text-xs text-[var(--dim)]">Isi tiap sel dengan negara yang cocok untuk baris dan kolomnya</div>
        </div>
        <div className="shrink-0 text-right text-xs text-[var(--dim)]">
          Selesai <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
          {best !== null && (
            <>
              {" · "}Terbaik <b className="font-display text-sm text-[var(--fg)]">{best}</b> salah
            </>
          )}
        </div>
      </div>

      <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-sm sm:p-3">
        {riddle ? (
          <div className="grid gap-1.5" style={{ gridTemplateColumns: "minmax(78px, 0.95fr) repeat(3, minmax(0, 1fr))" }}>
            <div aria-hidden />
            {riddle.cols.map((id) => (
              <div
                key={id}
                className="flex min-h-12 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg)] px-1 py-1.5 text-center text-[10px] leading-snug text-[var(--dim)]"
              >
                {labelOf(id)}
              </div>
            ))}
            {[0, 1, 2].map((ri) => (
              <Fragment key={ri}>
                <div className="flex items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg)] px-1 py-1.5 text-center text-[10px] leading-snug text-[var(--dim)]">
                  {labelOf(riddle.rows[ri])}
                </div>
                {[0, 1, 2].map((ci) => {
                  const cell = ri * 3 + ci;
                  const code = filled[cell];
                  const name = code ? byCode.get(code)?.name ?? code : null;
                  const sample = !code && over && solution ? byCode.get(solution[cell])?.name ?? null : null;
                  const isSel = !over && selected === cell;
                  return (
                    <button
                      key={cell}
                      type="button"
                      disabled={!!code || over}
                      onClick={() => setSel(cell)}
                      aria-pressed={isSel}
                      aria-label={`Sel baris ${ri + 1} kolom ${ci + 1}. ${labelOf(riddle.rows[ri])}; ${labelOf(
                        riddle.cols[ci],
                      )}. ${name ? `Terisi ${name}.` : "Kosong."}`}
                      className={`flex min-h-[62px] flex-col items-center justify-center rounded-lg border px-1 py-1 text-center text-[11px] leading-tight transition-colors disabled:cursor-default ${
                        code
                          ? "border-[var(--line)] bg-[var(--bg)] font-semibold text-[var(--fg)]"
                          : sample
                            ? "border-dashed border-[var(--line)] bg-[var(--bg)] italic text-[var(--dim)]"
                            : isSel
                              ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] text-[var(--fg)]"
                              : "border-dashed border-[var(--line)] bg-[var(--bg)] text-[var(--dim)] hover:border-[var(--accent)] hover:text-[var(--fg)]"
                      }`}
                      style={code ? { borderColor: GREEN } : undefined}
                    >
                      {name ? (
                        <>
                          <span className="line-clamp-3 break-words" title={name}>
                            {name}
                          </span>
                          <span aria-hidden className="mt-0.5 text-[10px]" style={{ color: GREEN }}>
                            ✓
                          </span>
                        </>
                      ) : sample ? (
                        <span className="line-clamp-3 break-words" title="Contoh jawaban">
                          {sample}
                        </span>
                      ) : (
                        <span aria-hidden className="font-display text-lg">
                          +
                        </span>
                      )}
                    </button>
                  );
                })}
              </Fragment>
            ))}
          </div>
        ) : (
          <div className="flex min-h-48 items-center justify-center text-sm text-[var(--dim)]">
            {failed ? "Gagal memuat soal. Coba muat ulang." : "Menyiapkan soal…"}
          </div>
        )}
      </div>

      <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--dim)]">
        <span>
          {filled.filter((c) => c !== null).length}/{CELLS} sel terisi
        </span>
        <span>
          Kesempatan salah: <b className="text-[var(--fg)]">{Math.max(0, SPARE - wrongs)}</b> dari {SPARE}
        </span>
      </div>

      {over && riddle ? (
        <div className="flex w-full flex-col items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
          <div className="text-sm text-[var(--dim)]">
            {won ? (wrongs === 0 ? "Sempurna! 9 sel terisi tanpa salah." : `Selesai dengan ${wrongs} tebakan salah.`) : "Kesempatan habis."}
          </div>
          <div className="font-display text-xl text-[var(--fg)]">{won ? "Geo Riddle selesai!" : "Belum selesai"}</div>
          {lost && <div className="text-xs text-[var(--dim)]">Sel kosong menampilkan contoh jawaban yang benar.</div>}
          <button
            type="button"
            onClick={() => void start(true)}
            className="mt-1 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
          >
            Main lagi
          </button>
        </div>
      ) : (
        <>
          {riddle && selected >= 0 && (
            <div className="w-full rounded-xl border border-dashed border-[var(--line)] px-3 py-1.5 text-center text-xs text-[var(--dim)]">
              Mengisi sel: <b className="text-[var(--fg)]">{labelOf(riddle.rows[rowOf(selected)])}</b> {" + "}
              <b className="text-[var(--fg)]">{labelOf(riddle.cols[colOf(selected)])}</b>
            </div>
          )}
          <CountryInput
            onPick={(c) => void guess(c)}
            exclude={used}
            disabled={!riddle || over || selected < 0 || busy || dead}
            onError={setMsg}
            placeholder="Ketik negara untuk sel yang dipilih…"
          />
        </>
      )}

      <p className="min-h-5 text-center text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (busy ? "Menilai tebakan…" : riddle && !over ? "Klik sel, lalu ketik negara yang memenuhi kedua kriterianya." : "")}
      </p>
      {(dead || failed) && (
        <button type="button" onClick={() => void start(true)} className="text-sm text-[var(--accent)] underline underline-offset-4">
          Mulai ronde baru
        </button>
      )}
    </div>
  );
}

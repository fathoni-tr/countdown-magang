"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import CountryInput from "./CountryInput";
import { fire } from "@/lib/confetti";
import { byCode, type Country } from "@/lib/geo/countries";
import { savedTicket } from "@/lib/geo/run";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";
import { rng } from "@/lib/rng";
import { store } from "@/lib/storage";
import {
  CELLS,
  SPARE,
  fitsCriterion,
  labelOf,
  newGeoRiddle,
  parseGeoSaved,
  playMoves,
  readMoves,
  solveRiddle,
  validAnswer,
  type Move,
  type Riddle,
} from "@/lib/georiddle";

const WINS_KEY = "georiddle-wins";
const BEST_KEY = "georiddle-best";
const GAME_KEY = "georiddle-game";
const GREEN = "#22a55a";
const GAME = "georiddle";

const emptyGrid = () => Array<string | null>(CELLS).fill(null);

/** Baris 0..2 / kolom 0..2, indeks sel = baris * 3 + kolom. */
const rowOf = (cell: number) => Math.floor(cell / 3);
const colOf = (cell: number) => cell % 3;

const save = (riddle: Riddle, filled: (string | null)[], wrongs: number, moves: Move[], ticket: RunTicket) =>
  store.set(GAME_KEY, JSON.stringify({ rows: riddle.rows, cols: riddle.cols, filled, wrongs, moves, ticket }));

const sameRiddle = (a: Riddle, b: Riddle) => a.rows.join() === b.rows.join() && a.cols.join() === b.cols.join();

/**
 * Rekaman tebakan + tiket dari state tersimpan. Hanya dipakai kalau soalnya memang dari seed tiket dan
 * pemutaran ulang rekaman menghasilkan grid yang sama; kalau tidak, ronde ini tidak dikirim.
 */
function savedRun(raw: string | null, riddle: Riddle, filled: (string | null)[], wrongs: number): { moves: Move[]; ticket: RunTicket } {
  const none = { moves: [], ticket: localTicket(GAME) };
  try {
    const t = savedTicket(raw, GAME);
    const moves = readMoves((JSON.parse(raw ?? "") as { moves?: unknown }).moves);
    if (!t || !moves || !sameRiddle(newGeoRiddle(rng(t.seed)), riddle)) return none;
    const p = playMoves(riddle, moves);
    if (!p || p.wrongs !== wrongs || p.filled.join() !== filled.join()) return none;
    return { moves, ticket: t };
  } catch {
    return none;
  }
}

export default function GeoRiddle() {
  const [riddle, setRiddle] = useState<Riddle | null>(null);
  const [filled, setFilled] = useState<(string | null)[]>(emptyGrid);
  const [wrongs, setWrongs] = useState(0);
  const [sel, setSel] = useState(0);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  // Tiket ronde (soal = newGeoRiddle(rng(seed))) + rekaman [sel, negara] untuk diperiksa server.
  const ticket = useRef<RunTicket>(localTicket(GAME));
  const moves = useRef<Move[]>([]);
  const req = useRef(0);

  const won = !!riddle && filled.every((c) => c !== null);
  const lost = !!riddle && !won && wrongs > SPARE;
  const over = won || lost;
  const used = useMemo(() => new Set(filled.filter((c): c is string => c !== null)), [filled]);
  const solution = useMemo(() => (riddle && over ? solveRiddle(riddle) : null), [riddle, over]);

  const start = useCallback(async () => {
    const id = ++req.current;
    setWins(Number(store.get(WINS_KEY)) || 0);
    const rawBest = store.get(BEST_KEY);
    const parsedBest = rawBest === null ? NaN : Number(rawBest);
    setBest(Number.isFinite(parsedBest) && parsedBest >= 0 ? parsedBest : null);
    const raw = store.get(GAME_KEY);
    const saved = parseGeoSaved(raw);
    if (saved && saved.wrongs <= SPARE && saved.filled.some((c) => c === null)) {
      const run = savedRun(raw, saved, saved.filled, saved.wrongs);
      ticket.current = run.ticket;
      moves.current = run.moves;
      setRiddle({ rows: saved.rows, cols: saved.cols });
      setFilled(saved.filled);
      setWrongs(saved.wrongs);
      setSel(Math.max(0, saved.filled.findIndex((c) => c === null)));
      setMsg("");
      return;
    }
    // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
    setRiddle(null);
    setFilled(emptyGrid());
    setWrongs(0);
    setSel(0);
    setMsg("");
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    const next = newGeoRiddle(rng(t.seed));
    ticket.current = t;
    moves.current = [];
    setRiddle(next);
    save(next, emptyGrid(), 0, [], t);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start();
  }, [start]);

  const guess = (c: Country) => {
    if (!riddle || over) return;
    const cell = filled[sel] === null ? sel : filled.findIndex((x) => x === null);
    if (cell < 0) return;
    if (used.has(c.code)) return setMsg(`${c.name} sudah dipakai di grid ini`);

    const ri = rowOf(cell);
    const ci = colOf(cell);
    moves.current = [...moves.current, [cell, c.code]];
    if (!validAnswer(riddle, ri, ci, c.code)) {
      const rowOk = fitsCriterion(riddle.rows[ri], c.code);
      const colOk = fitsCriterion(riddle.cols[ci], c.code);
      const nextWrongs = wrongs + 1;
      setWrongs(nextWrongs);
      if (nextWrongs > SPARE) {
        store.set(GAME_KEY, "");
        setMsg(`Kesempatan habis. ${c.name} tidak memenuhi kriteria sel ini.`);
      } else {
        save(riddle, filled, nextWrongs, moves.current, ticket.current);
        const why = !rowOk && !colOk ? "kedua kriteria sel" : !rowOk ? "kriteria barisnya" : "kriteria kolomnya";
        const sisa = SPARE - nextWrongs;
        setMsg(
          sisa > 0
            ? `Salah: ${c.name} tidak memenuhi ${why}. Sisa ${sisa} kesempatan.`
            : `Salah: ${c.name} tidak memenuhi ${why}. Cadangan habis, sisa sel harus benar semua.`,
        );
      }
      return;
    }

    const next = [...filled];
    next[cell] = c.code;
    setFilled(next);
    const nextSel = next.findIndex((x) => x === null);
    if (nextSel === -1) {
      const w = wins + 1;
      const b = best === null ? wrongs : Math.min(best, wrongs);
      setWins(w);
      setBest(b);
      setSel(0);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      store.set(GAME_KEY, "");
      void submitRun(ticket.current, { moves: moves.current });
      setMsg(wrongs === 0 ? "Selesai, sempurna tanpa salah!" : `Selesai dengan ${wrongs} tebakan salah.`);
      void fire(false, () => {});
    } else {
      setSel(nextSel);
      setMsg("");
      save(riddle, next, wrongs, moves.current, ticket.current);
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
          <div className="flex min-h-48 items-center justify-center text-sm text-[var(--dim)]">Menyiapkan soal…</div>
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
            onClick={() => void start()}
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
            onPick={guess}
            exclude={used}
            disabled={!riddle || over || selected < 0}
            onError={setMsg}
            placeholder="Ketik negara untuk sel yang dipilih…"
          />
        </>
      )}

      <p className="min-h-5 text-center text-sm text-[var(--dim)]" aria-live="polite">
        {msg || (riddle && !over ? "Klik sel, lalu ketik negara yang memenuhi kedua kriterianya." : "")}
      </p>
    </div>
  );
}

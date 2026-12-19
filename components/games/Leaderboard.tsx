"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { GAMES, NAME_RE, isGame, type Entry } from "@/lib/leaderboard";
import { formatRupiah } from "@/lib/money";
import { NAME_EVENT, SCORE_EVENT, getName, randomName, setName } from "@/lib/player";

const subscribe = (cb: () => void) => {
  window.addEventListener(NAME_EVENT, cb);
  return () => window.removeEventListener(NAME_EVENT, cb);
};

/** Nama pemain; undefined saat SSR, null kalau belum ada. */
export const usePlayerName = () =>
  useSyncExternalStore(subscribe, getName, () => undefined);

/** Detik -> m:ss. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Pop-up kunjungan pertama: ketik nama atau pakai nama acak. */
export function UsernamePrompt({ forceOpen, onClose }: { forceOpen?: boolean; onClose?: () => void }) {
  const name = usePlayerName();
  const [val, setVal] = useState(() => randomName());
  const open = forceOpen || name === null;
  if (!open) return null;

  const valid = NAME_RE.test(val.trim());
  const save = () => {
    if (!valid) return;
    setName(val.trim().replace(/\s+/g, " "));
    onClose?.();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal aria-label="Pilih nama pemain">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="flex w-[min(92vw,340px)] flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 text-left shadow-2xl"
      >
        <div className="font-display text-lg uppercase tracking-[0.14em] text-[var(--fg)]">Nama pemain</div>
        <p className="text-xs text-[var(--dim)]">
          Dipakai di papan peringkat game. Disimpan di browser ini saja; ketik sendiri atau pakai nama acak.
        </p>
        <input
          autoFocus
          value={val}
          maxLength={16}
          onChange={(e) => setVal(e.target.value)}
          className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2 text-sm text-[var(--fg)] outline-none focus:border-[var(--accent)]"
        />
        {!valid && <p className="text-xs text-red-500">2–16 karakter: huruf, angka, spasi, _ . -</p>}
        <div className="flex gap-2 text-sm">
          <button type="button" onClick={() => setVal(randomName())} className="rounded-lg border border-[var(--line)] px-3 py-2 text-[var(--fg)]">
            Acak
          </button>
          <button type="submit" disabled={!valid} className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-2 font-medium text-[var(--bg)] disabled:opacity-40">
            Simpan
          </button>
        </div>
        {forceOpen && (
          <button type="button" onClick={onClose} className="text-xs text-[var(--dim)] underline underline-offset-4">
            Batal
          </button>
        )}
      </form>
    </div>
  );
}

/** Panel peringkat 10 teratas untuk satu game. */
export function Leaderboard({ game, onRename }: { game: string; onRename: () => void }) {
  const me = usePlayerName();
  const [state, setState] = useState<{ game: string; entries: Entry[] | "error" } | null>(null);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    window.addEventListener(SCORE_EVENT, cb);
    return () => window.removeEventListener(SCORE_EVENT, cb);
  }, []);

  useEffect(() => {
    if (!isGame(game)) return;
    let live = true;
    fetch(`/api/leaderboard?game=${game}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { entries: Entry[] }) => live && setState({ game, entries: d.entries }))
      .catch(() => live && setState({ game, entries: "error" }));
    return () => {
      live = false;
    };
  }, [game, tick]);

  if (!isGame(game)) return null;
  const cur = state?.game === game ? state.entries : null;
  const spec = GAMES[game].best;

  return (
    <div className="w-[min(94vw,420px)] rounded-xl border border-[var(--line)] p-3 text-left text-xs">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display uppercase tracking-[0.14em] text-[var(--fg)]">Peringkat · {GAMES[game].label}</span>
        <button onClick={onRename} className="text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]">
          {me ?? "…"}
        </button>
      </div>
      {cur === null ? (
        <p className="text-[var(--dim)]">Memuat…</p>
      ) : cur === "error" ? (
        <p className="text-[var(--dim)]">Papan peringkat belum tersedia.</p>
      ) : cur.length === 0 ? (
        <p className="text-[var(--dim)]">Belum ada skor. Jadi yang pertama!</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {cur.map((e, i) => (
            <li key={e.name} className={"flex justify-between gap-3 " + (e.name.toLowerCase() === me?.toLowerCase() ? "text-[var(--accent)]" : "text-[var(--fg)]")}>
              <span>
                {i + 1}. {e.name}
              </span>
              <span className="text-right tabular-nums">
                {GAMES[game].unit === "rupiah" ? formatRupiah(e.score) : `${e.score} ${GAMES[game].unit}`}
                {spec && e.best != null && (
                  <span className="ml-1.5 text-[var(--dim)]">
                    · {spec.word} {spec.unit === "detik" ? clock(e.best) : `${e.best} ${spec.unit}`}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

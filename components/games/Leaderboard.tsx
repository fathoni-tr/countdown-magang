"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { GAMES, NAME_RE, isGame, type Entry } from "@/lib/leaderboard";
import { formatRupiah } from "@/lib/money";
import { NAME_EVENT, RANK_EVENT, SCORE_EVENT, getLastScore, getName, getRankStatus, randomName, setName } from "@/lib/player";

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

/** Kabar ronde terakhir di papan (lib/player.ts getRankStatus). */
const RANK_MSG: Record<string, string> = {
  sending: "Mengirim skor…",
  ok: "Skor masuk peringkat.",
  "ok-sum": "Skor masuk peringkat dan ditambahkan ke Total.",
  "ok-max": "Skor tercatat. Papan hanya menampilkan skor terbaikmu, jadi berubah kalau rekormu pecah.",
  used: "Soal ini sudah pernah dihitung untukmu, jadi ronde ini tidak menambah skor.",
  offline: "Server tidak terjangkau. Ronde ini tidak masuk papan.",
  failed: "Skor ronde ini gagal masuk papan.",
  expired: "Ronde ini terlalu lama dibiarkan, jadi tidak masuk papan.",
  taken: "Nama ini sudah dipakai pemain lain. Skormu tidak masuk papan.",
  capped: "Batas ronde harian untuk game ini sudah habis. Ronde ini tidak masuk papan.",
  banned: "Nama ini diblokir dari papan peringkat.",
  noname: "Ronde ini dimulai tanpa nama, jadi tidak masuk papan.",
};

const subscribeRank = (cb: () => void) => {
  window.addEventListener(RANK_EVENT, cb);
  return () => window.removeEventListener(RANK_EVENT, cb);
};

/** Pemberitahuan apakah ronde game ini masuk papan; tampil walau panel peringkat tertutup. */
export function RankNotice({ game, onRename }: { game: string; onRename: () => void }) {
  const s = useSyncExternalStore(subscribeRank, getRankStatus, () => null);
  const msg = s?.game === game ? RANK_MSG[s.reason] : undefined;
  if (!s || !msg) return null;
  return (
    <p role="status" className={"w-[min(94vw,420px)] text-center text-xs " + (["ok", "ok-sum", "ok-max", "used", "sending"].includes(s.reason) ? "text-[var(--dim)]" : "text-red-500")}>
      {msg}{" "}
      {s.reason === "taken" && (
        <button type="button" onClick={onRename} className="underline underline-offset-4">
          Ganti nama
        </button>
      )}
    </p>
  );
}

/** Panel yang terbuka dimuat ulang sesering ini supaya skor pemain lain ikut tampil. */
const REFRESH_MS = 20_000;

/** Panel peringkat 10 teratas untuk satu game; game bertingkat punya tab Total + per tingkat. */
export function Leaderboard({ game, onRename }: { game: string; onRename: () => void }) {
  const me = usePlayerName();
  // Panel baru dirender setelah tombolnya ditekan (tidak pernah saat SSR), jadi aman membaca skor terakhir di sini.
  const [level, setLevel] = useState<string | null>(() => {
    const last = getLastScore();
    if (last?.game === game && last.level) return last.level;
    // Game waktu: buka papan tercepat, bukan Total (jumlah menang).
    return isGame(game) && GAMES[game].best?.timed ? Object.keys(GAMES[game].levels!)[0] : null;
  });
  const [state, setState] = useState<{ key: string; entries: Entry[] | "error" } | null>(null);
  const levels = isGame(game) ? GAMES[game].levels : undefined;
  const lv = level && levels && Object.hasOwn(levels, level) ? level : null;
  const key = `${game}|${lv ?? ""}`;

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    window.addEventListener(SCORE_EVENT, cb);
    const id = window.setInterval(() => document.visibilityState === "visible" && cb(), REFRESH_MS);
    return () => {
      window.removeEventListener(SCORE_EVENT, cb);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!isGame(game)) return;
    let live = true;
    // Baru saja mengirim skor (juga sebelum panel dibuka): lewati salinan CDN supaya skor baru langsung tampil.
    const last = getLastScore();
    const fresh = last?.game === game && Date.now() - last.at < 60_000;
    const q = `game=${game}${lv ? `&level=${lv}` : ""}${fresh ? `&fresh=${last.at}` : ""}`;
    fetch(`/api/leaderboard?${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { entries: Entry[] }) => live && setState({ key, entries: d.entries }))
      // Muat ulang berkala yang gagal tidak menghapus papan yang sudah tampil.
      .catch(() => live && setState((s) => (s?.key === key && s.entries !== "error" ? s : { key, entries: "error" })));
    return () => {
      live = false;
    };
  }, [game, lv, key, tick]);

  if (!isGame(game)) return null;
  const cur = state?.key === key ? state.entries : null;
  const spec = GAMES[game].best;
  const timed = !!lv && !!spec?.timed;
  const tabs: [string | null, string][] = levels ? [[null, "Total"], ...Object.entries(levels)] : [];

  return (
    <div className="w-[min(94vw,420px)] rounded-xl border border-[var(--line)] p-3 text-left text-xs">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display uppercase tracking-[0.14em] text-[var(--fg)]">Peringkat · {GAMES[game].label}</span>
        <button onClick={onRename} className="text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]">
          {me ?? "…"}
        </button>
      </div>
      {tabs.length > 0 && (
        <div role="radiogroup" aria-label="Papan tingkat" className="mb-2 flex w-fit flex-wrap rounded-2xl border border-[var(--line)] p-0.5">
          {tabs.map(([id, label]) => (
            <button
              key={id ?? "total"}
              type="button"
              role="radio"
              aria-checked={lv === id}
              onClick={() => setLevel(id)}
              className={
                "rounded-full px-2.5 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] " +
                (lv === id ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] hover:text-[var(--fg)]")
              }
            >
              {label}
            </button>
          ))}
        </div>
      )}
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
                {timed && `${e.best != null ? clock(e.best) : "—"} `}
                <span className={timed ? "ml-1 text-[var(--dim)]" : undefined}>
                {timed && "· "}
                {GAMES[game].unit === "rupiah" ? formatRupiah(e.score) : `${e.score} ${GAMES[game].unit}`}
                </span>
                {!timed && spec && e.best != null && (
                  <span className="ml-1.5 text-[var(--dim)]">
                    · {spec.word} {e.best} {spec.unit}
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

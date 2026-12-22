"use client";

// Skala Asli: 12 ronde menyamakan siluet dengan ukuran aslinya. Biru = acuan, merah = diubah pemain (seret,
// penggeser, atau panah). Setelah dikirim, garis ukuran asli ditumpuk di atas tebakan. Panggung "menjauh"
// sendiri kalau merah membesar, jadi tata letak tidak pernah membocorkan ukuran yang benar.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, stepRun, submitRun, type RunTicket, type StepReply } from "@/lib/player";
import {
  MAX_TOTAL,
  RANGE,
  ROUNDS,
  SIZEMATCH,
  cmAt,
  errorPct,
  isResult,
  isRounds,
  itemById,
  roundsFromSeed,
  type Item,
  type Result,
  type Round,
} from "@/lib/sizematch";
import { stepError } from "@/lib/stepError";

const GAME = "sizematch";
const BLUE = "#4f8cff";
const RED = "#ff5a5f";
const LOG_RANGE = Math.log(RANGE);
const PAD = 14;
const GAP = 22;
const HANDLE = 30;
const TOP = 34;
const GROUND = 24;

const clampRatio = (r: number) => Math.min(RANGE, Math.max(1 / RANGE, r));
const fmtCm = (cm: number) =>
  cm >= 100 ? `${(cm / 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })} m` : `${cm.toLocaleString("id-ID", { maximumSignificantDigits: 3 })} cm`;
const fmtPct = (guess: number, real: number) => {
  const p = Math.round(errorPct(guess, real));
  return `${p > 0 ? "+" : ""}${p.toLocaleString("id-ID")}%`;
};
const sizeLabel = (i: Item, cm: number) => `${i.axis === "w" ? "panjang" : "tinggi"} ${fmtCm(cm)}`;

/** Siluet dalam piksel: kiri-bawah di (x, ground), tinggi/lebar asli kali `s` px/cm. */
function Shape({ item, x, ground, s, fill, smooth }: { item: Item; x: number; ground: number; s: number; fill: string; smooth: boolean }) {
  const k = (item.wcm / item.box.w) * s;
  return (
    <g
      fill={fill}
      style={{
        transform: `translate(${x - item.box.x * k}px, ${ground - (item.box.y + item.box.h) * k}px) scale(${k})`,
        transition: smooth ? "transform .35s ease" : undefined,
      }}
    >
      {item.parts.map((d, i) => (
        <path key={i} d={d} fillRule="evenodd" />
      ))}
    </g>
  );
}

function Stage({
  ref_,
  target,
  ratio,
  revealed,
  onRatio,
  onSubmit,
}: {
  ref_: Item;
  target: Item;
  ratio: number;
  revealed: boolean;
  onRatio: (r: number) => void;
  onSubmit: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 340, h: 320 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; ratio: number } | null>(null);
  const mask = useId();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ukuran (cm) merah sekarang & asli.
  const red = cmAt(ref_, target, ratio) / target.cm;
  const redW = target.wcm * red;
  const redH = target.hcm * red;
  const slotW = revealed ? Math.max(redW, target.wcm) : redW;
  const slotH = revealed ? Math.max(redH, target.hcm) : redH;
  const s = Math.min((size.w - PAD * 2 - GAP - HANDLE) / (ref_.wcm + slotW), (size.h - TOP - GROUND) / Math.max(ref_.hcm, slotH));
  const ground = size.h - GROUND;
  const left = (size.w - ((ref_.wcm + slotW) * s + GAP)) / 2;
  const refX = left;
  const slotX = left + ref_.wcm * s + GAP;
  const redX = slotX + ((slotW - redW) / 2) * s;
  const realX = slotX + ((slotW - target.wcm) / 2) * s;
  const hx = Math.min(size.w - 17, redX + redW * s + 12);
  const hy = Math.min(ground - 14, Math.max(18, ground - redH * s - 12));
  const smooth = !dragging;

  const end = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
  };

  return (
    <div
      ref={box}
      className={`relative h-[min(52vh,360px)] min-h-[260px] w-full select-none overflow-hidden rounded-xl bg-[#0b1430] ${revealed ? "" : "cursor-nesw-resize touch-none"}`}
      onPointerDown={(e) => {
        if (revealed || e.button > 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ratio };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId || revealed) return;
        // Seret ke kanan/atas = membesar. Perkalian, jadi sama halusnya untuk benda kecil maupun besar.
        onRatio(clampRatio(d.ratio * Math.exp((e.clientX - d.x - (e.clientY - d.y)) / 110)));
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <svg width={size.w} height={size.h} className="absolute inset-0" role="img" aria-label={`Siluet ${ref_.name} (biru) dan ${target.name} (merah)`}>
        <rect x={0} y={ground} width={size.w} height={GROUND} fill="#16234a" />
        <line x1={0} y1={ground} x2={size.w} y2={ground} stroke="#5a6ea8" strokeWidth={2} />
        <Shape item={ref_} x={refX} ground={ground} s={s} fill={BLUE} smooth={smooth} />
        <g opacity={revealed ? 0.6 : 1}>
          <Shape item={target} x={redX} ground={ground} s={s * red} fill={RED} smooth={smooth} />
        </g>
        {revealed && (
          <>
            {/* Garis luar saja: goresan tiap bagian, lalu isinya dibuang lewat mask. */}
            <mask id={mask} maskUnits="userSpaceOnUse" x={0} y={0} width={size.w} height={size.h}>
              <g stroke="#fff" strokeWidth={4} strokeLinejoin="round">
                {target.parts.map((d, i) => {
                  const k = (target.wcm / target.box.w) * s;
                  return (
                    <path
                      key={i}
                      d={d}
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                      transform={`translate(${realX - target.box.x * k} ${ground - (target.box.y + target.box.h) * k}) scale(${k})`}
                    />
                  );
                })}
              </g>
              <Shape item={target} x={realX} ground={ground} s={s} fill="#000" smooth={false} />
            </mask>
            <rect x={0} y={0} width={size.w} height={size.h} fill="#fff" mask={`url(#${mask})`} />
          </>
        )}
      </svg>
      {!revealed && (
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Ukuran ${target.name}. Panah untuk mengubah, Enter untuk mengirim.`}
          aria-valuemin={Math.round(100 / RANGE)}
          aria-valuemax={RANGE * 100}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuetext={`${ratio.toLocaleString("id-ID", { maximumSignificantDigits: 2 })} kali ukuran ${ref_.name}`}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              return onSubmit();
            }
            const dir = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
            if (!dir) return;
            e.preventDefault();
            onRatio(clampRatio(ratio * (e.shiftKey ? 1.1 : 1.02) ** dir));
          }}
          className="absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-[#ff5a5f] text-white shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/60"
          style={{ left: hx, top: hy, transition: smooth ? "left .35s ease, top .35s ease" : undefined }}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" />
          </svg>
        </div>
      )}
    </div>
  );
}

export default function SizeMatch() {
  const [rounds, setRounds] = useState<Round[] | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [i, setI] = useState(0);
  const [ratio, setRatio] = useState(1);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [msg, setMsg] = useState("");
  const ticket = useRef<RunTicket | null>(null);
  const busyRef = useRef(false);
  const req = useRef(0);

  /** Tiket baru -> 12 ronde (dari server kalau tersegel, dari seed lokal kalau offline). */
  const deal = useCallback(async () => {
    const id = ++req.current;
    ticket.current = null;
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    const list = t.sealed && isRounds(t.view) ? t.view : roundsFromSeed(t.seed);
    if (t.sealed && !isRounds(t.view)) ticket.current = { game: GAME, token: null, seed: t.seed };
    setRounds(list);
    setRatio(list[0]!.start);
  }, []);

  useEffect(() => {
    void deal();
    const seq = req;
    return () => {
      seq.current++;
    };
  }, [deal]);

  const restart = () => {
    setRounds(null);
    setResults([]);
    setI(0);
    setDead(false);
    setMsg("");
    busyRef.current = false;
    setBusy(false);
    void deal();
  };

  const done = i >= ROUNDS;
  const round = rounds?.[i];
  const ref_ = round && itemById.get(round.ref)!;
  const target = round && itemById.get(round.target)!;
  const result = results[i];
  const total = results.reduce((n, r) => n + r.points, 0);

  const submit = async () => {
    const t = ticket.current;
    if (!t || !ref_ || !target || result || dead || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg("");
    // Dibulatkan 4 angka penting; batas rentang punya toleransi 0,1%.
    const guess = Number(cmAt(ref_, target, ratio).toPrecision(4));
    let r: StepReply;
    if (t.sealed && t.token) r = await stepRun(t, guess);
    else {
      const local = await SIZEMATCH.sealed!.step(t.seed, "", results.map((x) => x.guess), guess);
      r = local ? { ok: true, feedback: local.feedback, done: !!local.done } : { ok: false, reason: "bad-move" };
    }
    if (t !== ticket.current) return;
    busyRef.current = false;
    setBusy(false);
    if (!r.ok || !isResult(r.feedback)) {
      const reason = r.ok ? "bad-token" : r.reason;
      setDead(["stale", "expired", "bad-token", "over"].includes(reason));
      return setMsg(stepError(reason));
    }
    const f = r.feedback;
    setResults((prev) => [...prev, f]);
    if (f.points >= 950) void fire(false, () => {});
  };

  const next = () => {
    const t = ticket.current;
    if (!t || !rounds || !result) return;
    // Skor dikirim sekali; server menghitungnya dari tebakan di token.
    if (i + 1 >= ROUNDS) void submitRun(t, {});
    else setRatio(rounds[i + 1]!.start);
    setI(i + 1);
    setMsg("");
  };

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(92vw,640px)]">
      <div className="flex w-full flex-col gap-2 rounded-2xl bg-[#101b3d] p-3 text-white">
        <div className="flex items-center justify-between gap-2 text-xs text-white/70">
          <span className="font-display uppercase tracking-[0.18em] text-white">Skala Asli</span>
          <span className="tabular-nums">
            {done ? "Selesai" : `Ronde ${i + 1} dari ${ROUNDS}`} · {total.toLocaleString("id-ID")} poin
          </span>
        </div>
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: ROUNDS }, (_, k) => (
            <span key={k} className={`h-1 flex-1 rounded-full ${k < results.length ? "bg-[#4f8cff]" : k === i ? "bg-white" : "bg-white/20"}`} />
          ))}
        </div>

        {done && rounds ? (
          <div className="flex flex-col gap-2">
            <div className="py-1 text-center">
              <div className="font-display text-3xl">{total.toLocaleString("id-ID")}</div>
              <div className="text-xs text-white/70">dari maksimum {MAX_TOTAL.toLocaleString("id-ID")} poin</div>
            </div>
            <ol className="flex flex-col gap-1 text-sm">
              {results.map((r, k) => {
                const it = itemById.get(rounds[k]!.target)!;
                return (
                  <li key={k} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
                    <span className="min-w-0">
                      <span className="block truncate">{it.name}</span>
                      <span className="block text-[11px] text-white/60">
                        Asli {fmtCm(r.cm)} · tebakan {fmtCm(r.guess)} ({fmtPct(r.guess, r.cm)})
                      </span>
                    </span>
                    <b className="shrink-0 tabular-nums">+{r.points}</b>
                  </li>
                );
              })}
            </ol>
            <button type="button" onClick={restart} className="self-center rounded-xl bg-[#4f8cff] px-5 py-2 text-sm font-semibold text-[#06102b]">
              Main lagi
            </button>
          </div>
        ) : round && ref_ && target ? (
          <>
            <h2 className="text-center text-sm font-semibold">Samakan siluet dengan ukuran aslinya</h2>
            <Stage key={i} ref_={ref_} target={target} ratio={ratio} revealed={!!result} onRatio={setRatio} onSubmit={() => void submit()} />
            <div className="grid grid-cols-2 gap-2 text-center text-xs">
              <div>
                <div className="font-semibold text-[#7fabff]">Acuan: {ref_.name}</div>
                <div className="text-white/70">{sizeLabel(ref_, ref_.cm)}</div>
              </div>
              <div>
                <div className="font-semibold text-[#ff8a8e]">Atur: {target.name}</div>
                <div className="text-white/70">{result ? `asli: ${sizeLabel(target, result.cm)}` : "seberapa besar?"}</div>
              </div>
            </div>
            {result ? (
              <div className="flex flex-col items-center gap-1.5 text-center text-sm" aria-live="polite">
                <div>
                  Tebakanmu {fmtCm(result.guess)}, meleset <b>{fmtPct(result.guess, result.cm)}</b>. Garis putih = ukuran asli.
                </div>
                <div className="font-display text-lg text-[#7fabff]">+{result.points} poin</div>
                <button type="button" autoFocus onClick={next} className="rounded-xl bg-[#4f8cff] px-5 py-2 text-sm font-semibold text-[#06102b]">
                  {i + 1 >= ROUNDS ? "Lihat hasil" : "Ronde berikutnya"}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  type="range"
                  min={-LOG_RANGE}
                  max={LOG_RANGE}
                  step={0.005}
                  value={Math.log(ratio)}
                  onChange={(e) => setRatio(clampRatio(Math.exp(Number(e.target.value))))}
                  aria-label={`Ukuran ${target.name}`}
                  aria-valuetext={`${ratio.toLocaleString("id-ID", { maximumSignificantDigits: 2 })} kali ukuran ${ref_.name}`}
                  className="h-8 w-full accent-[#ff5a5f]"
                />
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={busy || dead}
                  className="rounded-xl bg-[#ff5a5f] px-4 py-2.5 text-sm font-semibold text-[#2b0608] disabled:opacity-50"
                >
                  {busy ? "Menilai…" : "Kunci ukuran"}
                </button>
                <p className="text-center text-[11px] text-white/60">Seret di panggung, geser penggeser, atau pakai tombol panah pada pegangan.</p>
              </div>
            )}
          </>
        ) : (
          <div className="grid h-72 place-items-center text-sm text-white/70">Menyiapkan ronde…</div>
        )}
      </div>

      <p className="min-h-5 w-full text-sm text-[var(--dim)]" aria-live="polite">
        {msg}
      </p>
      {dead && (
        <button type="button" onClick={restart} className="self-start text-sm text-[var(--accent)] underline underline-offset-4">
          Mulai permainan baru
        </button>
      )}
    </div>
  );
}

"use client";

// GeoGuesser Timeline: 5 ronde menebak tanggal, bulan, dan tahun sebuah foto
// bersejarah dengan satu dial (tahun/bulan/tanggal). Makin dekat, makin besar poinnya.
import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { playStep, stepError } from "@/lib/geo/run";
import {
  DAY_POINTS,
  GEOTIMELINE,
  MAX_ROUND_POINTS,
  MAX_TOTAL,
  MAX_YEAR,
  MIN_YEAR,
  MONTHS,
  MONTH_POINTS,
  PRACTICE,
  ROUNDS,
  YEAR_POINTS,
  daysInMonth,
  fmtDate,
  isRoundF,
  shotsFromSeed,
  type RoundF,
  type Ymd,
} from "@/lib/geotimeline";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { cachePractice, practicePhoto } from "@/lib/practice";
import DateTuner from "./DateTuner";

const GAME = "geotimeline";
const START: Ymd = [1960, 6, 15];

/** Satu ronde selesai: tebakan pemain + hasil dari server. */
type Answer = { guess: Ymd; f: RoundF };

/**
 * Foto ronde k. Tersegel: lewat proxy server (nama berkas Commons bisa memuat tanggalnya, jadi tidak
 * dikirim); token saat ronde dimulai memuat k langkah, cukup untuk membuka foto ronde k. Lokal: foto latihan dari seed.
 */
const photoFor = (t: RunTicket, k: number) =>
  t.sealed && t.token ? `/api/run/photo/timeline?k=${k}&t=${encodeURIComponent(t.token)}` : practicePhoto(shotsFromSeed(t.seed)[k].id);

const num = (n: number) => n.toLocaleString("id-ID");

/** Satu dial untuk tiga bagian tanggal; diganti lewat tombol atau lencana di layar LCD. */
const PARTS = [
  { id: "tahun", label: "Tahun", band: "TH", spacing: 12, majorEvery: 10 },
  { id: "bulan", label: "Bulan", band: "BL", spacing: 56, majorEvery: 1 },
  { id: "tanggal", label: "Tanggal", band: "TG", spacing: 24, majorEvery: 5 },
] as const;

export default function GeoTimeline() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [guess, setGuess] = useState<Ymd>(START);
  const [part, setPart] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [imgError, setImgError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [msg, setMsg] = useState("");
  // Tiket permainan. Tersegel: tanggal asli hanya di server. Lokal: GEOTIMELINE di klien.
  const ticket = useRef<RunTicket | null>(null);
  const busyRef = useRef(false);
  const req = useRef(0);

  const done = i >= ROUNDS;
  const answer = answers[i] ?? null;
  const total = answers.reduce((n, a) => n + a.f.points, 0);
  const [year, month, day] = guess;

  /** Ubah satu bagian; tanggal dijepit ke jumlah hari bulan itu, jadi tidak pernah ada tanggal mustahil. */
  const set = (y: number, m: number, d: number) => setGuess([y, m, Math.min(d, daysInMonth(y, m))]);

  const p = PARTS[part];
  const monthShort = MONTHS[month - 1].slice(0, 3).toUpperCase();
  const dial = {
    tahun: { value: year, min: MIN_YEAR, max: MAX_YEAR, unit: "THN", text: String(year), set: (v: number) => set(v, month, day) },
    bulan: { value: month, min: 1, max: 12, unit: monthShort, text: MONTHS[month - 1], set: (v: number) => set(year, v, day) },
    tanggal: { value: day, min: 1, max: daysInMonth(year, month), unit: monthShort, text: String(day), set: (v: number) => set(year, month, v) },
  }[p.id];

  /** Permainan baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, tidak dikirim). */
  const deal = useCallback(async () => {
    const id = ++req.current;
    ticket.current = null;
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    setPhoto(photoFor(t, 0));
  }, []);

  // Dimuat setelah mount (acak saat render = hydration mismatch).
  useEffect(() => {
    void deal();
    void cachePractice(PRACTICE.map((p) => p.id));
  }, [deal]);

  /** Nilai tebakan ronde ini (server untuk tiket tersegel). Gagal -> pesan, ronde tidak maju. */
  const submit = async () => {
    const t = ticket.current;
    if (!t || !photo || done || answer || dead || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg("");
    const r = await playStep(t, GEOTIMELINE.sealed!, answers.map((a) => a.guess), guess);
    if (t !== ticket.current) return;
    busyRef.current = false;
    setBusy(false);
    if (!r.ok || !isRoundF(r.feedback)) {
      const e = stepError(r.ok ? "bad-reply" : r.reason);
      setDead(e.dead);
      return setMsg(e.msg);
    }
    const f = r.feedback;
    setAnswers((prev) => [...prev.slice(0, i), { guess, f }]);
    if (f.points >= 4500) void fire(false, () => {});
  };

  const next = () => {
    const t = ticket.current;
    if (!t || done || !answer) return;
    if (i + 1 >= ROUNDS) {
      // Skor dikirim sekali; server menilai dari tebakan di token (data diabaikan).
      void submitRun(t, {});
      setI(ROUNDS);
      return;
    }
    setI(i + 1);
    setPhoto(photoFor(t, i + 1));
    setGuess(START);
    setPart(0);
    setImgError(false);
  };

  const restart = () => {
    busyRef.current = false;
    setBusy(false);
    setPhoto(null);
    void deal();
    setI(0);
    setGuess(START);
    setPart(0);
    setAnswers([]);
    setImgError(false);
    setMsg("");
    setDead(false);
  };

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(96vw,900px)]">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">GeoGuesser Timeline</div>
          <div className="text-xs text-[var(--dim)]">Tebak kapan foto ini diambil</div>
        </div>
        <div className="text-right text-xs text-[var(--dim)]">
          {done ? (
            <>
              Total <b className="font-display text-sm text-[var(--fg)]">{num(total)}</b>
            </>
          ) : (
            <>
              Ronde <b className="font-display text-sm text-[var(--fg)]">{i + 1}</b>/{ROUNDS}
              {" · "}Poin <b className="font-display text-sm text-[var(--fg)]">{num(total)}</b>
            </>
          )}
        </div>
      </div>

      {done ? (
        <div className="flex w-full flex-col gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
          <div className="text-center">
            <div className="text-sm text-[var(--dim)]">Skor akhir</div>
            <div className="font-display text-3xl text-[var(--fg)]">{num(total)}</div>
            <div className="text-xs text-[var(--dim)]">dari maksimum {num(MAX_TOTAL)} poin</div>
          </div>
          <ol className="mt-1 flex flex-col gap-1 text-sm">
            {answers.map((a, k) => (
              <li key={k} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-2.5 py-1.5">
                <span className="min-w-0">
                  <span className="block truncate text-[var(--fg)]">{a.f.name}</span>
                  <span className="block text-xs text-[var(--dim)]">
                    {fmtDate(a.f.date)} · tebakanmu {fmtDate(a.guess)}
                  </span>
                </span>
                <b className="shrink-0 tabular-nums text-[var(--fg)]">+{num(a.f.points)}</b>
              </li>
            ))}
          </ol>
          <button type="button" onClick={restart} className="mt-1 self-center rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]">
            Main lagi
          </button>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-3 md:flex-row md:items-start">
          <div className="relative w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] md:flex-1">
            {photo ? (
              // Foto latihan (tiket lokal) atau lewat proxy (tersegel). Utuh, tidak dipotong.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photo}
                alt="Foto peristiwa misteri"
                width={960}
                height={720}
                onError={() => setImgError(true)}
                onLoad={() => setImgError(false)}
                className="block aspect-[4/3] w-full object-contain"
              />
            ) : (
              <div className="grid aspect-[4/3] w-full place-items-center text-sm text-[var(--dim)]">Memuat foto…</div>
            )}
            {imgError && (
              <div className="absolute inset-0 grid place-items-center bg-[var(--card)]/90 p-4 text-center text-sm text-[var(--dim)]">
                Foto gagal dimuat. Coba muat ulang halaman.
              </div>
            )}
          </div>

          <div className="flex w-full flex-col gap-2 md:w-[min(42vw,340px)]">
            {answer ? (
              <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-sm" aria-live="polite">
                <div className="font-display text-lg text-[var(--fg)]">{fmtDate(answer.f.date)}</div>
                <div className="font-semibold text-[var(--fg)]">{answer.f.name}</div>
                <p className="text-[var(--dim)]">{answer.f.desc}</p>
                <div className="text-[var(--fg)]">
                  Tebakanmu {fmtDate(answer.guess)}:{" "}
                  {answer.f.days === 0 ? (
                    <b>tepat sekali!</b>
                  ) : (
                    <>
                      meleset <b>{num(answer.f.days)} hari</b> (selisih tahun: {answer.f.years}).
                    </>
                  )}
                </div>
                <div className="text-xs text-[var(--dim)]">
                  Tahun {num(answer.f.parts.year)}/{num(YEAR_POINTS)} · Bulan {answer.f.parts.month}/{MONTH_POINTS} · Tanggal {answer.f.parts.day}/
                  {DAY_POINTS}
                </div>
                <div className="font-display text-lg text-[var(--accent)]">+{num(answer.f.points)} poin</div>
                <a className="text-xs text-[var(--dim)] underline" href={answer.f.page} target="_blank" rel="noopener noreferrer">
                  Sumber & kredit foto: Wikimedia Commons
                </a>
                <button type="button" onClick={next} className="mt-1 self-start rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)]">
                  {i + 1 >= ROUNDS ? "Lihat hasil" : "Ronde berikutnya"}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3">
                <output className="text-center font-display text-2xl text-[var(--fg)]">{fmtDate(guess)}</output>
                <div className="flex self-center rounded-full border border-[var(--line)] p-0.5 text-sm" role="group" aria-label="Bagian tanggal yang diatur">
                  {PARTS.map((x, k) => (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={k === part}
                      onClick={() => setPart(k)}
                      className={`rounded-full px-3.5 py-1 ${k === part ? "bg-[var(--fg)] font-semibold text-[var(--bg)]" : "text-[var(--dim)]"}`}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
                <div className="flex justify-center">
                  <DateTuner
                    key={p.id}
                    value={dial.value}
                    min={dial.min}
                    max={dial.max}
                    spacing={p.spacing}
                    majorEvery={p.majorEvery}
                    band={p.band}
                    unit={dial.unit}
                    label={p.label}
                    valueText={dial.text}
                    disabled={busy}
                    onChange={dial.set}
                    onBandClick={() => setPart((part + 1) % PARTS.length)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!photo || busy || dead}
                  className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
                >
                  {busy ? "Menilai tebakan…" : "Tebak tanggal"}
                </button>
                <p className="text-[11px] text-[var(--dim)]">
                  Maks {num(MAX_ROUND_POINTS)} poin per foto. Tahun paling menentukan, bulan dan tanggal tetap dihitung.
                </p>
              </div>
            )}
            <p className="min-h-5 text-sm text-[var(--dim)]" aria-live="polite">
              {msg}
            </p>
            {dead && (
              <button type="button" onClick={restart} className="self-start text-sm text-[var(--accent)] underline underline-offset-4">
                Mulai permainan baru
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

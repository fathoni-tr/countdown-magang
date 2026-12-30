"use client";

// GeoGuesser: 5 ronde menebak lokasi foto landmark di peta dunia. Klik peta
// untuk menaruh pin (atau pakai tombol panah), lalu tekan Tebak. Poin ronde =
// 5000 saat tepat, menyusut makin jauh.
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import QuestionTimer from "./QuestionTimer";
import { fire } from "@/lib/confetti";
import { byCode } from "@/lib/geo/countries";
import { playStep, stepError } from "@/lib/geo/run";
import { GEOGUESSER, MAX_ROUND_POINTS, MAX_TOTAL, NO_PIN, PRACTICE, ROUNDS, fmtCoord, isRoundF, placesFromSeed, type Guess, type RoundF } from "@/lib/geoguesser";
import { getTicket, submitRun, type RunTicket } from "@/lib/player";
import { cachePractice, practicePhoto } from "@/lib/practice";

// MapLibre butuh WebGL & window: hanya di klien, dan di chunk sendiri.
const GeoMap = dynamic(() => import("./GeoMap"), {
  ssr: false,
  loading: () => <div className="grid aspect-[4/3] w-full place-items-center text-xs text-[var(--dim)]">Memuat peta…</div>,
});

const GAME = "geoguesser";

/** Satu ronde selesai: pin pemain (null = waktu habis tanpa pin) + hasil dari server (poin, lokasi asli). */
type Answer = { pin: Guess | null; f: RoundF };

const toMove = (p: Guess | null) => (p ? [p.lat, p.lng] : NO_PIN);

/** Jarak untuk ditampilkan; di bawah 10 km pakai satu desimal, karena pin bisa ditaruh sampai tingkat jalan. */
const fmtKm = (km: number) => km.toLocaleString("id-ID", { maximumFractionDigits: km < 10 ? 1 : 0 });

/**
 * Foto ronde k. Tersegel: lewat proxy server (URL Wikimedia menyebut nama tempatnya, jadi tidak dikirim);
 * token saat ronde dimulai memuat k langkah, cukup untuk membuka foto ronde k. Lokal: foto latihan dari seed.
 */
const photoFor = (t: RunTicket, k: number) =>
  t.sealed && t.token ? `/api/run/photo?k=${k}&t=${encodeURIComponent(t.token)}` : practicePhoto(placesFromSeed(t.seed)[k].id);

export default function GeoGuesser() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [pin, setPin] = useState<Guess | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [imgError, setImgError] = useState(false);
  // Foto yang sudah tampil (atau gagal): waktu menebak baru berjalan setelah itu.
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [msg, setMsg] = useState("");

  // Tiket permainan. Tersegel: tempat & poin hanya di server (pin dinilai lewat stepRun). Lokal: GEOGUESSER di klien.
  const ticket = useRef<RunTicket | null>(null);
  const busyRef = useRef(false);
  const req = useRef(0);

  const done = !!photo && i >= ROUNDS;
  const playing = !!photo && i < ROUNDS;
  const answer = answers[i] ?? null;
  const total = answers.reduce((n, a) => n + a.f.points, 0);
  const countryName = answer ? byCode.get(answer.f.country)?.name ?? answer.f.country : "";

  /** Permainan baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, tidak dikirim). */
  const deal = useCallback(async () => {
    const id = ++req.current;
    ticket.current = null;
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    setPhoto(photoFor(t, 0));
  }, []);

  // Soal dimuat setelah mount (Math.random saat render = hydration mismatch).
  useEffect(() => {
    void deal();
    void cachePractice(PRACTICE.map((p) => p.id));
  }, [deal]);

  /** Nilai pin ronde ini (server untuk tiket tersegel). Gagal -> pesan, ronde tidak maju. `timeout` = boleh tanpa pin. */
  const submit = async (timeout = false) => {
    const t = ticket.current;
    if (!t || !playing || (!pin && !timeout) || answer || dead || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg("");
    const r = await playStep(t, GEOGUESSER.sealed!, answers.map((a) => toMove(a.pin)), toMove(pin));
    if (t !== ticket.current) return;
    busyRef.current = false;
    setBusy(false);
    if (!r.ok || !isRoundF(r.feedback)) {
      const e = stepError(r.ok ? "bad-reply" : r.reason);
      setDead(e.dead);
      return setMsg(e.msg);
    }
    const f = r.feedback;
    setAnswers((prev) => {
      const next = [...prev];
      next[i] = { pin, f };
      return next;
    });
    if (f.points >= 4500) void fire(false, () => {});
  };

  const next = () => {
    const t = ticket.current;
    if (!t || !playing || !answer) return;
    if (i + 1 >= ROUNDS) {
      // Skor dikirim sekali, saat ronde terakhir selesai; server menilai dari pin di token (data diabaikan).
      void submitRun(t, {});
      setI(ROUNDS);
      return;
    }
    setI(i + 1);
    setPhoto(photoFor(t, i + 1));
    setPin(null);
    setImgError(false);
  };

  const restart = () => {
    setPhoto(null);
    setShown(null);
    void deal();
    setI(0);
    setPin(null);
    setAnswers([]);
    setImgError(false);
    setMsg("");
    setDead(false);
  };

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(96vw,900px)]">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">GeoGuesser</div>
          <div className="text-xs text-[var(--dim)]">Tebak di mana foto ini diambil</div>
        </div>
        <div className="text-right text-xs text-[var(--dim)]">
          {done ? (
            <>
              Total <b className="font-display text-sm text-[var(--fg)]">{total.toLocaleString("id-ID")}</b>
            </>
          ) : (
            <>
              Ronde <b className="font-display text-sm text-[var(--fg)]">{Math.min(i + 1, ROUNDS)}</b>/{ROUNDS}
              {" · "}Poin <b className="font-display text-sm text-[var(--fg)]">{total.toLocaleString("id-ID")}</b>
            </>
          )}
        </div>
      </div>

      {done ? (
        <div className="flex w-full flex-col gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
          <div className="text-center">
            <div className="text-sm text-[var(--dim)]">Skor akhir</div>
            <div className="font-display text-3xl text-[var(--fg)]">{total.toLocaleString("id-ID")}</div>
            <div className="text-xs text-[var(--dim)]">dari maksimum {MAX_TOTAL.toLocaleString("id-ID")} poin</div>
          </div>
          <ol className="mt-1 flex flex-col gap-1 text-sm">
            {answers.map((a, k) => (
              <li key={k} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-2.5 py-1.5">
                <span className="min-w-0 truncate text-[var(--fg)]">{a.f.name}</span>
                <span className="shrink-0 tabular-nums text-[var(--dim)]">
                  {a.pin ? `${fmtKm(a.f.km)} km` : "Waktu habis"} · <b className="text-[var(--fg)]">+{a.f.points}</b>
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={restart}
            className="mt-1 self-center rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
          >
            Main lagi
          </button>
        </div>
      ) : (
        <>
          {/* Tinggi tetap supaya foto & peta tidak bergeser saat timer hilang. */}
          <div className="h-5 w-full">
            {photo && shown === photo && !answer && !dead && <QuestionTimer key={photo} paused={busy} onExpire={() => void submit(true)} />}
          </div>
          <div className="flex w-full flex-col gap-3 md:flex-row md:items-start">
            <div className="relative w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] md:flex-1">
              <div className="grid aspect-[4/3] w-full place-items-center text-sm text-[var(--dim)]">Memuat foto…</div>
              {photo && (
                // Foto latihan (tiket lokal) atau lewat proxy /api/run/photo (tersegel).
                // key: elemen baru tiap ronde, supaya foto ronde lalu tidak tertinggal selama yang baru dimuat.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={photo}
                  src={photo}
                  alt="Foto tempat misteri"
                  width={960}
                  height={640}
                  onError={() => {
                    setImgError(true);
                    setShown(photo);
                  }}
                  onLoad={() => {
                    setImgError(false);
                    setShown(photo);
                  }}
                  className="absolute inset-0 h-full w-full object-contain"
                />
              )}
              {imgError && (
                <div className="absolute inset-0 grid place-items-center bg-[var(--card)]/90 p-4 text-center text-sm text-[var(--dim)]">
                  Foto gagal dimuat. Kamu masih bisa menebak dari namanya nanti — atau coba muat ulang halaman.
                </div>
              )}
              {answer && (
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-8 text-white">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{answer.f.name}</div>
                    <div className="truncate text-[11px] text-white/80">
                      {countryName} · <a className="underline" href={answer.f.page} target="_blank" rel="noopener noreferrer">Foto: Wikimedia</a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex w-full flex-col gap-2 md:w-[min(46vw,420px)]">
              <div className="relative rounded-2xl border border-[var(--line)] bg-[var(--card)] p-1.5 shadow-sm">
                <GeoMap pin={pin} spot={answer?.f ?? null} locked={!playing || !!answer || busy} onPin={setPin} onSubmit={() => void submit()} />
              </div>

              {answer ? (
                <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-sm">
                  <div className="text-[var(--fg)]">
                    {answer.pin ? (
                      <>
                        Tebakanmu <b>{fmtKm(answer.f.km)} km</b> dari lokasi aslinya.
                      </>
                    ) : (
                      "Waktu habis dan belum ada pin."
                    )}
                  </div>
                  <div className="text-xs text-[var(--dim)]">
                    {answer.f.name} — {countryName} · {fmtCoord(answer.f.lat, answer.f.lng)}
                  </div>
                  <div className="font-display text-lg text-[var(--accent)]">+{answer.f.points} poin</div>
                  <button
                    type="button"
                    onClick={next}
                    className="mt-1 self-start rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)]"
                  >
                    {i + 1 >= ROUNDS ? "Lihat hasil" : "Ronde berikutnya"}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
                    <span>{pin ? fmtCoord(pin.lat, pin.lng) : "Klik peta untuk menaruh pin"}</span>
                    <span className="tabular-nums">maks {MAX_ROUND_POINTS.toLocaleString("id-ID")}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={!pin || busy || dead}
                    className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
                  >
                    Tebak lokasi
                  </button>
                  <p className="text-[11px] text-[var(--dim)]">
                    Seret peta untuk menggeser, gulir, cubit, atau tombol +/− untuk zoom sampai tingkat jalan. Papan ketik: panah menggeser pin (Shift =
                    jauh), Enter menebak.
                  </p>
                </div>
              )}
            </div>
          </div>

          <p className="min-h-5 w-full text-sm text-[var(--dim)]" aria-live="polite">
            {msg ||
              (answer
                ? ""
                : busy
                  ? "Menilai tebakan…"
                  : pin
                    ? "Pin siap. Tekan “Tebak lokasi” kalau sudah yakin."
                    : "Tempatkan pin di peta, lalu tekan “Tebak lokasi”.")}
          </p>
          {dead && (
            <button type="button" onClick={restart} className="self-start text-sm text-[var(--accent)] underline underline-offset-4">
              Mulai permainan baru
            </button>
          )}
        </>
      )}
    </div>
  );
}

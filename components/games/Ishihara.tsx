"use client";

// Tes buta warna: sepuluh pelat titik bergaya Ishihara, tiap pelat menyembunyikan
// satu angka. Pemain memilih jawaban, lalu pelat berikutnya. Skor = jumlah
// jawaban benar; total per perangkat disimpan supaya papan peringkat punya arti.
//
// Ini game edukasi, bukan alat diagnosis. Tidak ada klasifikasi "buta warna"
// terhadap pemain -- hanya jumlah benar dan saran memeriksakan mata kalau
// memang sering tidak terbaca.
import { useCallback, useEffect, useState } from "react";
import { PLATE_R, PLATE_SIZE, makeRound, type Plate } from "@/lib/ishihara";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";

const TOTAL_KEY = "ishihara-total";
const ROUND = 10;

export default function Ishihara() {
  const [plates, setPlates] = useState<Plate[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [roundCorrect, setRoundCorrect] = useState(0);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [help, setHelp] = useState(false);

  const start = useCallback(() => {
    setPlates(makeRound((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0, ROUND));
    setIdx(0);
    setRoundCorrect(0);
    setPicked(null);
    setDone(false);
  }, []);

  useEffect(() => {
    // localStorage dan pelat acak baru ada di klien; render pertama harus sama
    // dengan SSR, jadi keduanya dipasang setelah mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTotal(Number(store.get(TOTAL_KEY)) || 0);
    start();
  }, [start]);

  const plate = plates?.[idx];
  const correct = picked !== null && picked === plate?.answer;

  const pick = (choice: string) => {
    if (!plate || picked !== null) return;
    setPicked(choice);
    if (choice === plate.answer) {
      setRoundCorrect((n) => n + 1);
      const next = total + 1;
      setTotal(next);
      store.set(TOTAL_KEY, String(next));
    }
  };

  const next = () => {
    if (idx + 1 >= ROUND) {
      setDone(true);
      reportScore("ishihara", total);
      return;
    }
    setIdx((i) => i + 1);
    setPicked(null);
  };

  if (!plates || !plate) return <div className="w-[min(94vw,480px)] text-sm text-[var(--dim)]">Menyiapkan pelat…</div>;

  const verdict = done
    ? roundCorrect >= 9
      ? "Mata kamu jeli sekali."
      : roundCorrect >= 7
        ? "Sebagian besar terbaca."
        : "Banyak yang tidak terbaca — coba lagi atau periksa mata."
    : "";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3">
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--line)] pb-2">
        <IconBtn label="Cara main" pressed={help} onClick={() => setHelp((h) => !h)}>
          <svg {...SVG} className="size-5">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
          </svg>
        </IconBtn>
        <div className="text-center font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">
          Tes Buta Warna
        </div>
        <IconBtn label="Ronde baru" onClick={start}>
          <svg {...SVG} className="size-5">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </IconBtn>
      </div>

      <div className="text-xs text-[var(--dim)]">
        <span className="font-semibold text-[var(--fg)]">{total}</span> benar total · ronde ini{" "}
        <span className="font-semibold tabular-nums text-[var(--fg)]">
          {roundCorrect}/{ROUND}
        </span>
      </div>

      {help && (
        <div className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
          <p className="mb-1 text-[var(--fg)]">Tiap pelat menyembunyikan satu angka di antara titik-titik.</p>
          <p>
            Pilih angka yang kamu lihat. Pelat disusun dengan dua warna yang terangnya mirip, jadi tidak semua orang
            bisa membacanya — itu intinya. Nyalakan layar secukupnya dan jangan pakai filter warna.
          </p>
          <p className="mt-1">
            Ini mini game untuk seru-seruan, <b className="text-[var(--fg)]">bukan diagnosis medis</b>. Tes Ishihara
            yang sebenarnya dilakukan dokter mata dengan buku dan pencahayaan khusus.
          </p>
        </div>
      )}

      {done ? (
        <div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-center">
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--dim)]">Ronde selesai</p>
          <p className="font-display text-4xl tabular-nums text-[var(--fg)]">
            {roundCorrect}
            <span className="text-lg text-[var(--dim)]">/{ROUND}</span>
          </p>
          <p className="text-sm text-[var(--fg)]">{verdict}</p>
          <p className="max-w-sm text-xs leading-relaxed text-[var(--dim)]">
            Total benar di perangkat ini: <b className="tabular-nums text-[var(--fg)]">{total}</b>. Kalau kamu sering
            tidak melihat angkanya, cek ke dokter mata — itu bukan soal benar atau salah di sini.
          </p>
          <button
            type="button"
            onClick={start}
            className="mt-1 rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
          >
            Ronde baru
          </button>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-sm">
            <PlateSvg plate={plate} />
          </div>

          <div className="flex w-full items-center justify-between text-xs text-[var(--dim)]">
            <span>
              Pelat <b className="text-[var(--fg)]">{idx + 1}</b>/{ROUND}
            </span>
            <span className="flex gap-1" aria-hidden>
              {Array.from({ length: ROUND }, (_, i) => (
                <span
                  key={i}
                  className={
                    "size-1.5 rounded-full " +
                    (i < idx ? "bg-[var(--accent)]" : i === idx ? "bg-[var(--fg)]" : "bg-[var(--line)]")
                  }
                />
              ))}
            </span>
          </div>

          <div className="grid w-full grid-cols-2 gap-2" role="group" aria-label="Pilihan angka">
            {plate.choices.map((c) => {
              const chosen = picked === c;
              const right = picked !== null && c === plate.answer;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => pick(c)}
                  disabled={picked !== null}
                  aria-pressed={chosen}
                  className={
                    "h-12 rounded-xl border-2 font-display text-xl tabular-nums transition-colors " +
                    (right
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : chosen
                        ? "border-red-500 bg-red-500/10 text-red-600 dark:text-red-400"
                        : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)] active:bg-[var(--line)]")
                  }
                >
                  {c}
                </button>
              );
            })}
          </div>

          <p className="min-h-5 text-center text-xs text-[var(--dim)]" aria-live="polite">
            {picked === null
              ? "Angka berapa yang kamu lihat?"
              : correct
                ? `Benar, angkanya ${plate.answer}.`
                : `Belum tepat — angkanya ${plate.answer}.`}
          </p>

          {picked !== null && (
            <button
              type="button"
              onClick={next}
              className="rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-semibold text-[var(--bg)] transition-opacity hover:opacity-90"
            >
              {idx + 1 >= ROUND ? "Lihat hasil" : "Pelat berikutnya"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Pelat: titik latar dulu, lalu titik angka di atasnya. */
function PlateSvg({ plate }: { plate: Plate }) {
  return (
    <svg
      viewBox={`0 0 ${PLATE_SIZE} ${PLATE_SIZE}`}
      className="block aspect-square w-[min(86vw,320px)] rounded-xl"
      role="img"
      aria-label="Pelat titik-titik dengan satu angka tersembunyi"
    >
      <rect width={PLATE_SIZE} height={PLATE_SIZE} rx="18" fill="#faf6ea" />
      <circle cx={PLATE_SIZE / 2} cy={PLATE_SIZE / 2} r={PLATE_R + 4} fill="#fffdf6" />
      {plate.dots.map((d, i) => (
        <circle
          key={i}
          cx={d.x}
          cy={d.y}
          r={d.r}
          fill={d.figure ? plate.palette.figure : plate.palette.bg}
        />
      ))}
    </svg>
  );
}

const SVG = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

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
      className="grid size-9 place-content-center rounded-full text-[var(--dim)] transition-colors hover:bg-[var(--card)] hover:text-[var(--fg)] aria-pressed:text-[var(--accent)]"
    >
      {children}
    </button>
  );
}

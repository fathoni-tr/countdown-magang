"use client";

import { useSyncExternalStore } from "react";
import FlipClockCountdown from "@leenguyen/react-flip-clock-countdown";
import "@leenguyen/react-flip-clock-countdown/dist/index.css";

import { now } from "@/lib/preview";
import { NEW_YEAR, newYearSeconds } from "@/lib/schedule";

const FINAL = 10;
const CLOCK = FINAL + 1;
const GREETING = -1;

// 10x per detik: angka berganti tepat waktu, tidak tergantung kapan halaman dibuka.
const subscribe = (tick: () => void) => {
  const id = setInterval(tick, 100);
  return () => clearInterval(id);
};
/** null = tidak tampil, CLOCK = jam menit & detik, 10..0 = angka terakhir, GREETING = ucapan. */
const snapshot = () => {
  const s = newYearSeconds(now());
  return s === null ? null : Math.max(GREETING, Math.min(s, CLOCK));
};

/** Menit terakhir sebelum tahun baru, lalu ucapannya. Selama tampil, isi halaman (.ny-hide) disembunyikan lewat globals.css. */
export default function NewYearCountdown() {
  const n = useSyncExternalStore(subscribe, snapshot, () => null);
  if (n === null) return null;
  if (n === GREETING)
    return (
      <div className="ny-count game-hide pointer-events-none fixed inset-0 grid place-items-center" role="status">
        <p className="ny-greeting font-display uppercase">
          Happy New Year <span>{NEW_YEAR.getFullYear()}</span>
        </p>
      </div>
    );
  return (
    <div className="ny-count game-hide pointer-events-none fixed inset-0 grid place-items-center" role="timer" aria-label="Hitung mundur tahun baru">
      {n === CLOCK ? (
        <div className="flip-card">
          <FlipClockCountdown
            // + 999 ms: dibulatkan ke atas seperti newYearSeconds, jadi 00:11 langsung disusul angka 10.
            to={+NEW_YEAR + 999}
            now={() => +now()}
            renderMap={[false, false, true, true]}
            labels={["HARI", "JAM", "MENIT", "DETIK"]}
            hideOnComplete={false}
            digitBlockStyle={{ fontWeight: 700 }}
            labelStyle={{ fontWeight: 600, letterSpacing: "0.18em" }}
          />
        </div>
      ) : (
        <span key={n} className="ny-digit font-display tabular-nums">
          {n}
        </span>
      )}
    </div>
  );
}

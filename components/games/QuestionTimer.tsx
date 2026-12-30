"use client";

import { useEffect, useRef, useState } from "react";
import { getName } from "@/lib/player";

/** Waktu menjawab satu soal (GeoGuesser) / satu tebakan (Globle), detik. */
export const QUESTION_SECONDS = 25;
/** Jeda sebelum onExpire dicoba lagi kalau gagal (mis. koneksi putus). */
const RETRY_MS = 2000;

/**
 * Hitung mundur satu soal. Pasang selama soal menunggu jawaban, dengan `key` berbeda tiap soal.
 * `since` = kapan soalnya mulai (ms epoch), untuk ronde yang dipulihkan setelah refresh; default: saat dipasang.
 * `paused` membekukan waktu, mis. selama menunggu server menilai.
 */
export default function QuestionTimer({ since, paused, onExpire }: { since?: number; paused: boolean; onExpire: () => void }) {
  const [left, setLeft] = useState(QUESTION_SECONDS);
  const live = useRef({ paused, onExpire });
  useEffect(() => {
    live.current = { paused, onExpire };
  });

  useEffect(() => {
    let last = Date.now();
    let end = (since ?? last) + QUESTION_SECONDS * 1000;
    let retryAt = 0;
    const id = window.setInterval(() => {
      const now = Date.now();
      // Tanpa nama, dialog "Nama pemain" masih menutupi game: waktu ikut menunggu.
      const paused = live.current.paused || !getName();
      if (paused) end += now - last;
      last = now;
      setLeft(Math.min(QUESTION_SECONDS, Math.max(0, (end - now) / 1000)));
      if (now < end || paused || now < retryAt) return;
      retryAt = now + RETRY_MS;
      live.current.onExpire();
    }, 100);
    return () => window.clearInterval(id);
  }, [since]);

  const s = Math.ceil(left);
  return (
    <div className="flex w-full items-center gap-2" role="timer" aria-label={`Sisa waktu ${s} detik`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]">
        <div
          className="h-full rounded-full"
          style={{ width: `${(left / QUESTION_SECONDS) * 100}%`, background: left <= 5 ? "#ef4444" : left <= 10 ? "#f59e0b" : "var(--accent)" }}
        />
      </div>
      <span className={`w-6 text-right font-display text-sm tabular-nums ${left <= 5 ? "text-red-500" : "text-[var(--fg)]"}`}>{s}</span>
    </div>
  );
}

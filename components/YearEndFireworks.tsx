"use client";

import { useSyncExternalStore } from "react";

import { Fireworks } from "@/components/ui/fireworks";
import { now } from "@/lib/preview";
import { fireworksFrequency } from "@/lib/schedule";

const subscribe = (tick: () => void) => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
};

/** Latar kembang api, muncul dan hilang sendiri sesuai CONFIG.FIREWORKS_START. */
export default function YearEndFireworks() {
  const frequency = useSyncExternalStore(subscribe, () => fireworksFrequency(now()), () => 0);
  if (!frequency) return null;
  return (
    // cn() di sini cuma menggabung string, jadi posisi fixed ditaruh di pembungkus.
    <div className="game-hide pointer-events-none fixed inset-0">
      <Fireworks
        className="h-full"
        frequency={frequency}
        glow={1}
        gravity={0.65}
        height={0.66}
        lineWidth={3}
        // Rata-rata sekitar 2 ledakan tiap peluncuran di awal, 4 menjelang tengah malam.
        shells={1 + frequency * 2}
        size={480}
        spread={0.58}
        sparks={160}
        twinkle={1}
      />
    </div>
  );
}

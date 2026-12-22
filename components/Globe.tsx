"use client";

import createGlobe, { COBEOptions } from "cobe";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

const GLOBE_CONFIG: COBEOptions = {
  width: 800,
  height: 800,
  onRender: () => {},
  // Fragment shader cobe berat (dua lintasan, loop per piksel) dan globe cuma
  // dekorasi berlatar redup. DPR 2 = 4x piksel per frame dan membuat flip clock
  // ikut tersendat karena GPU-nya dipakai berdua. DPR 1 sudah cukup tajam
  // untuk titik-titik peta.
  devicePixelRatio: 1,
  phi: 0,
  theta: 0.3,
  dark: 0,
  diffuse: 0.4,
  mapSamples: 16000,
  mapBrightness: 1.2,
  baseColor: [1, 1, 1],
  markerColor: [251 / 255, 100 / 255, 21 / 255],
  glowColor: [1, 1, 1],
  markers: [
    // Jakarta: kota tempat hitung mundur ini berjalan, jadi penandanya terbesar.
    { location: [-6.2088, 106.8456], size: 0.12 },
    { location: [14.5995, 120.9842], size: 0.03 },
    { location: [19.076, 72.8777], size: 0.1 },
    { location: [23.8103, 90.4125], size: 0.05 },
    { location: [30.0444, 31.2357], size: 0.07 },
    { location: [39.9042, 116.4074], size: 0.08 },
    { location: [-23.5505, -46.6333], size: 0.1 },
    { location: [19.4326, -99.1332], size: 0.1 },
    { location: [40.7128, -74.006], size: 0.1 },
    { location: [34.6937, 135.5022], size: 0.05 },
    { location: [41.0082, 28.9784], size: 0.06 },
  ],
};

export function Globe({
  className,
  config = GLOBE_CONFIG,
}: {
  className?: string;
  config?: COBEOptions;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Globe baru dibuat saat kotaknya pertama kali terlihat. Kalau halaman dibuka langsung ke sebuah game,
  // kotaknya display:none (ukuran 0) dan globe yang dibuat saat itu tetap kosong setelah game ditutup.
  //
  // cobe menggambar ulang kanvas tiap frame dan tidak berhenti sendiri saat elemennya disembunyikan, jadi
  // halaman ikut tersendat selama mode game. toggle() milik phenomenon menjeda loop-nya tanpa membuang
  // konteks WebGL, jadi kembali terlihat tidak perlu membangun ulang globe (yang makan ~1 detik karena
  // mapSamples 16000).
  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let globe: ReturnType<typeof createGlobe> | null = null;
    let phi = 0;
    let width = 0;
    const measure = () => {
      width = canvas.offsetWidth;
    };
    const io = new IntersectionObserver((entries) => {
      const visible = entries[entries.length - 1].isIntersecting;
      if (!visible) return globe?.toggle(false);
      measure();
      if (globe) {
        // Jendela yang berubah ukuran selama tersembunyi membuat kanvas jadi 0x0: ukur ulang.
        globe.resize();
        globe.toggle(true);
        return;
      }
      globe = createGlobe(canvas, {
        ...config,
        width,
        height: width,
        onRender: (state) => {
          phi += 0.005;
          state.phi = phi;
          state.width = width;
          state.height = width;
        },
      });
      canvas.style.opacity = "1";
    });
    io.observe(box);
    window.addEventListener("resize", measure);
    return () => {
      io.disconnect();
      window.removeEventListener("resize", measure);
      globe?.destroy();
    };
  }, [config]);

  return (
    <div
      ref={boxRef}
      className={cn(
        "absolute inset-0 mx-auto aspect-[1/1] w-full max-w-[600px]",
        className,
      )}
    >
      <canvas
        className={cn(
          "size-full opacity-0 transition-opacity duration-500 [contain:layout_paint_size]",
        )}
        ref={canvasRef}
      />
    </div>
  );
}

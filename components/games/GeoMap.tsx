"use client";

// Peta tebakan GeoGuesser: MapLibre GL + ubin vektor OpenFreeMap (data OpenStreetMap), bisa di-zoom dari
// seluruh dunia sampai tingkat jalan. Tanpa internet: peta benua polos dari world-atlas.
// Dimuat lewat next/dynamic dari GeoGuesser.tsx supaya MapLibre (~1 MB) hanya diunduh pemain game ini.
import { useEffect, useRef, useState } from "react";
import { Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { loadWorldLite, unwrapShape } from "@/lib/geo/map";
import { PIN_LAT, type Guess } from "@/lib/geoguesser";

// Bundler mengubah nama berkas, jadi MapLibre tidak bisa menemukan worker-nya sendiri.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

// Host ini juga harus ada di connect-src (next.config.ts).
// Gaya terang dipakai di kedua tema: gaya "dark" mereka nyaris tidak membedakan darat dan laut.
const STYLE = "https://tiles.openfreemap.org/styles/bright";
const GREEN = "#22a55a";
const LINE = "tebakan";
const MIN_ZOOM = -2; // MapLibre sendiri menahan zoom supaya peta selalu menutup kotak.
const MAX_ZOOM = 18;
const LABEL =
  "Peta dunia. Klik untuk menaruh pin, seret untuk menggeser, gulir atau +/− untuk zoom, panah untuk menggeser pin, Enter untuk menebak.";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const toPin = (p: { lat: number; lng: number }): Guess => ({ lat: clamp(p.lat, -PIN_LAT, PIN_LAT), lng: clamp(p.lng, -180, 180) });

/** Garis tebakan -> jawaban (kosong sebelum ronde dinilai). */
const lineData = (pin: Guess | null, spot: Guess | null): GeoJSON.Feature => ({
  type: "Feature",
  properties: {},
  geometry: { type: "LineString", coordinates: pin && spot ? [[pin.lng, pin.lat], [spot.lng, spot.lat]] : [] },
});

/** Peta benua polos dari berkas sendiri: tampil duluan, dan tetap dipakai kalau OpenFreeMap tidak terjangkau. */
async function plainStyle(): Promise<StyleSpecification> {
  const world = await loadWorldLite();
  const features = [...world.shapes.values(), ...world.others].map(unwrapShape);
  return {
    version: 8,
    sources: { world: { type: "geojson", data: { type: "FeatureCollection", features } } },
    layers: [
      { id: "laut", type: "background", paint: { "background-color": "#c5dbe3" } },
      { id: "darat", type: "fill", source: "world", paint: { "fill-color": "#f4f1ea" } },
      { id: "batas", type: "line", source: "world", paint: { "line-color": "#a9a59b", "line-width": 0.6 } },
    ],
  };
}

/** Gaya OpenFreeMap; null kalau offline. "no-cache": gaya dari cache HTTP tanpa ubin cuma menampilkan peta kosong. */
async function tileStyle(): Promise<StyleSpecification | null> {
  try {
    const r = await fetch(STYLE, { cache: "no-cache", signal: AbortSignal.timeout(8000) });
    return r.ok ? ((await r.json()) as StyleSpecification) : null;
  } catch {
    return null;
  }
}

function dot(color: string, size: number): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.45),0 1px 5px rgba(0,0,0,.5);pointer-events:none`;
  return el;
}

type Props = {
  pin: Guess | null;
  /** Lokasi asli; terisi setelah ronde dinilai. */
  spot: Guess | null;
  /** Pin tidak boleh dipindah (sedang dinilai atau sudah dijawab). */
  locked: boolean;
  onPin: (g: Guess) => void;
  onSubmit: () => void;
};

export default function GeoMap(props: Props) {
  const { pin, spot } = props;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const latest = useRef(props);
  const [zoom, setZoom] = useState({ min: true, max: false });
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    let alive = true;
    let map: MapLibre;
    try {
      map = new MapLibre({
        container: box.current!,
        center: [0, 20],
        zoom: MIN_ZOOM,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        renderWorldCopies: false,
        dragRotate: false,
        touchPitch: false,
        // Panah dipakai untuk menggeser pin, bukan peta (lihat onKey).
        keyboard: false,
        attributionControl: { compact: true },
      });
    } catch {
      // WebGL mati atau diblokir.
      queueMicrotask(() => alive && setState("failed"));
      return () => {
        alive = false;
      };
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.getCanvas().setAttribute("aria-label", LABEL);
    map.getCanvas().style.cursor = "crosshair";

    map.on("click", (e) => {
      if (!latest.current.locked) latest.current.onPin(toPin(e.lngLat));
    });
    const onZoom = () => {
      const z = map.getZoom();
      // Batas bawah sebenarnya: peta selebar/setinggi kotak (satu dunia = 512 px di zoom 0).
      const fit = Math.log2(Math.max(map.getContainer().clientWidth, map.getContainer().clientHeight) / 512);
      setZoom({ min: z <= fit + 0.01, max: z >= MAX_ZOOM });
    };
    map.on("zoom", onZoom);
    map.on("resize", onZoom);

    const show = (s: StyleSpecification) => {
      const { pin: p, spot: q } = latest.current;
      map.setStyle(
        {
          ...s,
          sources: { ...s.sources, [LINE]: { type: "geojson", data: lineData(p, q) } },
          layers: [...s.layers, { id: LINE, type: "line", source: LINE, paint: { "line-color": "#11161c", "line-width": 2, "line-dasharray": [2, 1.5] } }],
        },
        { diff: false },
      );
      setState("ready");
    };
    void (async () => {
      const tiles = tileStyle();
      const plain = await plainStyle().catch(() => null);
      if (!alive) return;
      if (plain) show(plain);
      const full = await tiles;
      if (!alive) return;
      if (full) show(full);
      else if (!plain) setState("failed");
    })();

    return () => {
      alive = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Pin, lokasi asli, dan garis di antaranya.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const marks: Marker[] = [];
    if (pin) marks.push(new Marker({ element: dot("#e0453a", 16) }).setLngLat(pin).addTo(map));
    if (spot) marks.push(new Marker({ element: dot(GREEN, 18) }).setLngLat(spot).addTo(map));
    map.getSource<GeoJSONSource>(LINE)?.setData(lineData(pin, spot));
    return () => marks.forEach((m) => m.remove());
  }, [pin, spot]);

  // Setelah dinilai: tampilkan tebakan dan lokasi asli sekaligus (tanpa pin: lokasi asli saja, dari jauh). Ronde baru: kembali ke seluruh dunia.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !spot) return;
    const guess = latest.current.pin;
    const p = guess ?? spot;
    map.fitBounds(
      [[Math.min(p.lng, spot.lng), Math.min(p.lat, spot.lat)], [Math.max(p.lng, spot.lng), Math.max(p.lat, spot.lat)]],
      { padding: 48, maxZoom: guess ? 14 : 3 },
    );
    return () => {
      if (mapRef.current === map) map.jumpTo({ center: [0, 20], zoom: MIN_ZOOM });
    };
  }, [spot]);

  const onKey = (e: React.KeyboardEvent) => {
    const map = mapRef.current;
    // Tautan atribusi ada di dalam kotak yang sama; tombolnya jangan ikut menebak.
    if (!map || e.target !== map.getCanvas()) return;
    if (e.key === "+" || e.key === "=") return void map.zoomIn();
    if (e.key === "-") return void map.zoomOut();
    const { locked, pin: at, onPin, onSubmit } = latest.current;
    if (locked) return;
    if (e.key === "Enter") {
      e.preventDefault();
      onSubmit();
      return;
    }
    // Langkah dalam piksel, jadi makin halus saat peta diperbesar.
    const d = e.shiftKey ? 30 : 6;
    const moves: Record<string, [number, number]> = { ArrowUp: [0, -d], ArrowDown: [0, d], ArrowLeft: [-d, 0], ArrowRight: [d, 0] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    const p = map.project(at ?? map.getCenter());
    const next = toPin(map.unproject([p.x + m[0], p.y + m[1]]));
    onPin(next);
    if (!map.getBounds().contains(next)) map.panTo(next);
  };

  const onButton = (label: "+" | "−" | "⟲") => {
    const map = mapRef.current;
    if (label === "+") map?.zoomIn();
    else if (label === "−") map?.zoomOut();
    else map?.easeTo({ center: [0, 20], zoom: MIN_ZOOM });
  };

  const buttons = [
    ["+", "Perbesar", zoom.max],
    ["−", "Perkecil", zoom.min],
    ["⟲", "Reset zoom", false],
  ] as const;

  return (
    <div className="relative">
      <div ref={box} onKeyDown={onKey} className="aspect-[4/3] w-full overflow-hidden rounded-lg focus-within:ring-2 focus-within:ring-[var(--accent)]" />
      <div className="absolute right-2 top-2 flex flex-col gap-1">
        {buttons.map(([label, title, disabled]) => (
          <button
            key={label}
            type="button"
            title={title}
            aria-label={title}
            onClick={() => onButton(label)}
            disabled={disabled || state !== "ready"}
            className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--line)] bg-[var(--card)]/90 text-base leading-none text-[var(--fg)] shadow-sm transition-colors hover:border-[var(--accent)] disabled:opacity-40"
          >
            {label}
          </button>
        ))}
      </div>
      {state !== "ready" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-3 text-center text-xs text-[var(--dim)]">
          {state === "failed" ? "Peta gagal dimuat. Pastikan WebGL aktif di browser, lalu muat ulang." : "Memuat peta…"}
        </div>
      )}
    </div>
  );
}

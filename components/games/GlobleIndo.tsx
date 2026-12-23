"use client";

// Globle mode Indonesia: provinsi misteri di peta datar (SVG) yang bisa digeser dan diperbesar.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import type { FeatureCollection } from "geojson";
import { PlaceInput } from "./CountryInput";
import { GREEN, GlobleHeader, GloblePanel, MapButtons, useGloble } from "./globle-shared";
import { heatColor } from "@/lib/geo/map";
import { findProvince, loadProvinces, provinceByCode, searchProvinces, type Province, type ProvinceMap } from "@/lib/geo/provinces";
import { GLOBLE_INDO, INDO_MAX_KM } from "@/lib/globleindo";

// Ukuran peta dalam satuan viewBox.
const W = 1000;
const H = 440;
const MAX_ZOOM = 10;
/** Zoom minimal saat provinsi dipilih dari daftar tebakan. */
const FOCUS_ZOOM = 3;
/** Provinsi yang tampil lebih kecil dari ini (satuan viewBox persegi) diberi titik, mis. DKI Jakarta. */
const DOT_AREA = 230;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const color = (km: number) => heatColor(km, INDO_MAX_KM);

/** k = zoom, x/y = titik peta di tengah layar. */
type View = { k: number; x: number; y: number };
const HOME: View = { k: 1, x: W / 2, y: H / 2 };
/** Batasi zoom, dan jaga supaya layar tidak keluar dari peta. */
const fit = (k0: number, x: number, y: number): View => {
  const k = clamp(k0, 1, MAX_ZOOM);
  return { k, x: clamp(x, W / 2 / k, W - W / 2 / k), y: clamp(y, H / 2 / k, H - H / 2 / k) };
};
/** Zoom dengan titik (px, py) di viewBox tetap di tempatnya. */
const zoomAt = (v: View, f: number, px = W / 2, py = H / 2): View => {
  const k = clamp(v.k * f, 1, MAX_ZOOM);
  return fit(k, v.x + (px - W / 2) * (1 / v.k - 1 / k), v.y + (py - H / 2) * (1 / v.k - 1 / k));
};

function layout(map: ProvinceMap) {
  const all: FeatureCollection = { type: "FeatureCollection", features: [...map.shapes.values()] };
  const path = geoPath(geoMercator().fitExtent([[12, 12], [W - 12, H - 12]], all));
  return new Map([...map.shapes].map(([code, f]) => [code, { d: path(f) ?? "", c: path.centroid(f), area: path.area(f) }]));
}

export default function GlobleIndo() {
  const [map, setMap] = useState<ProvinceMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(HOME);
  const [dragging, setDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const shapes = useMemo(() => map && layout(map), [map]);

  useEffect(() => {
    let alive = true;
    loadProvinces()
      .then((m) => alive && setMap(m))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const focus = (p: Province, zoom = FOCUS_ZOOM) => {
    const s = shapes?.get(p.code);
    if (s) setView((v) => fit(Math.max(v.k, zoom), s.c[0], s.c[1]));
  };
  // Setelah menebak: geser hanya kalau peta sedang diperbesar (tanpa zoom semua provinsi sudah terlihat).
  const game = useGloble("globleindo", GLOBLE_INDO, provinceByCode, "provinsi", (p) => focus(p, 1));
  const { run, guesses } = game;

  const fills = useMemo(() => {
    const m = new Map(guesses.map((g) => [g.code, color(g.km)]));
    if (run.answer) m.set(run.answer, GREEN);
    return m;
  }, [guesses, run.answer]);

  /** Koordinat layar -> viewBox. */
  const toBox = useCallback((x: number, y: number) => {
    const m = svgRef.current?.getScreenCTM();
    return m ? { x: (x - m.e) / m.a, y: (y - m.f) / m.d } : { x: W / 2, y: H / 2 };
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toBox(e.clientX, e.clientY);
      setView((v) => zoomAt(v, Math.exp(-e.deltaY * 0.0015), p.x, p.y));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [toBox]);

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, toBox(e.clientX, e.clientY));
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const old = pointers.current.get(e.pointerId);
    if (!old) return;
    const now = toBox(e.clientX, e.clientY);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, now);
    if (other) {
      // Cubit dua jari = zoom di titik tengahnya.
      const dist = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      const f = dist(now) / dist(old);
      setView((v) => zoomAt(v, f, (now.x + other.x) / 2, (now.y + other.y) / 2));
    } else setView((v) => fit(v.k, v.x - (now.x - old.x) / v.k, v.y - (now.y - old.y) / v.k));
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    setDragging(pointers.current.size > 0);
  };

  const zoomBy = (f: number) => setView((v) => zoomAt(v, f));
  const onKey = (e: React.KeyboardEvent) => {
    const step = 80;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (e.key in moves) {
      const [dx, dy] = moves[e.key];
      setView((v) => fit(v.k, v.x + dx / v.k, v.y + dy / v.k));
    } else if (e.key === "+" || e.key === "=") zoomBy(1.4);
    else if (e.key === "-") zoomBy(1 / 1.4);
    else return;
    e.preventDefault();
  };

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(96vw,860px)]">
      <GlobleHeader sub="Makin merah, makin dekat ke provinsi misteri" run={run} />

      <div className="relative w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-sm">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          tabIndex={0}
          role="img"
          aria-label="Peta Indonesia. Seret atau panah untuk menggeser, plus/minus untuk zoom."
          className="block aspect-[3/2] w-full cursor-grab touch-none select-none rounded-xl bg-[color-mix(in_oklab,var(--accent)_13%,var(--card))] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] active:cursor-grabbing md:aspect-[25/11]"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
        >
          <g
            className={dragging ? "" : "transition-transform duration-300 ease-out motion-reduce:transition-none"}
            style={{ transform: `translate(${W / 2 - view.x * view.k}px, ${H / 2 - view.y * view.k}px) scale(${view.k})` }}
          >
            {shapes &&
              [...shapes].map(([code, s]) => {
                const fill = fills.get(code);
                return (
                  <path
                    key={code}
                    d={s.d}
                    fill={fill ?? "color-mix(in oklab, var(--dim) 38%, var(--card))"}
                    stroke="var(--card)"
                    strokeWidth={0.8}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  >
                    {/* Nama hanya untuk yang sudah ditebak / jawabannya, supaya peta tidak jadi contekan. */}
                    {fill && <title>{provinceByCode.get(code)!.name}</title>}
                  </path>
                );
              })}
            {shapes &&
              [...fills].map(([code, fill]) => {
                const s = shapes.get(code)!;
                if (s.area * view.k ** 2 >= DOT_AREA) return null;
                return (
                  <circle key={code} cx={s.c[0]} cy={s.c[1]} r={7 / view.k} fill={fill} stroke="var(--card)" strokeWidth={1} vectorEffect="non-scaling-stroke">
                    <title>{provinceByCode.get(code)!.name}</title>
                  </circle>
                );
              })}
          </g>
        </svg>
        {!map && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[var(--dim)]">
            {failed ? "Gagal memuat peta. Coba muat ulang." : "Memuat peta…"}
          </div>
        )}
        <MapButtons zoomBy={zoomBy} />
      </div>

      <GloblePanel game={game} places={provinceByCode} noun="provinsi" color={color} onFocus={focus} className="md:max-w-[480px]">
        <PlaceInput
          noun="provinsi"
          search={searchProvinces}
          find={findProvince}
          onPick={game.guess}
          exclude={game.exclude}
          disabled={game.locked}
          onError={run.setMsg}
        />
      </GloblePanel>
    </div>
  );
}

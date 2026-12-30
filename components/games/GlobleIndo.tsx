"use client";

// Globle mode Indonesia: provinsi misteri di peta datar (SVG) yang bisa digeser dan diperbesar, lalu kabupaten/kota
// misteri di provinsi yang baru ditemukan (peta pas di provinsi itu).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoBounds, geoMercator, geoPath } from "d3-geo";
import type { FeatureCollection } from "geojson";
import { PlaceInput } from "./CountryInput";
import { GREEN, GlobleHeader, GloblePanel, GlobleTimer, MapButtons, useGloble } from "./globle-shared";
import { haversineKm, heatColor } from "@/lib/geo/map";
import { findProvince, loadProvinces, provinceByCode, searchProvinces } from "@/lib/geo/provinces";
import { loadRegencies, regencyByCode, regencySearch } from "@/lib/geo/regencies";
import type { Region, RegionMap } from "@/lib/geo/regions";
import { GLOBLE_INDO, GLOBLE_KAB, INDO_MAX_KM } from "@/lib/globleindo";

// id = id game (papan peringkat). focus = zoom minimal saat wilayah dipilih dari daftar tebakan; line = tebal garis batas.
const LEVELS = {
  globleindo: { noun: "provinsi", places: provinceByCode, load: loadProvinces, verifier: GLOBLE_INDO, maxZoom: 10, focus: 3, line: 0.8 },
  globlekab: { noun: "kabupaten/kota", places: regencyByCode, load: loadRegencies, verifier: GLOBLE_KAB, maxZoom: 12, focus: 2, line: 0.8 },
};
export type IndoLevel = keyof typeof LEVELS;

// Ukuran peta dalam satuan viewBox.
const W = 1000;
const H = 440;
/** Wilayah yang tampil lebih kecil dari ini (satuan viewBox persegi) diberi titik, mis. DKI Jakarta. */
const DOT_AREA = 230;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** k = zoom, x/y = titik peta di tengah layar. */
type View = { k: number; x: number; y: number };
const HOME: View = { k: 1, x: W / 2, y: H / 2 };
/** Jaga supaya layar tidak keluar dari peta. */
const fit = (k: number, x: number, y: number): View => {
  return { k, x: clamp(x, W / 2 / k, W - W / 2 / k), y: clamp(y, H / 2 / k, H - H / 2 / k) };
};
/** Zoom dengan titik (px, py) di viewBox tetap di tempatnya. */
const zoomAt = (v: View, f: number, max: number, px = W / 2, py = H / 2): View => {
  const k = clamp(v.k * f, 1, max);
  return fit(k, v.x + (px - W / 2) * (1 / v.k - 1 / k), v.y + (py - H / 2) * (1 / v.k - 1 / k));
};

/** Peta pas di provinsi `prov` ("" = seluruh Indonesia); daerah di sekitarnya hanya latar (`around`). */
function layout(map: RegionMap, prov: string) {
  const inside: FeatureCollection = { type: "FeatureCollection", features: [...map.shapes].filter(([code]) => code.startsWith(prov)).map(([, f]) => f) };
  // Dipotong agak di luar viewBox: di layar sempit bagian atas & bawahnya ikut terlihat.
  const proj = geoMercator().fitExtent([[12, 12], [W - 12, H - 12]], inside).clipExtent([[-60, -160], [W + 60, H + 160]]);
  const path = geoPath(proj);
  const shapes = new Map<string, { d: string; c: [number, number]; area: number }>();
  const around: string[] = [];
  for (const [code, f] of map.shapes) {
    const d = path(f);
    if (!d) continue;
    if (code.startsWith(prov)) shapes.set(code, { d, c: path.centroid(f), area: path.area(f) });
    else around.push(d);
  }
  // Warna paling dingin = sejauh ujung ke ujung provinsinya, supaya bedanya tetap terlihat di provinsi kecil.
  const [[w, s], [e, n]] = geoBounds(inside);
  const maxKm = prov ? haversineKm({ lat: s, lng: w }, { lat: n, lng: e }) : INDO_MAX_KM;
  return { shapes, around, maxKm, borders: path(map.borders) ?? "" };
}

const sub = (r: Region) => r.sub ?? "";

type Props = {
  level: IndoLevel;
  /** Kode provinsi tempat kabupaten/kota misteri berada; "" di tingkat provinsi. */
  prov?: string;
  /** Ronde selesai: kode jawabannya kalau menang, null kalau menyerah. Identitas harus tetap. */
  onOver: (answer: string | null) => void;
  /** Pindah ke tingkat satunya. */
  onNext: () => void;
};

/** `level` dan `prov` tidak boleh berganti selama terpasang (pasang ulang lewat key). */
export default function GlobleIndo({ level, prov = "", onOver, onNext }: Props) {
  const { noun, places, load, verifier, maxZoom, focus: focusZoom, line } = LEVELS[level];
  const [map, setMap] = useState<RegionMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(HOME);
  const [dragging, setDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drawn = useMemo(() => map && layout(map, prov), [map, prov]);
  const { find, search } = useMemo(() => (prov ? regencySearch(prov) : { find: findProvince, search: searchProvinces }), [prov]);
  const maxKm = drawn?.maxKm ?? INDO_MAX_KM;
  const color = useCallback((km: number) => heatColor(km, maxKm), [maxKm]);
  const provName = provinceByCode.get(prov)?.name;
  const shapes = drawn?.shapes;

  useEffect(() => {
    let alive = true;
    load()
      .then((m) => alive && setMap(m))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [load]);

  const focus = (p: Region, zoom = focusZoom) => {
    const s = shapes?.get(p.code);
    if (s) setView((v) => fit(Math.max(v.k, zoom), s.c[0], s.c[1]));
  };
  // Setelah menebak: geser hanya kalau peta sedang diperbesar (tanpa zoom seluruh Indonesia sudah terlihat).
  const game = useGloble(level, verifier, places, noun, (p) => focus(p, 1), prov);
  const { run, guesses } = game;
  const { over, won, answer } = run;
  useEffect(() => {
    if (over) onOver(won ? answer : null);
  }, [over, won, answer, onOver]);

  const fills = useMemo(() => {
    const m = new Map(guesses.map((g) => [g.code, color(g.km)]));
    if (run.answer) m.set(run.answer, GREEN);
    return m;
  }, [guesses, run.answer, color]);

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
      setView((v) => zoomAt(v, Math.exp(-e.deltaY * 0.0015), maxZoom, p.x, p.y));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [toBox, maxZoom]);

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
      setView((v) => zoomAt(v, f, maxZoom, (now.x + other.x) / 2, (now.y + other.y) / 2));
    } else setView((v) => fit(v.k, v.x - (now.x - old.x) / v.k, v.y - (now.y - old.y) / v.k));
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    setDragging(pointers.current.size > 0);
  };

  const zoomBy = (f: number) => setView((v) => zoomAt(v, f, maxZoom));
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

  // Peta dasar tidak berubah saat digeser atau ditebak: elemennya dipakai ulang supaya ratusan daerah tetap mulus.
  const base = useMemo(
    () =>
      drawn && (
        <g fill="color-mix(in oklab, var(--dim) 38%, var(--card))" stroke="var(--card)" strokeWidth={line} strokeLinejoin="round">
          <path d={drawn.around.join("")} stroke="none" opacity={0.3} />
          {[...drawn.shapes].map(([code, s]) => (
            <path key={code} d={s.d} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      ),
    [drawn, line],
  );

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(96vw,860px)]">
      <GlobleHeader sub={provName ? `Cari ${noun} misteri di ${provName}` : `Makin merah, makin dekat ke ${noun} misteri`} run={run} />
      <GlobleTimer game={game} loading={!map && !failed} />

      <div className="relative w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-sm">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          tabIndex={0}
          role="img"
          aria-label={`Peta ${provName ?? "Indonesia"}. Seret atau panah untuk menggeser, plus/minus untuk zoom.`}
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
            {base}
            {/* Nama hanya untuk yang sudah ditebak / jawabannya, supaya peta tidak jadi contekan. */}
            {shapes &&
              [...fills].map(([code, fill]) => (
                <path key={code} d={shapes.get(code)!.d} fill={fill} stroke="var(--card)" strokeWidth={line} strokeLinejoin="round" vectorEffect="non-scaling-stroke">
                  <title>{places.get(code)!.name}</title>
                </path>
              ))}
            {/* Batas provinsi lebih tebal, penunjuk arah di peta kabupaten. */}
            {drawn && <path d={drawn.borders} fill="none" stroke="var(--card)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
            {shapes &&
              [...fills].map(([code, fill]) => {
                const s = shapes.get(code)!;
                if (s.area * view.k ** 2 >= DOT_AREA) return null;
                return (
                  <circle key={code} cx={s.c[0]} cy={s.c[1]} r={7 / view.k} fill={fill} stroke="var(--card)" strokeWidth={1} vectorEffect="non-scaling-stroke">
                    <title>{places.get(code)!.name}</title>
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

      <GloblePanel game={game} places={places} noun={noun} color={color} onFocus={focus} className="md:max-w-[480px]"
        next={
          prov
            ? { text: "Tebak provinsi berikutnya", go: onNext, only: true }
            : won && answer
              ? { text: `Lanjut: kabupaten/kota di ${provinceByCode.get(answer)!.name}`, go: onNext }
              : undefined
        }
      >
        <PlaceInput
          noun={noun}
          search={search}
          find={find}
          sub={prov ? undefined : sub}
          onPick={game.guess}
          exclude={game.exclude}
          disabled={game.locked}
          onError={run.setMsg}
        />
      </GloblePanel>
    </div>
  );
}

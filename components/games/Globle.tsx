"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { geoDistance, geoOrthographic, geoPath } from "d3-geo";
import CountryInput from "./CountryInput";
import GlobleIndo, { type IndoLevel } from "./GlobleIndo";
import { GREEN, GlobleHeader, GloblePanel, GlobleTimer, MapButtons, useGloble } from "./globle-shared";
import { byCode, type Country } from "@/lib/geo/countries";
import { provinceByCode } from "@/lib/geo/provinces";
import { heatColor, loadWorld, loadWorldLite, type World } from "@/lib/geo/map";
import { GLOBLE, type Guess } from "@/lib/globle";
import { store } from "@/lib/storage";

const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
/** Negara sekecil ini (km²) juga diberi titik supaya tetap terlihat di globe. */
const DOT_AREA = 8000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type Data = { world: World | null; lite: World | null; guesses: Guess[]; code: string | null; reveal: boolean };

type Mode = "globle" | IndoLevel;
const MODES: [Mode, string][] = [
  ["globle", "Dunia"],
  ["globleindo", "Indonesia"],
];
const INDO_LEVELS: [Mode, string][] = [
  ["globleindo", "Provinsi"],
  ["globlekab", "Kabupaten/Kota"],
];
const MODE_KEY = "globle-mode";
/** Provinsi yang sudah ditemukan dan kabupaten/kotanya belum dimainkan; kosong = tingkat kabupaten terkunci. */
const PROV_KEY = "globle-prov";
const readProv = () => {
  const p = store.get(PROV_KEY) ?? "";
  return provinceByCode.has(p) ? p : "";
};

function Pills({ label, items, active, onPick, small, locked }: { label: string; items: [Mode, string][]; active: Mode; onPick: (m: Mode) => void; small?: boolean; locked?: Mode }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-full border border-[var(--line)] bg-[var(--card)] p-1 ${small ? "text-xs" : "text-sm"}`}>
      {items.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={active === id}
          disabled={locked === id}
          title={locked === id ? "Temukan provinsinya dulu" : undefined}
          onClick={() => onPick(id)}
          className={`rounded-full font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${small ? "px-4 py-1" : "px-5 py-1.5"} ${
            active === id ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--dim)] enabled:hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-50"
          }`}
        >
          {text}
          {locked === id && " 🔒"}
        </button>
      ))}
    </div>
  );
}

/** Globle: negara di globe, atau provinsi lalu kabupaten/kotanya di peta Indonesia. Tiap mode punya ronde dan papan sendiri. */
export default function Globle({ onBoard }: { onBoard?: (game: string | null) => void }) {
  const [prov, setProv] = useState(readProv);
  const [mode, setMode] = useState<Mode>(() => {
    const m = store.get(MODE_KEY);
    if (m === "globlekab" && readProv()) return m;
    return m === "globleindo" || m === "globlekab" ? "globleindo" : "globle";
  });
  const pick = (m: Mode) => {
    setProv(readProv());
    setMode(m);
    store.set(MODE_KEY, m);
  };
  const onProvince = useCallback((code: string | null) => {
    if (!code) return;
    store.set(PROV_KEY, code);
    setProv(code);
  }, []);
  // Satu provinsi = satu ronde kabupaten. `prov` baru dikosongkan saat pindah mode, supaya hasilnya tetap tampil.
  const onRegency = useCallback(() => store.set(PROV_KEY, ""), []);
  useEffect(() => {
    onBoard?.(mode);
    return () => onBoard?.(null);
  }, [mode, onBoard]);

  return (
    <div className="flex flex-col items-center gap-4">
      <Pills label="Mode Globle" items={MODES} active={mode === "globle" ? mode : "globleindo"} onPick={(m) => (m === "globle") !== (mode === "globle") && pick(m)} />
      {mode === "globle" ? (
        <GlobleWorld />
      ) : (
        <>
          <Pills small label="Tingkat wilayah" items={INDO_LEVELS} active={mode} onPick={(m) => m !== mode && pick(m)} locked={prov ? undefined : "globlekab"} />
          {!prov && <p className="-mt-2 text-xs text-[var(--dim)]">Temukan provinsinya dulu untuk membuka kabupaten/kotanya.</p>}
          {mode === "globlekab" ? (
            <GlobleIndo key={prov} level={mode} prov={prov} onOver={onRegency} onNext={() => pick("globleindo")} />
          ) : (
            <GlobleIndo key="provinsi" level={mode} onOver={onProvince} onNext={() => pick("globlekab")} />
          )}
        </>
      )}
    </div>
  );
}

function GlobleWorld() {
  const [world, setWorld] = useState<World | null>(null);
  const [lite, setLite] = useState<World | null>(null);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const data = useRef<Data>({ world: null, lite: null, guesses: [], code: null, reveal: false });
  const view = useRef({ rot: [-118, 0] as [number, number], zoom: 1 });
  const frame = useRef(0);
  const anim = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; rot: [number, number]; dist: number; zoom: number } | null>(null);

  // ---------- gambar globe (canvas, dibaca dari ref supaya drag tidak memicu render React) ----------
  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const size = cv.clientWidth;
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(size * dpr);
    if (cv.width !== px || cv.height !== px) {
      cv.width = px;
      cv.height = px;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const css = getComputedStyle(cv);
    const v = (n: string) => css.getPropertyValue(n).trim() || "#888";
    const card = v("--card");
    const { rot, zoom } = view.current;
    const scale = (size / 2 - 3) * zoom;
    const proj = geoOrthographic().translate([size / 2, size / 2]).scale(scale).rotate(rot).clipAngle(90).precision(0.4);
    const path = geoPath(proj, ctx);
    const sphere = { type: "Sphere" } as const;

    // Laut: kartu + semburat aksen.
    ctx.beginPath();
    path(sphere);
    ctx.fillStyle = card;
    ctx.fill();
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = v("--accent");
    ctx.fill();
    ctx.globalAlpha = 1;

    const { world: w50, lite: w110, guesses: list, code: ans, reveal } = data.current;
    const base = w110 ?? w50;
    if (base) {
      ctx.beginPath();
      for (const f of base.shapes.values()) path(f);
      for (const f of base.others) path(f);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = v("--dim");
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.5;
      ctx.strokeStyle = card;
      ctx.stroke();
    }

    if (w50) {
      const center: [number, number] = [-rot[0], -rot[1]];
      const paint = (c: string, color: string) => {
        const f = w50.shapes.get(c);
        const info = byCode.get(c);
        if (!f || !info) return;
        ctx.beginPath();
        path(f);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 0.6;
        ctx.strokeStyle = card;
        ctx.stroke();
        // Negara kecil: titik penanda di tengahnya.
        if (info.area < DOT_AREA && geoDistance([info.lng, info.lat], center) < Math.PI / 2 - 0.02) {
          const p = proj([info.lng, info.lat]);
          if (!p) return;
          ctx.beginPath();
          ctx.arc(p[0], p[1], 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      };
      // Yang jauh dulu, supaya yang dekat (lebih penting) tergambar di atas.
      for (let i = list.length - 1; i >= 0; i--) {
        const g = list[i];
        paint(g.code, g.code === ans ? GREEN : heatColor(g.km));
      }
      if (reveal && ans && !list.some((g) => g.code === ans)) paint(ans, GREEN);
    }

    ctx.beginPath();
    path(sphere);
    ctx.lineWidth = 1;
    ctx.strokeStyle = v("--line");
    ctx.stroke();
  }, []);

  const requestDraw = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      draw();
    });
  }, [draw]);

  const flyTo = useCallback(
    (c: Country) => {
      cancelAnimationFrame(anim.current);
      const from = [...view.current.rot] as [number, number];
      const dl = ((((-c.lng - from[0]) % 360) + 540) % 360) - 180; // jalur terpendek
      const dp = clamp(-c.lat, -80, 80) - from[1];
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / 850);
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        view.current.rot = [from[0] + dl * e, from[1] + dp * e];
        draw();
        anim.current = t < 1 ? requestAnimationFrame(step) : 0;
      };
      anim.current = requestAnimationFrame(step);
    },
    [draw],
  );

  const game = useGloble("globle", GLOBLE, byCode, "negara", flyTo);
  const { run, guesses } = game;
  const { over, answer: code } = run;

  useEffect(() => {
    data.current = { world, lite, guesses, code, reveal: over };
    requestDraw();
  }, [world, lite, guesses, code, over, requestDraw]);

  // Ukuran kanvas & ganti tema -> gambar ulang. Bersihkan semua frame saat unmount.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ro = new ResizeObserver(() => requestDraw());
    ro.observe(cv);
    const mo = new MutationObserver(() => requestDraw());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      view.current.zoom = clamp(view.current.zoom * Math.exp(-e.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
      requestDraw();
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      mo.disconnect();
      cv.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(anim.current);
      frame.current = 0;
      anim.current = 0;
    };
  }, [requestDraw]);

  // ---------- data & soal ----------
  useEffect(() => {
    let alive = true;
    loadWorldLite()
      .then((w) => alive && setLite(w))
      .catch(() => {});
    loadWorld()
      .then((w) => alive && setWorld(w))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  // ---------- interaksi globe ----------
  const startGesture = () => {
    const pts = [...pointers.current.values()];
    const [a, b] = pts;
    gesture.current = {
      x: a.x,
      y: a.y,
      rot: [...view.current.rot],
      dist: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
      zoom: view.current.zoom,
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    cancelAnimationFrame(anim.current);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const cv = canvasRef.current;
    if (!g || !cv) return;
    const pts = [...pointers.current.values()];
    if (pts.length >= 2 && g.dist > 0) {
      // Cubit dua jari = zoom.
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      view.current.zoom = clamp((g.zoom * d) / g.dist, MIN_ZOOM, MAX_ZOOM);
    } else {
      const deg = 180 / Math.PI / ((cv.clientWidth / 2) * view.current.zoom);
      view.current.rot = [g.rot[0] + (pts[0].x - g.x) * deg, clamp(g.rot[1] - (pts[0].y - g.y) * deg, -90, 90)];
    }
    requestDraw();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) startGesture();
    else gesture.current = null;
  };

  const zoomBy = (f: number) => {
    view.current.zoom = clamp(view.current.zoom * f, MIN_ZOOM, MAX_ZOOM);
    requestDraw();
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = 12 / view.current.zoom;
    const [l, p] = view.current.rot;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [l + step, p],
      ArrowRight: [l - step, p],
      ArrowUp: [l, clamp(p - step, -90, 90)],
      ArrowDown: [l, clamp(p + step, -90, 90)],
    };
    if (e.key in moves) {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      view.current.rot = moves[e.key];
      requestDraw();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomBy(1.4);
    } else if (e.key === "-") {
      e.preventDefault();
      zoomBy(1 / 1.4);
    }
  };

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(96vw,860px)]">
      <GlobleHeader sub="Makin merah, makin dekat ke negara misteri" run={run} />
      <GlobleTimer game={game} loading={!world && !failed} />

      <div className="flex w-full flex-col gap-3 md:flex-row md:items-start">
        <div className="relative w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-sm md:flex-1">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="img"
            aria-label="Globe. Seret untuk memutar, panah untuk memutar, plus/minus untuk zoom."
            className="block aspect-square w-full cursor-grab touch-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] active:cursor-grabbing"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey}
          />
          {!world && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[var(--dim)]">
              {failed ? "Gagal memuat peta. Coba muat ulang." : "Memuat peta…"}
            </div>
          )}
          <MapButtons zoomBy={zoomBy} />
        </div>

        <GloblePanel game={game} places={byCode} noun="negara" color={heatColor} onFocus={flyTo} className="md:w-72">
          <CountryInput onPick={game.guess} exclude={game.exclude} disabled={game.locked} onError={run.setMsg} />
        </GloblePanel>
      </div>
    </div>
  );
}

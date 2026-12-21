"use client";

// GeoGuesser: 5 ronde menebak lokasi foto landmark di peta dunia. Klik peta
// untuk menaruh pin (atau pakai tombol panah), lalu tekan Tebak. Poin ronde =
// 5000 saat tepat, menyusut makin jauh.
import { useCallback, useEffect, useRef, useState } from "react";
import { geoEquirectangular, geoPath } from "d3-geo";
import { fire } from "@/lib/confetti";
import { byCode } from "@/lib/geo/countries";
import { loadWorldLite, type World } from "@/lib/geo/map";
import {
  MAX_ROUND_POINTS,
  MAX_TOTAL,
  ROUNDS,
  commonsPage,
  fmtCoord,
  placesFromSeed,
  scoreGuess,
  totalPoints,
  type Answer,
  type Guess,
  type Place,
} from "@/lib/geoguesser";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";

const GREEN = "#22a55a";
const SPHERE = { type: "Sphere" } as const;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const GAME = "geoguesser";

/** Peta bisa digeser & di-zoom: skala k dan geseran (x, y) dalam piksel. */
type View = { zoom: number; x: number; y: number };

type CanvasData = { world: World | null; pin: Guess | null; answer: Answer | null; place: Place | null };

/** Proyeksi ekuirektangular yang pas di kotak w x h. */
const projectionFor = (w: number, h: number) => geoEquirectangular().fitExtent([[0, 0], [w, h]], SPHERE);

export default function GeoGuesser() {
  const [world, setWorld] = useState<World | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [i, setI] = useState(0);
  const [pin, setPin] = useState<Guess | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [imgError, setImgError] = useState(false);
  const [failed, setFailed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);
  const data = useRef<CanvasData>({ world: null, pin: null, answer: null, place: null });
  const view = useRef<View>({ zoom: 1, x: 0, y: 0 });
  const pan = useRef<{ id: number; x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const [zoom, setZoom] = useState(1);
  // Tiket permainan: 5 tempat = placesFromSeed(ticket.seed); server menghitung ulang poin dari pin.
  const ticket = useRef<RunTicket>(localTicket(GAME));
  const req = useRef(0);

  /** Jaga peta tetap menutup kanvas: geseran dibatasi oleh ukuran peta yang sudah diskalakan. */
  const clampView = (w: number, h: number) => {
    const v = view.current;
    v.x = clamp(v.x, w - w * v.zoom, 0);
    v.y = clamp(v.y, h - h * v.zoom, 0);
    setZoom(v.zoom);
  };

  const done = !!places && i >= ROUNDS;
  const place = places && i < ROUNDS ? places[i] : null;
  const answer = answers[i] ?? null;
  const total = totalPoints(answers);
  const countryName = place ? byCode.get(place.country)?.name ?? place.country : "";

  // ---------- gambar peta (canvas) ----------
  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(w * dpr);
    const py = Math.round(h * dpr);
    if (cv.width !== px || cv.height !== py) {
      cv.width = px;
      cv.height = py;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const css = getComputedStyle(cv);
    const v = (n: string) => css.getPropertyValue(n).trim() || "#888";

    const proj = projectionFor(w, h);
    const path = geoPath(proj, ctx);
    const { zoom: k, x: ox, y: oy } = view.current;

    // Benua, laut, dan garis tepi digambar di dalam transform (zoom + geser).
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(k, k);

    // Laut.
    ctx.beginPath();
    path(SPHERE);
    ctx.fillStyle = v("--card");
    ctx.fill();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = v("--accent");
    ctx.fill();
    ctx.globalAlpha = 1;

    const { world: base, pin: dot, answer: hit } = data.current;
    if (base) {
      ctx.beginPath();
      for (const f of base.shapes.values()) path(f);
      for (const f of base.others) path(f);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = v("--dim");
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.4 / k;
      ctx.strokeStyle = v("--card");
      ctx.stroke();
    }

    ctx.beginPath();
    path(SPHERE);
    ctx.lineWidth = 1 / k;
    ctx.strokeStyle = v("--line");
    ctx.stroke();
    ctx.restore();

    // Penanda digambar di luar transform supaya ukurannya tetap sama saat zoom.
    // proj mengembalikan null untuk titik di luar area proyeksi.
    const at = (g: Guess): [number, number] | null => {
      const p = proj([g.lng, g.lat]);
      return p ? [ox + k * p[0], oy + k * p[1]] : null;
    };
    const marker = (p: [number, number], color: string, r: number) => {
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = v("--card");
      ctx.stroke();
    };

    if (hit) {
      const a = at(hit);
      if (!a) return;
      const b = data.current.place ? at(data.current.place) : a;
      if (!b) return;
      // Garis tebakan -> jawaban.
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = v("--dim");
      ctx.stroke();
      ctx.setLineDash([]);
      marker(a, v("--fg"), 4);
      marker(b, GREEN, 5.5);
    } else if (dot) {
      const p = at(dot);
      if (!p) return;
      // Bidik: dua garis silang + cincin.
      ctx.strokeStyle = v("--accent");
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p[0] - 8, p[1]);
      ctx.lineTo(p[0] + 8, p[1]);
      ctx.moveTo(p[0], p[1] - 8);
      ctx.lineTo(p[0], p[1] + 8);
      ctx.stroke();
      marker(p, v("--accent"), 3.5);
    }
  }, []);

  const requestDraw = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      draw();
    });
  }, [draw]);

  useEffect(() => {
    data.current = { world, pin, answer, place };
    requestDraw();
  }, [world, pin, answer, place, requestDraw]);

  // Ukuran kanvas & tema berubah -> gambar ulang. Bersihkan frame saat unmount.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ro = new ResizeObserver(() => requestDraw());
    ro.observe(cv);
    const mo = new MutationObserver(() => requestDraw());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    // Zoom pakai roda mouse/trackpad, berpusat di kursor. Listener manual
    // karena React menandai wheel sebagai passive.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = cv.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const k = view.current.zoom;
      // Titik peta di bawah kursor harus tetap di bawah kursor setelah zoom.
      const px = (cx - view.current.x) / k;
      const py = (cy - view.current.y) / k;
      const k2 = clamp(k * Math.exp(-e.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
      view.current.zoom = k2;
      view.current.x = cx - px * k2;
      view.current.y = cy - py * k2;
      clampView(rect.width, rect.height);
      requestDraw();
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      mo.disconnect();
      cv.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [requestDraw]);

  /** Permainan baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, tidak dikirim). */
  const deal = useCallback(async () => {
    const id = ++req.current;
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    setPlaces(placesFromSeed(t.seed));
  }, []);

  // Soal & peta dimuat setelah mount (Math.random saat render = hydration mismatch).
  useEffect(() => {
    let alive = true;
    void deal();
    loadWorldLite()
      .then((w) => alive && setWorld(w))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [deal]);

  const submit = () => {
    if (!place || !pin || answer) return;
    const a = scoreGuess(place, pin);
    setAnswers((prev) => {
      const next = [...prev];
      next[i] = a;
      return next;
    });
    if (a.points >= 4500) void fire(false, () => {});
  };

  const next = () => {
    if (!places || i >= ROUNDS) return;
    if (i + 1 >= ROUNDS) {
      // Skor total dikirim sekali, saat ronde terakhir selesai.
      // Server menghitung ulang poin dari pin ini (lib/runs/games/geoguesser.ts).
      void submitRun(ticket.current, { pins: answers.map((a) => [a.lat, a.lng]) });
      setI(ROUNDS);
      return;
    }
    setI(i + 1);
    setPin(null);
    setImgError(false);
  };

  const restart = () => {
    setPlaces(null);
    void deal();
    setI(0);
    setPin(null);
    setAnswers([]);
    setImgError(false);
    resetZoom();
  };

  /** Seret = geser peta; klik tanpa geseran = taruh pin. */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pan.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      vx: view.current.x,
      vy: view.current.y,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pan.current;
    if (!p || e.pointerId !== p.id) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    // Ambang 4 px: cukup untuk membedakan klik penempatan pin dari geseran.
    if (!p.moved && Math.hypot(dx, dy) > 4) p.moved = true;
    if (!p.moved) return;
    view.current.x = p.vx + dx;
    view.current.y = p.vy + dy;
    clampView(e.currentTarget.clientWidth, e.currentTarget.clientHeight);
    requestDraw();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pan.current;
    if (!p || e.pointerId !== p.id) return;
    pan.current = null;
    if (p.moved) return;
    if (!place || answer) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const k = view.current.zoom;
    const proj = projectionFor(rect.width, rect.height);
    const q = proj.invert?.([
      (e.clientX - rect.left - view.current.x) / k,
      (e.clientY - rect.top - view.current.y) / k,
    ]);
    if (!q) return;
    setPin({ lat: clamp(q[1], -85, 85), lng: clamp(q[0], -180, 180) });
  };

  /** Zoom lewat tombol (juga di layar sentuh tanpa cubit). */
  const zoomBy = (f: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    const k = view.current.zoom;
    const k2 = clamp(k * f, MIN_ZOOM, MAX_ZOOM);
    // Pertahankan titik tengah peta.
    const cx = w / 2;
    const cy = h / 2;
    const px = (cx - view.current.x) / k;
    const py = (cy - view.current.y) / k;
    view.current.zoom = k2;
    view.current.x = cx - px * k2;
    view.current.y = cy - py * k2;
    clampView(w, h);
    requestDraw();
  };

  const resetZoom = () => {
    view.current = { zoom: 1, x: 0, y: 0 };
    setZoom(1);
    requestDraw();
  };

  const onMapKey = (e: React.KeyboardEvent) => {
    if (!place || answer) return;
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
      return;
    }
    const d = e.shiftKey ? 10 : 4;
    const moves: Record<string, [number, number]> = {
      ArrowUp: [d, 0],
      ArrowDown: [-d, 0],
      ArrowLeft: [0, -d],
      ArrowRight: [0, d],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    const base = pin ?? { lat: 0, lng: 0 };
    setPin({
      lat: clamp(base.lat + m[0], -85, 85),
      lng: ((((base.lng + m[1]) % 360) + 540) % 360) - 180,
    });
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

      {done && places ? (
        <div className="flex w-full flex-col gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
          <div className="text-center">
            <div className="text-sm text-[var(--dim)]">Skor akhir</div>
            <div className="font-display text-3xl text-[var(--fg)]">{total.toLocaleString("id-ID")}</div>
            <div className="text-xs text-[var(--dim)]">dari maksimum {MAX_TOTAL.toLocaleString("id-ID")} poin</div>
          </div>
          <ol className="mt-1 flex flex-col gap-1 text-sm">
            {answers.map((a, k) => (
              <li key={places[k].id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-2.5 py-1.5">
                <span className="min-w-0 truncate text-[var(--fg)]">{places[k].name}</span>
                <span className="shrink-0 tabular-nums text-[var(--dim)]">
                  {Math.round(a.km).toLocaleString("id-ID")} km · <b className="text-[var(--fg)]">+{a.points}</b>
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
          <div className="flex w-full flex-col gap-3 md:flex-row md:items-start">
            <div className="relative w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] md:flex-1">
              {place ? (
                // Foto eksternal (Wikimedia Commons), bukan aset lokal.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={place.photo}
                  alt="Foto tempat misteri"
                  width={960}
                  height={640}
                  onError={() => setImgError(true)}
                  onLoad={() => setImgError(false)}
                  className="block aspect-[4/3] w-full object-cover"
                />
              ) : (
                <div className="grid aspect-[4/3] w-full place-items-center text-sm text-[var(--dim)]">Memuat foto…</div>
              )}
              {imgError && (
                <div className="absolute inset-0 grid place-items-center bg-[var(--card)]/90 p-4 text-center text-sm text-[var(--dim)]">
                  Foto gagal dimuat. Kamu masih bisa menebak dari namanya nanti — atau coba muat ulang halaman.
                </div>
              )}
              {answer && place && (
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-8 text-white">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{place.name}</div>
                    <div className="truncate text-[11px] text-white/80">
                      {countryName} · <a className="underline" href={commonsPage(place.photo)} target="_blank" rel="noopener noreferrer">Foto: Wikimedia</a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex w-full flex-col gap-2 md:w-[min(46vw,420px)]">
              <div className="relative rounded-2xl border border-[var(--line)] bg-[var(--card)] p-1.5 shadow-sm">
                <canvas
                  ref={canvasRef}
                  tabIndex={0}
                  role="img"
                  aria-label="Peta dunia. Klik untuk menaruh pin, seret untuk menggeser, gulir untuk zoom, panah untuk menggeser pin, Enter untuk menebak."
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={() => {
                    pan.current = null;
                  }}
                  onKeyDown={onMapKey}
                  className="block aspect-[2/1] w-full cursor-crosshair touch-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                />
                {/* Kontrol zoom: roda mouse, cubit dua jari, atau tombol ini. */}
                <div className="absolute right-3 top-3 flex flex-col gap-1">
                  {(
                    [
                      ["+", 1.5, "Perbesar"],
                      ["−", 1 / 1.5, "Perkecil"],
                      ["⟲", 0, "Reset zoom"],
                    ] as const
                  ).map(([label, f, title]) => (
                    <button
                      key={label}
                      type="button"
                      title={title}
                      aria-label={title}
                      onClick={() => (f === 0 ? resetZoom() : zoomBy(f))}
                      disabled={f !== 0 && (f > 1 ? zoom >= MAX_ZOOM : zoom <= MIN_ZOOM)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--line)] bg-[var(--card)]/90 text-base leading-none text-[var(--fg)] shadow-sm transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!world && !failed && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-[var(--dim)]">Memuat peta…</div>
                )}
                {failed && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center px-3 text-center text-xs text-[var(--dim)]">
                    Peta gagal dimuat. Coba muat ulang.
                  </div>
                )}
              </div>

              {answer && place ? (
                <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-sm">
                  <div className="text-[var(--fg)]">
                    Tebakanmu <b>{Math.round(answer.km).toLocaleString("id-ID")} km</b> dari lokasi aslinya.
                  </div>
                  <div className="text-xs text-[var(--dim)]">
                    {place.name} — {countryName} · {fmtCoord(place.lat, place.lng)}
                  </div>
                  <div className="font-display text-lg text-[var(--accent)]">+{answer.points} poin</div>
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
                    onClick={submit}
                    disabled={!pin}
                    className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
                  >
                    Tebak lokasi
                  </button>
                  <p className="text-[11px] text-[var(--dim)]">
                    Seret peta untuk menggeser, gulir (atau tombol +/−) untuk zoom. Papan ketik: panah menggeser pin (Shift =
                    jauh), Enter menebak.
                  </p>
                </div>
              )}
            </div>
          </div>

          <p className="min-h-5 w-full text-sm text-[var(--dim)]" aria-live="polite">
            {answer
              ? ""
              : pin
                ? "Pin siap. Tekan “Tebak lokasi” kalau sudah yakin."
                : "Tempatkan pin di peta, lalu tekan “Tebak lokasi”."}
          </p>
        </>
      )}
    </div>
  );
}

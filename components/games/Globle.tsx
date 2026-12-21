"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoDistance, geoOrthographic, geoPath } from "d3-geo";
import CountryInput from "./CountryInput";
import { fire } from "@/lib/confetti";
import { byCode, type Country } from "@/lib/geo/countries";
import { heatColor, loadWorld, loadWorldLite, type World } from "@/lib/geo/map";
import { savedTicket } from "@/lib/geo/run";
import { addGuess, globleAnswer, kmLabel, type Guess } from "@/lib/globle";
import { getTicket, localTicket, submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import { parseSaved } from "@/lib/worldle";

const WINS_KEY = "globle-wins";
const BEST_KEY = "globle-best";
const GAME_KEY = "globle-game";
const GREEN = "#22a55a";
const GAME = "globle";
const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
/** Negara sekecil ini (km²) juga diberi titik supaya tetap terlihat di globe. */
const DOT_AREA = 8000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type Data = { world: World | null; lite: World | null; guesses: Guess[]; code: string | null; reveal: boolean };

export default function Globle() {
  const [world, setWorld] = useState<World | null>(null);
  const [lite, setLite] = useState<World | null>(null);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]); // urutan kronologis
  const [guesses, setGuesses] = useState<Guess[]>([]); // terurut terdekat
  const [gaveUp, setGaveUp] = useState(false);
  const [wins, setWins] = useState(0);
  const [best, setBest] = useState(0);
  const [msg, setMsg] = useState("");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const data = useRef<Data>({ world: null, lite: null, guesses: [], code: null, reveal: false });
  const view = useRef({ rot: [-118, 0] as [number, number], zoom: 1 });
  const frame = useRef(0);
  const anim = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; rot: [number, number]; dist: number; zoom: number } | null>(null);
  // Tiket ronde: soal = globleAnswer(ticket.seed) supaya server bisa memeriksa tebakan.
  const ticket = useRef<RunTicket>(localTicket(GAME));
  const req = useRef(0);

  const target = code ? byCode.get(code) ?? null : null;
  const won = !!code && order.includes(code);
  const over = won || gaveUp;
  const exclude = useMemo(() => new Set(order), [order]);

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
  // Soal baru menunggu tiket server sebentar (offline/timeout -> tiket lokal, ronde tidak dikirim).
  const newGame = useCallback(async () => {
    const id = ++req.current;
    setCode(null);
    setOrder([]);
    setGuesses([]);
    setGaveUp(false);
    setMsg("");
    const t = await getTicket(GAME);
    if (id !== req.current) return;
    ticket.current = t;
    const c = globleAnswer(t.seed);
    setCode(c);
    store.set(GAME_KEY, JSON.stringify({ code: c, guesses: [], ticket: t }));
  }, []);

  useEffect(() => {
    let alive = true;
    loadWorldLite()
      .then((w) => alive && setLite(w))
      .catch(() => {});
    loadWorld()
      .then((w) => {
        if (!alive) return;
        setWorld(w);
        setWins(Number(store.get(WINS_KEY)) || 0);
        setBest(Number(store.get(BEST_KEY)) || 0);
        const raw = store.get(GAME_KEY);
        const saved = parseSaved(raw, (c) => byCode.has(c));
        // Permainan yang sudah menang tidak dipulihkan (menghindari skor ganda).
        if (saved && w.shapes.has(saved.code) && !saved.guesses.includes(saved.code)) {
          // Tiket hanya dipakai lagi kalau cocok dengan soalnya; kalau tidak, ronde ini tidak dikirim.
          const t = savedTicket(raw, GAME);
          ticket.current = t && globleAnswer(t.seed) === saved.code ? t : localTicket(GAME);
          const list = saved.guesses.reduce<Guess[]>((l, g) => addGuess(w, l, g, saved.code), []);
          setCode(saved.code);
          setOrder(saved.guesses);
          setGuesses(list);
          const last = byCode.get(saved.guesses[saved.guesses.length - 1] ?? "");
          if (last) flyTo(last);
        } else void newGame();
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [flyTo, newGame]);

  const guess = (c: Country) => {
    if (!world || !target || over) return;
    if (order.includes(c.code)) return setMsg(`${c.name} sudah ditebak`);
    const nextOrder = [...order, c.code];
    const list = addGuess(world, guesses, c.code, target.code);
    setOrder(nextOrder);
    setGuesses(list);
    flyTo(c);
    if (c.code === target.code) {
      store.set(GAME_KEY, "");
      const w = wins + 1;
      const b = best ? Math.min(best, nextOrder.length) : nextOrder.length;
      setWins(w);
      setBest(b);
      store.set(WINS_KEY, String(w));
      store.set(BEST_KEY, String(b));
      void submitRun(ticket.current, { guesses: nextOrder });
      setMsg(`Benar! ${target.name} ketemu dalam ${nextOrder.length} tebakan.`);
      void fire(false, () => {});
      return;
    }
    store.set(GAME_KEY, JSON.stringify({ code: target.code, guesses: nextOrder, ticket: ticket.current }));
    const km = list.find((g) => g.code === c.code)!.km;
    setMsg(km < 1 ? `${c.name} berbatasan dengan negara misteri!` : `${c.name}: ${kmLabel(km, false)} dari negara misteri`);
  };

  const giveUp = () => {
    if (!target || over) return;
    setGaveUp(true);
    store.set(GAME_KEY, "");
    setMsg(`Jawabannya: ${target.name}`);
    flyTo(target);
  };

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

  const latest = order[order.length - 1];
  const btn = "rounded-lg border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--accent)]";

  return (
    <div className="flex w-[min(94vw,480px)] flex-col items-center gap-3 md:w-[min(96vw,860px)]">
      <div className="flex w-full items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Globle</div>
          <div className="text-xs text-[var(--dim)]">Makin merah, makin dekat ke negara misteri</div>
        </div>
        <div className="text-right text-xs text-[var(--dim)]">
          Menang <b className="font-display text-sm text-[var(--fg)]">{wins}</b>
          {best > 0 && (
            <>
              {" · "}Terbaik <b className="font-display text-sm text-[var(--fg)]">{best}</b>
            </>
          )}
        </div>
      </div>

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
          <div className="absolute bottom-3 right-3 flex flex-col gap-1">
            <button type="button" onClick={() => zoomBy(1.4)} aria-label="Perbesar" className={`${btn} h-8 w-8 text-lg leading-none`}>
              +
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.4)} aria-label="Perkecil" className={`${btn} h-8 w-8 text-lg leading-none`}>
              −
            </button>
          </div>
        </div>

        <div className="flex w-full flex-col gap-2 md:w-72">
          {over && target ? (
            <div className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 text-center">
              <div className="text-sm text-[var(--dim)]">{won ? `Ketemu dalam ${order.length} tebakan!` : "Jawabannya:"}</div>
              <div className="font-display text-xl text-[var(--fg)]">{target.name}</div>
              <button
                type="button"
                onClick={() => void newGame()}
                className="mt-1 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
              >
                Main lagi
              </button>
            </div>
          ) : (
            <CountryInput onPick={guess} exclude={exclude} disabled={!target || !world} onError={setMsg} />
          )}

          <p className="min-h-5 text-sm text-[var(--dim)]" aria-live="polite">
            {msg || (target && !over ? (order.length ? `${order.length} tebakan` : "Tebak negara mana saja untuk mulai") : world && !code ? "Menyiapkan soal…" : "")}
          </p>

          {guesses.length > 0 && (
            <ol className="flex max-h-72 flex-col gap-1 overflow-auto pr-1 text-left" aria-label="Tebakan, terdekat di atas">
              {guesses.map((g) => {
                const c = byCode.get(g.code)!;
                const hit = g.code === code;
                return (
                  <li key={g.code}>
                    <button
                      type="button"
                      onClick={() => flyTo(c)}
                      title="Putar globe ke negara ini"
                      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${
                        g.code === latest ? "border-[var(--accent)]" : "border-[var(--line)]"
                      } bg-[var(--card)] text-[var(--fg)]`}
                    >
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-[var(--line)]" style={{ background: hit ? GREEN : heatColor(g.km) }} />
                      <span className="min-w-0 flex-1 truncate text-left">{c.name}</span>
                      <span className="shrink-0 tabular-nums text-[var(--dim)]">{kmLabel(g.km, hit)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          {!over && target && (
            <button type="button" onClick={giveUp} className={`${btn} self-start px-3 py-1.5 text-xs text-[var(--dim)]`}>
              Menyerah
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

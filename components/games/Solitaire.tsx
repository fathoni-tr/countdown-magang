"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { fire } from "@/lib/confetti";
import { getTicket, stepRun, submitRun, type RunTicket } from "@/lib/player";
import { stepError } from "@/lib/stepError";
import { store } from "@/lib/storage";
import {
  AUTO,
  MAX_SEALED_MOVES,
  RANK_LABEL,
  SUITS,
  UNDO,
  allFaceUp,
  autoFinish,
  autoMoveTarget,
  canMove,
  color,
  deal,
  drawScore,
  drawStock,
  encodeMove,
  findHint,
  firstFoundationMove,
  foundationPile,
  getRun,
  isHidden,
  isWon,
  moveCard,
  moveScore,
  revealCards,
  timePenalty,
  viewGame,
  winBonus,
  type Card,
  type Dst,
  type Game,
  type Loc,
  type SolFeedback,
  type Suit,
} from "@/lib/solitaire";

/* ------------------------------------------------------------------ */
/* Simpanan                                                            */
/* ------------------------------------------------------------------ */

const WINS_KEY = "solitaire-wins";
const BEST_KEY = "solitaire-best"; // detik tercepat
const SCORE_KEY = "solitaire-best-score";
const PLAYED_KEY = "solitaire-played";
const DRAW_KEY = "solitaire-draw";

const readInt = (k: string) => Math.max(0, Math.floor(Number(store.get(k)) || 0));

/** 65 -> "1:05" */
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/* ------------------------------------------------------------------ */
/* Warna meja (tetap hijau di kedua tema, seperti meja kartu sungguhan) */
/* ------------------------------------------------------------------ */

const FELT = "radial-gradient(120% 90% at 50% 30%, #23965a 0%, #1b7d49 48%, #146239 100%)";
const BTN_DARK = "#11552f";
const RED = "#d0202e";
const BLACK = "#1b1f24";
const GOLD = "#ffd54a";

/* ------------------------------------------------------------------ */
/* Gambar kartu (SVG, viewBox 100x140)                                 */
/* ------------------------------------------------------------------ */

/** Bentuk jenis kartu di kotak 20x20, titik tengah (10,10). */
function SuitShape({ suit, fill }: { suit: Suit; fill: string }) {
  switch (suit) {
    case "H":
      return (
        <path
          fill={fill}
          d="M10 19 C4.2 14.4 0.6 10.6 0.6 6.2 C0.6 3.1 2.9 1 5.6 1 C7.6 1 9.1 2.2 10 3.9 C10.9 2.2 12.4 1 14.4 1 C17.1 1 19.4 3.1 19.4 6.2 C19.4 10.6 15.8 14.4 10 19 Z"
        />
      );
    case "D":
      return <path fill={fill} d="M10 0.4 Q13.6 5.6 18 10 Q13.6 14.4 10 19.6 Q6.4 14.4 2 10 Q6.4 5.6 10 0.4 Z" />;
    case "S":
      return (
        <path
          fill={fill}
          d="M10 0.5 C13.8 5 19.4 7.8 19.4 12.2 C19.4 14.9 17.4 16.6 15.1 16.6 C13.4 16.6 11.9 15.7 11 14.4 C11.3 16.7 12.3 18.4 14 19.5 L6 19.5 C7.7 18.4 8.7 16.7 9 14.4 C8.1 15.7 6.6 16.6 4.9 16.6 C2.6 16.6 0.6 14.9 0.6 12.2 C0.6 7.8 6.2 5 10 0.5 Z"
        />
      );
    case "C":
      return (
        <g fill={fill}>
          <circle cx="10" cy="5.3" r="4.4" />
          <circle cx="5" cy="11.6" r="4.4" />
          <circle cx="15" cy="11.6" r="4.4" />
          <circle cx="10" cy="10.2" r="2.6" />
          <path d="M10 10 C10.3 14.6 11.6 17.6 14 19.5 L6 19.5 C8.4 17.6 9.7 14.6 10 10 Z" />
        </g>
      );
  }
}

/** Satu pip berpusat di (x,y) selebar `size`; `flip` = diputar 180 derajat. */
function Pip({ suit, x, y, size, fill, flip }: { suit: Suit; x: number; y: number; size: number; fill: string; flip?: boolean }) {
  const s = size / 20;
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${s})${flip ? " rotate(180 10 10)" : ""}`}>
      <SuitShape suit={suit} fill={fill} />
    </g>
  );
}

const L = 31;
const R = 69;
const M = 50;
/** Posisi pip standar untuk 2..10 (kolom kiri/tengah/kanan). */
const PIPS: Record<number, [number, number][]> = {
  2: [[M, 25], [M, 115]],
  3: [[M, 25], [M, 70], [M, 115]],
  4: [[L, 25], [R, 25], [L, 115], [R, 115]],
  5: [[L, 25], [R, 25], [M, 70], [L, 115], [R, 115]],
  6: [[L, 25], [R, 25], [L, 70], [R, 70], [L, 115], [R, 115]],
  7: [[L, 25], [R, 25], [M, 47.5], [L, 70], [R, 70], [L, 115], [R, 115]],
  8: [[L, 25], [R, 25], [M, 47.5], [L, 70], [R, 70], [M, 92.5], [L, 115], [R, 115]],
  9: [[L, 25], [R, 25], [L, 55], [R, 55], [M, 70], [L, 85], [R, 85], [L, 115], [R, 115]],
  10: [[L, 25], [R, 25], [M, 40], [L, 55], [R, 55], [L, 85], [R, 85], [M, 100], [L, 115], [R, 115]],
};

/** Separuh atas gambar J/Q/K; separuh bawah = salinan yang diputar 180 derajat. */
function CourtHalf({ rank, suit, ink }: { rank: number; suit: Suit; ink: string }) {
  const red = ink === RED;
  const robe = red ? "#c8202c" : "#24426b";
  const gold = "#e8b53a";
  const skin = "#f6d6b2";
  const line = "#1f2937";
  const hair = rank === 12 ? "#7a4520" : "#5b3a1e";
  return (
    <g>
      {/* jubah + bahu */}
      <path d="M24 70 L24 63 Q25.5 55 36 53 L64 53 Q74.5 55 76 63 L76 70 Z" fill={robe} stroke={line} strokeWidth="0.7" />
      <path d="M24 66.5 H76" stroke={gold} strokeWidth="2.2" />
      <path d="M41 53 L50 64 L59 53 Z" fill={gold} stroke={line} strokeWidth="0.6" />
      <path d="M50 64 V70" stroke={line} strokeWidth="0.6" />
      {rank === 12 && (
        <>
          <ellipse cx="41.5" cy="46" rx="3.4" ry="8.5" fill={hair} />
          <ellipse cx="58.5" cy="46" rx="3.4" ry="8.5" fill={hair} />
        </>
      )}
      <rect x="46.5" y="47" width="7" height="7" fill={skin} stroke={line} strokeWidth="0.6" />
      <ellipse cx="50" cy="42" rx="8" ry="9" fill={skin} stroke={line} strokeWidth="0.8" />
      <circle cx="47" cy="41" r="0.95" fill={line} />
      <circle cx="53" cy="41" r="0.95" fill={line} />
      <path d="M47.6 46 Q50 47.4 52.4 46" stroke={line} strokeWidth="0.7" fill="none" strokeLinecap="round" />
      {rank === 13 && (
        <>
          {/* janggut + mahkota tinggi */}
          <path d="M42.4 44 Q43.6 52.8 50 53.4 Q56.4 52.8 57.6 44 Q55 47.8 50 48 Q45 47.8 42.4 44 Z" fill="#8b5a2b" stroke={line} strokeWidth="0.5" />
          <path d="M41.5 34 L41.5 23.5 L45.8 28.5 L50 21.5 L54.2 28.5 L58.5 23.5 L58.5 34 Z" fill={gold} stroke={line} strokeWidth="0.7" strokeLinejoin="round" />
          <rect x="41.5" y="31.5" width="17" height="2.5" fill={robe} stroke={line} strokeWidth="0.5" />
        </>
      )}
      {rank === 12 && (
        <>
          {/* rambut + tiara bundar */}
          <path d="M42 41 Q41.5 32 50 32.5 Q58.5 32 58 41 Q55 36 50 36.5 Q45 36 42 41 Z" fill={hair} />
          <path d="M43.5 34 L43.5 27.5 L47 30.5 L50 26 L53 30.5 L56.5 27.5 L56.5 34 Z" fill={gold} stroke={line} strokeWidth="0.7" strokeLinejoin="round" />
          <circle cx="43.5" cy="27" r="1.3" fill={gold} stroke={line} strokeWidth="0.4" />
          <circle cx="50" cy="25.4" r="1.4" fill={robe} stroke={line} strokeWidth="0.4" />
          <circle cx="56.5" cy="27" r="1.3" fill={gold} stroke={line} strokeWidth="0.4" />
        </>
      )}
      {rank === 11 && (
        <>
          {/* baret + bulu */}
          <path d="M42 38 Q42.5 32.5 50 32.5 Q57.5 32.5 58 38 Z" fill={hair} />
          <ellipse cx="49" cy="32.5" rx="11" ry="4.6" fill={robe} stroke={line} strokeWidth="0.7" />
          <path d="M57 31 Q64.5 21.5 70 23.5 Q64.5 26.5 59.5 33 Z" fill={gold} stroke={line} strokeWidth="0.6" />
        </>
      )}
      <Pip suit={suit} x={28.5} y={26} size={9} fill={ink} />
    </g>
  );
}

const FONT = "'Helvetica Neue', Arial, sans-serif";

function Index({ card, ink, compact }: { card: Card; ink: string; compact: boolean }) {
  const label = RANK_LABEL[card.rank];
  if (compact) {
    return (
      <>
        <text
          x="7"
          y="35"
          fontSize="36"
          fontWeight="700"
          fill={ink}
          fontFamily={FONT}
          textLength={label.length > 1 ? 40 : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {label}
        </text>
        <Pip suit={card.suit} x={80} y={21} size={25} fill={ink} />
      </>
    );
  }
  return (
    <>
      <text
        x="11"
        y="21"
        fontSize="20"
        fontWeight="700"
        fill={ink}
        fontFamily={FONT}
        textAnchor="middle"
        textLength={label.length > 1 ? 18 : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {label}
      </text>
      <Pip suit={card.suit} x={11} y={30} size={12} fill={ink} />
    </>
  );
}

/** Muka kartu: indeks di dua sudut, pip A–10 sesuai tata letak standar, figur J/Q/K. */
const CardFace = memo(function CardFace({ card, compact }: { card: Card; compact: boolean }) {
  const ink = color(card) === "red" ? RED : BLACK;
  let body: React.ReactNode;
  if (card.rank < 1) {
    // Kartu tersegel yang isinya belum dikirim server: gambar punggung, jangan pernah "muka kosong".
    return <CardBack />;
  }
  if (compact) {
    body = <Pip suit={card.suit} x={50} y={93} size={card.rank === 1 ? 54 : 46} fill={ink} />;
  } else if (card.rank === 1) {
    body = <Pip suit={card.suit} x={50} y={70} size={card.suit === "S" ? 52 : 44} fill={ink} />;
  } else if (card.rank <= 10) {
    body = PIPS[card.rank].map(([x, y], i) => <Pip key={i} suit={card.suit} x={x} y={y} size={18} fill={ink} flip={y > 70} />);
  } else {
    const tint = ink === RED ? "#fdf0ee" : "#eef2f8";
    body = (
      <>
        <rect x="21" y="16" width="58" height="108" rx="2.5" fill={tint} stroke={ink} strokeWidth="0.9" />
        <CourtHalf rank={card.rank} suit={card.suit} ink={ink} />
        <g transform="rotate(180 50 70)">
          <CourtHalf rank={card.rank} suit={card.suit} ink={ink} />
        </g>
        <path d="M21 70 H79" stroke={ink} strokeWidth="0.6" opacity="0.6" />
      </>
    );
  }
  return (
    <svg viewBox="0 0 100 140" preserveAspectRatio="none" width="100%" height="100%" aria-hidden style={{ display: "block" }}>
      <rect x="0.5" y="0.5" width="99" height="139" rx="7" fill="#fff" stroke="#c3c8cf" />
      <Index card={card} ink={ink} compact={compact} />
      {!compact && (
        <g transform="rotate(180 50 70)">
          <Index card={card} ink={ink} compact={false} />
        </g>
      )}
      {body}
    </svg>
  );
});

/** Punggung kartu: bingkai putih + kisi biru menyilang. */
const BACK_OUTER: CSSProperties = {
  position: "absolute",
  inset: 0,
  background: "#fff",
  border: "1px solid #b8bec7",
  borderRadius: "inherit",
};
const BACK_INNER: CSSProperties = {
  position: "absolute",
  inset: "5.5% 7%",
  borderRadius: "4%",
  backgroundColor: "#2b63c0",
  backgroundImage:
    "repeating-linear-gradient(45deg, rgba(255,255,255,0.62) 0 1px, transparent 1px 5px), " +
    "repeating-linear-gradient(-45deg, rgba(255,255,255,0.62) 0 1px, transparent 1px 5px)",
  boxShadow: "inset 0 0 0 1px #1c4a96",
};

function CardBack() {
  return (
    <div style={BACK_OUTER} aria-hidden>
      <div style={BACK_INNER} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ikon tombol (SVG garis, 16px)                                       */
/* ------------------------------------------------------------------ */

const ICONS: Record<string, string> = {
  new: "M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.8h2.8",
  undo: "M6 4 3 7l3 3M3.5 7H10a3 3 0 0 1 0 6H8",
  hint: "M6 13.5h4M6.5 11.5h3M8 2a4 4 0 0 0-2.3 7.3c.5.4.8.9.8 1.5v.2h3v-.2c0-.6.3-1.1.8-1.5A4 4 0 0 0 8 2Z",
  restart: "M4 3v10M12.5 3.5 6.5 8l6 4.5Z",
  recycle: "M12.5 6.5A5 5 0 0 0 3.6 5M3.5 9.5A5 5 0 0 0 12.4 11M3.4 2.5v2.8h2.8M12.6 13.5v-2.8H9.8",
};

function Icon({ name, size = 16 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Geometri meja                                                       */
/* ------------------------------------------------------------------ */

type Geo = {
  W: number;
  p: number;
  cw: number;
  ch: number;
  g: number;
  topY: number;
  tabY: number;
  dOff: number;
  uOff: number;
  compact: boolean;
  radius: number;
};

function geometry(W: number): Geo {
  const p = Math.round(Math.max(6, Math.min(16, W * 0.022)));
  const cw = Math.floor((W - 2 * p) / (7 + 6 * 0.13));
  const g = (W - 2 * p - 7 * cw) / 6;
  const ch = Math.round(cw * 1.4);
  const compact = cw < 64;
  return {
    W,
    p,
    cw,
    ch,
    g,
    topY: p,
    tabY: p + ch + Math.round(Math.max(10, ch * 0.17)),
    dOff: Math.max(4, Math.round(ch * 0.075)),
    uOff: Math.round(ch * (compact ? 0.3 : 0.265)),
    compact,
    radius: Math.max(3, Math.round(cw * 0.07)),
  };
}

const colX = (geo: Geo, c: number) => geo.p + c * (geo.cw + geo.g);

type Where = "stock" | "waste" | "foundation" | "tableau";
type CardPos = { x: number; y: number; z: number; up: boolean; where: Where; loc: Loc | null };

/** Terbuka DAN isinya diketahui klien. Kartu tertutup ronde tersegel (id >= HANDLE) tetap punggung. */
const faceUp = (c: Card) => c.up && !isHidden(c);

function layout(game: Game, geo: Geo): { pos: Map<number, CardPos>; height: number } {
  const pos = new Map<number, CardPos>();
  game.stock.forEach((c, i) => pos.set(c.id, { x: colX(geo, 0), y: geo.topY, z: 1 + i, up: false, where: "stock", loc: null }));

  const fanN = game.draw === 3 ? 3 : 1;
  const fanStart = Math.max(0, game.waste.length - fanN);
  const fanStep = Math.round(geo.cw * 0.24);
  game.waste.forEach((c, i) =>
    pos.set(c.id, {
      x: colX(geo, 1) + Math.max(0, i - fanStart) * fanStep,
      y: geo.topY,
      z: 100 + i,
      up: faceUp(c),
      where: "waste",
      loc: { zone: "waste" },
    }),
  );

  game.foundations.forEach((pile, f) =>
    pile.forEach((c, i) =>
      pos.set(c.id, { x: colX(geo, 3 + f), y: geo.topY, z: 200 + i, up: faceUp(c), where: "foundation", loc: { zone: "foundation", pile: f } }),
    ),
  );

  // Kolom yang terlalu panjang memadatkan jarak kartu terbuka.
  const maxCol = geo.ch * 4.1;
  let tallest = geo.ch * 2.6;
  game.tableau.forEach((pile, t) => {
    const downs = pile.filter((c) => !faceUp(c)).length;
    const ups = pile.length - downs;
    let uOff = geo.uOff;
    const natural = downs * geo.dOff + Math.max(0, ups - 1) * uOff + geo.ch;
    if (natural > maxCol && ups > 1) uOff = Math.max(geo.ch * 0.15, (maxCol - geo.ch - downs * geo.dOff) / (ups - 1));
    let y = geo.tabY;
    pile.forEach((c, i) => {
      pos.set(c.id, { x: colX(geo, t), y, z: 300 + i, up: faceUp(c), where: "tableau", loc: { zone: "tableau", pile: t, index: i } });
      y += faceUp(c) ? uOff : geo.dOff;
    });
    const h = pile.length ? y - (faceUp(pile[pile.length - 1]) ? uOff : geo.dOff) - geo.tabY + geo.ch : 0;
    tallest = Math.max(tallest, h);
  });
  return { pos, height: Math.ceil(geo.tabY + tallest + geo.p + 4) };
}

/* ------------------------------------------------------------------ */
/* Komponen                                                            */
/* ------------------------------------------------------------------ */

type Play = { game: Game; score: number; log: number[] };
/** Papan + riwayat undo sebelum satu langkah tersegel; dipulihkan kalau server menolak langkah itu. */
type Snap = { play: Play; history: Play[] };
type Drag = {
  loc: Loc;
  ids: number[];
  pointerId: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  active: boolean;
};
type HintMark = { cards: number[]; slot: string | null; targetCard: number | null };

const RANK_NAME = ["", "As", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Jack", "Ratu", "Raja"];
const SUIT_NAME: Record<Suit, string> = { S: "sekop", H: "hati", D: "wajik", C: "keriting" };
const dstKey = (d: Dst | null) => (d ? `${d.zone[0]}${d.pile}` : "");
const slotOf = (d: Dst) => (d.zone === "foundation" ? `f${d.pile}` : `t${d.pile}`);

/** Ronde tersegel: kartu tertutup hanya di server (lib/solitaire.ts sealedView / sealedStep). */
const isSealed = (t: RunTicket | null): t is RunTicket & { token: string; sealed: true } => !!t?.sealed && !!t.token;
/** Jarak antar-langkah yang dikirim; sedikit di atas minStepMs verifier (150 ms). */
const STEP_GAP_MS = 170;
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

export default function Solitaire() {
  const [play, setPlay] = useState<Play | null>(null);
  const [history, setHistory] = useState<Play[]>([]);
  const [seed, setSeed] = useState(0);
  const [sealed, setSealed] = useState(false);
  // Selesai otomatis ronde tersegel: "ask" = menunggu server, "go" = disetujui (semua kartu sudah dibuka).
  const [drawMode, setDrawMode] = useState<1 | 3>(1);
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState(false);
  const [W, setW] = useState(0);
  const [dragIds, setDragIds] = useState<number[] | null>(null);
  const [hover, setHover] = useState<Dst | null>(null);
  const [hint, setHint] = useState<HintMark | null>(null);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ secs: number; score: number; bonus: number; record: boolean } | null>(null);
  const [stats, setStats] = useState({ wins: 0, best: 0, bestScore: 0, played: 0 });

  const boardRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const posRef = useRef<Map<number, { x: number; y: number; up: boolean }>>(new Map());
  const overrideRef = useRef<Map<number, { x: number; y: number; up: boolean }>>(new Map());
  const lastW = useRef(0);
  const lastTap = useRef({ t: 0, key: "" });
  const cheered = useRef(false);
  const counted = useRef(false);
  // Tiket ronde: kartu dibagi dari seed-nya. `round` naik tiap permintaan pembagian baru supaya
  // tiket yang datang terlambat untuk pembagian lama diabaikan.
  const ticket = useRef<RunTicket | null>(null);
  const round = useRef(0);
  /** Antrean langkah tersegel: langkah dikirim berurutan, tidak menumpuk. */
  const stepChain = useRef<Promise<void>>(Promise.resolve());
  /** AUTO (selesai otomatis) sudah dikirim untuk ronde ini. */
  const autoAsked = useRef(false);

  const game = play?.game ?? null;
  const won = !!game && isWon(game);
  const geo = useMemo(() => (W > 0 ? geometry(W) : null), [W]);
  const lay = useMemo(() => (game && geo ? layout(game, geo) : null), [game, geo]);
  const cards = useMemo(() => {
    if (!game) return [];
    return [...game.stock, ...game.waste, ...game.foundations.flat(), ...game.tableau.flat()].sort((a, b) => a.id - b.id);
  }, [game]);
  // Semua kartu tableau terbuka dan sisa permainan bisa dituntaskan otomatis.
  const autoplay = useMemo(() => !!game && !won && allFaceUp(game) && isWon(autoFinish(game)), [game, won]);

  /* ---------- permainan baru / ulang ---------- */

  const begin = useCallback((s: number, draw: 1 | 3, pre?: Game | null) => {
    setSeed(s);
    setDrawMode(draw);
    setPlay({ game: pre ?? deal(s, draw), score: 0, log: [] });
    setHistory([]);
    setElapsed(0);
    setStarted(false);
    setResult(null);
    setHint(null);
    setHover(null);
    setDragIds(null);
    setNote("");
    drag.current = null;
    cheered.current = false;
    autoAsked.current = false;
    counted.current = false;
  }, []);

  /** Pembagian baru: tunggu tiket sebentar (meja kosong), lalu bagi kartu dari seed tiket. */
  const fresh = useCallback(
    (draw: 1 | 3) => {
      const my = ++round.current;
      ticket.current = null;
      setDrawMode(draw);
      setPlay(null);
      setHistory([]);
      setResult(null);
      void getTicket("solitaire", 4000, String(draw)).then((t) => {
        if (round.current !== my) return;
        ticket.current = t;
        // Ronde tersegel: kartu tertutup hanya di server; papan awal dari view tiket.
        const board = t.sealed && t.token && t.view ? viewGame(t.view, draw) : null;
        setSealed(!!t.sealed && !!t.token);
        begin(t.seed, draw, board);
      });
    },
    [begin],
  );

  useEffect(() => {
    // Baca localStorage dan bagi kartu di klien saja, bukan saat render.
    const draw: 1 | 3 = store.get(DRAW_KEY) === "3" ? 3 : 1;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStats({ wins: readInt(WINS_KEY), best: readInt(BEST_KEY), bestScore: readInt(SCORE_KEY), played: readInt(PLAYED_KEY) });
    fresh(draw);
  }, [fresh]);

  /* ---------- ukuran meja ---------- */

  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)));
    ro.observe(el);
    setW(Math.floor(el.clientWidth));
    return () => ro.disconnect();
  }, []);

  /* ---------- waktu (berhenti saat tab tidak terlihat) ---------- */

  useEffect(() => {
    if (!started || won) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setElapsed((e) => e + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [started, won]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 2400);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 1900);
    return () => clearTimeout(t);
  }, [hint]);

  /* ---------- menerapkan langkah ---------- */

  const apply = (next: Play, record = true) => {
    if (!play) return;
    if (record) setHistory((h) => [...h, play].slice(-300));
    setPlay({ game: next.game, score: Math.max(0, next.score), log: next.log });
    setHint(null);
    if (!started) setStarted(true);
    if (!counted.current) {
      counted.current = true;
      const played = readInt(PLAYED_KEY) + 1;
      store.set(PLAYED_KEY, String(played));
      setStats((s) => ({ ...s, played }));
    }
  };

  /**
   * Kirim satu langkah ke server ronde tersegel (urut, berjarak STEP_GAP_MS) dan buka kartu yang
   * baru terlihat dari umpan baliknya. Server menolak -> papan dikembalikan ke `snap`.
   */
  const pushStep = useCallback((code: number, snap: Snap) => {
    const t = ticket.current;
    if (!isSealed(t)) return;
    stepChain.current = stepChain.current.then(async () => {
      if (ticket.current !== t) return;
      await sleep(STEP_GAP_MS);
      const r = await stepRun(t, code);
      if (ticket.current !== t) return;
      if (r.ok) {
        const pairs = (r.feedback as SolFeedback | null)?.r ?? [];
        if (pairs.length) {
          const known = new Map(pairs);
          setPlay((p) => (p ? { ...p, game: revealCards(p.game, known) } : p));
        }
        if (r.done) setPlay((p) => (p ? { ...p, game: autoFinish(p.game) } : p));
        return;
      }
      if (r.reason === "local") return;
      setPlay(snap.play);
      setHistory(snap.history);
      setNote(stepError(r.reason));
      ticket.current = null;
      setSealed(false);
    });
  }, []);

  const tryMove = (from: Loc, to: Dst): boolean => {
    if (!play) return false;
    if (sealed && play.log.length >= MAX_SEALED_MOVES) return false;
    const next = moveCard(play.game, from, to);
    if (!next) return false;
    const snap: Snap = { play, history };
    apply({ game: next, score: play.score + moveScore(play.game, from, to), log: [...play.log, encodeMove(from, to)] });
    pushStep(encodeMove(from, to), snap);
    return true;
  };

  const drawFromStock = () => {
    if (!play || won || autoplay) return;
    if (sealed && play.log.length >= MAX_SEALED_MOVES) return;
    const g = play.game;
    const next = drawStock(g);
    if (next === g) return;
    const snap: Snap = { play, history };
    apply({ game: next, score: play.score + drawScore(g), log: [...play.log, 0] });
    pushStep(0, snap);
  };

  const undo = () => {
    if (!history.length || won || autoplay) return;
    drag.current = null;
    setDragIds(null);
    setHover(null);
    setHint(null);
    const snap: Snap = { play: play!, history };
    setPlay(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
    pushStep(UNDO, snap);
  };

  const showHint = () => {
    if (!game || won || autoplay) return;
    const h = findHint(game);
    if (!h) {
      setNote("Tidak ada langkah lagi. Coba Ulang atau Game Baru.");
      return;
    }
    if ("draw" in h) {
      setHint({ cards: game.stock.length ? [game.stock[game.stock.length - 1].id] : [], slot: "stock", targetCard: null });
      setNote(game.stock.length ? "Ambil kartu dari stok." : "Balik tumpukan stok.");
      return;
    }
    const run = getRun(game, h.from) ?? [];
    const dstPile = h.to.zone === "foundation" ? game.foundations[h.to.pile] : game.tableau[h.to.pile];
    const target = dstPile[dstPile.length - 1];
    setHint({ cards: run.map((c) => c.id), slot: target ? null : slotOf(h.to), targetCard: target ? target.id : null });
  };

  const switchDraw = (d: 1 | 3) => {
    if (d === drawMode) return;
    store.set(DRAW_KEY, String(d));
    // Ronde tersegel: aturan ambil ikut di tiket (?o=), jadi selalu minta pembagian baru.
    if (sealed || started || history.length || !play) fresh(d);
    else begin(seed, d);
  };

  /* ---------- auto-complete ---------- */

  useEffect(() => {
    if (!autoplay || !play || dragIds) return;
    if (sealed) {
      // Ronde tersegel: server yang menuntaskan sisanya (AUTO) dan mengembalikan papan akhir.
      if (autoAsked.current) return;
      autoAsked.current = true;
      pushStep(AUTO, { play, history });
      return;
    }
    const t = setTimeout(() => {
      const g = play.game;
      const mv = firstFoundationMove(g);
      // Langkah otomatis tidak masuk log: server menjalankan autoFinish() sendiri.
      if (mv) {
        const next = moveCard(g, mv.from, mv.to);
        if (next) setPlay({ game: next, score: play.score + moveScore(g, mv.from, mv.to), log: play.log });
      } else {
        const next = drawStock(g);
        if (next !== g) setPlay({ game: next, score: play.score, log: play.log });
      }
    }, 95);
    return () => clearTimeout(t);
  }, [autoplay, play, dragIds, sealed, pushStep, history]);

  /* ---------- menang ---------- */

  useEffect(() => {
    if (!won || !play || cheered.current) return;
    cheered.current = true;
    const secs = Math.max(1, elapsed);
    const bonus = winBonus(secs);
    const final = Math.max(0, play.score - timePenalty(secs)) + bonus;
    const wins = readInt(WINS_KEY) + 1;
    const prevBest = readInt(BEST_KEY);
    const best = prevBest > 0 ? Math.min(prevBest, secs) : secs;
    const bestScore = Math.max(readInt(SCORE_KEY), final);
    store.set(WINS_KEY, String(wins));
    store.set(BEST_KEY, String(best));
    store.set(SCORE_KEY, String(bestScore));
    setStats((s) => ({ ...s, wins, best, bestScore }));
    setResult({ secs, score: final, bonus, record: prevBest === 0 || secs < prevBest });
    void fire(false, () => {});
    // Ronde tersegel: skor = hasil pemutaran ulang langkah di server, waktu = jam server.
    if (ticket.current) void submitRun(ticket.current, {});
    ticket.current = null;
  }, [won, play, elapsed]);

  /* ---------- animasi FLIP: kartu meluncur dari posisi lama ---------- */

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board || !lay || !geo) return;
    const prev = posRef.current;
    const over = overrideRef.current;
    overrideRef.current = new Map();
    const resized = lastW.current !== geo.W;
    lastW.current = geo.W;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!resized && !reduce) {
      for (const [id, P] of lay.pos) {
        const old = over.get(id) ?? prev.get(id);
        if (!old) continue;
        const dx = old.x - P.x;
        const dy = old.y - P.y;
        const flipped = !old.up && P.up;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !flipped) continue;
        const el = board.querySelector<HTMLElement>(`[data-cid="${id}"]`);
        if (!el) continue;
        el.getAnimations().forEach((a) => a.cancel());
        const dist = Math.hypot(dx, dy);
        const duration = dist < 1 ? 170 : Math.min(320, 160 + dist * 0.16);
        const from = `translate(${dx}px, ${dy}px)${flipped ? " scaleX(0.08)" : ""}`;
        el.style.zIndex = String(5000 + P.z);
        const anim = el.animate([{ transform: from }, { transform: "none" }], {
          duration,
          easing: "cubic-bezier(0.22, 0.8, 0.3, 1)",
        });
        const restore = () => {
          el.style.zIndex = el.dataset.z ?? "";
        };
        anim.finished.then(restore, restore);
      }
    }
    const nextPos = new Map<number, { x: number; y: number; up: boolean }>();
    for (const [id, P] of lay.pos) nextPos.set(id, { x: P.x, y: P.y, up: P.up });
    posRef.current = nextPos;
  });

  /* ---------- input: ketuk, seret, keyboard ---------- */

  const locKey = (l: Loc) => (l.zone === "tableau" ? `t${l.pile}:${l.index}` : l.zone === "foundation" ? `f${l.pile}` : "w");

  const shake = (ids: number[]) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const id of ids) {
      const el = boardRef.current?.querySelector<HTMLElement>(`[data-cid="${id}"]`);
      el?.animate(
        [{ transform: "none" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(-2px)" }, { transform: "none" }],
        { duration: 260, easing: "ease-out" },
      );
    }
  };

  /** Klik/ketuk = pindah otomatis (fondasi dulu). Klik kedua dari dobel-klik diabaikan. */
  const tap = (loc: Loc) => {
    if (!game || won || autoplay) return;
    const key = locKey(loc);
    const now = performance.now();
    if (now - lastTap.current.t < 320 && lastTap.current.key === key) return;
    const to = autoMoveTarget(game, loc);
    if (to && tryMove(loc, to)) {
      lastTap.current = { t: now, key };
      return;
    }
    shake((getRun(game, loc) ?? []).map((c) => c.id));
  };

  /** Kartu milik elemen yang disentuh; null kalau bukan kartu yang boleh diambil. */
  const locFromTarget = (target: EventTarget | null): { kind: "stock" } | { kind: "card"; loc: Loc } | null => {
    if (!game || !lay) return null;
    const el = (target as Element | null)?.closest?.("[data-cid],[data-slot]") as HTMLElement | null;
    if (!el) return null;
    if (el.dataset.slot === "stock") return { kind: "stock" };
    if (el.dataset.cid === undefined) return null;
    const id = Number(el.dataset.cid);
    const P = lay.pos.get(id);
    if (!P) return null;
    if (P.where === "stock") return { kind: "stock" };
    if (!P.loc || !P.up) return null;
    if (P.where === "waste" && game.waste[game.waste.length - 1]?.id !== id) return null;
    if (P.where === "foundation" && P.loc.zone === "foundation") {
      const pile = game.foundations[P.loc.pile];
      if (pile[pile.length - 1]?.id !== id) return null;
    }
    return { kind: "card", loc: P.loc };
  };

  const cardEls = (ids: number[]) =>
    ids
      .map((id) => boardRef.current?.querySelector<HTMLElement>(`[data-cid="${id}"]`))
      .filter((x): x is HTMLElement => !!x);

  const setTransform = (ids: number[], t: string) => {
    for (const el of cardEls(ids)) el.style.transform = t;
  };

  const hitTest = (d: Drag): Dst | null => {
    if (!geo || !lay) return null;
    const P = lay.pos.get(d.ids[0]);
    if (!P) return null;
    const x = P.x + d.dx;
    const y = P.y + d.dy;
    const col = Math.max(0, Math.min(6, Math.round((x - geo.p) / (geo.cw + geo.g))));
    if (y + geo.ch * 0.35 < geo.tabY) {
      if (col < 3) return null;
      // Satu kartu di baris fondasi: langsung ke fondasi jenisnya.
      if (d.ids.length === 1 && game) {
        const c = getRun(game, d.loc)?.[0];
        if (c) return { zone: "foundation", pile: foundationPile(c) };
      }
      return { zone: "foundation", pile: col - 3 };
    }
    return { zone: "tableau", pile: col };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!game || won || autoplay) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const hit = locFromTarget(e.target);
    if (!hit) return;
    if (hit.kind === "stock") {
      e.preventDefault();
      drawFromStock();
      return;
    }
    const run = getRun(game, hit.loc);
    if (!run) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { loc: hit.loc, ids: run.map((c) => c.id), pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, active: false };
    e.preventDefault();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId || !game) return;
    d.dx = e.clientX - d.x0;
    d.dy = e.clientY - d.y0;
    if (!d.active) {
      if (Math.hypot(d.dx, d.dy) < 6) return;
      d.active = true;
      cardEls(d.ids).forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
      setDragIds(d.ids);
      setHint(null);
    }
    setTransform(d.ids, `translate(${d.dx}px, ${d.dy}px)`);
    const to = hitTest(d);
    const ok = to && canMove(game, d.loc, to) ? to : null;
    if (dstKey(ok) !== dstKey(hover)) setHover(ok);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (!d.active) {
      if (!cancelled) tap(d.loc);
      return;
    }
    // Kartu berangkat dari posisi jatuhnya, bukan dari tempat asal.
    for (const id of d.ids) {
      const P = lay?.pos.get(id);
      if (P) overrideRef.current.set(id, { x: P.x + d.dx, y: P.y + d.dy, up: true });
    }
    setTransform(d.ids, "");
    const to = cancelled ? null : hitTest(d);
    setDragIds(null);
    setHover(null);
    if (to && tryMove(d.loc, to)) return;
    if (to && !cancelled) setNote("Kartu itu tidak bisa ditaruh di sana.");
  };

  const onKeyDownBoard = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const hit = locFromTarget(e.target);
    if (!hit) return;
    e.preventDefault();
    if (hit.kind === "stock") drawFromStock();
    else tap(hit.loc);
  };

  // Pintasan: Ctrl+Z undo, H petunjuk, D ambil kartu. Handler terbaru disimpan di ref.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        undo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (k === "h") showHint();
        else if (k === "d") drawFromStock();
      }
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  /* ---------- render ---------- */

  const score = play ? Math.max(0, play.score - timePenalty(elapsed)) : 0;
  const shownScore = result ? result.score : score;
  const dragSet = new Set(dragIds ?? []);
  const hintCards = new Set(hint ? [...hint.cards, ...(hint.targetCard !== null ? [hint.targetCard] : [])] : []);
  const hoverCard = (() => {
    if (!hover || !game) return null;
    const pile = hover.zone === "foundation" ? game.foundations[hover.pile] : game.tableau[hover.pile];
    return pile[pile.length - 1]?.id ?? null;
  })();
  const hoverSlot = hover && hoverCard === null ? slotOf(hover) : null;
  const ring = (c: string) => `0 0 0 2px ${c}, 0 0 0 5px color-mix(in srgb, ${c} 35%, transparent), 0 1px 2px rgba(0,0,0,.3)`;

  const slots: { key: string; c: number; y: number; label?: string }[] = geo
    ? [
        { key: "stock", c: 0, y: geo.topY },
        { key: "waste", c: 1, y: geo.topY },
        ...SUITS.map((_, f) => ({ key: `f${f}`, c: 3 + f, y: geo.topY, label: "A" })),
        ...[0, 1, 2, 3, 4, 5, 6].map((t) => ({ key: `t${t}`, c: t, y: geo.tabY })),
      ]
    : [];

  const btn =
    "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-default disabled:opacity-45";
  const dark = `${btn} text-[#e7f4ea] enabled:hover:bg-[#0c4325]`;

  return (
    <div className="w-[min(94vw,760px)] text-left">
      <div
        className="overflow-hidden rounded-xl"
        style={{ background: FELT, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.25), 0 10px 30px -12px rgba(0,0,0,.45)" }}
      >
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 px-2 pt-2 sm:px-3 sm:pt-3">
          <button type="button" onClick={() => fresh(drawMode)} className={`${btn} bg-[#f3c140] text-[#2b2207] hover:bg-[#f8cd5a]`}>
            <Icon name="new" />
            Game Baru
          </button>
          <button
            type="button"
            onClick={undo}
            disabled={!history.length || won || autoplay}
            className={dark}
            style={{ background: BTN_DARK }}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Icon name="undo" />
            <span className="hidden sm:inline">Undo</span>
          </button>
          <button
            type="button"
            onClick={showHint}
            disabled={!game || won || autoplay}
            className={dark}
            style={{ background: BTN_DARK }}
            aria-label="Petunjuk"
            title="Petunjuk (H)"
          >
            <Icon name="hint" />
            <span className="hidden sm:inline">Petunjuk</span>
          </button>
          <button
            type="button"
            onClick={() => begin(seed, drawMode)}
            disabled={!game}
            className={dark}
            style={{ background: BTN_DARK }}
            aria-label="Ulang kartu yang sama"
            title="Ulang dari awal dengan kartu yang sama"
          >
            <Icon name="restart" />
            <span className="hidden sm:inline">Ulang</span>
          </button>
          <div role="group" aria-label="Jumlah kartu diambil" className="inline-flex h-8 rounded-md p-0.5" style={{ background: BTN_DARK }}>
            {([1, 3] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={drawMode === d}
                onClick={() => switchDraw(d)}
                className={
                  "rounded-[5px] px-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-white " +
                  (drawMode === d ? "bg-white text-[#14532d]" : "text-[#cfe6d6] hover:text-white")
                }
              >
                Ambil {d}
              </button>
            ))}
          </div>

          <div className="ml-auto flex gap-4 pr-1 sm:gap-6 sm:pr-2">
            {[
              ["Waktu", fmt(result ? result.secs : elapsed)],
              ["Langkah", String(game?.moves ?? 0)],
              ["Skor", String(shownScore)],
            ].map(([k, v]) => (
              <div key={k} className="text-center leading-none">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#b9dcc4]">{k}</div>
                <div className="mt-1 font-display text-[15px] tabular-nums text-white">{v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Meja */}
        <div
          ref={boardRef}
          className="relative mt-1 w-full select-none sm:mt-2"
          style={{ height: lay ? lay.height : undefined, aspectRatio: lay ? undefined : "760 / 520" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endDrag(e, false)}
          onPointerCancel={(e) => endDrag(e, true)}
          onKeyDown={onKeyDownBoard}
          onContextMenu={(e) => e.preventDefault()}
        >
          {geo &&
            slots.map((s) => {
              const isStock = s.key === "stock";
              const lit = hint?.slot === s.key ? GOLD : hoverSlot === s.key ? "#ffffff" : null;
              const tableauSlot = s.key.startsWith("t");
              const content =
                isStock && game && !game.stock.length && game.waste.length ? (
                  <span className="text-white/60">
                    <Icon name="recycle" size={Math.round(geo.cw * 0.42)} />
                  </span>
                ) : s.label ? (
                  <span className="font-bold text-white/25" style={{ fontSize: geo.cw * 0.42, lineHeight: 1 }}>
                    {s.label}
                  </span>
                ) : null;
              return (
                <div
                  key={s.key}
                  data-slot={s.key}
                  role={isStock ? "button" : undefined}
                  tabIndex={isStock ? 0 : undefined}
                  aria-label={isStock ? (game?.stock.length ? `Ambil kartu dari stok, sisa ${game.stock.length}` : "Balik tumpukan stok") : undefined}
                  className="absolute grid place-items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  style={{
                    left: colX(geo, s.c),
                    top: s.y,
                    width: geo.cw,
                    height: geo.ch,
                    borderRadius: geo.radius,
                    border: `1.5px dashed rgba(255,255,255,${tableauSlot ? 0.16 : 0.34})`,
                    background: "rgba(0,0,0,0.06)",
                    boxShadow: lit ? ring(lit) : undefined,
                    cursor: isStock ? "pointer" : undefined,
                    touchAction: "none",
                  }}
                >
                  {content}
                </div>
              );
            })}

          {geo &&
            lay &&
            cards.map((c) => {
              const P = lay.pos.get(c.id);
              if (!P) return null;
              const dragging = dragSet.has(c.id);
              const z = dragging ? 9000 + P.z : P.z;
              const lit = hintCards.has(c.id) ? GOLD : hoverCard === c.id ? "#ffffff" : null;
              const interactive = P.where === "stock" ? c.id === game?.stock[game.stock.length - 1]?.id : P.up;
              const label = P.up ? `${RANK_NAME[c.rank]} ${SUIT_NAME[c.suit]}` : P.where === "stock" ? "Stok" : "Kartu tertutup";
              return (
                <div
                  key={c.id}
                  data-cid={c.id}
                  data-z={z}
                  role={interactive ? "button" : undefined}
                  tabIndex={interactive ? 0 : -1}
                  aria-label={label}
                  className="absolute focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ffd54a]"
                  style={{
                    left: P.x,
                    top: P.y,
                    width: geo.cw,
                    height: geo.ch,
                    zIndex: z,
                    borderRadius: geo.radius,
                    boxShadow: lit
                      ? ring(lit)
                      : dragging
                        ? "0 10px 22px -6px rgba(0,0,0,.5)"
                        : "0 1px 1.5px rgba(0,0,0,.28)",
                    cursor: interactive ? (P.where === "stock" ? "pointer" : "grab") : "default",
                    touchAction: "none",
                    willChange: dragging ? "transform" : undefined,
                  }}
                >
                  <div className="h-full w-full overflow-hidden" style={{ borderRadius: geo.radius }}>
                    {P.up ? <CardFace card={c} compact={geo.compact} /> : <CardBack />}
                  </div>
                </div>
              );
            })}

          {result && (
            <div className="absolute inset-0 z-[20000] grid place-items-center bg-black/25 p-4" role="dialog" aria-label="Menang">
              <div className="w-full max-w-[300px] rounded-xl bg-white p-5 text-center text-[#14301f] shadow-2xl">
                <div className="font-display text-xl tracking-wide">Menang!</div>
                <p className="mt-1 text-sm text-[#4b6656]">
                  {result.record ? "Rekor waktu baru." : "Semua kartu sudah di fondasi."}
                </p>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Waktu", fmt(result.secs)],
                    ["Langkah", String(game?.moves ?? 0)],
                    ["Skor", String(result.score)],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-[#eef6f0] py-2">
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5b7a66]">{k}</dt>
                      <dd className="mt-1 font-display text-base tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                {result.bonus > 0 && <p className="mt-2 text-xs text-[#5b7a66]">Termasuk bonus waktu +{result.bonus}</p>}
                <button
                  type="button"
                  onClick={() => fresh(drawMode)}
                  className={`${btn} mt-4 bg-[#f3c140] text-[#2b2207] hover:bg-[#f8cd5a]`}
                >
                  <Icon name="new" />
                  Main lagi
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs text-[var(--dim)]">
        <span className="tabular-nums">
          Menang <b className="text-[var(--fg)]">{stats.wins}</b>
          {stats.played > 0 && <> dari {stats.played}</>} · Tercepat{" "}
          <b className="text-[var(--fg)]">{stats.best > 0 ? fmt(stats.best) : "—"}</b> · Skor terbaik{" "}
          <b className="text-[var(--fg)]">{stats.bestScore || "—"}</b>
        </span>
        <span aria-live="polite" className={note ? "font-semibold text-[var(--fg)]" : ""}>
          {note || (autoplay ? "Menyelesaikan otomatis…" : "Klik kartu = pindah otomatis · seret untuk memilih tujuan · H petunjuk")}
        </span>
      </div>
    </div>
  );
}

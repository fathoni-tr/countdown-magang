// Ilustrasi kartu di halaman /games. SVG buatan sendiri, satu per game, semua
// di viewBox 160x100 (rasio 16:10 = area ilustrasi kartu). Latar pastelnya
// dipasang kartu (warna dari lib/game-list.ts), jadi warna di sini sengaja
// dipaku -- tidak ikut tema -- supaya tetap kontras di atas pastel.
import type { ReactNode } from "react";
import BlockBreakerArt from "./art/BlockBreakerArt";
import ColorTilesArt from "./art/ColorTilesArt";
import ConnectFourArt from "./art/ConnectFourArt";
import DinoRunArt from "./art/DinoRunArt";
import GardenGnomesArt from "./art/GardenGnomesArt";
import MemoryGameArt from "./art/MemoryGameArt";
import PacManArt from "./art/PacManArt";
import Puzzle15Art from "./art/Puzzle15Art";
import SimonArt from "./art/SimonArt";
import SnakeArt from "./art/SnakeArt";
import SpaceInvadersArt from "./art/SpaceInvadersArt";
import TetrisArt from "./art/TetrisArt";
import TicTacGoArt from "./art/TicTacGoArt";
import GeoTimelineArt from "./art/GeoTimelineArt";
import BlocadeArt from "./art/BlocadeArt";
import SizeMatchArt from "./art/SizeMatchArt";
import ColorMatchArt from "./art/ColorMatchArt";
import Word500Art from "./art/Word500Art";

// Game yang lebih baru menaruh ilustrasinya di berkas sendiri (art/<Nama>Art.tsx).
const ART_FILES: Record<string, () => ReactNode> = {
  tetris: TetrisArt,
  snake: SnakeArt,
  blockbreaker: BlockBreakerArt,
  pacman: PacManArt,
  memory: MemoryGameArt,
  tictacgo: TicTacGoArt,
  colortiles: ColorTilesArt,
  gardengnomes: GardenGnomesArt,
  dinorun: DinoRunArt,
  spaceinvaders: SpaceInvadersArt,
  connectfour: ConnectFourArt,
  puzzle15: Puzzle15Art,
  simon: SimonArt,
  geotimeline: GeoTimelineArt,
  blocade: BlocadeArt,
  sizematch: SizeMatchArt,
  colormatch: ColorMatchArt,
  word500: Word500Art,
};

const INK = "#1f2937";
const PAPER = "#ffffff";
const GREEN = "#22a55a";
const YELLOW = "#e9b52c";
const GREY = "#94a3b8";

/** Ubin huruf: kotak membulat + huruf tebal di tengah. */
function Tile({ x, y, s, fill, ch, color = PAPER, r = 3 }: { x: number; y: number; s: number; fill: string; ch?: string; color?: string; r?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={s} height={s} rx={r} fill={fill} />
      {ch && (
        <text x={x + s / 2} y={y + s / 2} dy="0.35em" textAnchor="middle" fontSize={s * 0.55} fontWeight={700} fill={color}>
          {ch}
        </text>
      )}
    </g>
  );
}

/** Titik-titik heksagon beraturan berpusat di (cx, cy). */
const hex = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

function art(id: string, mode = 0): ReactNode {
  switch (id) {
    case "flappyrupiah": {
      // Dua tumpukan uang sebagai pipa, burung kuning di antaranya, satu lembaran.
      const stack = (x: number, gapTop: number, gapBottom: number) => (
        <>
          <rect x={x} y="0" width="20" height={gapTop} rx="2" fill={GREEN} />
          <rect x={x - 2} y={gapTop - 4} width="24" height="5" rx="2" fill="#7fce9b" />
          <rect x={x} y={gapBottom} width="20" height={100 - gapBottom} rx="2" fill={GREEN} />
          <rect x={x - 2} y={gapBottom - 1} width="24" height="5" rx="2" fill="#7fce9b" />
          {[0, 1, 2].map((k) => (
            <rect key={`a${k}`} x={x + 4} y={12 + k * 16} width="12" height="1.6" rx="0.8" fill={PAPER} opacity="0.35" />
          ))}
        </>
      );
      return (
        <>
          <rect x="0" y="0" width="160" height="100" fill="#dcefF7" opacity="0.55" />
          <circle cx="126" cy="18" r="9" fill="#ffe6a3" />
          <ellipse cx="30" cy="16" rx="14" ry="5" fill={PAPER} opacity="0.8" />
          {stack(16, 30, 63)}
          {stack(122, 18, 52)}
          <rect x="0" y="88" width="160" height="12" fill="#c8d3a2" />
          <rect x="0" y="88" width="160" height="2.5" fill="#9fc27a" />
          <g transform="translate(80 48) rotate(-8)">
            <ellipse cx="0" cy="0" rx="16" ry="12" fill={INK} opacity="0.9" />
            <ellipse cx="0" cy="0" rx="14" ry="10" fill={YELLOW} />
            <ellipse cx="-1" cy="4" rx="9" ry="5" fill="#fbe7a8" />
            <path d="M-15 -2 l-8 -6 l1 11 Z" fill="#e8ae33" />
            <ellipse cx="-3" cy="-1" rx="9" ry="4.5" fill="#e8ae33" />
            <circle cx="7" cy="-4" r="4" fill={PAPER} />
            <circle cx="8" cy="-4" r="2" fill={INK} />
            <path d="M11 -1 l7 3 l-7 3 Z" fill="#e8892f" />
            <rect x="16" y="-1" width="10" height="6" rx="1.4" fill="#5f9a6a" stroke={PAPER} strokeWidth="1" />
          </g>
          <g transform="translate(105 71) rotate(7)">
            <rect x="-13" y="-6" width="26" height="12" rx="2" fill="#7f6fa8" />
            <rect x="-11" y="-4" width="22" height="8" rx="1.4" fill="none" stroke={PAPER} strokeWidth="1" opacity="0.6" />
            <circle cx="-7" cy="0" r="2.6" fill={PAPER} opacity="0.85" />
            <text x="4" y="0.5" textAnchor="middle" fontSize="5.5" fontWeight="700" fill={PAPER}>
              10rb
            </text>
          </g>
        </>
      );
    }
    case "ishihara": {
      // Pelat titik: latar hijau-zaitun, angka 12 dibentuk pola titik oranye.
      const dots = [
        [31, 26], [45, 20], [61, 29], [79, 17], [94, 27], [115, 22], [129, 32],
        [22, 44], [38, 55], [55, 46], [70, 55], [88, 44], [105, 52], [124, 42], [140, 54],
        [27, 68], [46, 74], [63, 66], [82, 74], [101, 67], [119, 76], [136, 65],
        [40, 84], [58, 88], [77, 86], [96, 87], [112, 88], [130, 84], [24, 88],
      ];
      return (
        <>
          <defs>
            <pattern id="ishihara-art-dots" width="5.5" height="5.5" patternUnits="userSpaceOnUse">
              <circle cx="2.75" cy="2.75" r="2.05" fill="#c07a2e" />
            </pattern>
          </defs>
          <circle cx="80" cy="50" r="46" fill="#fffdf6" />
          {dots.map(([x, y], k) => (
            <circle key={k} cx={x} cy={y} r={2.4 + ((k * 7) % 5) * 0.32} fill="#7f8a45" />
          ))}
          <text
            x="80"
            y="52"
            textAnchor="middle"
            dy="0.35em"
            fontSize="56"
            fontWeight="800"
            letterSpacing="2"
            fill="url(#ishihara-art-dots)"
          >
            12
          </text>
          <circle cx="80" cy="50" r="46" fill="none" stroke={INK} strokeOpacity="0.12" />
        </>
      );
    }
    case "cryptarithm": {
      // Persamaan bersusun di kiri, papan angka di kanan; beberapa huruf sudah jadi angka.
      const rows = [
        { text: "UANG", y: 22 },
        { text: "UANG", y: 40 },
        { text: "HARGA", y: 70 },
      ];
      const digits = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
      return (
        <>
          <rect x="12" y="10" width="94" height="76" rx="8" fill={PAPER} opacity="0.9" />
          {rows.map((r, k) => (
            <g key={k}>
              {k === 1 && (
                <text x="20" y={r.y} dy="0.35em" fontSize="11" fontWeight="800" fill={INK}>
                  +
                </text>
              )}
              <text x="84" y={r.y} dy="0.35em" textAnchor="end" fontSize="13" fontWeight="800" letterSpacing="3" fill={k === 2 ? GREEN : INK}>
                {r.text}
              </text>
            </g>
          ))}
          <line x1="18" y1="52" x2="88" y2="52" stroke={INK} strokeWidth="1.6" />
          {digits.map((d, k) => (
            <g key={d} transform={`translate(${116 + (k % 2) * 16} ${14 + Math.floor(k / 2) * 15})`}>
              <rect width="13" height="12" rx="2.5" fill={d === "4" || d === "7" ? GREEN : PAPER} opacity={d === "4" || d === "7" ? 1 : 0.9} />
              <text x="6.5" y="6.5" dy="0.35em" textAnchor="middle" fontSize="7.5" fontWeight="700" fill={d === "4" || d === "7" ? PAPER : INK}>
                {d}
              </text>
            </g>
          ))}
          <text x="116" y="94" fontSize="6.5" fontWeight="700" fill={INK} opacity="0.55">
            U=4 · A=7
          </text>
        </>
      );
    }
    case "warnabeda": {
      // Sembilan kotak: delapan sewarna, satu sedikit berbeda (ditandai cincin).
      const base = "#d3c6e9";
      const odd = "#e5c7d8";
      const cells = Array.from({ length: 9 }, (_, k) => ({
        x: 30 + (k % 3) * 33,
        y: 8 + Math.floor(k / 3) * 29,
        fill: k === 4 ? odd : base,
      }));
      return (
        <>
          <rect x="0" y="0" width="160" height="100" fill="#f4effa" opacity="0.7" />
          {cells.map((c, k) => (
            <g key={k}>
              <rect x={c.x} y={c.y} width="27" height="25" rx="5" fill="#1f2937" opacity="0.12" />
              <rect x={c.x} y={c.y - 1.5} width="27" height="25" rx="5" fill={c.fill} />
              <rect x={c.x} y={c.y - 1.5} width="27" height="7" rx="5" fill={PAPER} opacity="0.18" />
            </g>
          ))}
          <circle cx="93" cy="33" r="20" fill="none" stroke={GREEN} strokeWidth="2.4" strokeDasharray="5 3" />
          <g transform="translate(128 66)" stroke={INK} strokeWidth="3" fill="none">
            <circle cx="0" cy="0" r="10" />
            <circle cx="0" cy="0" r="10" stroke="#fffdf6" strokeOpacity="0.4" strokeWidth="1.4" />
            <path d="M7.5 7.5 L16 16" strokeLinecap="round" />
            <path d="M4 -5 h5" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round" />
          </g>
          <text x="20" y="94" fontSize="7" fontWeight="700" fill={INK} opacity="0.55">
            1 dari 9 beda
          </text>
        </>
      );
    }
    case "krillion": {
      // Laut + udang piksel. Satu "piksel" = 5 unit.
      const P = 5;
      const shrimp = [
        "....##..",
        "...#..#.",
        "..####.#",
        ".######.",
        "#####...",
        ".#.#....",
      ];
      return (
        <>
          <path d="M0 30 q10 -6 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V100 H0Z" fill="#7cc3e6" opacity="0.55" />
          <path d="M0 52 q10 -6 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V100 H0Z" fill="#3d9fd1" opacity="0.5" />
          <g transform="translate(60 38)">
            {shrimp.flatMap((row, y) =>
              [...row].map((c, x) => (c === "#" ? <rect key={`${x}-${y}`} x={x * P} y={y * P} width={P} height={P} fill="#f26b5b" /> : null)),
            )}
            <rect x={6 * P} y={2 * P} width={P} height={P} fill={INK} />
          </g>
          <circle cx="28" cy="70" r="3" fill={PAPER} opacity="0.7" />
          <circle cx="34" cy="62" r="2" fill={PAPER} opacity="0.7" />
          <circle cx="128" cy="76" r="2.5" fill={PAPER} opacity="0.7" />
        </>
      );
    }
    case "closeword":
      // Peringkat kedekatan: makin dekat, makin panjang.
      return (
        <>
          {[
            [100, GREEN],
            [78, "#7bc96f"],
            [56, YELLOW],
            [34, GREY],
          ].map(([w, c], k) => (
            <g key={k}>
              <text x="30" y={24 + k * 18} dy="0.35em" textAnchor="end" fontSize="9" fontWeight={700} fill={INK}>
                #{k + 1}
              </text>
              <rect x="36" y={17 + k * 18} width={w as number} height="13" rx="6.5" fill={c as string} />
            </g>
          ))}
        </>
      );
    case "spellbee":
      return (
        <>
          {[0, 1, 2, 3, 4, 5].map((k) => {
            const a = (Math.PI / 3) * k + Math.PI / 6;
            return <polygon key={k} points={hex(80 + 26 * Math.cos(a), 50 + 26 * Math.sin(a), 14)} fill={PAPER} stroke="#e9b52c" strokeWidth="2" />;
          })}
          <polygon points={hex(80, 50, 14)} fill="#f5c518" stroke="#d99f0b" strokeWidth="2" />
          {/* Lebah kecil di pojok. */}
          <g transform="translate(128 22) rotate(-15)">
            <ellipse cx="-3" cy="-7" rx="6" ry="4" fill={PAPER} opacity="0.9" />
            <ellipse cx="4" cy="-7" rx="6" ry="4" fill={PAPER} opacity="0.9" />
            <ellipse cx="0" cy="0" rx="11" ry="7" fill="#f5c518" stroke={INK} strokeWidth="1.5" />
            <path d="M-3 -6.5 v13 M3 -6.5 v13" stroke={INK} strokeWidth="2.5" />
            <circle cx="9" cy="-1" r="1.3" fill={INK} />
          </g>
        </>
      );
    case "connect":
      return (
        <>
          {["#f5d061", "#8fd18a", "#8ab8f0", "#b99be8"].map((c, k) => (
            <g key={c}>
              <rect x="26" y={14 + k * 19} width="108" height="15" rx="4" fill={c} />
              {[0, 1, 2, 3].map((j) => (
                <rect key={j} x={31 + j * 25.5} y={18.5 + k * 19} width="21" height="6" rx="3" fill={PAPER} opacity="0.8" />
              ))}
            </g>
          ))}
        </>
      );
    case "squares": {
      const s = 30;
      const pos = [
        [48, 18, "K"],
        [82, 18, "A"],
        [48, 52, "T"],
        [82, 52, "U"],
      ] as const;
      return (
        <>
          {pos.map(([x, y, ch]) => (
            <Tile key={ch} x={x} y={y} s={s} fill={PAPER} r={5} />
          ))}
          {/* Jalur geser: K -> A -> T -> U, menyilang di tengah. Digambar di
              antara ubin dan hurufnya supaya huruf tetap terbaca. */}
          <polyline points="63,33 97,33 63,67 97,67" fill="none" stroke="#7fd19b" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
          {pos.map(([x, y, ch]) => (
            <text key={ch} x={x + s / 2} y={y + s / 2} dy="0.35em" textAnchor="middle" fontSize={s * 0.55} fontWeight={700} fill={INK}>
              {ch}
            </text>
          ))}
        </>
      );
    }
    case "combinations": {
      const letters = ["M", "A", "G", "A", "N", "G"];
      return (
        <>
          {letters.map((ch, k) => (
            <Tile key={k} x={35 + (k % 3) * 31} y={18 + Math.floor(k / 3) * 33} s={27} fill={k === 1 || k === 4 ? "#f08a3c" : PAPER} color={k === 1 || k === 4 ? PAPER : INK} ch={ch} r={5} />
          ))}
          <rect x="128" y="22" width="6" height="56" rx="3" fill={PAPER} opacity="0.7" />
          <rect x="128" y="46" width="6" height="32" rx="3" fill="#f08a3c" />
        </>
      );
    }
    case "phrazle": {
      // Frasa setengah terbuka: ubin kosong = huruf yang belum ditebak.
      const rows = ["TEBAK", "FRASA"];
      const hidden = new Set(["0-2", "1-1", "1-3"]);
      return (
        <>
          {rows.map((w, r) =>
            [...w].map((ch, k) => {
              const h = hidden.has(`${r}-${k}`);
              return <Tile key={`${r}-${k}`} x={26 + k * 22} y={26 + r * 26} s={20} fill={h ? "#7fbfb8" : PAPER} ch={h ? undefined : ch} color={INK} />;
            }),
          )}
        </>
      );
    }
    case "waffle": {
      const s = 14;
      const g = 3;
      const colors = [GREEN, YELLOW, GREEN, GREY, GREEN];
      return (
        <g transform="translate(43.5 13.5)">
          {Array.from({ length: 25 }, (_, k) => {
            const x = k % 5;
            const y = Math.floor(k / 5);
            if (x % 2 && y % 2) return null;
            return <rect key={k} x={x * (s + g)} y={y * (s + g)} width={s} height={s} rx="3" fill={colors[(x + y * 2) % 5]} />;
          })}
        </g>
      );
    }
    case "wordsearch": {
      const g = ["KUDA", "ASIN", "TEBU", "ORAK"];
      const s = 15;
      return (
        <g transform="translate(50 12)">
          <rect x="-4" y="-4" width={4 * s + 8} height={4 * s + 8} rx="5" fill={PAPER} />
          {/* Kapsul: KUDA mendatar dan diagonal K-S-B-K. */}
          <rect x="-1" y="1" width={4 * s + 2} height={s - 2} rx={(s - 2) / 2} fill="#5b8def" opacity="0.35" />
          <line x1={s / 2} y1={s / 2} x2={3.5 * s} y2={3.5 * s} stroke="#f08a3c" strokeWidth={s - 3} strokeLinecap="round" opacity="0.35" />
          {g.flatMap((w, y) =>
            [...w].map((ch, x) => (
              <text key={`${x}-${y}`} x={x * s + s / 2} y={y * s + s / 2} dy="0.35em" textAnchor="middle" fontSize="10" fontWeight={700} fill={INK}>
                {ch}
              </text>
            )),
          )}
          <line x1="8" y1={4 * s + 15} x2="52" y2={4 * s + 15} stroke={INK} strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </g>
      );
    }
    case "unwordle": {
      const rows = [
        [GREY, YELLOW, GREY, GREY, GREY],
        [YELLOW, GREY, YELLOW, GREY, GREY],
        [GREEN, GREY, GREEN, YELLOW, GREY],
      ];
      const s = 15;
      return (
        <g transform="translate(41 11)">
          {rows.map((r, y) => r.map((c, x) => <rect key={`${x}-${y}`} x={x * (s + 2)} y={y * (s + 2)} width={s} height={s} rx="2" fill={c} />))}
          {[..."SAKIT"].map((ch, x) => (
            <Tile key={x} x={x * (s + 2)} y={3 * (s + 2)} s={s} fill={GREEN} ch={ch} r={2} />
          ))}
          <rect x="-1" y="-1" width={s + 2} height={s + 2} rx="3" fill="none" stroke={INK} strokeWidth="1" strokeDasharray="2 1.5" />
        </g>
      );
    }
    case "mothshot": {
      return (
        <>
          <path d="M26 64 Q56 28 82 54 T116 38" fill="none" stroke={GREY} strokeWidth="1.6" strokeDasharray="3 3" />
          <line x1="128" y1="0" x2="128" y2="22" stroke={INK} strokeWidth="1.5" />
          <path d="M121 22h14l-2 6h-10Z" fill={INK} />
          <circle cx="128" cy="39" r="21" fill={YELLOW} opacity="0.25" />
          <circle cx="128" cy="38" r="10" fill={YELLOW} stroke={INK} strokeWidth="1.2" />
          <g transform="translate(26 64)">
            <path d="M0 -2C-6 -14 -18 -14 -17 -5C-16 1 -7 1 0 0Z" fill={INK} opacity="0.8" />
            <path d="M0 -2C6 -14 18 -14 17 -5C16 1 7 1 0 0Z" fill={INK} opacity="0.8" />
            <ellipse cx="0" cy="1" rx="2" ry="7" fill={INK} />
          </g>
          <rect x="44" y="80" width="40" height="13" rx="3" fill={PAPER} />
          <text x="64" y="89.5" textAnchor="middle" fontSize="8" fontWeight={700} fill={INK}>
            132 ↑
          </text>
          <rect x="88" y="80" width="34" height="13" rx="3" fill={GREEN} />
          <text x="105" y="89.5" textAnchor="middle" fontSize="8" fontWeight={700} fill={PAPER}>
            Kena!
          </text>
        </>
      );
    }
    case "numberle": {
      const s = 15;
      const rows: [string, string[]][] = [
        ["12+34=46", [GREY, YELLOW, GREY, GREY, GREY, GREEN, GREY, GREY]],
        ["8×9-2=70", [YELLOW, GREEN, YELLOW, GREEN, GREEN, GREEN, GREEN, GREEN]],
        ["9×8-2=70", Array(8).fill(GREEN)],
      ];
      return (
        <g transform="translate(13 24)">
          {rows.map(([eq, cols], y) =>
            [...eq].map((ch, x) => <Tile key={`${x}-${y}`} x={x * (s + 2)} y={y * (s + 2)} s={s} fill={cols[x]!} ch={ch} r={2} />),
          )}
        </g>
      );
    }
    case "worldle": {
      const rows = [
        { y: 16, rot: 0 },
        { y: 40, rot: -45 },
        { y: 64, rot: null },
      ];
      return (
        <>
          <rect x="14" y="14" width="66" height="72" rx="8" fill={PAPER} />
          <path d="M30 34 l12 -8 l14 4 l8 9 l-3 10 l7 9 l-7 12 l-13 4 l-9 -6 l-11 2 l-4 -13 l4 -11 z" fill={INK} />
          {rows.map((r, i) => (
            <g key={i}>
              <rect x="88" y={r.y} width="58" height="18" rx="4" fill={r.rot === null ? GREEN : PAPER} />
              <rect x="93" y={r.y + 7} width="26" height="4" rx="2" fill={r.rot === null ? PAPER : GREY} />
              {r.rot === null ? (
                <circle cx="135" cy={r.y + 9} r="4" fill={YELLOW} />
              ) : (
                <polygon points={`131,${r.y + 5} 140,${r.y + 9} 131,${r.y + 13}`} fill={INK} transform={`rotate(${r.rot} 135 ${r.y + 9})`} />
              )}
            </g>
          ))}
        </>
      );
    }
    case "globle": {
      return (
        <>
          <circle cx="80" cy="50" r="40" fill={PAPER} stroke={INK} strokeWidth="2.5" />
          <ellipse cx="80" cy="50" rx="17" ry="40" fill="none" stroke={GREY} strokeWidth="1.2" />
          <line x1="40" y1="50" x2="120" y2="50" stroke={GREY} strokeWidth="1.2" />
          <path d="M50 32 q10 -9 22 -5 q6 8 -2 14 q-12 5 -20 -2 z" fill="#fde68a" />
          <path d="M86 22 q13 -2 19 9 q-4 10 -15 8 q-8 -6 -4 -17 z" fill="#f59e0b" />
          <path d="M62 58 q11 -5 19 2 q2 11 -9 15 q-12 0 -10 -17 z" fill="#dc2626" />
          <path d="M92 54 q9 1 11 10 q-6 9 -13 4 z" fill={GREEN} />
        </>
      );
    }
    case "flagle": {
      const x = 32;
      const y = 14;
      const w = 96;
      const h = 66;
      const tw = w / 2;
      const th = h / 3;
      return (
        <>
          {/* Bendera contoh: garis merah-putih dengan kanton biru. */}
          <rect x={x} y={y} width={w} height={h} rx="6" fill={PAPER} />
          <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} fill="#eef2f7" />
          {[0.28, 0.5, 0.72].map((p) => (
            <rect key={p} x={x + 3} y={y + h * p - 3} width={w - 6} height="6" fill="#dc2626" opacity="0.78" />
          ))}
          <rect x={x + 3} y={y + 3} width="28" height="20" fill="#2563eb" />
          <path
            d={`M${x + 12} ${y + 7} l2 4.5 4.8 .4 -3.7 3 1.2 4.7 -4.3 -2.5 -4.3 2.5 1.2 -4.7 -3.7 -3 4.8 -.4z`}
            fill={PAPER}
          />
          {/* Enam ubin penutup; kanan bawah sudah terbuka. */}
          {Array.from({ length: 6 }, (_, k) =>
            k === 5 ? null : (
              <rect
                key={k}
                x={x + (k % 2) * tw + 1}
                y={y + Math.floor(k / 2) * th + 1}
                width={tw - 2}
                height={th - 2}
                rx="2.5"
                fill={INK}
                opacity="0.85"
              />
            ),
          )}
          <text x={x + tw / 2} y={y + th * 1.5} dy="0.35em" textAnchor="middle" fontSize="15" fontWeight={800} fill={PAPER}>
            ?
          </text>
        </>
      );
    }
    case "georiddle": {
      const x0 = 42;
      const y0 = 22;
      const s = 22;
      const g = 3;
      const filled = new Set([0, 1, 4, 7]);
      return (
        <>
          {[0, 1, 2].map((k) => (
            <rect key={`c${k}`} x={x0 + k * (s + g)} y={y0 - 11} width={s} height="7" rx="2" fill={GREY} opacity="0.75" />
          ))}
          {[0, 1, 2].map((k) => (
            <rect key={`r${k}`} x={x0 - 13} y={y0 + k * (s + g)} width="9" height={s} rx="2" fill={GREY} opacity="0.75" />
          ))}
          {Array.from({ length: 9 }, (_, k) => {
            const x = x0 + (k % 3) * (s + g);
            const y = y0 + Math.floor(k / 3) * (s + g);
            const hit = filled.has(k);
            return (
              <g key={k}>
                <rect
                  x={x}
                  y={y}
                  width={s}
                  height={s}
                  rx="3"
                  fill={hit ? GREEN : PAPER}
                  stroke={hit ? GREEN : GREY}
                  strokeWidth="1"
                  strokeDasharray={hit ? undefined : "2 2"}
                />
                {hit && (
                  <path d={`M${x + 5.5} ${y + s / 2} l4 4 l7 -8`} fill="none" stroke={PAPER} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </g>
            );
          })}
          <circle cx="133" cy="30" r="8" fill={YELLOW} opacity="0.75" />
          <text x="133" y="30" dy="0.35em" textAnchor="middle" fontSize="9" fontWeight={800} fill={PAPER}>
            9
          </text>
        </>
      );
    }
    case "townle": {
      // Pin peta + dua baris petunjuk jarak.
      return (
        <>
          <rect x="10" y="12" width="76" height="76" rx="9" fill={PAPER} />
          <path d="M16 42 q12 -16 26 -8 q10 14 -4 22 q-18 8 -22 -14 z" fill={GREEN} opacity="0.45" />
          <path d="M58 22 q14 -4 20 8 q-2 16 -14 16 q-10 -8 -6 -24 z" fill={GREEN} opacity="0.35" />
          <path d="M34 60 q14 -4 24 6 q0 12 -12 14 q-14 -4 -12 -20 z" fill={GREEN} opacity="0.3" />
          <circle cx="52" cy="44" r="6.5" fill="#dc2626" />
          <path d="M52 51 l-5 9 h10 z" fill="#dc2626" />
          {[
            { y: 20, km: "820 km", w: 54 },
            { y: 46, km: "120 km", w: 34 },
          ].map((r) => (
            <g key={r.y}>
              <rect x="94" y={r.y} width="58" height="16" rx="4" fill={PAPER} />
              <rect x="99" y={r.y + 6} width={r.w} height="4" rx="2" fill={YELLOW} />
              <text x="147" y={r.y + 11} dy="0.35em" textAnchor="end" fontSize="7" fontWeight={700} fill={INK}>
                {r.km}
              </text>
            </g>
          ))}
        </>
      );
    }
    case "geoguesser": {
      // Peta datar + garis tebakan ke jawaban.
      return (
        <>
          <rect x="8" y="14" width="144" height="72" rx="6" fill="#eaf2f8" />
          <path d="M20 30 q16 -8 28 2 q6 12 -6 18 q-20 2 -22 -20 z" fill={GREEN} opacity="0.45" />
          <path d="M74 26 q18 -6 30 4 q8 16 -8 22 q-22 4 -24 -26 z" fill={GREEN} opacity="0.5" />
          <path d="M116 50 q14 -4 22 6 q-2 14 -14 14 q-12 -6 -8 -20 z" fill={GREEN} opacity="0.38" />
          <line x1="60" y1="66" x2="104" y2="44" stroke={INK} strokeWidth="1.6" strokeDasharray="4 3" />
          <circle cx="60" cy="66" r="4.5" fill={INK} />
          <circle cx="104" cy="44" r="6" fill={YELLOW} stroke={INK} strokeWidth="1.5" />
          <rect x="86" y="72" width="34" height="12" rx="6" fill={INK} />
          <text x="103" y="78.5" dy="0.35em" textAnchor="middle" fontSize="7.5" fontWeight={700} fill={PAPER}>
            4.120
          </text>
        </>
      );
    }
    case "solitaire": {
      // Dua punggung kartu + tiga kartu berkipas.
      const W = 34;
      const H = 48;
      const card = (x: number, y: number, rot: number, back: string | null, rank?: string, suit?: string, ink?: string) => (
        <g transform={`translate(${x} ${y}) rotate(${rot})`}>
          <rect width={W} height={H} rx="4" fill={back ?? PAPER} stroke={INK} strokeWidth="1.4" />
          {back ? (
            <>
              <rect x="3.5" y="3.5" width={W - 7} height={H - 7} rx="2.5" fill="none" stroke={PAPER} strokeWidth="1" opacity="0.55" />
              <path d={`M6 6 L${W - 6} ${H - 6} M${W - 6} 6 L6 ${H - 6}`} stroke={PAPER} strokeWidth="1" opacity="0.35" />
            </>
          ) : (
            <>
              <text x="5" y="14" fontSize="9" fontWeight="800" fill={ink}>
                {rank}
              </text>
              <text x="5" y="22" fontSize="8" fill={ink}>
                {suit}
              </text>
              <text x={W - 6} y={H - 6} textAnchor="end" fontSize="16" fill={ink}>
                {suit}
              </text>
            </>
          )}
        </g>
      );
      return (
        <g transform="translate(88 50)">
          {card(-66, -20, -20, GREEN)}
          {card(-54, -23, -13, YELLOW)}
          {card(-38, -24, -8, null, "A", "♠", INK)}
          {card(-20, -23, 0, null, "K", "♥", "#dc2626")}
          {card(-2, -22, 8, null, "A", "♣", INK)}
        </g>
      );
    }
    case "snowrider": {
      // Lereng salju: jalan meliuk, dua pinus, satu kado, kereta kecil.
      return (
        <>
          <path d="M0 34 Q42 24 84 32 T160 28 V100 H0Z" fill={PAPER} />
          <path d="M0 34 Q42 24 84 32 T160 28" fill="none" stroke={GREY} strokeWidth="1" opacity="0.5" />
          <path d="M78 34 C74 46 98 52 94 64 C90 78 64 84 56 100 H114 C118 82 108 70 110 56 C112 44 92 42 88 34 Z" fill={GREY} opacity="0.5" />
          <path d="M84 40 l2 6 M97 50 l1 7 M85 62 l2 7 M97 74 l1 7 M80 86 l0 7" stroke={PAPER} strokeWidth="2" strokeLinecap="round" />
          <path d="M26 42 l10 -16 l10 16 Z" fill={GREEN} />
          <path d="M22 56 l14 -20 l14 20 Z" fill={GREEN} />
          <rect x="32" y="56" width="8" height="10" rx="1" fill={INK} opacity="0.75" />
          <path d="M124 26 l8 -14 l8 14 Z" fill={GREEN} />
          <path d="M121 38 l11 -16 l11 16 Z" fill={GREEN} />
          <rect x="124" y="38" width="7" height="9" rx="1" fill={INK} opacity="0.75" />
          <rect x="112" y="70" width="24" height="20" rx="2.5" fill={YELLOW} />
          <rect x="109" y="65" width="30" height="7" rx="2" fill={INK} />
          <rect x="121" y="65" width="6" height="25" fill={PAPER} />
          <rect x="109" y="77" width="30" height="5" fill={PAPER} />
          <ellipse cx="66" cy="93" rx="21" ry="3.5" fill={INK} opacity="0.16" />
          <path d="M52 84 L82 84 L77 91 L56 91 Z" fill={INK} />
          <path d="M52 92 L82 92" stroke={GREY} strokeWidth="3.5" strokeLinecap="round" />
          <rect x="60" y="73" width="13" height="12" rx="4" fill={GREEN} />
          <circle cx="66.5" cy="68" r="6" fill={YELLOW} />
          <path d="M60.5 66 a6 6 0 0 1 12 0 Z" fill={INK} />
        </>
      );
    }
    case "driftboss": {
      // Jalan isometrik zig-zag: ubin belah ketupat bersisi tebal, mobil kecil, koin.
      const TW = 26;
      const TH = 12;
      const at = (i: number, j: number): [number, number] => [30 + (i - j) * (TW / 2), 8 + (i + j) * (TH / 2)];
      const path: [number, number][] = [];
      for (let i = 0; i <= 4; i++) path.push([i, 0]);
      for (let j = 1; j <= 3; j++) path.push([4, j]);
      for (let i = 5; i <= 11; i++) path.push([i, 3]);
      const key = (i: number, j: number) => `${i},${j}`;
      const has = new Set(path.map(([i, j]) => key(i, j)));
      const [carX, carY] = at(6.5, 3);
      const [coinX, coinY] = at(9, 3);
      const hw = TW / 2;
      const hh = TH / 2;
      const thick = 5;
      return (
        <>
          {path.map(([i, j]) => {
            const [x, y] = at(i, j);
            return (
              <g key={key(i, j)}>
                {!has.has(key(i + 1, j)) && (
                  <polygon points={`${x + hw},${y} ${x},${y + hh} ${x},${y + hh + thick} ${x + hw},${y + thick}`} fill={GREY} />
                )}
                {!has.has(key(i, j + 1)) && (
                  <polygon points={`${x - hw},${y} ${x},${y + hh} ${x},${y + hh + thick} ${x - hw},${y + thick}`} fill={GREY} opacity="0.8" />
                )}
                <polygon points={`${x},${y - hh} ${x + hw},${y} ${x},${y + hh} ${x - hw},${y}`} fill={PAPER} stroke={INK} strokeOpacity="0.35" strokeWidth="0.8" />
              </g>
            );
          })}
          <g transform={`translate(${carX} ${carY}) rotate(26.57)`}>
            <rect x="-11" y="-5.5" width="22" height="11" rx="3.4" fill={GREEN} stroke={INK} strokeWidth="1.2" />
            <rect x="-4.5" y="-3.6" width="7" height="7.2" rx="1.6" fill={PAPER} />
            <circle cx="7.6" cy="-2.6" r="1.5" fill={YELLOW} />
            <circle cx="7.6" cy="2.6" r="1.5" fill={YELLOW} />
          </g>
          <circle cx={coinX} cy={coinY - 8} r="5" fill={YELLOW} stroke={INK} strokeWidth="1.3" />
          <circle cx={coinX} cy={coinY - 8} r="2.2" fill="none" stroke={INK} strokeOpacity="0.45" strokeWidth="1" />
          <ellipse cx={coinX} cy={coinY + 2} rx="4.5" ry="1.7" fill={INK} opacity="0.18" />
        </>
      );
    }
    case "crosswordle": {
      const black = new Set([1, 8, 12, 16, 23]);
      const s = 14;
      return (
        <g transform="translate(45 15)">
          <rect x="-2" y="-2" width={5 * s + 4} height={5 * s + 4} rx="3" fill={INK} />
          {Array.from({ length: 25 }, (_, k) => (
            <rect
              key={k}
              x={(k % 5) * s + 1}
              y={Math.floor(k / 5) * s + 1}
              width={s - 2}
              height={s - 2}
              fill={black.has(k) ? INK : k === 0 || k === 6 ? GREEN : k === 3 ? YELLOW : PAPER}
            />
          ))}
        </g>
      );
    }
    case "strands": {
      const pts: [number, number][] = [];
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) pts.push([30 + x * 20, 20 + y * 20]);
      const path = [0, 7, 8, 15, 16, 17, 10];
      return (
        <>
          <polyline points={path.map((i) => pts[i].join(",")).join(" ")} fill="none" stroke="#5b8def" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
          {pts.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={path.includes(i) ? 6 : 4.5} fill={path.includes(i) ? "#3d6fd6" : PAPER} stroke={path.includes(i) ? "none" : "#9db6e8"} strokeWidth="1.5" />
          ))}
        </>
      );
    }
    case "multidle": {
      // 2/4/8/16 papan mini; tiap papan = satu baris ubin hijau/kuning.
      const boards = [2, 4, 8, 16][mode] ?? 2;
      const cols = boards <= 4 ? 2 : 4;
      const rows = boards / cols;
      const bw = 100 / cols;
      const bh = Math.min(24, (64 - (rows - 1) * 4) / rows);
      const top = 12 + (64 - (rows * bh + (rows - 1) * 4)) / 2;
      return (
        <>
          {Array.from({ length: boards }, (_, b) => {
            const x0 = 30 + (b % cols) * bw;
            const y0 = top + Math.floor(b / cols) * (bh + 4);
            const t = (bw - 6) / 5;
            return (
              <g key={b}>
                <rect x={x0} y={y0} width={bw - 3} height={bh} rx="3" fill={PAPER} opacity="0.75" />
                {[0, 1, 2, 3, 4].map((j) => (
                  <rect key={j} x={x0 + 1.5 + j * t} y={y0 + bh / 2 - t / 2 + 0.5} width={t - 1} height={t - 1} rx="1" fill={(b + j) % 3 === 0 ? YELLOW : (b + j) % 3 === 1 ? GREEN : GREY} />
                ))}
              </g>
            );
          })}
          <text x="80" y="90" textAnchor="middle" fontSize="12" fontWeight={800} fill={INK}>
            ×{boards}
          </text>
        </>
      );
    }
    case "weaver": {
      // Tangga kata: tiap langkah mengganti satu huruf (yang diwarnai).
      const words = ["BATU", "BAKU", "BUKU"];
      const changed = (r: number, k: number) => (r === 1 && k === 2) || (r === 2 && k === 1);
      return (
        <>
          {words.map((w, r) => (
            <g key={w}>
              {[...w].map((ch, k) => (
                <Tile key={k} x={51 + k * 15} y={8 + r * 30} s={13} fill={changed(r, k) ? "#8b5cf6" : PAPER} color={changed(r, k) ? PAPER : INK} ch={ch} />
              ))}
              {r < 2 && <path d={`M80 ${24 + r * 30} v9 m-4 -4 l4 4 l4 -4`} fill="none" stroke="#6d4bc4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          ))}
        </>
      );
    }
    case "sudoku": {
      const nums = ["5", "", "8", "", "3", "", "9", "", "1"];
      const s = 22;
      return (
        <g transform="translate(47 17)">
          <rect width={s * 3} height={s * 3} rx="4" fill={PAPER} stroke={INK} strokeWidth="2" />
          <path d={`M${s} 0v${s * 3}M${s * 2} 0v${s * 3}M0 ${s}h${s * 3}M0 ${s * 2}h${s * 3}`} stroke={GREY} strokeWidth="1" />
          {nums.map((n, k) =>
            n ? (
              <text key={k} x={(k % 3) * s + s / 2} y={Math.floor(k / 3) * s + s / 2} dy="0.35em" textAnchor="middle" fontSize="13" fontWeight={700} fill={k === 4 ? "#2563eb" : INK}>
                {n}
              </text>
            ) : null,
          )}
        </g>
      );
    }
    case "furdle": {
      const word = "KERJA";
      const fills = [GREEN, GREY, YELLOW, GREEN, GREEN];
      return (
        <>
          {[...word].map((ch, k) => (
            <Tile key={k} x={29 + k * 21} y={22} s={18} fill={fills[k]} ch={ch} />
          ))}
          {[0, 1, 2, 3, 4].map((k) => (
            <rect key={k} x={29 + k * 21} y={46} width={18} height={18} rx={3} fill="none" stroke="#7fb58c" strokeWidth="1.5" />
          ))}
          {[0, 1, 2, 3, 4].map((k) => (
            <rect key={k} x={29 + k * 21} y={70} width={18} height={18} rx={3} fill="none" stroke="#7fb58c" strokeWidth="1.5" opacity="0.5" />
          ))}
        </>
      );
    }
    case "game2048": {
      const tiles = [
        ["2", "#eee4da", INK],
        ["4", "#ede0c8", INK],
        ["8", "#f2b179", PAPER],
        ["2048", "#edc22e", PAPER],
      ] as const;
      return (
        <g transform="translate(46 12)">
          <rect width="76" height="76" rx="6" fill="#bbada0" />
          {tiles.map(([v, bg, fg], k) => (
            <g key={v}>
              <rect x={4 + (k % 2) * 36} y={4 + Math.floor(k / 2) * 36} width="32" height="32" rx="4" fill={bg} />
              <text x={20 + (k % 2) * 36} y={20 + Math.floor(k / 2) * 36} dy="0.35em" textAnchor="middle" fontSize={v.length > 2 ? 10 : 15} fontWeight={800} fill={fg}>
                {v}
              </text>
            </g>
          ))}
        </g>
      );
    }
    case "bluepuzzle": {
      const orange = new Set([2, 5, 6, 7, 10, 13]);
      return (
        <g transform="translate(46 12)">
          {Array.from({ length: 16 }, (_, k) => (
            <rect key={k} x={(k % 4) * 19} y={Math.floor(k / 4) * 19} width="16" height="16" rx="3" fill={orange.has(k) ? "#f97316" : "#2563eb"} />
          ))}
        </g>
      );
    }
    case "blockblast": {
      // Keping tetromino: [x, y] sel dalam satuan 13.
      const pieces: [string, [number, number][]][] = [
        ["#f59e0b", [[0, 0], [1, 0], [2, 0], [1, 1]]],
        ["#10b981", [[4, 0], [4, 1], [5, 1], [5, 2]]],
        ["#8b5cf6", [[0, 3], [1, 3], [2, 3], [3, 3]]],
        ["#ef4444", [[7, 0], [8, 0], [7, 1], [8, 1]]],
        ["#06b6d4", [[6, 3], [7, 3], [8, 3], [8, 2]]],
      ];
      return (
        <g transform="translate(22 24)">
          {pieces.flatMap(([c, cells]) =>
            cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x * 13} y={y * 13} width="12" height="12" rx="2.5" fill={c} />),
          )}
        </g>
      );
    }
    case "minesweeper": {
      const s = 17;
      return (
        <>
          <g transform="translate(46 14)">
            {Array.from({ length: 16 }, (_, k) => (
              <rect key={k} x={(k % 4) * s} y={Math.floor(k / 4) * s} width={s - 2} height={s - 2} rx="2.5" fill={[0, 1, 4, 5, 8].includes(k) ? "#eef2ea" : "#9fbf8f"} />
            ))}
            <text x={s / 2 - 1} y={s * 2.5 - 1} dy="0.35em" textAnchor="middle" fontSize="10" fontWeight={800} fill="#2563eb">
              1
            </text>
            <text x={s * 1.5 - 1} y={s * 1.5 - 1} dy="0.35em" textAnchor="middle" fontSize="10" fontWeight={800} fill={GREEN}>
              2
            </text>
            {/* Bendera */}
            <path d={`M${s * 2.5 - 3} ${s * 0.5 + 5} v-9 l7 3 l-7 3`} fill="#ef4444" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
          </g>
          {/* Ranjau */}
          <g transform="translate(122 66)">
            <path d="M-13 0h26M0 -13v26M-9 -9l18 18M9 -9l-18 18" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
            <circle r="8.5" fill={INK} />
            <circle cx="-3" cy="-3" r="2.2" fill={PAPER} />
          </g>
        </>
      );
    }
    default:
      return ART_FILES[id]?.() ?? null;
  }
}

export function GameArt({ id, mode }: { id: string; mode?: number }) {
  return (
    <svg viewBox="0 0 160 100" className="size-full" aria-hidden fontFamily="inherit">
      {art(id, mode)}
    </svg>
  );
}

// Ilustrasi kartu di halaman /games. SVG buatan sendiri, satu per game, semua
// di viewBox 160x100 (rasio 16:10 = area ilustrasi kartu). Latar pastelnya
// dipasang kartu (warna dari lib/game-list.ts), jadi warna di sini sengaja
// dipaku -- tidak ikut tema -- supaya tetap kontras di atas pastel.
import type { ReactNode } from "react";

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
      return null;
  }
}

export function GameArt({ id, mode }: { id: string; mode?: number }) {
  return (
    <svg viewBox="0 0 160 100" className="size-full" aria-hidden fontFamily="inherit">
      {art(id, mode)}
    </svg>
  );
}

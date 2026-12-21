// Ilustrasi kartu /games untuk puzzle15: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Baki 4x4 dengan ubin plastik dua warna; satu ubin sedang digeser ke lubang.
const INK = "#1f2937";
const BLUE = "#3f63d8";
const CREAM = "#f6ead2";

const S = 18; // ukuran ubin
const G = 2.5; // celah
const TX = 44; // kiri baki
const TY = 7;

// Susunan hampir urut: lubang di (2,3), ubin 15 sedang bergeser ke kiri.
const LAYOUT = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 0, 15],
];

function TileArt({ x, y, v }: { x: number; y: number; v: number }) {
  const home = v - 1;
  const dark = (Math.floor(home / 4) + (home % 4)) % 2 === 0;
  return (
    <g>
      <rect x={x} y={y + 1.2} width={S} height={S} rx="3" fill={INK} opacity="0.35" />
      <rect x={x} y={y} width={S} height={S} rx="3" fill={dark ? BLUE : CREAM} stroke={INK} strokeWidth="1.2" />
      <rect x={x + 2} y={y + 1.6} width={S - 4} height="1.6" rx="0.8" fill="#fff" opacity={dark ? 0.35 : 0.8} />
      <rect x={x + 1.5} y={y + S - 3.4} width={S - 3} height="2" rx="1" fill="#000" opacity="0.14" />
      <text
        x={x + S / 2}
        y={y + S / 2 + 0.5}
        dy="0.35em"
        textAnchor="middle"
        fontSize={v > 9 ? 8 : 9}
        fontWeight={800}
        fill={dark ? "#ffffff" : INK}
      >
        {v}
      </text>
    </g>
  );
}

export default function Puzzle15Art() {
  const W = 4 * S + 5 * G;
  return (
    <>
      <rect x={TX - 3} y={TY - 1} width={W + 6} height={W + 6} rx="7" fill={INK} opacity="0.15" />
      <rect x={TX - 3} y={TY - 3} width={W + 6} height={W + 6} rx="7" fill="#8b97ab" stroke={INK} strokeWidth="2" />
      <rect x={TX} y={TY} width={W} height={W} rx="4" fill="#6b778b" />
      {LAYOUT.flatMap((row, r) =>
        row.map((v, c) => {
          if (!v) return null;
          // Ubin 15 digambar setengah jalan menuju lubang.
          const shift = v === 15 ? -(S + G) * 0.45 : 0;
          return <TileArt key={v} x={TX + G + c * (S + G) + shift} y={TY + G + r * (S + G)} v={v} />;
        }),
      )}
      {/* garis gerak */}
      <path d={`M${TX + W + 8} ${TY + G + 3 * (S + G) + 6} h8 M${TX + W + 10} ${TY + G + 3 * (S + G) + 12} h6`} stroke={INK} strokeWidth="1.6" strokeLinecap="round" opacity="0.5" />
      {/* stopwatch */}
      <g transform="translate(22 52)">
        <rect x="-3" y="-18" width="6" height="4" rx="1" fill={INK} />
        <circle r="13" fill="#ffffff" stroke={INK} strokeWidth="2" />
        <path d="M0 -9 V0 L6 4" stroke={INK} strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <circle r="1.6" fill={BLUE} />
      </g>
    </>
  );
}

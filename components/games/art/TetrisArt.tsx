// Ilustrasi kartu /games untuk tetris: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Sumur bertumpuk balok berbevel, satu I tegak siap masuk ke celah, kotak "berikutnya" di kanan.
const INK = "#1f2937";
const C = {
  B: "#4a73e8",
  P: "#9b7cf0",
  G: "#33c48d",
  O: "#f39a3c",
  Y: "#f2c230",
  I: "#3cc4dc",
  R: "#ef5a5a",
} as const;
type K = keyof typeof C;

const S = 10; // ukuran sel
const WX = 40; // kiri sumur
const WY = 10; // atas sumur

function Block({ x, y, c, s = S }: { x: number; y: number; c: K; s?: number }) {
  const b = s * 0.2;
  return (
    <g>
      <rect x={x} y={y} width={s} height={s} fill={C[c]} stroke={INK} strokeWidth="1.2" />
      <polygon points={`${x + 0.6},${y + 0.6} ${x + s - 0.6},${y + 0.6} ${x + s - b},${y + b} ${x + b},${y + b}`} fill="#fff" opacity="0.5" />
      <polygon points={`${x + 0.6},${y + 0.6} ${x + b},${y + b} ${x + b},${y + s - b} ${x + 0.6},${y + s - 0.6}`} fill="#fff" opacity="0.25" />
      <polygon points={`${x + 0.6},${y + s - 0.6} ${x + b},${y + s - b} ${x + s - b},${y + s - b} ${x + s - 0.6},${y + s - 0.6}`} fill="#000" opacity="0.22" />
    </g>
  );
}

const STACK: (K | null)[][] = [
  [null, "P", null, null, null, null, "O"],
  ["B", "P", "P", null, null, "G", "O"],
  ["B", "B", "B", null, "G", "G", "O"],
];

export default function TetrisArt() {
  return (
    <>
      {/* sumur */}
      <rect x={WX - 2} y={WY - 2} width={7 * S + 4} height={8 * S + 4} rx="3" fill="#ffffff" opacity="0.55" />
      <rect x={WX - 2} y={WY - 2} width={7 * S + 4} height={8 * S + 4} rx="3" fill="none" stroke={INK} strokeWidth="2.5" />

      {STACK.map((row, r) =>
        row.map((c, col) => (c ? <Block key={`${r}-${col}`} x={WX + col * S} y={WY + (5 + r) * S} c={c} /> : null)),
      )}

      {/* bayangan pendaratan */}
      <rect x={WX + 3 * S + 1} y={WY + 4 * S + 1} width={S - 2} height={4 * S - 2} fill="none" stroke={INK} strokeWidth="1" strokeDasharray="2 2" opacity="0.4" />
      {/* I yang jatuh */}
      {[0, 1, 2, 3].map((k) => (
        <Block key={k} x={WX + 3 * S} y={WY + k * S} c="I" />
      ))}

      {/* kotak berikutnya */}
      <rect x="118" y="12" width="30" height="26" rx="3" fill="#ffffff" opacity="0.55" />
      <rect x="118" y="12" width="30" height="26" rx="3" fill="none" stroke={INK} strokeWidth="2" />
      <Block x={124} y={20} c="R" s={6} />
      <Block x={130} y={20} c="R" s={6} />
      <Block x={130} y={26} c="R" s={6} />
      <Block x={136} y={26} c="R" s={6} />

      {/* panel skor */}
      {[46, 58, 70].map((y, k) => (
        <g key={y}>
          <rect x="118" y={y} width="30" height="9" rx="2" fill="#ffffff" opacity="0.55" stroke={INK} strokeWidth="1.5" />
          <rect x="121" y={y + 3.5} width={k === 1 ? 12 : 8} height="2" rx="1" fill={INK} opacity="0.45" />
          <rect x={k === 1 ? 137 : 141} y={y + 2.5} width={k === 1 ? 8 : 4} height="4" rx="1" fill={INK} />
        </g>
      ))}

      {/* balok jatuh di kiri, hiasan */}
      <Block x={14} y={30} c="Y" s={8} />
      <Block x={22} y={30} c="Y" s={8} />
      <Block x={14} y={38} c="Y" s={8} />
      <Block x={22} y={38} c="Y" s={8} />
      <Block x={18} y={56} c="G" s={8} />
      <Block x={18} y={64} c="G" s={8} />
      <Block x={18} y={72} c="G" s={8} />
      <Block x={26} y={72} c="G" s={8} />
    </>
  );
}

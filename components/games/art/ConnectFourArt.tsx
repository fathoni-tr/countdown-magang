// Ilustrasi kartu /games untuk connectfour (viewBox 160x100): papan biru 7x6
// dipotong bawah, keping merah-kuning, satu keping sedang jatuh.
const INK = "#1f2937";
const RED = "#e2524a";
const YEL = "#f3c33c";

// Isi papan (baris 0 = atas), 0 kosong, 1 kuning, 2 merah.
const GRID = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 2, 0, 0, 0],
  [0, 0, 1, 1, 0, 0, 0],
  [0, 2, 1, 2, 1, 0, 0],
  [2, 1, 2, 1, 2, 0, 1],
];

export default function ConnectFourArt() {
  const s = 15;
  const x0 = 28;
  const y0 = 12;
  return (
    <>
      <defs>
        <mask id="c4art-holes">
          <rect x="0" y="0" width="160" height="100" fill="#fff" />
          {GRID.flatMap((row, r) => row.map((_, c) => <circle key={`${r}${c}`} cx={x0 + 7.5 + c * s} cy={y0 + 7.5 + r * s} r="5.6" fill="#000" />))}
        </mask>
      </defs>
      <rect x={x0 - 3} y={y0 - 3} width={7 * s + 6} height={6 * s + 6} rx="6" fill="#eef1f6" />
      {GRID.flatMap((row, r) =>
        row.map((v, c) => (v ? <circle key={`${r}${c}`} cx={x0 + 7.5 + c * s} cy={y0 + 7.5 + r * s} r="6.2" fill={v === 1 ? YEL : RED} /> : null)),
      )}
      {/* Keping jatuh di kolom 5. */}
      <circle cx={x0 + 7.5 + 5 * s} cy={y0 + 7.5 + 3.4 * s} r="6.2" fill={YEL} />
      <rect x={x0 - 3} y={y0 - 3} width={7 * s + 6} height={6 * s + 6} rx="6" fill="#3d6fd6" stroke={INK} strokeWidth="2.5" mask="url(#c4art-holes)" />
      <path d={`M${x0 + 7.5 + 5 * s} ${y0 - 10} v8`} stroke={INK} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="2 3" />
      <circle cx={x0 + 7.5 + 5 * s} cy={y0 - 15} r="6.2" fill={RED} stroke={INK} strokeWidth="1.5" opacity="0.9" />
      <rect x={x0 - 8} y="96" width={7 * s + 16} height="4" rx="2" fill={INK} opacity="0.85" />
    </>
  );
}

// Ilustrasi kartu /games untuk tictacgo (viewBox 160x100): papan kayu, X & O
// tebal, satu O pudar = bidak yang akan hilang.
const INK = "#1f2937";

export default function TicTacGoArt() {
  const cx = (c: number) => 52 + c * 28;
  const cy = (r: number) => 22 + r * 28;
  const X = (c: number, r: number, o = 1) => (
    <path
      d={`M${cx(c) - 8} ${cy(r) - 8} L${cx(c) + 8} ${cy(r) + 8} M${cx(c) + 8} ${cy(r) - 8} L${cx(c) - 8} ${cy(r) + 8}`}
      stroke="#3b6fd8" strokeWidth="5.5" strokeLinecap="round" opacity={o}
    />
  );
  const O = (c: number, r: number, o = 1) => (
    <circle cx={cx(c)} cy={cy(r)} r="8.5" fill="none" stroke="#e2524a" strokeWidth="5.5" opacity={o} />
  );
  return (
    <>
      <rect x="34" y="4" width="92" height="92" rx="10" fill="#f6e7c8" stroke={INK} strokeWidth="2.5" />
      <g stroke="#b88a4f" strokeWidth="3" strokeLinecap="round">
        <line x1="66" y1="12" x2="66" y2="88" />
        <line x1="94" y1="12" x2="94" y2="88" />
        <line x1="42" y1="36" x2="118" y2="36" />
        <line x1="42" y1="64" x2="118" y2="64" />
      </g>
      {X(0, 0)}
      {X(1, 1)}
      {X(2, 2, 0.3)}
      {O(2, 0)}
      {O(0, 2, 0.3)}
      {O(1, 2)}
      <circle cx={cx(2)} cy={cy(2)} r="12" fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="2 3" opacity="0.5" />
      {/* Bidak di tangan: O berikutnya. */}
      <circle cx="142" cy="72" r="9" fill="none" stroke="#e2524a" strokeWidth="5.5" />
      <path d="M131 64 q-5 -6 -4 -12" stroke={INK} strokeWidth="1.6" strokeLinecap="round" fill="none" strokeDasharray="2 3" />
    </>
  );
}

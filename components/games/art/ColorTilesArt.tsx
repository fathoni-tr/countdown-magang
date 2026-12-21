// Ilustrasi kartu /games untuk colortiles: potongan papan, satu sel kosong
// diklik, garis pindai ke empat arah, dua petak oranye yang sama akan terhapus.
const INK = "#1f2937";
const COL = ["#e5484d", "#f2811d", "#f2c12e", "#3fa45b", "#3b7bea", "#8e5bd9", "#e4609c"];
const ROWS = [
  "3.1.4..2.",
  ".5..1.0.3",
  "2.......6",
  ".0.....4.",
  "4.2...3.1",
  ".3..1.6.2",
];
const X0 = 26;
const Y0 = 14;
const S = 12;
const cx = (x: number) => X0 + x * S + S / 2;
const cy = (y: number) => Y0 + y * S + S / 2;

export default function ColorTilesArt() {
  const hit = { x: 4, y: 3 };
  return (
    <>
      <rect x={X0 - 3} y={Y0 - 3} width={9 * S + 6} height={6 * S + 6} rx="6" fill="#ffffff" stroke={INK} strokeWidth="2" />
      {ROWS.flatMap((row, y) =>
        row.split("").map((ch, x) =>
          ch === "." ? (
            (x + y) % 2 === 1 && <rect key={`${x}-${y}`} x={X0 + x * S} y={Y0 + y * S} width={S} height={S} fill="#eef1f5" />
          ) : (
            <g key={`${x}-${y}`}>
              <rect x={X0 + x * S + 1.5} y={Y0 + y * S + 1.5} width={S - 3} height={S - 3} rx="2.6" fill={COL[Number(ch)]} stroke={INK} strokeWidth="1" />
              <rect x={X0 + x * S + 3} y={Y0 + y * S + 3} width={S - 6} height="1.4" rx="0.7" fill="#ffffff" opacity="0.45" />
            </g>
          ),
        ),
      )}
      {/* garis pindai: tebal ke pasangan oranye, putus-putus ke yang lain */}
      <g stroke={INK} strokeLinecap="round">
        <line x1={cx(hit.x)} y1={cy(hit.y)} x2={cx(4)} y2={cy(1) + 4} strokeWidth="1.8" />
        <line x1={cx(hit.x)} y1={cy(hit.y)} x2={cx(4)} y2={cy(5) - 4} strokeWidth="1.8" />
        <line x1={cx(hit.x)} y1={cy(hit.y)} x2={cx(1) + 4} y2={cy(3)} strokeWidth="1.2" strokeDasharray="2 2" />
        <line x1={cx(hit.x)} y1={cy(hit.y)} x2={cx(7) - 4} y2={cy(3)} strokeWidth="1.2" strokeDasharray="2 2" />
      </g>
      <circle cx={cx(hit.x)} cy={cy(hit.y)} r="2.4" fill={INK} />
      {/* penunjuk tetikus */}
      <path
        d={`M${cx(hit.x) + 2} ${cy(hit.y) + 2} l0 11 l3 -2.6 l2.4 5 l2.2 -1 l-2.4 -4.8 l4 -0.2 z`}
        fill="#ffffff"
        stroke={INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </>
  );
}

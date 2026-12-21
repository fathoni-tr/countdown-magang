// Ilustrasi kartu /games untuk simon: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Perangkat Simon bundar: empat kuadran warna, satu menyala, hub di tengah.
const INK = "#1f2937";
const CX = 80;
const CY = 50;

function quad(a0: number, sx: number, sy: number, rOut = 38, rIn = 15, gap = 2.2) {
  const a1 = a0 + Math.PI / 2;
  const p = (r: number, a: number) => `${(CX + sx * gap + r * Math.cos(a)).toFixed(1)} ${(CY + sy * gap + r * Math.sin(a)).toFixed(1)}`;
  return `M${p(rOut, a0)} A${rOut} ${rOut} 0 0 1 ${p(rOut, a1)} L${p(rIn, a1)} A${rIn} ${rIn} 0 0 0 ${p(rIn, a0)} Z`;
}

export default function SimonArt() {
  return (
    <>
      <circle cx={CX} cy={CY} r="44" fill={INK} />
      <path d={quad(Math.PI, -1, -1)} fill="#10b981" />
      <path d={quad(Math.PI * 1.5, 1, -1)} fill="#ff7a6e" />
      <path d={quad(Math.PI * 0.5, -1, 1)} fill="#c98a12" />
      <path d={quad(0, 1, 1)} fill="#2a56c6" />
      {/* Kuadran merah sedang menyala: garis kilau */}
      <path d="M86 18 A31 31 0 0 1 112 44" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
      <circle cx={CX} cy={CY} r="14" fill={INK} />
      <rect x="72" y="45" width="16" height="10" rx="2" fill="#0b0f14" />
      <text x={CX} y={CY} dy="0.35em" textAnchor="middle" fontSize="7.5" fontWeight={700} fill="#ff6b5e">
        07
      </text>
      {/* Gelombang nada */}
      <path d="M130 38 q5 12 0 24 M138 32 q8 18 0 36" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    </>
  );
}

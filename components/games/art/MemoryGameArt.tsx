// Ilustrasi kartu /games untuk memory (viewBox 160x100): tiga kartu, dua
// terbuka (pasangan rambutan), satu tertutup bermotif kawung, satu setengah dibalik.
const INK = "#1f2937";
const BACK = "#3d6fd6";

function Back({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="34" height="44" rx="5" fill={BACK} stroke={INK} strokeWidth="2.2" />
      {[0, 90, 180, 270].map((r) => (
        <ellipse key={r} cx="17" cy="15" rx="4" ry="6.5" transform={`rotate(${r} 17 22)`} fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.6" />
      ))}
    </g>
  );
}

function Rambutan({ x, y, tilt = 0 }: { x: number; y: number; tilt?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt} 17 22)`}>
      <rect width="34" height="44" rx="5" fill="#fbf8f1" stroke={INK} strokeWidth="2.2" />
      {Array.from({ length: 12 }, (_, k) => {
        const a = (Math.PI * 2 * k) / 12;
        // Dibulatkan: hasil trigonometri bisa beda di digit terakhir antara server dan browser (hydration mismatch).
        const p = (r: number, f: (x: number) => number, c: number) => +(c + f(a) * r).toFixed(2);
        return (
          <line key={k} x1={p(8, Math.cos, 17)} y1={p(8, Math.sin, 23)} x2={p(12, Math.cos, 17)} y2={p(12, Math.sin, 23)} stroke={k % 3 ? "#d23a3f" : "#7fa84a"} strokeWidth="1.8" strokeLinecap="round" />
        );
      })}
      <circle cx="17" cy="23" r="8.5" fill="#e0474c" />
      <ellipse cx="14" cy="20" rx="2.6" ry="1.8" fill="#fff" opacity="0.4" />
    </g>
  );
}

export default function MemoryGameArt() {
  return (
    <>
      <Back x={14} y={30} />
      <Rambutan x={52} y={14} tilt={-6} />
      {/* Kartu setengah dibalik: dipipihkan mendatar. */}
      <g transform="translate(109 28) scale(0.35 1)">
        <rect width="34" height="44" rx="5" fill={BACK} stroke={INK} strokeWidth="2.2" />
      </g>
      <Rambutan x={124} y={40} tilt={7} />
      <path d="M96 20 q6 -6 12 -2" stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeDasharray="2 3" />
      <rect x="40" y="88" width="80" height="4" rx="2" fill={INK} opacity="0.15" />
    </>
  );
}

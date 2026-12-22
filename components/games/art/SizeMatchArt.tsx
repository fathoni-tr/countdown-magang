// Ilustrasi kartu /games untuk sizematch (viewBox 160x100): panggung biru tua, pisang acuan (biru) dan apel
// (merah) yang terlalu besar dengan pegangan ubah ukuran; garis putus-putus = ukuran aslinya.
import { itemById } from "@/lib/sizematch";

/** Siluet setinggi/selebar `w` dengan sisi kiri di x, berdiri di y = 82. */
function Sil({ id, x, w, fill, outline }: { id: string; x: number; w: number; fill: string; outline?: boolean }) {
  const it = itemById.get(id)!;
  // Dibulatkan supaya string transform sama di server & browser.
  const k = +(w / it.box.w).toFixed(4);
  return (
    <g transform={`translate(${+(x - it.box.x * k).toFixed(2)} ${+(82 - (it.box.y + it.box.h) * k).toFixed(2)}) scale(${k})`}>
      {(outline ? it.parts.slice(0, 1) : it.parts).map((d, i) => (
        <path
          key={i}
          d={d}
          fillRule="evenodd"
          fill={outline ? "none" : fill}
          stroke={outline ? fill : undefined}
          strokeWidth={outline ? 1.4 : undefined}
          strokeDasharray={outline ? "3 2.5" : undefined}
          vectorEffect={outline ? "non-scaling-stroke" : undefined}
        />
      ))}
    </g>
  );
}

export default function SizeMatchArt() {
  return (
    <>
      <rect x="10" y="8" width="140" height="84" rx="9" fill="#101b3d" />
      <line x1="18" y1="82" x2="142" y2="82" stroke="#5a6ea8" strokeWidth="1.6" />
      <Sil id="pisang" x={22} w={56} fill="#4f8cff" />
      <Sil id="apel" x={88} w={46} fill="#ff5a5f" />
      <Sil id="apel" x={100} w={22} fill="#ffffff" outline />
      <circle cx="137" cy="27" r="7.5" fill="#ff5a5f" stroke="#fff" strokeWidth="1.6" />
      <path d="M137.5 23.5h3v3M140.5 23.5l-3 3M136.5 30.5h-3v-3M133.5 30.5l3-3" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <rect key={k} x={50 + k * 10.5} y="15" width="8" height="2.6" rx="1.3" fill="#fff" opacity={k < 3 ? 0.9 : 0.25} />
      ))}
    </>
  );
}

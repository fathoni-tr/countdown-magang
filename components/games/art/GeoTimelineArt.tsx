// Ilustrasi kartu /games untuk geotimeline: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Foto cetak lawas di atas garis waktu dengan penggeser.
const INK = "#1f2937";

export default function GeoTimelineArt() {
  return (
    <>
      <g transform="rotate(-5 80 40)">
        <rect x="46" y="8" width="68" height="56" rx="3" fill="#fffdf7" stroke={INK} strokeWidth="2.5" />
        <rect x="52" y="14" width="56" height="38" fill="#b9d3e6" />
        <circle cx="94" cy="24" r="6" fill="#f6c453" />
        <path d="M52 52 L72 30 L86 45 L94 38 L108 52 Z" fill="#4f7d6a" />
        <path d="M60 58 h40" stroke={INK} strokeWidth="2" strokeLinecap="round" opacity="0.4" />
      </g>
      <path d="M18 80 H142" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <path d="M18 74 v12 M49 76 v8 M80 74 v12 M111 76 v8 M142 74 v12" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="100" cy="80" r="8" fill="#e5533d" stroke={INK} strokeWidth="2.5" />
      <text x="18" y="96" textAnchor="middle" fontSize="8" fontWeight={700} fill={INK}>
        1900
      </text>
      <text x="142" y="96" textAnchor="middle" fontSize="8" fontWeight={700} fill={INK}>
        2025
      </text>
    </>
  );
}

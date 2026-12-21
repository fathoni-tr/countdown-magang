// Ilustrasi kartu /games untuk pacman: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Potongan koridor: Pac-Man mengejar titik, dikejar Blinky; titik besar di ujung.
const INK = "#1f2937";

export default function PacManArt() {
  return (
    <>
      {/* Dinding koridor */}
      <rect x="10" y="22" width="140" height="10" rx="5" fill="none" stroke={INK} strokeWidth="2.5" />
      <rect x="10" y="70" width="140" height="10" rx="5" fill="none" stroke={INK} strokeWidth="2.5" />
      {/* Titik */}
      {[78, 92, 106, 120].map((x) => (
        <rect key={x} x={x - 2} y="49" width="4" height="4" rx="1" fill={INK} />
      ))}
      <circle cx="138" cy="51" r="5.5" fill={INK} />
      {/* Pac-Man menghadap kanan */}
      <path d="M58 51 L72.5 43.5 A16 16 0 1 0 72.5 58.5 Z" fill="#ffd23f" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="56" cy="42" r="2" fill={INK} />
      {/* Blinky di belakang */}
      <path
        d="M14 66 V47 A13 13 0 0 1 40 47 V66 L35.7 62 L31.3 66 L27 62 L22.7 66 L18.3 62 Z"
        fill="#ff4b3e"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <ellipse cx="23" cy="47" rx="4" ry="5" fill="#fff" />
      <ellipse cx="33" cy="47" rx="4" ry="5" fill="#fff" />
      <circle cx="25" cy="48" r="2.2" fill="#2235c8" />
      <circle cx="35" cy="48" r="2.2" fill="#2235c8" />
    </>
  );
}

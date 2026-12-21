// Ilustrasi kartu /games untuk snake: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Papan catur samar, ular biru berbelok, apel merah di depan kepala.
const INK = "#1f2937";
const BLUE = "#4a7cf0";
const BLUE_TAIL = "#8fb0f7";

export default function SnakeArt() {
  const cells = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 8; x++) {
      if ((x + y) % 2) cells.push(<rect key={`${x}-${y}`} x={x * 20} y={y * 20} width="20" height="20" fill="#ffffff" opacity="0.28" />);
    }
  }
  const body = "M22 70 H58 Q70 70 70 58 V42 Q70 30 82 30 H108";
  return (
    <>
      {cells}
      {/* Bayangan, garis luar, badan, lalu bagian depan yang lebih pekat. */}
      <path d={body} transform="translate(0 3)" fill="none" stroke={INK} strokeOpacity="0.15" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      <path d={body} fill="none" stroke={INK} strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
      <path d={body} fill="none" stroke={BLUE_TAIL} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M58 70 Q70 70 70 58 V42 Q70 30 82 30 H108" fill="none" stroke={BLUE} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="110" cy="30" r="10" fill={BLUE} stroke={INK} strokeWidth="2" />
      <circle cx="109" cy="24" r="3.6" fill="#ffffff" stroke={INK} strokeWidth="1.2" />
      <circle cx="109" cy="36" r="3.6" fill="#ffffff" stroke={INK} strokeWidth="1.2" />
      <circle cx="110.6" cy="24" r="1.7" fill={INK} />
      <circle cx="110.6" cy="36" r="1.7" fill={INK} />
      <circle cx="117" cy="28" r="0.9" fill={INK} />
      <circle cx="117" cy="32" r="0.9" fill={INK} />

      <g transform="translate(138 31)">
        <ellipse cx="0" cy="10" rx="8" ry="2.4" fill={INK} opacity="0.15" />
        <path d="M0 -5c-2-1.3-7.6-1.6-9 2.6-1.6 4.4 1.2 11.4 4.6 12.6 1.6.6 2.6-.3 4.4-.3s2.8.9 4.4.3C7.8 8.6 10.6 1.6 9 -2.8 7.6-6.6 2-6.3 0-5Z" fill="#e5432d" stroke={INK} strokeWidth="1.6" />
        <ellipse cx="-4.6" cy="-0.6" rx="1.3" ry="2.4" transform="rotate(25 -4.6 -0.6)" fill="#ffffff" opacity="0.5" />
        <path d="M0 -5c0-2 .5-3.4 1.6-4.6" stroke={INK} strokeWidth="1.6" strokeLinecap="round" fill="none" />
        <path d="M1.4 -8.6c1.4-1.8 3.8-2.2 5.6-1.4-.9 1.8-3.3 2.8-5.6 1.4Z" fill="#3f9b4a" stroke={INK} strokeWidth="1.1" />
      </g>
    </>
  );
}

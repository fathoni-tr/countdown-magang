// Ilustrasi kartu /games untuk gardengnomes (viewBox 160x100): ketapel kayu di
// kiri, kurcaci bertopi merah melayang di atas lintasan titik-titik, jamur dan
// bendera jarak di rumput.
const INK = "#1f2937";

export default function GardenGnomesArt() {
  return (
    <>
      {/* Rumput. */}
      <path d="M0 80h160v20H0z" fill="#7cc35a" />
      <path d="M0 80h160" stroke={INK} strokeWidth="1.4" />
      {/* Ketapel. */}
      <rect x="10" y="72" width="32" height="5" rx="1.5" fill="#a8703f" stroke={INK} strokeWidth="1.3" />
      <circle cx="16" cy="79" r="3.6" fill="#74492a" stroke={INK} strokeWidth="1.2" />
      <circle cx="36" cy="79" r="3.6" fill="#74492a" stroke={INK} strokeWidth="1.2" />
      <path d="M17 72l9-14 9 14" fill="none" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M17 72l9-14 9 14" fill="none" stroke="#a8703f" strokeWidth="2" strokeLinejoin="round" />
      <path d="M26 58l14-12" stroke={INK} strokeWidth="3.6" strokeLinecap="round" />
      <path d="M26 58l14-12" stroke="#c08a55" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="26" cy="58" r="2" fill="#d9c3a0" stroke={INK} strokeWidth="1" />
      {/* Lintasan. */}
      <path d="M44 42Q70 6 98 22" fill="none" stroke={INK} strokeWidth="1.6" strokeDasharray="0.1 5" strokeLinecap="round" opacity="0.55" />
      {/* Kurcaci melayang, sedikit miring. */}
      <g transform="translate(108 30) rotate(24)">
        <ellipse cx="-4" cy="11" rx="3.4" ry="2" fill="#5b3a24" stroke={INK} strokeWidth="1" />
        <ellipse cx="4" cy="11" rx="3.4" ry="2" fill="#5b3a24" stroke={INK} strokeWidth="1" />
        <path d="M-5-4h10q3 7 3 14-8 1.5-16 0 0-7 3-14z" fill="#3b6fd4" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-5-7q-1.5 8 4 11.5 1.5 1 2 1.2 3-2.5 5-6 .8-4-.5-6.7z" fill="#ffffff" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M-4.5-8.5a5 3.2 0 0 1 10 0z" fill="#f2c3a0" />
        <circle cx="2" cy="-7.4" r="1.7" fill="#e48b78" stroke={INK} strokeWidth="0.8" />
        <path d="M-6-9.5q3-7 2.5-14.5 6 6 9.5 14.5-6-1.2-12 0z" fill="#d63c35" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      </g>
      {/* Jamur. */}
      <path d="M126 80q.5-5 0-9h5q-.5 4 0 9z" fill="#f3e6cc" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M119 71q0-10 9.5-10t9.5 10q-9.5 2-19 0z" fill="#d9463c" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="124" cy="66.5" r="1.6" fill="#fff6ea" />
      <circle cx="130.5" cy="64" r="2" fill="#fff6ea" />
      {/* Bendera rekor. */}
      <path d="M150 80V56" stroke={INK} strokeWidth="1.4" />
      <path d="M150 56l9 4-9 4z" fill="#f2c14e" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      {/* Bunga. */}
      <path d="M62 80v-5M68 80v-6M74 80v-4.5" stroke="#3f7a34" strokeWidth="1.2" />
      <circle cx="62" cy="74.5" r="2" fill="#ec6f8e" stroke={INK} strokeWidth="0.9" />
      <circle cx="68" cy="73.5" r="2" fill="#f4c64f" stroke={INK} strokeWidth="0.9" />
      <circle cx="74" cy="75" r="2" fill="#ffffff" stroke={INK} strokeWidth="0.9" />
    </>
  );
}

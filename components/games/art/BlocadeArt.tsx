// Ilustrasi kartu /games untuk blocade (viewBox 160x100): papan gelap, baris tujuan
// berwarna, dua pion, dan tembok hijau/merah di celah petak.
const GREEN = "#22c55e";
const RED = "#ef4444";
const COLS = 7;
const ROWS = 6;
const S = 14; // jarak antar petak (petak 11.5 + celah 2.5)
const X = 31.25;
const Y = 9.25;

export default function BlocadeArt() {
  return (
    <>
      <rect x={X - 5} y={Y - 5} width={COLS * S + 7.5} height={ROWS * S + 7.5} rx="7" fill="#12161c" />
      {Array.from({ length: COLS * ROWS }, (_, i) => {
        const r = Math.floor(i / COLS);
        return (
          <rect
            key={i}
            x={X + (i % COLS) * S}
            y={Y + r * S}
            width="11.5"
            height="11.5"
            rx="2.2"
            fill={r === 0 ? "#1f5a37" : r === ROWS - 1 ? "#5a2328" : "#2b323d"}
          />
        );
      })}
      {/* Tembok mendatar (di bawah baris r) dan tegak (di kanan kolom c). */}
      <rect x={X + 2 * S} y={Y + S + 11.5} width="25.5" height="2.5" rx="1.2" fill={RED} />
      <rect x={X + 3 * S} y={Y + 3 * S + 11.5} width="25.5" height="2.5" rx="1.2" fill={GREEN} />
      <rect x={X + 1 * S + 11.5} y={Y + 3 * S} width="2.5" height="25.5" rx="1.2" fill={RED} />
      <rect x={X + 4 * S + 11.5} y={Y + S} width="2.5" height="25.5" rx="1.2" fill={GREEN} />
      <circle cx={X + 3 * S + 5.75} cy={Y + 1 * S + 5.75} r="4.6" fill={RED} stroke="#fff" strokeWidth="1" />
      <circle cx={X + 3 * S + 5.75} cy={Y + 4 * S + 5.75} r="4.6" fill={GREEN} stroke="#fff" strokeWidth="1" />
    </>
  );
}

// Ilustrasi kartu /games untuk word500: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Tiga baris huruf dengan tiga kotak jumlah (hijau, kuning, merah) di kanan.
const INK = "#1f2937";
const GREEN = "#059669";
const YELLOW = "#fbbf24";
const RED = "#dc2626";

const ROWS = [
  { word: "KARTU", marks: ["", RED, "", "", ""], counts: [1, 2, 2] },
  { word: "PASAR", marks: [RED, GREEN, "", YELLOW, ""], counts: [2, 1, 2] },
  { word: "SABAR", marks: [GREEN, GREEN, GREEN, GREEN, GREEN], counts: [5, 0, 0] },
];

export default function Word500Art() {
  return (
    <>
      {ROWS.map((row, r) => {
        const y = 17 + r * 23;
        return (
          <g key={row.word} fontSize="10" fontWeight={700} textAnchor="middle">
            {[...row.word].map((ch, i) => (
              <g key={i}>
                <rect x={14 + i * 18} y={y} width="16" height="19" rx="3" fill={row.marks[i] || "#fff"} stroke={INK} strokeWidth="1.5" />
                <text x={22 + i * 18} y={y + 13} fill={row.marks[i] && row.marks[i] !== YELLOW ? "#fff" : INK}>
                  {ch}
                </text>
              </g>
            ))}
            {[GREEN, YELLOW, RED].map((c, k) => (
              <g key={c}>
                <rect x={109 + k * 13} y={y + 3} width="11" height="13" rx="2.5" fill="#fff" stroke={c} strokeWidth="2" />
                <text x={114.5 + k * 13} y={y + 13} fontSize="8.5" fill={INK}>
                  {row.counts[k]}
                </text>
              </g>
            ))}
          </g>
        );
      })}
    </>
  );
}

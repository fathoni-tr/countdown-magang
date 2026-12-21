// Ilustrasi kartu /games untuk blockbreaker: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Dinding balok berwarna dengan celah pecah, bola melesat ke atas dari papan.
const INK = "#1f2937";
const ROWS = ["#f59e0b", "#10b981", "#8b5cf6", "#ef4444"];
// Balok yang sudah pecah (baris-kolom) supaya dinding tidak terlihat seperti pola.
const GONE = new Set(["3-3", "3-4", "2-4", "3-7"]);

export default function BlockBreakerArt() {
  const bw = 17;
  const bh = 8;
  return (
    <>
      <g transform="translate(12 10)">
        {ROWS.flatMap((c, r) =>
          Array.from({ length: 8 }, (_, k) =>
            GONE.has(`${r}-${k}`) ? null : (
              <rect
                key={`${r}-${k}`}
                x={k * (bw + 0.5)}
                y={r * (bh + 1)}
                width={bw - 1}
                height={bh}
                rx="1.6"
                fill={c}
                stroke={INK}
                strokeWidth="1.2"
              />
            ),
          ),
        )}
        {/* Retak di balok kuat. */}
        <path d="M93 20.5l-2 3 3 1.5-1.5 3" fill="none" stroke={INK} strokeWidth="1" strokeLinecap="round" />
        {/* Pecahan yang berjatuhan dari celah. */}
        <rect x="66" y="36" width="3" height="3" fill="#ef4444" stroke={INK} strokeWidth="0.8" transform="rotate(20 67 37)" />
        <rect x="74" y="41" width="2.5" height="2.5" fill="#ef4444" stroke={INK} strokeWidth="0.8" />
        <rect x="58" y="40" width="2.5" height="2.5" fill="#8b5cf6" stroke={INK} strokeWidth="0.8" />
      </g>
      {/* Lintasan bola. */}
      <path d="M100 82 L86 62" stroke={INK} strokeWidth="1.6" strokeDasharray="2 3.5" strokeLinecap="round" opacity="0.55" />
      <circle cx="83" cy="57" r="4.6" fill="#ffffff" stroke={INK} strokeWidth="1.6" />
      {/* Papan. */}
      <rect x="84" y="84" width="36" height="7" rx="3.5" fill={INK} />
      <rect x="95" y="86.6" width="14" height="1.8" rx="0.9" fill="#60a5fa" />
      {/* Kapsul power-up jatuh. */}
      <g transform="translate(36 70)">
        <rect x="-9" y="-4" width="18" height="8" rx="4" fill="#10b981" stroke={INK} strokeWidth="1.2" />
        <path d="M-5 0h10M-6 0l2.5-2v4zM6 0l-2.5-2v4z" fill="#ffffff" stroke="#ffffff" strokeWidth="1" strokeLinejoin="round" />
      </g>
    </>
  );
}

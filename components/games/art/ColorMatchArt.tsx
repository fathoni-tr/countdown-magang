// Ilustrasi kartu /games untuk colormatch (viewBox 160x100): kartu warna dengan tiga slider tegak.
const INK = "#1f2937";
const HUE = ["#ff0000", "#ff00ff", "#0000ff", "#00ffff", "#00ff00", "#ffff00", "#ff0000"];
const TRACKS = [
  { id: "cm-art-hue", stops: HUE, knob: 62 },
  { id: "cm-art-sat", stops: ["#e8673c", "#e8d6cf"], knob: 34 },
  { id: "cm-art-bri", stops: ["#ff7a4a", "#000000"], knob: 30 },
];

export default function ColorMatchArt() {
  return (
    <>
      <defs>
        {TRACKS.map((t) => (
          <linearGradient key={t.id} id={t.id} x1="0" y1="0" x2="0" y2="1">
            {t.stops.map((c, k) => (
              <stop key={k} offset={k / (t.stops.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
        ))}
      </defs>
      <rect x="40" y="8" width="80" height="86" rx="10" fill="#d9663d" />
      {TRACKS.map((t, i) => (
        <g key={t.id}>
          <rect x={40 + i * 15} y="8" width="15" height="86" rx={i === 0 ? 7 : 0} fill={`url(#${t.id})`} />
          <circle cx={47.5 + i * 15} cy={t.knob} r="5.5" fill="#fff" stroke={INK} strokeOpacity="0.35" />
        </g>
      ))}
      <rect x="40" y="8" width="80" height="86" rx="10" fill="none" stroke={INK} strokeWidth="2.2" />
      <text x="112" y="21" textAnchor="end" fontSize="7" fontWeight="700" fill="#fff">
        1 / 5
      </text>
      <circle cx="105" cy="80" r="9" fill="#fff" />
      <path d="M101 80h8M105.5 76.5l3.5 3.5-3.5 3.5" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

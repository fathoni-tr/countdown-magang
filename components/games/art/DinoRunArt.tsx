// Ilustrasi kartu /games untuk dinorun: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Memakai sprite piksel yang sama dengan game: dino melompati kaktus.
import { CACTUS_LARGE, CACTUS_SMALL, CLOUD, DINO_STAND, type Sprite } from "@/lib/dinorun";

const INK = "#1f2937";

function Pixels({ s, x, y, u, fill }: { s: Sprite; x: number; y: number; u: number; fill: string }) {
  const rects: React.ReactNode[] = [];
  s.forEach((row, j) => {
    let i = 0;
    while (i < row.length) {
      if (row[i] !== "#") {
        i++;
        continue;
      }
      const start = i;
      while (row[i] === "#") i++;
      rects.push(<rect key={`${j}-${start}`} x={x + start * u} y={y + j * u} width={(i - start) * u} height={u} />);
    }
  });
  return (
    <g fill={fill} shapeRendering="crispEdges">
      {rects}
    </g>
  );
}

export default function DinoRunArt() {
  const ground = 84;
  return (
    <>
      <Pixels s={CLOUD} x={86} y={14} u={1.3} fill="#ffffff" />
      <Pixels s={CLOUD} x={20} y={24} u={1} fill="#ffffff" />
      {/* Garis tanah dengan gundukan dan kerikil. */}
      <g fill={INK} shapeRendering="crispEdges">
        <rect x="6" y={ground - 1.5} width="148" height="1.5" />
        <rect x="46" y={ground - 3} width="10" height="1.5" />
        <rect x="120" y={ground} width="8" height="1.5" />
        <rect x="20" y={ground + 4} width="3" height="1.2" />
        <rect x="70" y={ground + 6} width="4.5" height="1.2" />
        <rect x="104" y={ground + 3} width="2" height="1.2" />
        <rect x="140" y={ground + 5} width="3.5" height="1.2" />
      </g>
      <Pixels s={DINO_STAND} x={34} y={ground - 1.5 - 21 * 1.6 - 22} u={1.6} fill={INK} />
      <Pixels s={CACTUS_SMALL} x={64} y={ground - 1.5 - 17 * 1.6} u={1.6} fill={INK} />
      <Pixels s={CACTUS_LARGE} x={110} y={ground - 1.5 - 25 * 1.6} u={1.6} fill={INK} />
      <Pixels s={CACTUS_SMALL} x={129.2} y={ground - 1.5 - 17 * 1.6} u={1.6} fill={INK} />
    </>
  );
}

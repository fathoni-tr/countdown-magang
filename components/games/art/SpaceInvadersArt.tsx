// Ilustrasi kartu /games untuk spaceinvaders: isi <svg viewBox="0 0 160 100"> (dipasang GameArt).
// Barisan alien piksel (sprite yang sama dengan game), bunker terkikis, meriam menembak.
import { CRAB, OCTO, PLAYER, SQUID, type Sprite } from "@/lib/spaceinvaders";

const INK = "#1f2937";
const GREEN = "#10b981";

function pix(s: Sprite, x: number, y: number, k: number, fill: string, key?: string) {
  let d = "";
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (s.bits[j * s.w + i]) d += `M${i} ${j}h1v1h-1z`;
  return <path key={key} d={d} fill={fill} transform={`translate(${x} ${y}) scale(${k})`} shapeRendering="crispEdges" />;
}

// Bunker 11×7 dengan gigitan peluru.
const BUNKER = ["..#######..", ".#########.", "####.######", "###...#####", "###########", "###.....###", "##.......##"];

export default function SpaceInvadersArt() {
  return (
    <>
      {[0, 1, 2, 3].map((c) => pix(SQUID[c % 2], 34 + c * 26, 8, 2, INK, `s${c}`))}
      {[0, 1, 2, 3].map((c) => pix(CRAB[(c + 1) % 2], 29 + c * 26, 27, 2, INK, `c${c}`))}
      {[0, 1, 2].map((c) => pix(OCTO[c % 2], 41 + c * 26, 46, 2, INK, `o${c}`))}
      {/* Peluru meriam dan peluru alien zig-zag. */}
      <rect x="86" y="58" width="2" height="8" fill="#ef4444" />
      <path d="M48 66l2 2-2 2 2 2-2 2" fill="none" stroke={INK} strokeWidth="1.6" />
      {/* Bunker. */}
      {[22, 116].map((bx) => (
        <path
          key={bx}
          d={BUNKER.flatMap((r, j) => r.split("").map((ch, i) => (ch === "#" ? `M${i} ${j}h1v1h-1z` : ""))).join("")}
          fill={GREEN}
          transform={`translate(${bx} 72) scale(2)`}
          shapeRendering="crispEdges"
        />
      ))}
      {pix(PLAYER, 74, 82, 2, GREEN)}
      <rect x="0" y="98" width="160" height="2" fill={GREEN} />
    </>
  );
}

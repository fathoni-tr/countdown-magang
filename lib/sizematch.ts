// Skala Asli (id "sizematch"): samakan siluet dengan ukuran aslinya. Siluet biru = acuan, siluet merah
// diubah ukurannya oleh pemain, lalu ukuran aslinya dibuka. Modul murni: dipakai klien (main offline) dan
// server (ronde tersegel, lib/runs/games/sizematch.ts).
//
// Siluet = beberapa "bagian" path SVG (hanya perintah absolut M L C Q Z). Tiap bagian digambar sendiri
// dengan fill-rule evenodd: antar-bagian menyatu, subpath di dalam satu bagian jadi lubang/garis detail.
// Kotak batas dihitung dari path-nya, jadi selalu pas; `cm` berlaku untuk lebar ("w") atau tinggi ("h")
// kotak itu, dan sisi lainnya mengikuti rasio gambar.
import { rng, type Seed } from "./rng";
import type { Verifier } from "./runs/types";

// ---------- pembuat bentuk ----------
const n = (v: number) => Math.round(v * 100) / 100;
const K = 0.5523; // titik kendali seperempat lingkaran

function ellipse(cx: number, cy: number, rx: number, ry = rx): string {
  const kx = rx * K;
  const ky = ry * K;
  const c = (...p: number[]) => `C${p.map(n).join(" ")}`;
  return (
    `M${n(cx + rx)} ${n(cy)}` +
    c(cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry) +
    c(cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy) +
    c(cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry) +
    c(cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy) +
    "Z"
  );
}
const ring = (cx: number, cy: number, r: number, inner: number) => ellipse(cx, cy, r) + ellipse(cx, cy, inner);

function rect(x: number, y: number, w: number, h: number, r = 0): string {
  if (!r) return `M${n(x)} ${n(y)}L${n(x + w)} ${n(y)}L${n(x + w)} ${n(y + h)}L${n(x)} ${n(y + h)}Z`;
  const R = x + w;
  const B = y + h;
  return (
    `M${n(x + r)} ${n(y)}L${n(R - r)} ${n(y)}Q${n(R)} ${n(y)} ${n(R)} ${n(y + r)}L${n(R)} ${n(B - r)}` +
    `Q${n(R)} ${n(B)} ${n(R - r)} ${n(B)}L${n(x + r)} ${n(B)}Q${n(x)} ${n(B)} ${n(x)} ${n(B - r)}` +
    `L${n(x)} ${n(y + r)}Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}Z`
  );
}

/** Batang lurus setebal `t` dari (x1,y1) ke (x2,y2). */
function bar(x1: number, y1: number, x2: number, y2: number, t: number): string {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const dx = (-(y2 - y1) / len) * (t / 2);
  const dy = ((x2 - x1) / len) * (t / 2);
  return `M${n(x1 + dx)} ${n(y1 + dy)}L${n(x2 + dx)} ${n(y2 + dy)}L${n(x2 - dx)} ${n(y2 - dy)}L${n(x1 - dx)} ${n(y1 - dy)}Z`;
}

/** Segi banyak beraturan; `deg` = sudut titik pertama. */
function poly(cx: number, cy: number, r: number, sides: number, deg: number): string {
  return (
    Array.from({ length: sides }, (_, i) => {
      const a = ((deg + (360 / sides) * i) * Math.PI) / 180;
      return `${i ? "L" : "M"}${n(cx + r * Math.cos(a))} ${n(cy + r * Math.sin(a))}`;
    }).join("") + "Z"
  );
}

// ---------- daftar benda ----------
export type Box = { x: number; y: number; w: number; h: number };

/** Kotak batas path (M L C Q Z absolut); lengkungan disampel cukup rapat. */
export function pathBox(parts: readonly string[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const d of parts) {
    let cur = [0, 0];
    for (const [, cmd, args] of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
      const v = (args!.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      const size = cmd === "C" ? 6 : cmd === "Q" ? 4 : 2;
      for (let i = 0; i + size <= v.length; i += size) {
        const pts = [cur];
        for (let j = 0; j < size; j += 2) pts.push([v[i + j]!, v[i + j + 1]!]);
        const end = pts[pts.length - 1]!;
        for (let s = 1; s <= 40; s++) {
          // de Casteljau (M/L = dua titik, cukup ujungnya).
          let q = pts;
          const u = s / 40;
          while (q.length > 1) q = q.slice(1).map((p, k) => [q[k]![0]! + (p[0]! - q[k]![0]!) * u, q[k]![1]! + (p[1]! - q[k]![1]!) * u]);
          if (cmd === "C" || cmd === "Q") add(q[0]![0]!, q[0]![1]!);
        }
        add(end[0]!, end[1]!);
        cur = end;
      }
    }
  }
  return { x: n(x0), y: n(y0), w: n(x1 - x0), h: n(y1 - y0) };
}

export type Item = {
  id: string;
  name: string;
  /** Ukuran asli (cm) pada sisi `axis`. */
  cm: number;
  axis: "w" | "h";
  parts: readonly string[];
  box: Box;
  /** Lebar & tinggi asli (cm). */
  wcm: number;
  hcm: number;
};

function item(id: string, name: string, cm: number, axis: "w" | "h", parts: string[]): Item {
  const box = pathBox(parts);
  const k = cm / (axis === "w" ? box.w : box.h);
  return { id, name, cm, axis, parts, box, wcm: box.w * k, hcm: box.h * k };
}

export const ITEMS: readonly Item[] = [
  item("pisang", "Pisang", 19, "w", [
    "M4 23C10 58 58 76 95 36L99 34L97 28L92 27L90 30C64 46 30 45 15 19L14 12L8 12L8 18C6 20 5 21 4 23Z",
  ]),
  item("apel", "Apel", 8, "h", [
    "M50 24C62 14 94 14 94 49C94 76 76 104 62 104C56 104 54 100 50 100C46 100 44 104 38 104C24 104 6 76 6 49C6 14 38 14 50 24Z",
    bar(49, 26, 55, 4, 5),
    "M55 13C62 1 76 0 83 4C77 17 63 19 55 13Z",
  ]),
  item("telur", "Telur ayam", 5.7, "h", ["M39 0C60 0 78 36 78 62C78 86 61 100 39 100C17 100 0 86 0 62C0 36 18 0 39 0Z"]),
  item("kaleng", "Kaleng soda 330 ml", 11.5, "h", [
    "M10 0L56 0L58 5L66 14L66 104L58 112L56 115L10 115L8 112L0 104L0 14L8 5Z" + rect(0, 17, 66, 2.5) + rect(0, 99, 66, 2.5),
  ]),
  item("botol", "Botol air 600 ml", 23, "h", [
    rect(20, 0, 26, 15, 3),
    "M23 17L43 17L43 30C43 40 66 52 66 70L66 106C61 111 61 119 66 124L66 216C66 225 60 230 52 230L14 230C6 230 0 225 0 216L0 124C5 119 5 111 0 106L0 70C0 52 23 40 23 30Z" +
      rect(0, 140, 66, 3) + rect(0, 182, 66, 3),
  ]),
  item("galon", "Galon air 19 L", 49, "h", [
    rect(46, 0, 43, 16, 4),
    "M52 18L83 18L83 34C115 40 135 52 135 74L135 232C135 241 128 245 118 245L17 245C7 245 0 241 0 232L0 74C0 52 20 40 52 34Z" +
      rect(0, 100, 135, 6) + rect(0, 144, 135, 6) + rect(0, 188, 135, 6),
  ]),
  item("mug", "Mug", 9.5, "h", [
    "M0 0L80 0L80 80C80 90 72 95 62 95L18 95C8 95 0 90 0 80Z",
    "M76 13C122 8 122 77 76 76L76 63C102 63 102 26 76 26Z",
  ]),
  item("pensil", "Pensil", 19, "w", [
    "M0 1.5L1.5 0L165 0L190 4L165 8L1.5 8L0 6.5Z" + rect(12, 0, 1.5, 8) + rect(19, 0, 1.5, 8) + "M166 0.6L167.5 2.5L166 4L167.5 5.5L166 7.4L164.5 5.5L166 4L164.5 2.5Z",
  ]),
  item("sendok", "Sendok makan", 19, "h", [
    ellipse(21, 32, 21, 32),
    "M17 60L25 60C24 95 29 140 31 170C33 197 9 197 11 170C13 140 18 95 17 60Z",
  ]),
  item("garpu", "Garpu makan", 20, "h", [
    "M0 0L3.5 0L5 46L7.5 46L8.5 0L11.5 0L11.5 46L14.5 46L14.5 0L17.5 0L18.5 46L21 46L22.5 0L26 0L26 52C26 70 17 70 16 86L18 184C20 205 6 205 8 184L10 86C9 70 0 70 0 52Z",
  ]),
  item("gunting", "Gunting", 20, "h", [
    "M24 0C37 14 43 32 47 52L68 142L54 146L32 62C27 42 24 20 24 0Z",
    "M66 0C53 14 47 32 43 52L22 142L36 146L58 62C63 42 66 20 66 0Z",
    ellipse(22, 170, 22, 30) + ellipse(22, 171, 12, 19),
    ellipse(68, 170, 22, 30) + ellipse(68, 171, 12, 19),
  ]),
  item("kunci", "Kunci rumah", 6, "w", [
    ring(14, 14, 14, 0.1) + ellipse(9, 14, 4.5),
    "M25 11L60 11L63 14L59 18L57 18L55 22L52 18L49 18L47 23L43 23L42 18L25 18Z",
  ]),
  item("bohlam", "Bohlam lampu", 11, "h", [
    "M30 0C48 0 60 13 60 30C60 48 45 56 43 74L17 74C15 56 0 48 0 30C0 13 12 0 30 0Z",
    "M17 76L43 76L43 80L40 82L43 84L43 88L40 90L43 92L43 96L36 100C36 112 24 112 24 100L17 96L17 92L20 90L17 88L17 84L20 82L17 80Z",
  ]),
  item("atm", "Kartu ATM", 8.56, "w", [
    rect(0, 0, 85.6, 54, 4) + rect(9, 15, 13, 10, 2) + rect(9, 32, 14, 4) + rect(27, 32, 14, 4) + rect(45, 32, 14, 4) + rect(63, 32, 14, 4) + rect(9, 43, 32, 3),
  ]),
  item("ponsel", "Ponsel pintar", 16, "h", [
    rect(0, 0, 76, 160, 12) + rect(3.5, 3.5, 69, 153, 9),
    rect(5.5, 5.5, 65, 149, 7) + rect(27, 11, 22, 7, 3.5),
  ]),
  item("tenis", "Bola tenis", 6.7, "h", [
    ellipse(50, 50, 50) +
      "M14 17C36 34 36 66 14 83L17 86.5C43 68 43 32 17 13.5Z" +
      "M86 17C64 34 64 66 86 83L83 86.5C57 68 57 32 83 13.5Z",
  ]),
  item("sepakbola", "Bola sepak", 22, "h", [
    ellipse(50, 50, 50) +
      poly(50, 50, 16, 5, -90) +
      [0, 1, 2, 3, 4]
        .map((i) => {
          const a = ((-90 + 72 * i) * Math.PI) / 180;
          const at = (r: number) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)] as const;
          const [x, y] = at(39);
          return bar(...at(17), ...at(30), 2.4) + poly(x, y, 9.5, 5, 90 + 72 * i);
        })
        .join(""),
  ]),
  item("basket", "Bola basket", 24, "h", [
    ellipse(50, 50, 50) +
      rect(48.7, 0, 2.6, 100) +
      rect(0, 48.7, 100, 2.6) +
      "M15 14C38 32 38 68 15 86L17 88C42 70 42 30 17 12Z" +
      "M85 14C62 32 62 68 85 86L83 88C58 70 58 30 83 12Z",
  ]),
  item("gitar", "Gitar akustik", 103, "h", [
    "M16 0L24 0L23 14L17 14Z",
    rect(12.5, 2, 4.5, 2.4, 1) + rect(12.5, 6, 4.5, 2.4, 1) + rect(12.5, 10, 4.5, 2.4, 1),
    rect(23, 2, 4.5, 2.4, 1) + rect(23, 6, 4.5, 2.4, 1) + rect(23, 10, 4.5, 2.4, 1),
    rect(17.6, 13, 4.8, 40),
    "M20 50C28 50 33 54 33 61C33 66 30 69 30 72C30 76 40 79 40 88C40 98 31 103 20 103C9 103 0 98 0 88C0 79 10 76 10 72C10 69 7 66 7 61C7 54 12 50 20 50Z" +
      ellipse(20, 70, 6) + rect(12, 88, 16, 3, 1),
  ]),
  item("sepeda", "Sepeda", 175, "w", [
    ring(34, 71, 34, 28),
    ring(141, 71, 34, 28),
    bar(34, 71, 78, 74, 4),
    bar(34, 71, 68, 33, 4),
    bar(78, 74, 63, 19, 5),
    bar(68, 35, 123, 31, 5),
    bar(78, 74, 125, 42, 5.5),
    bar(120, 22, 127, 45, 6),
    bar(126, 42, 141, 71, 4.5),
    "M50 14Q64 11 78 16L76 20L62 21Q52 20 50 14Z",
    bar(121, 24, 118, 13, 4),
    "M116 11L130 10Q138 11 136 22L131 21Q133 16 128 15L117 15Z",
    ring(78, 74, 10, 5),
    bar(78, 74, 87, 89, 4),
    rect(81, 87, 13, 4, 1.5),
  ]),
  item("motor", "Sepeda motor", 188, "w", [
    ring(30, 80, 28, 16),
    ring(158, 80, 28, 16),
    ellipse(30, 80, 7),
    ellipse(158, 80, 7),
    bar(30, 80, 80, 78, 7),
    "M8 46C22 38 40 40 56 40L96 42C100 44 101 50 104 58L109 70L123 70C128 52 131 36 137 22L150 20C157 32 161 46 163 56L150 60C141 66 138 74 136 86L130 92L86 92C74 92 70 80 63 68C52 54 30 52 12 56Z",
    "M42 40C56 28 80 30 99 36L99 44L46 44Z",
    "M131 16C140 7 155 10 160 22L150 28L136 25Z",
    bar(143, 14, 134, 3, 2.5),
    ellipse(133, 4, 6, 4),
    "M132 62C146 42 176 44 186 68L177 70C169 54 150 53 139 68Z",
    bar(148, 40, 158, 80, 6),
    bar(72, 86, 12, 74, 7),
    ellipse(94, 86, 15, 11),
  ]),
  item("mobil", "Mobil sedan", 450, "w", [
    "M4 95C5 80 15 72 40 68L105 60C140 25 170 5 235 5C300 5 325 25 362 58L420 66C440 70 448 82 448 100L448 110C448 120 440 124 430 124L399 124C398 93 381 74 357 74C332 74 316 95 315 124L135 124C134 95 118 74 93 74C68 74 52 93 51 124L20 124C10 124 4 118 4 108Z" +
      "M128 60C153 32 178 18 226 17L226 60Z" +
      "M238 17C290 18 313 32 343 60L238 60Z",
    ring(93, 115, 34, 15),
    ring(357, 115, 34, 15),
    ellipse(93, 115, 8),
    ellipse(357, 115, 8),
  ]),
  item("kursi", "Kursi makan", 90, "h", [
    bar(4.5, 1, 8, 90, 5),
    bar(4.3, 4, 5.6, 28, 8),
    rect(5, 44, 40, 6, 2),
    bar(42, 49, 43, 90, 5),
    bar(8, 70, 42, 70, 3),
  ]),
  item("pintu", "Pintu rumah", 210, "h", [
    rect(0, 0, 90, 210) + rect(12, 14, 56, 82) + rect(12, 112, 56, 84) + ellipse(78, 105, 5),
    rect(15, 17, 50, 76),
    rect(15, 115, 50, 78),
  ]),
  item("orang", "Orang dewasa", 170, "h", [
    ellipse(27, 13, 11, 13),
    "M20 27L34 27C46 28 52 34 53 46L57 86C58 93 50 94 49 88L43 52L41 52L43 90L41 164C41 171 30 171 30 164L28 100L26 100L24 164C24 171 13 171 13 164L11 90L13 52L11 52L5 88C4 94 -4 93 -3 86L1 46C2 34 8 28 20 27Z",
  ]),
  item("kucing", "Kucing duduk", 40, "h", [
    ellipse(63, 24, 17, 15),
    "M48 20L50 0L64 11Z",
    "M66 11L79 1L80 22Z",
    "M50 30C38 42 20 56 20 80C20 92 27 99 40 99L78 99C83 99 83 91 75 91L70 91C71 80 75 68 76 54C78 45 78 36 76 30Z",
    "M34 98C12 102 -2 92 0 76C2 62 15 61 13 74C11 86 20 91 36 87Z",
  ]),
  item("anjing", "Anjing labrador", 72, "h", [
    "M12 38C4 34 0 24 3 16C8 25 13 29 22 30C36 28 48 30 60 28C66 20 68 6 80 2C88 0 93 4 95 10L106 13C111 15 111 23 105 25L93 27C89 32 89 40 85 48C82 54 80 56 80 62L81 85L87 88C91 89 90 94 86 94L74 94L72 66L68 58C56 62 46 60 36 56L32 66L26 72L31 86L37 89C39 94 35 94 32 94L24 94L16 72L22 58C14 52 11 46 12 38Z",
    "M62 56L66 86L62 91L63 94L73 94L71 62Z",
    "M34 58L39 72L36 86L40 94L49 94L49 90L44 87L46 70L44 58Z",
  ]),
  item("kuda", "Kuda", 210, "h", [
    "M38 80C60 68 95 86 128 76C145 66 158 42 176 26L180 12L189 24C200 32 214 54 227 72C231 82 220 88 212 80L193 64C186 78 184 96 172 112C164 122 162 130 162 140L165 170L163 206L171 220L153 220L150 172L140 138C124 146 98 146 80 136L73 160L60 178L63 208L71 220L53 220L45 180L54 152C40 140 28 122 30 100C30 90 32 84 38 80Z",
    "M42 80C18 80 6 100 8 130C9 148 3 158 0 168C18 166 29 148 27 126C25 108 30 98 44 98Z",
    "M126 136L130 172L124 204L126 220L140 220L136 206L142 172L142 136Z",
    "M80 132L90 164L84 206L86 220L100 220L96 206L104 162L100 134Z",
  ]),
  item("gajah", "Gajah Afrika", 320, "h", [
    "M18 40C30 14 70 8 96 16C104 4 122 0 136 6C150 12 154 28 154 44C154 62 152 80 158 95C160 101 165 101 167 95L175 97C173 112 158 117 150 109C141 99 142 80 138 66C133 70 128 72 122 70L119 92L123 130L102 130L99 99C92 101 80 101 72 97L71 130L50 130L47 102L40 104L37 130L18 130L18 84C11 72 11 54 18 40Z" +
      "M104 20C126 14 137 30 132 50C129 66 115 69 107 60C97 50 95 28 104 20Z" +
      ellipse(141, 32, 2.6),
    "M106 23C123 18 133 31 129 49C126 62 115 65 109 57C100 48 99 29 106 23Z",
    "M20 42C9 50 8 70 8 88L4 100L14 100L12 88C12 72 15 63 22 57Z",
    "M138 64C142 83 154 91 167 83C156 85 149 76 148 62Z",
  ]),
  item("jerapah", "Jerapah", 500, "h", [
    "M60 22C63 15 71 12 77 15L95 27C99 31 95 37 89 35L79 32L74 36L67 92C67 101 67 108 64 114L66 150L71 196L64 196L57 152L51 120C44 123 34 123 28 118L25 150L27 196L20 196L14 150L13 114C9 105 11 96 20 92C32 87 44 88 51 79L61 34C59 30 59 26 60 22Z" +
      poly(68, 46, 3.6, 5, 20) + poly(64, 62, 3.8, 6, 0) + poly(60, 79, 4.6, 5, 50) + poly(56, 94, 5, 6, 15) +
      poly(42, 101, 5.5, 5, 0) + poly(27, 104, 6, 6, 30) + poly(20, 115, 3.4, 5, 10) + poly(58, 110, 4, 5, 70),
    "M62 22L49 16L60 29Z",
    bar(67, 17, 64, 5, 2.4),
    bar(73, 15, 73, 3, 2.4),
    ellipse(64, 5, 2.4),
    ellipse(73, 3.4, 2.4),
    bar(15, 98, 5, 138, 2),
    ellipse(5, 144, 3, 8),
    "M33 119L36 150L33 196L39 196L43 150L43 120Z",
    "M46 119L49 150L50 196L56 196L54 150L56 118Z",
  ]),
  item("penguin", "Penguin kaisar", 110, "h", [
    "M50 0C64 0 72 10 73 22L90 29L73 33C83 50 86 70 83 90C90 100 94 112 95 122L86 118L80 106C76 128 68 142 60 148L76 152L76 156L38 156L42 147C27 139 19 122 19 100C19 68 30 46 32 28C32 10 38 0 50 0Z" +
      "M58 42C72 58 77 86 74 108C71 128 63 141 52 142C42 120 42 76 58 42Z" +
      ellipse(57, 16, 3.2),
  ]),
  item("ayam", "Ayam jago", 50, "h", [
    "M60 22C63 14 73 12 78 19L91 25L80 29C82 40 85 54 79 66C73 78 63 83 53 83L45 83C31 81 22 72 20 60C8 62 0 50 0 34C5 44 11 45 13 42C6 34 5 20 12 8C12 24 19 29 25 32C22 20 27 8 39 4C32 18 35 34 46 40C54 41 59 35 60 22Z" +
      ellipse(71, 21, 2),
    "M63 18C60 9 65 6 68 11C68 3 74 3 74 10C77 4 83 9 78 19Z",
    ellipse(79, 34, 3.2, 6),
    bar(46, 80, 44, 98, 3.4),
    bar(60, 80, 63, 98, 3.4),
    bar(34, 99, 53, 97, 2.8),
    bar(54, 99, 73, 97, 2.8),
  ]),
  item("kelinci", "Kelinci", 35, "h", [
    "M62 34C52 18 52 0 60 0C68 1 73 18 72 32Z",
    "M71 33C73 17 81 5 87 8C91 14 85 27 77 37Z",
    ellipse(72, 44, 17, 15) + ellipse(78, 40, 2.4),
    "M64 46C40 42 14 58 14 80C14 92 22 98 34 98L82 98C87 98 87 90 79 90L72 90C76 80 82 70 82 54Z",
    ellipse(13, 82, 9),
  ]),
  item("payung", "Payung", 100, "w", [
    "M0 41C2 17 24 3 50 3C76 3 98 17 100 41C92 34 82 34 75 41C68 34 57 34 50 41C43 34 32 34 25 41C18 34 8 34 0 41Z",
    bar(50, 0, 50, 5, 2.4),
    bar(50, 36, 50, 76, 2.6),
    "M48.7 74L51.3 74L51.3 78C51.3 84 60 84 60 76L63.5 76C63.5 89 48.7 89 48.7 78Z",
  ]),
];

export const itemById: ReadonlyMap<string, Item> = new Map(ITEMS.map((i) => [i.id, i]));

/** Sisi terpanjang (cm): dasar rasio antar-benda di layar. */
export const bigCm = (i: Item) => Math.max(i.wcm, i.hcm);

// ---------- ronde & nilai ----------
export const ROUNDS = 12;
export const MAX_ROUND_POINTS = 1000;
export const MAX_TOTAL = ROUNDS * MAX_ROUND_POINTS;
/** Pasangan: sisi terpanjang berbeda minimal/maksimal sekian kali (supaya muat di layar ponsel). */
export const MIN_PAIR = 1.25;
export const MAX_PAIR = 12;
/** Rentang penyesuaian: sisi terpanjang merah = 1/RANGE .. RANGE kali sisi terpanjang biru. */
export const RANGE = 20;
const MIN_STEP_MS = 1200;

/** start = ukuran awal merah (sisi terpanjang, kelipatan sisi terpanjang biru). */
export type Round = { ref: string; target: string; start: number };

const pairRatio = (a: Item, b: Item) => Math.max(bigCm(a), bigCm(b)) / Math.min(bigCm(a), bigCm(b));
export const goodPair = (a: Item, b: Item) => a !== b && pairRatio(a, b) >= MIN_PAIR && pairRatio(a, b) <= MAX_PAIR;

/** 12 ronde dari seed: benda yang ditebak tidak berulang; ukuran awal acak, lepas dari jawabannya. */
export function roundsFromSeed(seed: Seed): Round[] {
  const r = rng(seed);
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const pool = [...ITEMS];
  const used = new Set<Item>();
  return Array.from({ length: ROUNDS }, () => {
    const target = pool.splice(Math.floor(r() * pool.length), 1)[0]!;
    const all = ITEMS.filter((i) => goodPair(i, target));
    const fresh = all.filter((i) => !used.has(i));
    const ref = pick(fresh.length ? fresh : all);
    used.add(ref);
    const start = Math.round(MAX_PAIR ** (r() * 2 - 1) * 1000) / 1000;
    return { ref: ref.id, target: target.id, start };
  });
}

export function isRounds(x: unknown): x is Round[] {
  return (
    Array.isArray(x) &&
    x.length === ROUNDS &&
    x.every((o: Partial<Round> | null) => !!o && itemById.has(o.ref!) && itemById.has(o.target!) && typeof o.start === "number" && o.start > 0)
  );
}

/** Ukuran (cm, pada sisi `axis` target) <-> rasio sisi terpanjang merah : biru. */
export const cmAt = (ref: Item, target: Item, ratio: number) => (ratio * bigCm(ref) * target.cm) / bigCm(target);
export const ratioAt = (ref: Item, target: Item, cm: number) => (cm * bigCm(target)) / target.cm / bigCm(ref);

/** Selisih (%) tebakan terhadap ukuran asli; positif = kebesaran. */
export const errorPct = (guess: number, real: number) => (guess / real - 1) * 100;

/** 1000 bila meleset <= 2%, turun linear pada skala log, 0 bila dua kali lipat / separuh atau lebih. */
export function roundScore(guess: number, real: number): number {
  const e = Math.abs(Math.log(guess / real));
  const free = Math.log(1.02);
  return Math.round(MAX_ROUND_POINTS * Math.max(0, Math.min(1, 1 - (e - free) / (Math.LN2 - free))));
}

export type Result = { guess: number; cm: number; points: number };
export const isResult = (x: unknown): x is Result => {
  const o = x as Partial<Result> | null;
  return !!o && typeof o.guess === "number" && typeof o.cm === "number" && typeof o.points === "number";
};

/** Tebakan sah: angka cm dalam rentang geser ronde itu. */
function judge(round: Round, move: unknown): Result | null {
  const ref = itemById.get(round.ref)!;
  const target = itemById.get(round.target)!;
  if (typeof move !== "number" || !Number.isFinite(move) || move <= 0) return null;
  const ratio = ratioAt(ref, target, move);
  if (ratio < (1 / RANGE) * 0.999 || ratio > RANGE * 1.001) return null;
  return { guess: move, cm: target.cm, points: roundScore(move, target.cm) };
}

/** Ronde tersegel: move = ukuran tebakan (cm) untuk ronde ke-moves.length. */
export const SIZEMATCH: Verifier = {
  mode: "max",
  dailyCap: 50,
  sealed: {
    view: (seed) => roundsFromSeed(seed),
    maxMoves: ROUNDS,
    minStepMs: MIN_STEP_MS,
    step(seed, _opt, moves, move) {
      if (moves.length >= ROUNDS) return null;
      const r = judge(roundsFromSeed(seed)[moves.length]!, move);
      return r && { feedback: r, done: moves.length + 1 >= ROUNDS };
    },
  },
  // data = { opt, moves } dari token tersegel, bukan dari klien.
  verify(data, ctx) {
    const moves = (data as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(moves) || moves.length !== ROUNDS) return null;
    const rounds = roundsFromSeed(ctx.seed);
    let score = 0;
    for (let i = 0; i < ROUNDS; i++) {
      const r = judge(rounds[i]!, moves[i]);
      if (!r) return null;
      score += r.points;
    }
    return { score };
  },
};

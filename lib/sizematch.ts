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

/** Poligon tertutup dari pasangan titik x y. */
const shape = (...p: number[]) => `M${n(p[0]!)} ${n(p[1]!)}L${p.slice(2).map(n).join(" ")}Z`;

/** Elips berduri: `spikes` ujung di jari-jari penuh, lembahnya `depth` kali. */
function spiky(cx: number, cy: number, rx: number, ry: number, spikes: number, depth: number): string {
  return shape(
    ...Array.from({ length: spikes * 2 }, (_, i) => {
      const a = (Math.PI * i) / spikes;
      const k = i % 2 ? depth : 1;
      return [cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)];
    }).flat(),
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
  // ----- benda kecil -----
  item("koin", "Koin Rp500", 2.72, "w", [
    ellipse(50, 50, 50) +
      ring(50, 50, 44, 40) +
      rect(19, 36, 17, 5) + rect(19, 41, 5, 7) + rect(19, 48, 17, 5) + rect(31, 53, 5, 6) + rect(19, 59, 17, 5) +
      rect(41.5, 36, 17, 28) + rect(46.5, 41, 7, 18) +
      rect(64, 36, 17, 28) + rect(69, 41, 7, 18),
  ]),
  item("dadu", "Dadu", 1.6, "w", [
    rect(0, 0, 100, 100, 18) + ellipse(26, 26, 9) + ellipse(74, 26, 9) + ellipse(50, 50, 9) + ellipse(26, 74, 9) + ellipse(74, 74, 9),
  ]),
  item("klip", "Klip kertas", 3.3, "h", [
    "M0 50C0 -17 100 -17 100 50L88 50C88 1 12 1 12 50Z",
    rect(88, 49, 12, 222),
    "M100 270C100 350 20 350 20 270L32 270C32 334 88 334 88 270Z",
    rect(20, 79, 12, 192),
    "M20 80C20 32 72 32 72 80L60 80C60 50 32 50 32 80Z",
    rect(60, 79, 12, 172),
    rect(0, 49, 12, 190),
  ]),
  item("baterai", "Baterai AA", 5.05, "h", [
    rect(4.5, 0, 5.5, 3.2),
    rect(0, 3, 14.5, 47.5, 1.6) + rect(0, 15, 14.5, 1.2) + rect(6.4, 5.5, 1.7, 7.5) + rect(3.5, 8.4, 2.9, 1.7) + rect(8.1, 8.4, 2.9, 1.7) + rect(3.5, 43, 7.5, 1.7),
  ]),
  item("kok", "Kok bulu tangkis", 8.5, "h", [
    "M0 5L7 0L13 6L20 1L26 6L32.5 1L39 6L45 1L52 6L58 0L65 5L46 62L19 62Z" +
      shape(12, 14, 15, 13, 24, 44, 22, 45) + shape(22.5, 13, 25.5, 12.5, 29, 44, 27, 44.5) + shape(31.5, 12, 33.5, 12, 33.5, 44, 31.5, 44) +
      shape(39.5, 12.5, 42.5, 13, 38, 44.5, 36, 44) + shape(50, 13, 53, 14, 43, 45, 41, 44) + shape(19.5, 49, 45.5, 49, 44.5, 52, 20.5, 52),
    "M19 64L46 64L46 70C46 90 19 90 19 70Z",
  ]),
  // ----- dapur, rumah & pakaian -----
  item("cabai", "Cabai merah", 13, "w", [
    "M24 12C34 4 50 8 62 13C84 22 108 24 130 15C112 38 78 40 52 33C40 29 30 32 23 28C18 22 19 16 24 12Z",
    "M23 10C32 12 32 16 28 20C32 24 30 29 23 31L18 22C12 22 4 16 0 6L5 3C9 11 14 15 19 15Z",
  ]),
  item("ketupat", "Ketupat", 10, "w", [
    shape(50, 20, 100, 70, 50, 120, 0, 70) +
      [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => poly(50 + (i - j) * 14, 70 + (i + j) * 14, 8, 4, 0))).join(""),
    bar(49, 24, 30, 0, 8),
    bar(51, 24, 70, 2, 8),
    bar(50, 117, 44, 140, 6),
    bar(50, 117, 58, 136, 6),
  ]),
  item("sikatgigi", "Sikat gigi", 19, "w", [
    "M0 23Q0 16 8 16L60 19C92 20 106 23 132 20L184 20Q192 20 192 24Q192 28 184 28L132 28C106 27 92 33 60 31L8 30Q0 30 0 23Z" + ellipse(12, 23, 4),
    [0, 1, 2, 3, 4, 5].map((i) => rect(144 + i * 7.6, 5, 6, 16, 1.5)).join(""),
  ]),
  item("teko", "Teko", 22, "h", [
    ellipse(64, 8, 9, 8),
    "M34 26C36 12 92 12 94 26Z",
    "M32 29L96 29C112 44 118 70 112 92Q110 100 100 100L28 100Q18 100 16 92C10 70 16 44 32 29Z",
    "M22 78C8 70 14 42 0 30L10 24C26 34 18 56 28 60Z",
    "M100 34C142 30 140 90 108 88L109 78C128 80 130 42 104 46Z",
  ]),
  item("nanas", "Nanas", 30, "h", [
    ellipse(50, 115, 37, 50) +
      [0, 1, 2, 3, 4].flatMap((r) => [-2, -1, 0, 1, 2].filter((c) => Math.abs(c * 14 + (r % 2) * 7) < 30 - Math.abs(r - 2) * 4).map((c) => poly(50 + c * 14 + (r % 2) * 7 - 3, 83 + r * 16, 4.5, 4, 0))).join(""),
    "M38 68C32 56 20 50 8 48C24 42 34 46 40 52C36 36 28 26 18 18C36 22 44 34 47 42C46 24 48 10 52 0C58 12 58 28 54 42C60 30 70 22 84 18C72 30 64 40 62 54C70 46 80 44 94 48C78 52 68 58 62 68Z",
  ]),
  item("durian", "Durian", 25, "h", [
    spiky(50, 70, 50, 60, 28, 0.84) +
      [[50, 30], [34, 44], [66, 44], [22, 62], [50, 56], [78, 62], [36, 74], [64, 74], [22, 90], [50, 88], [78, 90], [36, 104], [64, 104], [50, 118]]
        .map(([x, y]) => shape(x!, y! - 7, x! + 4.5, y! + 4, x! - 4.5, y! + 4))
        .join(""),
    "M45 16L44 0L54 0L55 16Z",
  ]),
  item("sandal", "Sandal jepit", 26, "h", [
    "M48 0C78 0 98 26 98 66C98 100 84 130 84 168C86 210 92 260 54 260C16 260 18 214 16 178C14 138 0 112 0 72C0 30 20 0 48 0Z" +
      "M42 48C28 62 16 82 8 112L18 116C28 92 36 76 48 62C62 74 74 94 84 118L93 112C84 84 68 60 54 48C54 36 42 36 42 48Z",
  ]),
  item("sepatu", "Sepatu kets", 29, "w", [
    "M8 20C20 14 32 30 48 28C60 26 68 12 76 10L96 12C112 34 140 52 180 62C200 68 208 80 206 92L6 92C2 70 2 40 8 20Z" +
      bar(88, 34, 106, 22, 4) + bar(104, 44, 122, 32, 4) + bar(120, 52, 138, 42, 4) + "M14 74C70 66 130 72 200 80L200 83C130 76 70 70 14 78Z",
    rect(3, 94, 205, 16, 7),
  ]),
  item("tabunggas", "Tabung gas 3 kg", 30, "h", [
    "M28 24L30 0L100 0L102 24L90 24L88 12L76 12L76 24L54 24L54 12L42 12L40 24Z",
    rect(56, 14, 18, 14),
    "M38 27L92 27C116 30 130 44 130 62L130 100C130 120 116 132 92 134L38 134C14 132 0 120 0 100L0 62C0 44 14 30 38 27Z" +
      rect(0, 78, 130, 4),
    "M24 133L106 133L112 150L18 150Z",
  ]),
  item("wajan", "Wajan", 40, "w", [
    "M30 20L190 20C186 64 150 84 110 84C70 84 34 64 30 20Z" + "M40 29C70 34 150 34 180 29L179 33C150 39 70 39 41 33Z",
    ring(20, 26, 20, 11),
    ring(200, 26, 20, 11),
  ]),
  item("caping", "Caping", 45, "w", [
    "M0 52C30 40 66 14 90 0C114 14 150 40 180 52C160 66 20 66 0 52Z" +
      shape(88, 12, 90, 11, 46, 53, 41, 53) + shape(90, 13, 91, 13, 72, 56, 68, 56) + shape(90, 13, 92, 12, 112, 56, 108, 56) + shape(90, 11, 92, 12, 139, 53, 134, 53),
    "M36 58Q90 120 144 58L140 58Q90 112 40 58Z",
  ]),
  item("angklung", "Angklung", 50, "h", [
    rect(0, 150, 130, 12, 4),
    rect(4, 8, 7, 144),
    rect(119, 40, 7, 112),
    bar(4, 12, 126, 44, 8),
    "M24 30Q36 14 40 34L40 148L24 148L24 100L32 92L32 40Z",
    "M56 46Q70 28 74 52L74 148L56 148L56 108L65 100L65 58Z",
    "M90 62Q102 46 106 68L106 148L90 148L90 116L98 108L98 72Z",
  ]),
  item("kendang", "Kendang", 65, "w", [
    "M14 16C60 -4 140 2 206 28L206 92C140 118 60 124 14 104Z" +
      [0, 1, 2, 3, 4, 5].map((i) => bar(26 + i * 30, 24, 38 + i * 30, 92, 3.5) + bar(52 + i * 28, 22, 44 + i * 28, 56, 3.5)).slice(0, 6).join(""),
    rect(2, 12, 13, 96, 5),
    rect(205, 24, 13, 72, 5),
    shape(40, 108, 52, 112, 36, 146, 24, 146),
    shape(68, 114, 80, 110, 100, 146, 86, 146),
    shape(142, 108, 154, 106, 138, 146, 124, 146),
    shape(166, 102, 178, 100, 198, 146, 184, 146),
  ]),
  item("raket", "Raket bulu tangkis", 67.5, "h", [
    ellipse(50, 58, 45, 58) + ellipse(50, 58, 39, 52),
    [24, 37, 50, 63, 76].map((x) => rect(x - 0.7, 12, 1.4, 92)).join(""),
    [28, 43, 58, 73, 88].map((y) => rect(14, y - 0.7, 72, 1.4)).join(""),
    "M38 112L62 112L53 128L47 128Z",
    rect(47.5, 124, 5, 90),
    "M44 212L56 212L57 290L43 290Z",
  ]),
  item("kipas", "Kipas angin berdiri", 130, "h", [
    ring(50, 50, 50, 45),
    ellipse(50, 50, 10),
    "M50 42C30 26 40 8 56 10C68 14 62 32 54 42Z",
    "M57 52C78 44 92 58 84 72C74 84 60 68 54 59Z",
    "M45 57C42 80 22 86 14 72C10 57 30 52 42 50Z",
    rect(46, 96, 8, 118),
    rect(39, 140, 22, 18, 4),
    "M42 208L58 208C62 224 86 224 86 236L14 236C14 224 38 224 42 208Z",
  ]),
  item("kulkas", "Kulkas dua pintu", 170, "h", [
    rect(0, 0, 70, 164, 5) + rect(0, 54, 70, 2.5) + rect(8, 24, 4.5, 24, 2) + rect(8, 63, 4.5, 34, 2),
    rect(6, 163, 10, 7),
    rect(54, 163, 10, 7),
  ]),
  // ----- hewan & kendaraan -----
  item("komodo", "Komodo", 260, "w", [
    "M4 34C6 26 20 22 34 24C46 26 52 30 62 30C80 16 116 14 140 26C170 36 204 52 260 54C220 66 170 66 142 56C118 66 88 66 66 54C54 46 44 42 30 42C18 44 4 42 4 34Z" +
      ellipse(22, 30, 2.6),
    "M74 46L60 68L46 76L44 85L54 80L58 88L65 80L74 85L76 72L96 56Z",
    "M122 54L138 72L128 85L139 81L145 88L151 80L162 83L157 73L154 52Z",
    "M5 36L-10 34L-20 28L-13 36L-20 44L-10 38L5 39Z",
  ]),
  item("becak", "Becak", 240, "w", [
    ring(52, 112, 36, 29),
    ring(196, 112, 36, 29),
    bar(52, 82, 52, 142, 2.5),
    bar(196, 82, 196, 142, 2.5),
    bar(22, 112, 82, 112, 2.5),
    bar(166, 112, 226, 112, 2.5),
    "M6 66L22 66L30 80L86 80L86 34L100 34L106 100L30 100C16 94 8 82 6 66Z",
    "M98 34C96 4 56 -4 24 12L28 20C52 10 76 14 82 34Z",
    bar(27, 16, 34, 66, 4),
    bar(100, 92, 152, 112, 6),
    bar(152, 112, 140, 56, 6),
    bar(142, 68, 196, 112, 5),
    bar(100, 66, 144, 70, 5),
    rect(126, 48, 30, 9, 4),
    ellipse(154, 112, 9),
    bar(98, 36, 110, 30, 6),
  ]),
  item("bajaj", "Bajaj", 264, "w", [
    "M24 120C14 116 16 92 28 78L46 36Q58 8 90 6L206 6Q242 10 244 46L246 112Q246 120 238 120L232 120C230 82 176 82 174 120L68 120C66 92 34 92 30 120Z" +
      "M56 58L70 28Q74 20 84 20L106 20L106 58Z" + "M118 20L166 20L166 100L118 100Z" + "M178 20L214 20Q228 22 230 40L230 58L178 58Z",
    ring(49, 126, 18, 6),
    ring(203, 126, 24, 8),
    ellipse(20, 90, 6, 8),
  ]),
  item("gerobak", "Gerobak bakso", 150, "w", [
    "M0 10L12 0L138 0L150 10Z",
    rect(10, 9, 5, 62),
    rect(135, 9, 5, 62),
    rect(72, 9, 4, 62),
    rect(14, 30, 58, 3),
    ellipse(27, 24, 7, 6) + ellipse(44, 24, 7, 6) + ellipse(61, 24, 7, 6),
    "M90 68C90 38 126 38 126 68Z",
    rect(104, 40, 8, 6),
    rect(6, 68, 138, 40, 3) + rect(14, 76, 56, 24) + rect(80, 76, 56, 24),
    ring(46, 114, 24, 17),
    bar(46, 92, 46, 136, 2.5),
    bar(24, 114, 68, 114, 2.5),
    bar(120, 106, 122, 138, 6),
    bar(142, 76, 168, 66, 5),
  ]),
  item("bus", "Bus", 1200, "w", [
    "M6 10Q8 0 20 0L352 0Q362 0 362 12L362 90Q362 96 354 96L320 96C318 66 278 66 276 96L104 96C102 66 62 66 60 96L8 96Q0 96 0 88L0 46Z" +
      shape(8, 44, 14, 14, 42, 14, 42, 52, 8, 52) + [0, 1, 2, 3, 4].map((i) => rect(52 + i * 48, 14, 40, 32, 3)).join("") + rect(296, 14, 26, 66, 2) + rect(330, 14, 24, 32, 3),
    ring(82, 96, 18, 7),
    ring(298, 96, 18, 7),
  ]),
  item("paus", "Paus biru", 2500, "w", [
    "M0 30C10 15 60 8 120 10C170 13 210 22 240 26C250 22 254 11 270 6C268 16 272 23 266 28C276 32 282 39 290 47C272 45 258 37 244 35C210 40 170 50 110 50C60 50 14 43 0 30Z" +
      ellipse(52, 29, 3, 2.4) + "M2 32C20 34 40 35 62 33L62 34.5C40 38 20 36 2 33.5Z" + "M20 40C50 44 80 44 108 41.5L108 43C80 47 50 47 20 41.5Z",
    "M84 43C90 56 104 65 122 68C116 59 112 52 112 43Z",
    "M194 17L204 12L208 21Z",
  ]),
  item("pesawat", "Pesawat Boeing 737", 3950, "w", [
    "M0 80C6 68 24 60 50 60L270 60L330 0L356 0L342 62L395 66L392 72C360 82 330 90 300 90L40 90C20 90 4 86 0 80Z" +
      Array.from({ length: 16 }, (_, i) => ellipse(66 + i * 13, 70, 2.6, 3.2)).join("") + "M22 68L36 65L36 72L17 73Z",
    "M150 84L232 114L250 114L214 84Z",
    rect(146, 92, 42, 20, 9),
    "M318 70L376 58L386 58L356 76Z",
    bar(70, 88, 70, 114, 4),
    bar(218, 90, 218, 114, 5),
    ellipse(70, 117, 7),
    ellipse(218, 117, 8),
  ]),
  // ----- alam & tengara -----
  item("kelapa", "Pohon kelapa", 1500, "h", [
    "M62 300C74 220 70 130 96 64L108 68C88 130 92 220 86 300Z",
    "M100 62C80 36 40 34 6 70C36 58 70 60 98 70Z",
    "M100 62C90 24 56 4 20 14C54 24 80 42 96 70Z",
    "M98 62C96 30 108 8 134 0C120 22 112 44 106 66Z",
    "M102 60C122 30 158 24 186 42C154 42 128 52 106 70Z",
    "M104 62C138 54 172 76 182 116C158 86 132 74 102 72Z",
    "M98 66C72 70 46 92 40 130C60 102 80 84 104 76Z",
    ellipse(92, 80, 10),
    ellipse(112, 80, 10),
  ]),
  item("tugujogja", "Tugu Yogyakarta", 1500, "h", [
    rect(5, 138, 70, 12),
    rect(14, 124, 52, 15),
    "M22 102L58 102L58 125L22 125Z" + rect(31, 107, 18, 13),
    rect(18, 96, 44, 7),
    "M29 97L34 38L46 38L51 97Z",
    rect(28, 34, 24, 5),
    "M31 35C32 26 38 22 40 10C42 22 48 26 49 35Z",
    ellipse(40, 8, 5),
  ]),
  item("jamgadang", "Jam Gadang", 2600, "h", [
    rect(2, 244, 116, 16),
    rect(14, 190, 92, 55) + "M48 245L48 214C48 198 72 198 72 214L72 245Z",
    rect(10, 182, 100, 9),
    rect(24, 72, 72, 111) + rect(36, 130, 12, 26, 5) + rect(72, 130, 12, 26, 5) + rect(54, 130, 12, 26, 5),
    rect(16, 66, 88, 8),
    rect(30, 32, 60, 35) + ring(60, 50, 15, 0.1) + bar(60, 50, 60, 39, 2.6) + bar(62, 51, 70, 55, 2.6),
    "M10 14C30 34 50 26 60 6C70 26 90 34 110 14C106 30 98 36 92 37L28 37C22 36 14 30 10 14Z",
    bar(60, 0, 60, 14, 3),
  ]),
  item("prambanan", "Candi Prambanan (Siwa)", 4700, "h", [
    rect(2, 214, 156, 16),
    rect(16, 190, 128, 25) + shape(68, 230, 72, 190, 88, 190, 92, 230),
    "M38 191L42 140L118 140L122 191Z" + "M68 186L68 160Q80 142 92 160L92 186Z",
    rect(30, 132, 100, 9),
    rect(42, 106, 76, 27),
    rect(38, 100, 84, 7),
    rect(52, 76, 56, 25),
    rect(48, 70, 64, 7),
    rect(61, 48, 38, 23),
    rect(57, 43, 46, 6),
    "M66 44C66 30 74 30 75 20L85 20C86 30 94 30 94 44Z",
    "M76 21C70 14 78 8 80 0C82 8 90 14 84 21Z",
    [[34, 132], [126, 132], [43, 100], [117, 100], [53, 70], [107, 70], [63, 43], [97, 43], [20, 190], [140, 190]]
      .map(([x, y]) => `M${x! - 5} ${y}C${x! - 8} ${y! - 9} ${x! - 2} ${y! - 10} ${x} ${y! - 17}C${x! + 2} ${y! - 10} ${x! + 8} ${y! - 9} ${x! + 5} ${y}Z`)
      .join(""),
  ]),
  item("borobudur", "Candi Borobudur", 12300, "w", [
    rect(0, 58, 246, 12),
    rect(14, 46, 218, 12.5),
    rect(30, 36, 186, 10.5),
    rect(48, 28, 150, 8.5),
    rect(68, 22, 110, 6.5),
    "M102 23C102 12 112 8 120 8L120 4L126 4L126 8C134 8 144 12 144 23Z",
    bar(123, 0, 123, 6, 2.2),
    [20, 38, 56, 74, 172, 190, 208, 226]
      .map((x) => {
        const y = x < 30 || x > 216 ? 46 : x < 48 || x > 198 ? 36 : x < 68 || x > 178 ? 28 : 22;
        return `M${x - 7} ${y}C${x - 7} ${y - 9} ${x - 2} ${y - 7} ${x} ${y - 13}C${x + 2} ${y - 7} ${x + 7} ${y - 9} ${x + 7} ${y}Z`;
      })
      .join(""),
    rect(113, 62, 20, 8) + rect(118, 64, 10, 6),
  ]),
  item("monas", "Monas", 13200, "h", [
    rect(8, 129, 64, 3),
    "M27 130L30 118L50 118L53 130Z",
    "M17.5 115L62.5 115L55 120L25 120Z",
    "M37 116L38.6 22L41.4 22L43 116Z",
    "M33 19L47 19L44 23L36 23Z",
    "M37 20C32 14 38 12 37 7C40 9 40 4 41 0C43 5 47 8 44 11C48 11 47 17 43 20Z",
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

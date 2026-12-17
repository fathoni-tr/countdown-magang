"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { reportScore } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  OBSTACLE_HEIGHT,
  ROAD_HALF,
  START_SPEED,
  STEER_SPEED,
  clampSled,
  collects,
  collides,
  createSpawner,
  scoreFor,
  spawnAhead,
  speedAt,
  type Gift,
  type Obstacle,
  type ObstacleKind,
  type Spawner,
} from "@/lib/snowrider";

const BEST_KEY = "snowrider-best";

/* ---------------------------------------------------------------- geometri */

/** Kamera di belakang kereta: satu titik dunia -> piksel. */
type Cam = { w: number; h: number; f: number; cx: number; horizon: number; ky: number };

/** Faktor skala lateral. Road half 1 satuan = 0.42 * lebar kanvas di z = 5. */
const FOCAL = 2.1;
/** Faktor vertikal: y layar = horizon + ky / z. */
const KY = 3.1;
const HORIZON = 0.38;
/** Kedalaman bidang dekat (meter) dan jauh. */
const NEAR_Z = 5;
const FAR_Z = 150;
/** Kereta digambar di kedalaman ini. */
const SLED_Z = 5.4;

const camOf = (w: number, h: number): Cam => ({
  w,
  h,
  f: FOCAL * w,
  cx: w / 2,
  horizon: h * HORIZON,
  ky: KY * h,
});
const scrX = (c: Cam, x: number, z: number) => c.cx + (x * c.f) / z;
const scrY = (c: Cam, z: number) => c.horizon + c.ky / z;
/** Piksel per satuan dunia di kedalaman z. */
const unitAt = (c: Cam, z: number) => c.f / z;

/* ------------------------------------------------------------------ warna */

/**
 * Warna dunia dipaku (bukan var(--*)): ini pemandangan salju, bukan teks.
 * Semua teks di kanvas sengaja tidak ada -- HUD ada di DOM supaya ikut tema.
 */
const C = {
  skyTop: "#d3e6fb",
  skyLow: "#f4faff",
  peak: "#c2d8ee",
  peakLow: "#b1c9e2",
  cap: "#f3fbff",
  snow: "#f8fcff",
  snowShade: "#e2eefc",
  bank: "#edf6ff",
  bankLine: "#d3e4f5",
  road: "#b3c6da",
  roadMid: "#c2d3e4",
  roadLine: "#f4fbff",
  pine: "#2f7a5f",
  pineDark: "#215a46",
  pineFar: "#4c8a76",
  trunk: "#6f5341",
  outline: "#6d8195",
  snowman: "#fdfeff",
  rock: "#8fa1b6",
  rockLight: "#b8c6d6",
  gift: "#df5a4c",
  giftLid: "#f2b03c",
  ribbon: "#fff3d2",
  sled: "#cf453d",
  sledDark: "#9e2f2a",
  rider: "#31405a",
  skin: "#f0c8a6",
  beanie: "#3f6fce",
  scarf: "#f0b23c",
} as const;

type Flake = { x: number; y: number; r: number; v: number; drift: number };

/* ------------------------------------------------------- penggambar dunia */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function paintPine(ctx: CanvasRenderingContext2D, c: Cam, x: number, z: number, hWorld: number, main: string, dark: string) {
  const u = unitAt(c, z);
  const bx = scrX(c, x, z);
  const by = scrY(c, z);
  const H = hWorld * u;
  const W = H * 0.5;
  if (H < 1) return;

  ctx.fillStyle = "rgba(56, 84, 116, 0.18)";
  ctx.beginPath();
  ctx.ellipse(bx, by, W * 0.42, Math.max(1, W * 0.1), 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C.trunk;
  ctx.fillRect(bx - W * 0.06, by - H * 0.16, W * 0.12, H * 0.16);

  const layers: [number, number, number][] = [
    [0.04, 0.6, 1],
    [0.34, 0.84, 0.74],
    [0.6, 1, 0.48],
  ];
  for (let i = 0; i < layers.length; i++) {
    const [base, top, wf] = layers[i]!;
    ctx.fillStyle = i === 0 ? dark : main;
    ctx.beginPath();
    ctx.moveTo(bx, by - H * top);
    ctx.lineTo(bx - (W * wf) / 2, by - H * base);
    ctx.lineTo(bx + (W * wf) / 2, by - H * base);
    ctx.closePath();
    ctx.fill();
    // Salju menempel di sisi kiri tiap lapisan.
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = Math.max(1, u * 0.012);
    ctx.beginPath();
    ctx.moveTo(bx - (W * wf) / 2, by - H * base);
    ctx.lineTo(bx, by - H * top);
    ctx.stroke();
  }
}

function paintSnowman(ctx: CanvasRenderingContext2D, c: Cam, x: number, z: number) {
  const u = unitAt(c, z);
  const bx = scrX(c, x, z);
  const by = scrY(c, z);
  const H = OBSTACLE_HEIGHT.snowman * u;
  if (H < 2) return;
  ctx.strokeStyle = C.outline;
  ctx.lineWidth = Math.max(1, u * 0.01);

  ctx.fillStyle = "rgba(56, 84, 116, 0.18)";
  ctx.beginPath();
  ctx.ellipse(bx, by, H * 0.2, Math.max(1, H * 0.04), 0, 0, Math.PI * 2);
  ctx.fill();

  // Tiga bola salju.
  const balls: [number, number][] = [
    [0.3, 0.3],
    [0.62, 0.19],
    [0.84, 0.14],
  ];
  for (const [cy, r] of balls) {
    ctx.beginPath();
    ctx.arc(bx, by - H * cy, H * r, 0, Math.PI * 2);
    ctx.fillStyle = C.snowman;
    ctx.fill();
    ctx.stroke();
  }

  // Mata dan hidung wortel.
  ctx.fillStyle = "#2b3444";
  const eye = Math.max(1, H * 0.016);
  ctx.beginPath();
  ctx.arc(bx - H * 0.05, by - H * 0.88, eye, 0, Math.PI * 2);
  ctx.arc(bx + H * 0.05, by - H * 0.88, eye, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8842c";
  ctx.beginPath();
  ctx.moveTo(bx, by - H * 0.83);
  ctx.lineTo(bx + H * 0.07, by - H * 0.8);
  ctx.lineTo(bx, by - H * 0.79);
  ctx.closePath();
  ctx.fill();

  // Kupluk hitam.
  ctx.fillStyle = "#2b3444";
  ctx.fillRect(bx - H * 0.11, by - H * 0.99, H * 0.22, H * 0.09);
  ctx.fillRect(bx - H * 0.07, by - H * 1.07, H * 0.14, H * 0.1);

  // Tangan ranting.
  ctx.strokeStyle = "#6f5341";
  ctx.lineWidth = Math.max(1, u * 0.012);
  ctx.beginPath();
  ctx.moveTo(bx - H * 0.17, by - H * 0.62);
  ctx.lineTo(bx - H * 0.34, by - H * 0.74);
  ctx.moveTo(bx + H * 0.17, by - H * 0.62);
  ctx.lineTo(bx + H * 0.34, by - H * 0.74);
  ctx.stroke();
}

function paintRock(ctx: CanvasRenderingContext2D, c: Cam, x: number, z: number) {
  const u = unitAt(c, z);
  const bx = scrX(c, x, z);
  const by = scrY(c, z);
  const W = 0.5 * u;
  const H = OBSTACLE_HEIGHT.rock * u;
  if (H < 1) return;

  ctx.fillStyle = "rgba(56, 84, 116, 0.18)";
  ctx.beginPath();
  ctx.ellipse(bx, by, W * 0.6, Math.max(1, H * 0.18), 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(bx, by - H * 0.42, W * 0.52, H * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = C.rock;
  ctx.fill();
  ctx.strokeStyle = C.outline;
  ctx.lineWidth = Math.max(1, u * 0.01);
  ctx.stroke();

  // Salju di puncak batu.
  ctx.beginPath();
  ctx.ellipse(bx - W * 0.08, by - H * 0.68, W * 0.26, H * 0.2, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = C.rockLight;
  ctx.fill();
}

function paintGift(ctx: CanvasRenderingContext2D, c: Cam, x: number, z: number) {
  const u = unitAt(c, z);
  const bx = scrX(c, x, z);
  const by = scrY(c, z);
  const S = 0.42 * u;
  if (S < 1) return;

  // Aura kuning: kado itu hadiah, beda dari rintangan.
  ctx.fillStyle = "rgba(233, 181, 44, 0.22)";
  ctx.beginPath();
  ctx.arc(bx, by - S * 0.5, S * 0.85, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(56, 84, 116, 0.18)";
  ctx.beginPath();
  ctx.ellipse(bx, by, S * 0.55, S * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C.gift;
  ctx.fillRect(bx - S * 0.5, by - S * 0.78, S, S * 0.78);
  ctx.fillStyle = C.giftLid;
  ctx.fillRect(bx - S * 0.58, by - S * 0.92, S * 1.16, S * 0.22);
  ctx.fillStyle = C.ribbon;
  ctx.fillRect(bx - S * 0.07, by - S * 0.92, S * 0.14, S * 0.92);
  ctx.fillRect(bx - S * 0.58, by - S * 0.53, S * 1.16, S * 0.11);
  // Pita di atas tutup.
  ctx.beginPath();
  ctx.ellipse(bx - S * 0.11, by - S * 1.0, S * 0.11, S * 0.07, -0.5, 0, Math.PI * 2);
  ctx.ellipse(bx + S * 0.11, by - S * 1.0, S * 0.11, S * 0.07, 0.5, 0, Math.PI * 2);
  ctx.fillStyle = C.ribbon;
  ctx.fill();
}

function paintSled(ctx: CanvasRenderingContext2D, c: Cam, x: number, lean: number) {
  const u = unitAt(c, SLED_Z);
  const bx = scrX(c, x, SLED_Z);
  const by = scrY(c, SLED_Z);
  // Lebar visual kereta sedikit lebih besar dari kotak tabrakannya (SLED_HALF
  // = 0.12 satuan) supaya terlihat gagah, tapi tetap adil saat menghindar.
  const W = u * 0.2;
  const H = u * 0.44;

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(lean * 0.1);

  ctx.fillStyle = "rgba(48, 74, 105, 0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 1, W * 0.85, W * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Papan: trapesium, sisi jauh lebih sempit (perspektif).
  ctx.beginPath();
  ctx.moveTo(-W, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W * 0.7, -H * 0.5);
  ctx.lineTo(-W * 0.7, -H * 0.5);
  ctx.closePath();
  ctx.fillStyle = C.sled;
  ctx.fill();
  ctx.strokeStyle = C.sledDark;
  ctx.lineWidth = Math.max(1, u * 0.01);
  ctx.stroke();

  // Dua bilah peluncur di sisi.
  ctx.fillStyle = C.sledDark;
  roundRect(ctx, -W * 1.02, -H * 0.3, W * 0.14, H * 0.32, W * 0.07);
  ctx.fill();
  roundRect(ctx, W * 0.88, -H * 0.3, W * 0.14, H * 0.32, W * 0.07);
  ctx.fill();

  // Badan pemain (punggung menghadap kamera).
  ctx.fillStyle = C.rider;
  roundRect(ctx, -W * 0.52, -H * 1.12, W * 1.04, H * 0.66, W * 0.28);
  ctx.fill();
  // Lengan menggenggam.
  ctx.strokeStyle = C.rider;
  ctx.lineWidth = W * 0.16;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-W * 0.4, -H * 0.9);
  ctx.lineTo(-W * 0.72, -H * 0.62);
  ctx.moveTo(W * 0.4, -H * 0.9);
  ctx.lineTo(W * 0.72, -H * 0.62);
  ctx.stroke();

  // Syal.
  ctx.fillStyle = C.scarf;
  roundRect(ctx, -W * 0.36, -H * 1.18, W * 0.72, H * 0.14, W * 0.07);
  ctx.fill();

  // Kepala + kupluk.
  ctx.fillStyle = C.skin;
  ctx.beginPath();
  ctx.arc(0, -H * 1.34, W * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.beanie;
  ctx.beginPath();
  ctx.arc(0, -H * 1.36, W * 0.26, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-W * 0.26, -H * 1.4, W * 0.52, H * 0.07);

  ctx.restore();
}

/** Satu bingkai dunia: langit, gunung, salju, jalan, rintangan, kereta. */
function drawScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  travelled: number,
  sledX: number,
  lean: number,
  obstacles: readonly Obstacle[],
  gifts: readonly Gift[],
  flakes: readonly Flake[],
) {
  const c = camOf(w, h);

  // Langit.
  const sky = ctx.createLinearGradient(0, 0, 0, c.horizon);
  sky.addColorStop(0, C.skyTop);
  sky.addColorStop(1, C.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, c.horizon + 1);

  // Pegunungan: dua puncak besar dan satu kecil, dengan tudung salju.
  const peaks = [
    { x: 0.16, w: 0.5, h: 0.3 },
    { x: 0.46, w: 0.62, h: 0.4 },
    { x: 0.82, w: 0.44, h: 0.26 },
  ];
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i]!;
    const bx = p.x * w;
    const bw = p.w * w;
    const bh = p.h * c.horizon * 2.4;
    ctx.fillStyle = i === 1 ? C.peak : C.peakLow;
    ctx.beginPath();
    ctx.moveTo(bx - bw / 2, c.horizon + 1);
    ctx.lineTo(bx, c.horizon - bh);
    ctx.lineTo(bx + bw / 2, c.horizon + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.cap;
    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.13, c.horizon - bh * 0.68);
    ctx.lineTo(bx, c.horizon - bh);
    ctx.lineTo(bx + bw * 0.13, c.horizon - bh * 0.68);
    ctx.lineTo(bx + bw * 0.03, c.horizon - bh * 0.72);
    ctx.lineTo(bx - bw * 0.03, c.horizon - bh * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  // Salju di bawah horizon.
  const ground = ctx.createLinearGradient(0, c.horizon, 0, h);
  ground.addColorStop(0, C.snowShade);
  ground.addColorStop(0.35, C.snow);
  ground.addColorStop(1, C.bank);
  ctx.fillStyle = ground;
  ctx.fillRect(0, c.horizon, w, h - c.horizon);

  const nL = scrX(c, -ROAD_HALF, NEAR_Z);
  const nR = scrX(c, ROAD_HALF, NEAR_Z);
  const fL = scrX(c, -ROAD_HALF, FAR_Z);
  const fR = scrX(c, ROAD_HALF, FAR_Z);
  const nY = scrY(c, NEAR_Z);
  const fY = scrY(c, FAR_Z);

  // Tanggul salju di kedua sisi jalan.
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(scrX(c, side * ROAD_HALF, NEAR_Z), nY);
    ctx.lineTo(scrX(c, side * (ROAD_HALF + 1.9), NEAR_Z), nY);
    ctx.lineTo(scrX(c, side * (ROAD_HALF + 1.9), FAR_Z), fY);
    ctx.lineTo(scrX(c, side * ROAD_HALF, FAR_Z), fY);
    ctx.closePath();
    ctx.fillStyle = C.bank;
    ctx.fill();
    // Garis bubungan tanggul: memberi kesan permukaan yang bergulir.
    ctx.strokeStyle = C.bankLine;
    ctx.lineWidth = Math.max(1, w * 0.002);
    ctx.beginPath();
    ctx.moveTo(scrX(c, side * (ROAD_HALF + 0.75), NEAR_Z), nY - (nY - fY) * 0.02);
    ctx.lineTo(scrX(c, side * (ROAD_HALF + 0.75), FAR_Z), fY);
    ctx.stroke();
  }

  // Permukaan jalan (trapesium).
  ctx.beginPath();
  ctx.moveTo(nL, nY);
  ctx.lineTo(nR, nY);
  ctx.lineTo(fR, fY);
  ctx.lineTo(fL, fY);
  ctx.closePath();
  ctx.fillStyle = C.road;
  ctx.fill();

  // Jalur padat di tengah.
  ctx.beginPath();
  ctx.moveTo(scrX(c, -0.5, NEAR_Z), nY);
  ctx.lineTo(scrX(c, 0.5, NEAR_Z), nY);
  ctx.lineTo(scrX(c, 0.5, FAR_Z), fY);
  ctx.lineTo(scrX(c, -0.5, FAR_Z), fY);
  ctx.closePath();
  ctx.fillStyle = C.roadMid;
  ctx.fill();

  // Garis tepi jalan.
  ctx.strokeStyle = C.roadLine;
  ctx.lineWidth = Math.max(1.5, w * 0.004);
  ctx.beginPath();
  ctx.moveTo(nL, nY);
  ctx.lineTo(fL, fY);
  ctx.moveTo(nR, nY);
  ctx.lineTo(fR, fY);
  ctx.stroke();

  // Marka tengah yang mengalir ke arah pemain: inilah rasa "melaju".
  const DASH = 8;
  const firstDash = Math.ceil((travelled + NEAR_Z) / DASH) * DASH;
  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  for (let m = firstDash; m - travelled < FAR_Z; m += DASH) {
    const z = m - travelled;
    if (z < NEAR_Z) continue;
    ctx.beginPath();
    ctx.moveTo(scrX(c, -0.07, z), scrY(c, z));
    ctx.lineTo(scrX(c, 0.07, z), scrY(c, z));
    ctx.lineTo(scrX(c, 0.07, z + 2.4), scrY(c, z + 2.4));
    ctx.lineTo(scrX(c, -0.07, z + 2.4), scrY(c, z + 2.4));
    ctx.closePath();
    ctx.fill();
  }

  // Patok salju di tepi jalan.
  const POLE = 14;
  const firstPole = Math.ceil((travelled + NEAR_Z) / POLE) * POLE;
  for (let m = firstPole; m - travelled < FAR_Z; m += POLE) {
    const z = m - travelled;
    if (z < NEAR_Z || z > 80) continue;
    const u = unitAt(c, z);
    const y = scrY(c, z);
    const pw = Math.max(1, 0.055 * u);
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = "#b23f38";
      ctx.fillRect(scrX(c, side * (ROAD_HALF + 0.1), z) - pw / 2, y - 0.9 * u, pw, 0.9 * u);
      ctx.fillStyle = C.roadLine;
      ctx.fillRect(scrX(c, side * (ROAD_HALF + 0.1), z) - pw / 2, y - 0.72 * u, pw, 0.18 * u);
    }
  }

  // Isi dunia, digambar dari yang paling jauh supaya saling menutup benar.
  type Item = { z: number; paint: () => void };
  const items: Item[] = [];

  for (const o of obstacles) {
    const z = o.dist - travelled;
    // Rintangan yang sudah melewati kereta (z < SLED_Z) tidak digambar lagi:
    // kereta ada di SLED_Z, jadi yang lebih dekat berarti sudah di belakangnya.
    if (z < SLED_Z || z > FAR_Z) continue;
    const kind: ObstacleKind = o.kind;
    items.push({
      z,
      paint: () =>
        kind === "tree"
          ? paintPine(ctx, c, o.x, z, OBSTACLE_HEIGHT.tree, C.pine, C.pineDark)
          : kind === "snowman"
            ? paintSnowman(ctx, c, o.x, z)
            : paintRock(ctx, c, o.x, z),
    });
  }

  for (const g of gifts) {
    const z = g.dist - travelled;
    if (z < SLED_Z || z > FAR_Z) continue;
    items.push({ z, paint: () => paintGift(ctx, c, g.x, z) });
  }

  // Hutan di luar jalan, ikut bergulir tapi tanpa tabrakan.
  const SIDE = 13;
  const firstSide = Math.ceil((travelled + NEAR_Z) / SIDE) * SIDE;
  for (let m = firstSide; m - travelled < FAR_Z; m += SIDE) {
    const z = m - travelled;
    if (z < NEAR_Z) continue;
    const n = m / SIDE;
    const side = n % 2 === 0 ? 1 : -1;
    const x = side * (ROAD_HALF + 1.1 + (n % 3) * 0.22);
    items.push({ z, paint: () => paintPine(ctx, c, x, z, 0.72, C.pineFar, C.pine) });
  }

  items.sort((a, b) => b.z - a.z);
  for (const it of items) it.paint();

  paintSled(ctx, c, sledX, lean);

  // Salju turun di depan semuanya, termasuk di depan kereta.
  for (const f of flakes) {
    ctx.beginPath();
    ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(158, 188, 218, 0.55)";
    ctx.fill();
  }
}

/* ---------------------------------------------------------------- logika */

type Run = {
  spawner: Spawner;
  /** Meter yang sudah ditempuh. */
  travelled: number;
  /** Posisi lateral kereta. */
  x: number;
  /** Kemiringan visual kereta (-1..1). */
  lean: number;
  /** Arah tombol yang sedang ditahan. */
  steer: number;
  /** Titik yang dikejar jari (mode sentuh); null = pakai tombol. */
  targetX: number | null;
  obstacles: Obstacle[];
  gifts: Gift[];
  giftsTaken: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Satu langkah simulasi. `end` dipanggil sekali saat kereta menabrak. */
function step(r: Run, dt: number, end: () => void) {
  const from = r.travelled;
  r.travelled += speedAt(r.travelled) * dt;

  // Belok: tombol menambah kecepatan lateral, jari mengejar titik yang disentuh.
  if (r.targetX !== null) {
    const diff = r.targetX - r.x;
    const max = STEER_SPEED * 1.8 * dt;
    r.x += clamp(diff, -max, max);
  } else {
    r.x += r.steer * STEER_SPEED * dt;
  }
  r.x = clampSled(r.x);
  const want = r.targetX !== null ? clamp(r.targetX - r.x, -0.8, 0.8) : r.steer;
  r.lean += (want - r.lean) * Math.min(1, dt * 10);

  // Rintangan baru masuk jendela pandang.
  const spawned = spawnAhead(r.spawner, r.travelled);
  if (spawned.obstacles.length) r.obstacles.push(...spawned.obstacles);
  if (spawned.gifts.length) r.gifts.push(...spawned.gifts);

  for (const o of r.obstacles) {
    if (collides(r.x, from, r.travelled, o)) {
      end();
      return;
    }
  }
  for (let i = r.gifts.length - 1; i >= 0; i--) {
    const g = r.gifts[i]!;
    if (collects(r.x, from, r.travelled, g)) {
      r.giftsTaken += 1;
      r.gifts.splice(i, 1);
    }
  }

  const behind = r.travelled - 12;
  r.obstacles = r.obstacles.filter((o) => o.dist > behind);
  r.gifts = r.gifts.filter((g) => g.dist > behind);
}

/* -------------------------------------------------------------- komponen */

type Phase = "ready" | "running" | "over";

export default function SnowRider() {
  const [phase, setPhase] = useState<Phase>("ready");
  const [best, setBest] = useState(0);
  const [hud, setHud] = useState({ distance: 0, gifts: 0, speed: START_SPEED });
  // Skor akhir yang dilaporkan memakai jarak pecahan, sementara HUD membulatkan
  // jarak ke bawah. Angka ini yang dipajang di layar game over supaya sama
  // persis dengan yang dikirim ke papan peringkat.
  const [finalScore, setFinalScore] = useState(0);

  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  // Tahap dibaca oleh rAF, jadi disimpan di ref supaya loop tidak perlu
  // dipasang ulang tiap render.
  const phaseRef = useRef<Phase>("ready");
  const bestRef = useRef(0);
  const dragId = useRef<number | null>(null);
  const keys = useRef({ left: false, right: false });

  // localStorage hanya dibaca setelah mount (hidrasi harus identik di server).
  useEffect(() => {
    const b = Number(store.get(BEST_KEY)) || 0;
    bestRef.current = b;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBest(b);
  }, []);

  const start = useCallback(() => {
    const spawner = createSpawner();
    const first = spawnAhead(spawner, 0);
    runRef.current = {
      spawner,
      travelled: 0,
      x: 0,
      lean: 0,
      steer: (keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0),
      targetX: null,
      obstacles: first.obstacles,
      gifts: first.gifts,
      giftsTaken: 0,
    };
    setHud({ distance: 0, gifts: 0, speed: START_SPEED });
    phaseRef.current = "running";
    setPhase("running");
  }, []);

  // ---- kanvas: ukuran, loop animasi, dan pembersihan ----
  useEffect(() => {
    const cv = canvasRef.current;
    const host = hostRef.current;
    if (!cv || !host) return;

    const flakes: Flake[] = Array.from({ length: 64 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.7 + Math.random() * 1.8,
      v: 0.05 + Math.random() * 0.13,
      drift: 0.01 + Math.random() * 0.05,
    }));

    const resize = () => {
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    // Jalan tetap bergulir pelan di layar awal: pemain melihat medannya dulu.
    let idle = 30;

    const draw = () => {
      const ctx = cv.getContext("2d");
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!ctx || !w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const r = runRef.current;
      drawScene(
        ctx,
        w,
        h,
        r ? r.travelled : idle,
        r ? r.x : 0,
        r ? r.lean : 0,
        r?.obstacles ?? [],
        r?.gifts ?? [],
        flakes,
      );
    };

    const endRun = (r: Run) => {
      const score = scoreFor(r.travelled, r.giftsTaken);
      setHud({ distance: Math.floor(r.travelled), gifts: r.giftsTaken, speed: speedAt(r.travelled) });
      setFinalScore(score);
      phaseRef.current = "over";
      setPhase("over");
      if (score > bestRef.current) {
        bestRef.current = score;
        setBest(score);
        store.set(BEST_KEY, String(score));
        reportScore("snowrider", score);
        if (score > 0) void fire(false, () => {});
      }
    };

    let raf = 0;
    let last = 0;
    let hudClock = 0;

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      // Tab disembunyikan: jangan integrasi sama sekali, jadi waktu main tidak
      // terus berjalan saat pemain pergi.
      if (document.hidden) return;

      for (const f of flakes) {
        f.y += f.v * dt;
        f.x += f.drift * dt;
        if (f.y > 1.02) f.y = -0.02;
        if (f.x > 1.02) f.x = -0.02;
      }

      const r = runRef.current;
      if (phaseRef.current === "running" && r && dt > 0) {
        step(r, dt, () => endRun(r));
        hudClock += dt;
        if (hudClock >= 0.08) {
          hudClock = 0;
          setHud({ distance: Math.floor(r.travelled), gifts: r.giftsTaken, speed: speedAt(r.travelled) });
        }
      } else if (phaseRef.current === "ready") {
        idle += dt * 9;
      }
      draw();
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  // ---- papan tombol: panah / A D, Enter atau Spasi untuk mulai ----
  useEffect(() => {
    const sync = () => {
      const r = runRef.current;
      if (r) r.steer = (keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") {
        keys.current.left = true;
        const r = runRef.current;
        if (r) r.targetX = null;
        sync();
        e.preventDefault();
      } else if (k === "arrowright" || k === "d") {
        keys.current.right = true;
        const r = runRef.current;
        if (r) r.targetX = null;
        sync();
        e.preventDefault();
      } else if (k === "enter" || k === " ") {
        if (phaseRef.current !== "running") {
          e.preventDefault();
          start();
        }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") keys.current.left = false;
      else if (k === "arrowright" || k === "d") keys.current.right = false;
      else return;
      sync();
    };
    const reset = () => {
      keys.current.left = false;
      keys.current.right = false;
      sync();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", reset);
    };
  }, [start]);

  // ---- sentuh: geser jari, atau tahan separuh kiri/kanan ----
  const targetFromEvent = (e: React.PointerEvent<HTMLDivElement>): number | null => {
    const cv = canvasRef.current;
    if (!cv || !cv.clientWidth) return null;
    const rect = cv.getBoundingClientRect();
    const c = camOf(cv.clientWidth, cv.clientHeight);
    // Titik jari diproyeksikan balik ke kedalaman kereta.
    return clampSled(((e.clientX - rect.left - c.cx) * SLED_Z) / c.f);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== "running") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragId.current = e.pointerId;
    const r = runRef.current;
    const tx = targetFromEvent(e);
    if (r && tx !== null) {
      r.targetX = tx;
      r.steer = 0;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragId.current !== e.pointerId) return;
    const r = runRef.current;
    const tx = targetFromEvent(e);
    if (r && tx !== null) r.targetX = tx;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragId.current !== e.pointerId) return;
    dragId.current = null;
    const r = runRef.current;
    if (r) {
      r.targetX = null;
      r.steer = (keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0);
    }
  };

  const live = scoreFor(hud.distance, hud.gifts);
  const score = phase === "over" ? finalScore : live;
  const kmh = Math.round(hud.speed * 3.6);

  return (
    <div className="flex w-[min(96vw,720px)] flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-left">
        <div>
          <div className="font-display text-lg uppercase tracking-[0.18em] text-[var(--fg)]">Snow Rider</div>
          <div className="text-xs text-[var(--dim)]">Hindari rintangan, kumpulkan kado</div>
        </div>
        <div className="flex gap-2">
          <Stat label="Skor" value={score} />
          <Stat label="Terbaik" value={best} />
        </div>
      </div>

      <div
        ref={hostRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        // touch-none: cegah browser menafsirkan geser jari sebagai scroll.
        className="relative aspect-[16/10] w-full touch-none select-none overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)]"
      >
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full" />

        {/* HUD: di DOM, bukan di kanvas, supaya teksnya ikut tema situs. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap justify-center gap-1.5 p-2">
          <HudChip label="Jarak" value={`${hud.distance} m`} />
          <HudChip label="Kado" value={`×${hud.gifts}`} />
          <HudChip label="Laju" value={`${kmh} km/j`} />
        </div>

        {phase === "ready" && (
          <div className="absolute inset-0 grid place-content-center gap-2 bg-[var(--card)]/88 p-5 text-center backdrop-blur-sm">
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Snow Rider</p>
            <p className="mx-auto max-w-[26rem] text-xs text-[var(--dim)]">
              Bawa kereta menuruni lereng. Jalan makin cepat, rintangan makin rapat — satu tabrakan dan ronde selesai.
            </p>
            <ul className="mx-auto max-w-[26rem] space-y-1 text-left text-xs text-[var(--dim)]">
              <li>
                <b className="text-[var(--fg)]">← →</b> atau <b className="text-[var(--fg)]">A D</b> untuk bengkok
              </li>
              <li>
                Layar sentuh: <b className="text-[var(--fg)]">geser jari</b> atau tahan sisi kiri/kanan
              </li>
              <li>
                Kado <b className="text-[var(--fg)]">🎁</b> = +50 poin · kecepatan naik seiring jarak
              </li>
            </ul>
            <button
              type="button"
              onClick={start}
              className="mx-auto mt-1 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
            >
              Mulai
            </button>
          </div>
        )}

        {phase === "over" && (
          <div className="absolute inset-0 grid place-content-center gap-2 bg-[var(--card)]/88 p-5 text-center backdrop-blur-sm">
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Tabrakan!</p>
            <div className="text-sm text-[var(--dim)]">
              Skor <b className="font-display text-base text-[var(--fg)]">{score}</b> · {hud.distance} m · {hud.gifts} kado
            </div>
            <p className="text-xs text-[var(--dim)]">
              Terbaik <b className="text-[var(--fg)]">{best}</b>
              {score > 0 && score >= best ? " · rekor baru!" : ""}
            </p>
            <button
              type="button"
              onClick={start}
              className="mx-auto mt-1 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--bg)]"
            >
              Main lagi
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span className="hidden sm:inline">Panah / A D · Enter untuk mulai</span>
        <span className="sm:hidden">Geser jari atau tahan sisi layar</span>
        <button type="button" onClick={start} className="underline underline-offset-4 hover:text-[var(--fg)]">
          Ulangi
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-14 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

function HudChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--card)]/90 px-2 py-1 text-center backdrop-blur-sm">
      <div className="text-[0.55rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-xs tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

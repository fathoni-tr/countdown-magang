"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fire } from "@/lib/confetti";
import { NextTicket } from "@/lib/nextticket";
import { submitRun, type RunTicket } from "@/lib/player";
import { store } from "@/lib/storage";
import {
  DT,
  GNOME_R,
  LAUNCH_X,
  LAUNCH_Y,
  MAX_ANGLE,
  MIN_ANGLE,
  MUSH_H,
  THROWS,
  clampAngle,
  clampPower,
  createCourse,
  distanceOf,
  fmtM,
  launch,
  previewPath,
  rng,
  step,
  surfaceAt,
  type Gnome,
  type Prop,
  type StopReason,
  type Surface,
  type ThrowInput,
} from "@/lib/gardengnomes";

const BEST_KEY = "gardengnomes-best";

/** Tiket papan peringkat diambil lebih awal; taman sesi dibuat dari seed-nya. */
const tickets = new NextTicket("gardengnomes");

/* ------------------------------------------------------------------ warna */

// Taman punya palet sendiri (siang / senja) yang dipilih dari tema situs saat
// menggambar. Teks penting ada di DOM supaya ikut var(--*).
const DAY = {
  skyTop: "#9fd0ee",
  skyLow: "#e7f4f2",
  sun: "#fff1b8",
  cloud: "#ffffff",
  hillFar: "#b5d6a2",
  hillNear: "#8fc07a",
  tree: "#5f9c4f",
  trunk: "#7a5537",
  fence: "#f6f1e6",
  fenceShade: "#d8ccb8",
  grass: "#6fb04e",
  grassTop: "#8bc865",
  stripe: "#67a648",
  soilBand: "#5a8f3e",
  label: "rgba(255,255,255,0.85)",
  tick: "rgba(255,255,255,0.6)",
  water: "#5ea9d6",
  waterLight: "#9ad0ee",
  trail: "rgba(43,38,34,0.28)",
  preview: "rgba(43,38,34,0.55)",
  star: "rgba(0,0,0,0)",
};
const DUSK: typeof DAY = {
  skyTop: "#1b2540",
  skyLow: "#4b5a7d",
  sun: "#f3ecd2",
  cloud: "#6b7898",
  hillFar: "#3c5550",
  hillNear: "#334c3f",
  tree: "#2c4a35",
  trunk: "#3f3026",
  fence: "#bdb5a6",
  fenceShade: "#8f887b",
  grass: "#3f7638",
  grassTop: "#52904a",
  stripe: "#3a6d34",
  soilBand: "#2f5a2c",
  label: "rgba(240,240,230,0.8)",
  tick: "rgba(240,240,230,0.45)",
  water: "#3c78a6",
  waterLight: "#6ea6cf",
  trail: "rgba(245,240,225,0.35)",
  preview: "rgba(255,214,120,0.95)",
  star: "rgba(255,252,235,0.75)",
};
type Pal = typeof DAY;

const INK = "#2b2622";
const WOOD = "#a8703f";
const WOOD_DARK = "#74492a";
const CAP = "#d9463c";
const STEM = "#f3e6cc";
const PETALS = ["#ec6f8e", "#f4c64f", "#ffffff", "#b27ddb", "#f08a4b"];

/* ------------------------------------------------------------- kamera */

type Cam = { x: number; s: number; w: number; h: number; gy: number };
const sx = (c: Cam, x: number) => (x - c.x) * c.s;
const sy = (c: Cam, y: number) => c.gy - y * c.s;
const baseScale = (w: number) => Math.max(18, w / 20);
/** Kamera saat membidik: ketapel di kiri. */
const AIM_CAM_X = -4;

/* ---------------------------------------------------------------- ketapel */

const PIVOT = { x: -0.9, y: 1.3 };
const ARM = Math.hypot(LAUNCH_X - PIVOT.x, LAUNCH_Y - PIVOT.y);
const ARM_FWD = Math.atan2(LAUNCH_Y - PIVOT.y, LAUNCH_X - PIVOT.x);
const armCocked = (power: number) => Math.PI + 0.1 + power * 0.38;
const SWING = 0.13;

function drawCatapult(ctx: CanvasRenderingContext2D, c: Cam, armA: number) {
  const s = c.s;
  const lw = Math.max(1.2, s * 0.05);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = INK;

  // Bayangan.
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.beginPath();
  ctx.ellipse(sx(c, -1), c.gy + 1, s * 1.8, s * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Kaki A.
  ctx.lineWidth = lw;
  for (const fx of [-1.75, -0.05]) {
    ctx.beginPath();
    ctx.moveTo(sx(c, fx), sy(c, 0.45));
    ctx.lineTo(sx(c, PIVOT.x), sy(c, PIVOT.y));
    ctx.strokeStyle = INK;
    ctx.lineWidth = s * 0.2 + lw;
    ctx.stroke();
    ctx.strokeStyle = WOOD;
    ctx.lineWidth = s * 0.2;
    ctx.stroke();
  }

  // Balok dasar.
  ctx.fillStyle = WOOD;
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.beginPath();
  ctx.roundRect(sx(c, -2.5), sy(c, 0.62), s * 3, s * 0.26, s * 0.06);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = WOOD_DARK;
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(sx(c, -2.3), sy(c, 0.5));
  ctx.lineTo(sx(c, 0.3), sy(c, 0.5));
  ctx.stroke();

  // Roda.
  for (const wx of [-1.95, 0]) {
    const cx = sx(c, wx);
    const cy = sy(c, 0.3);
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = WOOD_DARK;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
  }

  // Lengan + mangkuk.
  const tx = PIVOT.x + Math.cos(armA) * ARM;
  const ty = PIVOT.y + Math.sin(armA) * ARM;
  ctx.beginPath();
  ctx.moveTo(sx(c, PIVOT.x), sy(c, PIVOT.y));
  ctx.lineTo(sx(c, tx), sy(c, ty));
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.16 + lw;
  ctx.stroke();
  ctx.strokeStyle = "#c08a55";
  ctx.lineWidth = s * 0.16;
  ctx.stroke();

  ctx.save();
  ctx.translate(sx(c, tx), sy(c, ty));
  ctx.rotate(-armA + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, -s * 0.02);
  ctx.quadraticCurveTo(0, s * 0.34, s * 0.3, -s * 0.02);
  ctx.closePath();
  ctx.fillStyle = WOOD_DARK;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  ctx.restore();

  // Poros.
  ctx.beginPath();
  ctx.arc(sx(c, PIVOT.x), sy(c, PIVOT.y), s * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = "#d9c3a0";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();

  return { tx, ty };
}

/* ----------------------------------------------------------------- kurcaci */

/**
 * Kurcaci berdiri, titik asal di tengah badan, satuan meter dikali `u` piksel.
 * Topi merah runcing, janggut putih, mantel biru, sepatu bot cokelat.
 */
function drawGnome(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(u, u);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.1 / u, 0.03);
  ctx.strokeStyle = INK;

  // Sepatu.
  ctx.fillStyle = "#5b3a24";
  for (const fx of [-0.12, 0.13]) {
    ctx.beginPath();
    ctx.ellipse(fx + 0.03, 0.34, 0.13, 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Lengan kiri (di belakang badan).
  ctx.fillStyle = "#2f5bb5";
  ctx.beginPath();
  ctx.ellipse(-0.2, 0.0, 0.07, 0.15, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Mantel.
  ctx.fillStyle = "#3b6fd4";
  ctx.beginPath();
  ctx.moveTo(-0.16, -0.14);
  ctx.lineTo(0.16, -0.14);
  ctx.quadraticCurveTo(0.24, 0.08, 0.26, 0.3);
  ctx.quadraticCurveTo(0, 0.34, -0.26, 0.3);
  ctx.quadraticCurveTo(-0.24, 0.08, -0.16, -0.14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sabuk + gesper.
  ctx.fillStyle = INK;
  ctx.fillRect(-0.235, 0.12, 0.47, 0.055);
  ctx.fillStyle = "#f2c14e";
  ctx.fillRect(0.02, 0.115, 0.07, 0.065);

  // Janggut.
  ctx.fillStyle = "#fbfaf5";
  ctx.beginPath();
  ctx.moveTo(-0.16, -0.24);
  ctx.quadraticCurveTo(-0.2, -0.02, -0.04, 0.1);
  ctx.quadraticCurveTo(0.02, 0.15, 0.06, 0.16);
  ctx.quadraticCurveTo(0.12, 0.06, 0.2, -0.04);
  ctx.quadraticCurveTo(0.23, -0.16, 0.18, -0.24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lengan kanan + tangan.
  ctx.fillStyle = "#3b6fd4";
  ctx.beginPath();
  ctx.ellipse(0.2, 0.01, 0.07, 0.15, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#f2c3a0";
  ctx.beginPath();
  ctx.arc(0.27, 0.13, 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wajah.
  ctx.fillStyle = "#f2c3a0";
  ctx.beginPath();
  ctx.ellipse(0.02, -0.29, 0.15, 0.1, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(0.17, -0.25);
  ctx.lineTo(-0.13, -0.25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0.0, -0.31, 0.022, 0, Math.PI * 2);
  ctx.arc(0.11, -0.31, 0.022, 0, Math.PI * 2);
  ctx.fill();
  // Hidung bulat.
  ctx.fillStyle = "#e48b78";
  ctx.beginPath();
  ctx.arc(0.07, -0.25, 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Topi runcing, ujungnya sedikit melengkung ke belakang.
  ctx.fillStyle = "#d63c35";
  ctx.beginPath();
  ctx.moveTo(-0.2, -0.33);
  ctx.quadraticCurveTo(-0.1, -0.56, -0.12, -0.8);
  ctx.quadraticCurveTo(0.08, -0.6, 0.23, -0.33);
  ctx.quadraticCurveTo(0.02, -0.29, -0.2, -0.33);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.moveTo(-0.08, -0.4);
  ctx.quadraticCurveTo(-0.06, -0.55, -0.1, -0.68);
  ctx.stroke();

  ctx.restore();
}

/* -------------------------------------------------------------- benda taman */

function drawProp(ctx: CanvasRenderingContext2D, c: Cam, p: Prop, i: number, pal: Pal, time: number, hitAt: number | undefined, used: boolean, still: boolean) {
  const s = c.s;
  const x0 = sx(c, p.x);
  const x1 = sx(c, p.x + p.w);
  const lw = Math.max(1, s * 0.045);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (p.kind === "pond") {
    const depth = Math.max(9, s * 0.45);
    ctx.beginPath();
    ctx.moveTo(x0 - s * 0.2, c.gy);
    ctx.quadraticCurveTo(x0, c.gy + depth, (x0 + x1) / 2, c.gy + depth);
    ctx.quadraticCurveTo(x1, c.gy + depth, x1 + s * 0.2, c.gy);
    ctx.closePath();
    ctx.fillStyle = pal.water;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    // Kilau air.
    ctx.strokeStyle = pal.waterLight;
    ctx.lineWidth = Math.max(1.2, s * 0.06);
    const shift = still ? 0 : Math.sin(time * 1.6 + i) * s * 0.15;
    ctx.beginPath();
    ctx.moveTo(x0 + (x1 - x0) * 0.22 + shift, c.gy + depth * 0.35);
    ctx.lineTo(x0 + (x1 - x0) * 0.42 + shift, c.gy + depth * 0.35);
    ctx.moveTo(x0 + (x1 - x0) * 0.55 - shift, c.gy + depth * 0.62);
    ctx.lineTo(x0 + (x1 - x0) * 0.68 - shift, c.gy + depth * 0.62);
    ctx.stroke();
    // Daun teratai.
    ctx.fillStyle = "#4f9a46";
    ctx.beginPath();
    const lx = x0 + (x1 - x0) * 0.72;
    ctx.ellipse(lx, c.gy + 2, s * 0.32, Math.max(2, s * 0.08), 0, 0.3, Math.PI * 2);
    ctx.lineTo(lx, c.gy + 2);
    ctx.fill();
    // Ilalang di tepi.
    ctx.strokeStyle = "#4b7f3a";
    ctx.lineWidth = Math.max(1, s * 0.05);
    for (const [bx, hh, lean] of [
      [x0 - s * 0.1, 1.1, -0.15],
      [x0 + s * 0.05, 0.8, 0.1],
      [x1 + s * 0.05, 0.95, 0.12],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(bx, c.gy);
      ctx.lineTo(bx + lean * s, c.gy - hh * s);
      ctx.stroke();
    }
    ctx.fillStyle = "#7a5233";
    ctx.beginPath();
    ctx.ellipse(x0 - s * 0.1 - 0.15 * s, c.gy - 1.1 * s, Math.max(1.5, s * 0.06), Math.max(3, s * 0.16), -0.15, 0, Math.PI * 2);
    ctx.fill();
    // Riak saat tercebur.
    if (hitAt !== undefined) {
      const k = time - hitAt;
      if (k < 1.4) {
        ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k / 1.4)})`;
        ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.beginPath();
        ctx.ellipse(sx(c, p.x + p.w / 2), c.gy + 1, s * (0.4 + k * 2), Math.max(1, s * (0.08 + k * 0.1)), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    return;
  }

  if (p.kind === "flowers") {
    // Gundukan tanah.
    ctx.beginPath();
    ctx.moveTo(x0, c.gy + 1);
    ctx.quadraticCurveTo(x0 + s * 0.15, c.gy - s * 0.3, x0 + s * 0.6, c.gy - s * 0.3);
    ctx.lineTo(x1 - s * 0.6, c.gy - s * 0.3);
    ctx.quadraticCurveTo(x1 - s * 0.15, c.gy - s * 0.3, x1, c.gy + 1);
    ctx.closePath();
    ctx.fillStyle = "#7d5236";
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    const n = Math.round(p.w * 2.4);
    const r = rng(i * 7919 + 13);
    const squash = hitAt !== undefined ? Math.max(0, 1 - (time - hitAt) / 0.6) : 0;
    for (let k = 0; k < n; k++) {
      const fx = p.x + 0.35 + ((p.w - 0.7) * (k + 0.5)) / n + (r() - 0.5) * 0.2;
      const fh = 0.45 + r() * 0.4;
      const col = PETALS[Math.floor(r() * PETALS.length)]!;
      const sway = still ? 0 : Math.sin(time * 2 + k) * 0.03;
      const bend = sway + squash * 0.35 * (k % 2 ? 1 : -1);
      const bx = sx(c, fx);
      const by = sy(c, 0.25);
      const tx = bx + bend * s;
      const ty = by - fh * s * (1 - squash * 0.4);
      ctx.strokeStyle = "#3f7a34";
      ctx.lineWidth = Math.max(1, s * 0.04);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(1.6, s * 0.11), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(0.8, s * 0.025);
      ctx.stroke();
      ctx.fillStyle = "#f4c64f";
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(0.6, s * 0.04), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (p.kind === "mushroom") {
    const cx = sx(c, p.x + p.w / 2);
    const k = hitAt !== undefined ? time - hitAt : 9;
    // Topi memantul: tertekan lalu bergetar.
    const sq = k < 0.5 ? Math.sin(k * 26) * Math.exp(-k * 7) * 0.22 : 0;
    ctx.fillStyle = STEM;
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.22, c.gy + 1);
    ctx.quadraticCurveTo(cx - s * 0.16, sy(c, MUSH_H * 0.5), cx - s * 0.18, sy(c, MUSH_H - 0.3));
    ctx.lineTo(cx + s * 0.18, sy(c, MUSH_H - 0.3));
    ctx.quadraticCurveTo(cx + s * 0.16, sy(c, MUSH_H * 0.5), cx + s * 0.22, c.gy + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(cx, sy(c, MUSH_H - 0.32));
    ctx.scale(1 + sq * 0.5, 1 - sq);
    const hw = (p.w / 2) * s;
    const hh = 0.38 * s;
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.bezierCurveTo(-hw, -hh * 1.35, hw, -hh * 1.35, hw, 0);
    ctx.quadraticCurveTo(0, hh * 0.35, -hw, 0);
    ctx.closePath();
    ctx.fillStyle = CAP;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff6ea";
    for (const [dx, dy, rr] of [
      [-0.5, -0.45, 0.13],
      [0.05, -0.75, 0.16],
      [0.55, -0.42, 0.12],
      [-0.12, -0.3, 0.08],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(dx * hw, dy * hh, rr * s, rr * s * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Penyiram.
  const cx = sx(c, p.x + p.w / 2);
  ctx.fillStyle = "#8d969e";
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.roundRect(cx - s * 0.06, sy(c, 0.55), s * 0.12, s * 0.55, s * 0.03);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = used ? "#7d858c" : "#f2c14e";
  ctx.beginPath();
  ctx.roundRect(cx - s * 0.17, sy(c, 0.68), s * 0.34, s * 0.16, s * 0.05);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#7d858c";
  ctx.beginPath();
  ctx.ellipse(cx, c.gy + 1, s * 0.28, Math.max(1.5, s * 0.07), 0, 0, Math.PI * 2);
  ctx.fill();
  if (!used) {
    // Semburan air: titik-titik membentuk dua lengkung.
    ctx.fillStyle = pal.waterLight;
    const ph = still ? 0.5 : (time * 1.4) % 1;
    for (const dir of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const q = (k / 7 + ph / 7) % 1;
        const t = q + ph * 0.15;
        const wx = dir * t * 1.7;
        const wy = 0.72 + t * 2.4 - t * t * 2.4;
        ctx.beginPath();
        ctx.arc(cx + wx * s, sy(c, wy), Math.max(1, s * 0.05), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawFlag(ctx: CanvasRenderingContext2D, c: Cam, x: number, color: string, label: string, pal: Pal, tall: number) {
  const px = sx(c, x);
  const s = c.s;
  const top = c.gy - Math.max(tall * 14, tall * s);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.2, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(px, c.gy + 1);
  ctx.lineTo(px, top);
  ctx.stroke();
  const fw = Math.max(12, s * 0.75);
  const fh = Math.max(8, s * 0.48);
  ctx.beginPath();
  ctx.moveTo(px, top);
  ctx.lineTo(px + fw, top + fh / 2);
  ctx.lineTo(px, top + fh);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
  if (label) {
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillStyle = pal.label;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, px + 3, top - 3);
  }
}

/* ----------------------------------------------------------------- latar */

function ridge(ctx: CanvasRenderingContext2D, w: number, base: number, amp: number, off: number, f1: number, f2: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(0, base + 2);
  for (let px = 0; px <= w + 6; px += 6) {
    const q = px + off;
    const y = base - amp * (0.6 + 0.25 * Math.sin(q * f1) + 0.15 * Math.sin(q * f2 + 1.3));
    ctx.lineTo(px, y);
  }
  ctx.lineTo(w, base + 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBackdrop(ctx: CanvasRenderingContext2D, c: Cam, pal: Pal, dark: boolean, time: number, still: boolean) {
  const { w, h, gy } = c;
  const sky = ctx.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(1, pal.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, gy + 1);

  const camPx = c.x * baseScale(w);
  if (dark) {
    const r = rng(5);
    ctx.fillStyle = pal.star;
    for (let k = 0; k < 26; k++) {
      const x = (((r() * w * 1.5 - camPx * 0.03) % w) + w) % w;
      const y = r() * gy * 0.55;
      ctx.fillRect(Math.round(x), Math.round(y), 1.5, 1.5);
    }
  }
  // Matahari / bulan.
  ctx.fillStyle = pal.sun;
  ctx.beginPath();
  ctx.arc(w * 0.82 - camPx * 0.02, h * 0.16, h * 0.06, 0, Math.PI * 2);
  ctx.fill();
  if (dark) {
    ctx.fillStyle = pal.skyTop;
    ctx.beginPath();
    ctx.arc(w * 0.82 - camPx * 0.02 + h * 0.025, h * 0.16 - h * 0.015, h * 0.052, 0, Math.PI * 2);
    ctx.fill();
  }

  // Awan.
  ctx.fillStyle = pal.cloud;
  ctx.globalAlpha = dark ? 0.45 : 0.9;
  const drift = still ? 0 : time * 5;
  const span = w + 160;
  for (let k = 0; k < 4; k++) {
    const x = ((((k * 0.29 + 0.07) * span - camPx * 0.08 + drift) % span) + span) % span - 80;
    const y = h * (0.1 + (k % 3) * 0.08);
    const r = h * (0.035 + (k % 2) * 0.012);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.arc(x + r * 1.1, y - r * 0.5, r * 1.2, 0, Math.PI * 2);
    ctx.arc(x + r * 2.3, y, r * 0.95, 0, Math.PI * 2);
    ctx.rect(x, y - r * 0.2, r * 2.3, r * 1.2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ridge(ctx, w, gy - h * 0.06, h * 0.22, camPx * 0.12, 0.009, 0.021, pal.hillFar);
  ridge(ctx, w, gy - h * 0.03, h * 0.14, camPx * 0.28 + 400, 0.013, 0.031, pal.hillNear);

  // Pohon bulat di bukit dekat.
  const tsp = 150;
  const toff = camPx * 0.28;
  for (let k = Math.floor(toff / tsp) - 1; k * tsp - toff < w + 40; k++) {
    const x = k * tsp - toff + ((k * 37) % 60);
    const q = x + camPx * 0.28 + 400;
    const base = gy - h * 0.03 - h * 0.14 * (0.6 + 0.25 * Math.sin(q * 0.013) + 0.15 * Math.sin(q * 0.031 + 1.3)) + 3;
    const r = h * (0.03 + ((k * 13) % 3) * 0.006);
    ctx.fillStyle = pal.trunk;
    ctx.fillRect(Math.round(x - 1.5), base - r * 1.2, 3, r * 1.2);
    ctx.fillStyle = pal.tree;
    ctx.beginPath();
    ctx.arc(x, base - r * 1.6, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pagar kayu putih.
  const fsp = 16;
  const foff = (((camPx * 0.6) % fsp) + fsp) % fsp;
  const fh = Math.round(h * 0.085);
  ctx.fillStyle = pal.fenceShade;
  ctx.fillRect(0, gy - fh * 0.75, w, 3);
  ctx.fillRect(0, gy - fh * 0.32, w, 3);
  ctx.fillStyle = pal.fence;
  for (let x = -foff; x < w + fsp; x += fsp) {
    const px = Math.round(x);
    ctx.beginPath();
    ctx.moveTo(px, gy);
    ctx.lineTo(px, gy - fh + 3);
    ctx.lineTo(px + 4, gy - fh);
    ctx.lineTo(px + 8, gy - fh + 3);
    ctx.lineTo(px + 8, gy);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGround(ctx: CanvasRenderingContext2D, c: Cam, pal: Pal) {
  const { w, h, gy, s } = c;
  ctx.fillStyle = pal.grass;
  ctx.fillRect(0, gy, w, h - gy);
  // Garis potong rumput selebar 5 m: memberi rasa laju.
  ctx.fillStyle = pal.stripe;
  const x0 = Math.floor(c.x / 5);
  for (let k = x0; (k * 5 - c.x) * s < w; k++) {
    if (k % 2) continue;
    ctx.fillRect(Math.round(sx(c, k * 5)), gy, Math.ceil(5 * s), h - gy);
  }
  ctx.fillStyle = pal.grassTop;
  ctx.fillRect(0, gy - 1, w, 3);
  ctx.fillStyle = pal.soilBand;
  ctx.fillRect(0, h - 5, w, 5);

  // Patok jarak tiap 10 m.
  ctx.font = "600 10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const step10 = s < 9 ? 20 : 10;
  for (let m = Math.max(10, Math.ceil(c.x / step10) * step10); sx(c, m) < w + 20; m += step10) {
    const px = Math.round(sx(c, m)) + 0.5;
    ctx.strokeStyle = pal.tick;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, gy + 3);
    ctx.lineTo(px, gy + 9);
    ctx.stroke();
    ctx.fillStyle = pal.label;
    ctx.fillText(m % 50 === 0 ? `${m} m` : String(m), px, gy + 11);
  }
}

/* -------------------------------------------------------------- partikel */

type Bit = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number };

function burst(bits: Bit[], x: number, y: number, n: number, colors: string[], spread: number, up: number, seed: number) {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    const life = 0.45 + r() * 0.4;
    bits.push({
      x,
      y,
      vx: (r() - 0.35) * spread,
      vy: up * (0.5 + r() * 0.7),
      life,
      max: life,
      color: colors[k % colors.length]!,
      r: 0.06 + r() * 0.06,
    });
  }
}

/* -------------------------------------------------------------- komponen */

type Phase = "aim" | "flying" | "result" | "done";
type Throw = { d: number; reason: StopReason; surface: Surface; bounces: number };

type Sim = {
  course: Prop[];
  phase: Phase;
  angle: number;
  power: number;
  gnome: Gnome | null;
  /** Waktu sejak ayunan lengan dimulai (detik); null = tidak sedang mengayun. */
  swing: number | null;
  /** Waktu sejak kurcaci diam; dipakai untuk jeda singkat sebelum hasil. */
  rested: number | null;
  acc: number;
  time: number;
  arm: number;
  armVel: number;
  charge: number | null;
  drag: { id: number; x: number; y: number; cx: number; cy: number } | null;
  cam: { x: number; s: number } | null;
  bits: Bit[];
  trail: { x: number; y: number }[];
  hits: Map<number, number>;
  marks: number[];
  best: number;
  paused: boolean;
  still: boolean;
  /** Wajah kurcaci kembali tegak setelah berhenti. */
  upright: number;
  /** Tiket papan peringkat sesi ini (null = taman lokal, sesi tidak dikirim). */
  ticket: RunTicket | null;
  /** Tiket sesi ini sudah datang (atau gagal): taman sudah pasti, boleh melempar. */
  ready: boolean;
  /** Lemparan sesi ini persis seperti yang dikirim: [sudut bulat, tenaga persen bulat]. */
  log: ThrowInput[];
  /** Nomor sesi, supaya tiket yang datang terlambat tidak dipakai sesi lain. */
  session: number;
};

const freshSim = (): Sim => ({
  course: [],
  phase: "aim",
  angle: 40,
  power: 0.7,
  gnome: null,
  swing: null,
  rested: null,
  acc: 0,
  time: 0,
  arm: armCocked(0.7),
  armVel: 0,
  charge: null,
  drag: null,
  cam: null,
  bits: [],
  trail: [],
  hits: new Map(),
  marks: [],
  best: 0,
  paused: false,
  still: false,
  upright: 0,
  ticket: null,
  ready: false,
  log: [],
  session: 0,
});

/** Kirim sesi yang punya tiket dan minimal satu lemparan (sekali saja). */
function submitSession(S: Sim) {
  const t = S.ticket;
  S.ticket = null;
  if (t && S.log.length > 0 && Math.round(Math.max(...S.marks)) >= 1) void submitRun(t, { throws: S.log });
}

/**
 * Sesi baru: taman lokal dulu supaya langsung tampil, lalu diganti taman dari seed tiket begitu
 * tiket datang. Lemparan menunggu tiket (biasanya sudah siap lebih dulu) supaya sesi tidak gugur.
 */
function newSession(S: Sim) {
  const id = ++S.session;
  S.course = createCourse((Math.random() * 2 ** 31) | 0);
  S.ticket = null;
  S.ready = false;
  S.log = [];
  void tickets.take().then((t) => {
    if (S.session !== id) return;
    S.ready = true;
    S.ticket = t;
    S.course = createCourse(t.seed);
    S.hits.clear();
  });
}

const reasonText = (t: Throw) =>
  t.reason === "pond"
    ? "Kecemplung kolam!"
    : t.surface === "flowers"
      ? "Tersangkut di bedeng bunga"
      : t.reason === "timeout"
        ? "Berhenti"
        : "Berhenti di rumput";

export default function GardenGnomes() {
  const [phase, setPhase] = useState<Phase>("aim");
  const [aim, setAim] = useState({ angle: 40, power: 0.7 });
  const [throws, setThrows] = useState<Throw[]>([]);
  const [live, setLive] = useState(0);
  const [allBest, setAllBest] = useState(0);
  const [record, setRecord] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hint, setHint] = useState(true);

  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Sim>(freshSim());

  useEffect(() => {
    const S = simRef.current;
    newSession(S);
    S.best = Number(store.get(BEST_KEY)) || 0;
    setAllBest(S.best);
    // Sesi yang ditinggal (pindah halaman) tetap dikirim kalau sudah ada lemparan.
    return () => submitSession(S);
  }, []);

  const syncAim = useCallback(() => {
    const S = simRef.current;
    setAim({ angle: S.angle, power: S.power });
  }, []);

  const throwNow = useCallback(() => {
    const S = simRef.current;
    if (S.phase !== "aim" || S.paused) return;
    if (!S.ready) {
      S.charge = null;
      S.drag = null;
      return;
    }
    // Sudut derajat bulat dan tenaga persen bulat: persis nilai yang diputar ulang server.
    S.angle = Math.round(clampAngle(S.angle));
    const pct = Math.round(clampPower(S.power) * 100);
    S.power = pct / 100;
    S.log.push([S.angle, pct]);
    setAim({ angle: S.angle, power: S.power });
    S.phase = "flying";
    S.swing = 0;
    S.charge = null;
    S.drag = null;
    S.trail = [];
    S.rested = null;
    S.upright = 0;
    setHint(false);
    setLive(0);
    setRecord(false);
    setPhase("flying");
  }, []);

  const nextThrow = useCallback(() => {
    const S = simRef.current;
    if (S.phase !== "result") return;
    if (S.marks.length >= THROWS) {
      S.phase = "done";
      setPhase("done");
      return;
    }
    S.phase = "aim";
    S.gnome = null;
    S.bits = [];
    S.trail = [];
    setLive(0);
    setPhase("aim");
  }, []);

  const restart = useCallback(() => {
    const S = simRef.current;
    submitSession(S);
    S.phase = "aim";
    newSession(S);
    S.gnome = null;
    S.swing = null;
    S.bits = [];
    S.trail = [];
    S.hits.clear();
    S.marks = [];
    S.paused = false;
    setPaused(false);
    setThrows([]);
    setLive(0);
    setRecord(false);
    setPhase("aim");
  }, []);

  const resume = useCallback(() => {
    simRef.current.paused = false;
    setPaused(false);
  }, []);

  /** Satu tombol utama: lempar / lanjut / main lagi, tergantung tahap. */
  const primary = useCallback(() => {
    const S = simRef.current;
    if (S.paused) resume();
    else if (S.phase === "aim") throwNow();
    else if (S.phase === "result") nextThrow();
    else if (S.phase === "done") restart();
  }, [nextThrow, restart, resume, throwNow]);

  // ---- loop: fisika langkah tetap + gambar ----
  useEffect(() => {
    const cv = canvasRef.current;
    const host = hostRef.current;
    if (!cv || !host) return;
    const S = simRef.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    S.still = mq.matches;
    const onMq = () => (S.still = mq.matches);
    mq.addEventListener("change", onMq);

    const finish = (g: Gnome) => {
      const d = distanceOf(g);
      const t: Throw = { d, reason: g.reason ?? "rest", surface: surfaceAt(S.course, g.x), bounces: g.bounces };
      S.marks.push(d);
      if (S.marks.length >= THROWS) submitSession(S);
      setThrows((prev) => [...prev, t]);
      setLive(d);
      S.phase = "result";
      setPhase("result");
      if (d > S.best + 1e-9) {
        S.best = d;
        setAllBest(d);
        setRecord(true);
        store.set(BEST_KEY, d.toFixed(2));
        void fire(false, () => {});
      }
    };

    const onEvents = (evs: ReturnType<typeof step>) => {
      for (const e of evs) {
        const seed = Math.round(e.x * 100) + S.marks.length * 7;
        if (e.type === "bounce") burst(S.bits, e.x, 0.05, Math.min(9, 3 + Math.round(e.speed / 4)), ["#7d5236", "#8bc865", "#6fb04e"], 5, 4, seed);
        else if (e.type === "flowers") burst(S.bits, e.x, 0.3, 10, PETALS, 6, 5, seed);
        else if (e.type === "splash") {
          burst(S.bits, e.x, 0.05, 16, ["#9ad0ee", "#ffffff", "#5ea9d6"], 7, 8, seed);
          const i = S.course.findIndex((p) => p.kind === "pond" && e.x >= p.x && e.x <= p.x + p.w);
          if (i >= 0) S.hits.set(i, S.time);
        } else if (e.type === "mushroom") S.hits.set(e.prop, S.time);
        else if (e.type === "sprinkler") burst(S.bits, e.x, 0.8, 12, ["#9ad0ee", "#ffffff"], 6, 7, seed);
      }
    };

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

    const draw = () => {
      const ctx = cv.getContext("2d");
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!ctx || !w || !h) return;
      resize();
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dark = document.documentElement.dataset.theme === "dark";
      const pal = dark ? DUSK : DAY;
      const cam = S.cam!;
      const c: Cam = { x: cam.x, s: cam.s, w, h, gy: Math.round(h * 0.8) };

      drawBackdrop(ctx, c, pal, dark, S.time, S.still);
      drawGround(ctx, c, pal);

      // Penanda lemparan sesi ini + bendera rekor.
      S.marks.forEach((m, k) => {
        if (Math.abs(m - S.best) > 0.5 && sx(c, m) > -20 && sx(c, m) < w + 20) drawFlag(ctx, c, m, "#f6f1e6", String(k + 1), pal, 1.1);
      });
      if (S.best > 0 && sx(c, S.best) > -40 && sx(c, S.best) < w + 40) drawFlag(ctx, c, S.best, "#f2c14e", `Terbaik ${fmtM(S.best)} m`, pal, 2.2);

      // Benda di taman yang terlihat.
      const left = c.x - 4;
      const right = c.x + w / c.s + 4;
      S.course.forEach((p, i) => {
        if (p.x + p.w < left || p.x > right) return;
        drawProp(ctx, c, p, i, pal, S.time, S.hits.get(i), S.gnome?.used.includes(i) ?? false, S.still);
      });

      const tip = drawCatapult(ctx, c, S.arm);

      // Jejak terbang.
      ctx.fillStyle = pal.trail;
      for (const p of S.trail) {
        ctx.beginPath();
        ctx.arc(sx(c, p.x), sy(c, p.y + GNOME_R), Math.max(1.2, c.s * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }

      // Pratinjau lintasan saat membidik.
      if (S.phase === "aim") {
        const pts = previewPath(S.angle, S.power, 1.25, 7);
        pts.forEach((p, k) => {
          ctx.fillStyle = pal.preview;
          ctx.globalAlpha = 1 - k / (pts.length + 2);
          ctx.beginPath();
          ctx.arc(sx(c, p.x), sy(c, p.y + GNOME_R), Math.max(1.6, c.s * 0.1) * (1 - k / (pts.length * 2.2)), 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      }

      // Kurcaci: ukuran tidak pernah lebih kecil dari ~16 px per meter supaya
      // tetap terbaca saat kamera menjauh.
      const u = Math.max(c.s, 16);
      const g = S.gnome;
      if (g) {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        const shadow = Math.max(0.25, 1 - g.y / 12);
        ctx.beginPath();
        ctx.ellipse(sx(c, g.x), c.gy + 1, u * 0.3 * shadow, Math.max(1.2, u * 0.07 * shadow), 0, 0, Math.PI * 2);
        ctx.fill();
        const gyPx = sy(c, g.y) - GNOME_R * u;
        if (gyPx < -u * 0.4) {
          // Terlalu tinggi untuk layar: penanda di tepi atas + ketinggian.
          const px = sx(c, g.x);
          ctx.fillStyle = pal.preview;
          ctx.beginPath();
          ctx.moveTo(px, 6);
          ctx.lineTo(px - 6, 15);
          ctx.lineTo(px + 6, 15);
          ctx.closePath();
          ctx.fill();
          ctx.font = "600 10px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText(`${Math.round(g.y)} m`, px, 18);
        } else drawGnome(ctx, sx(c, g.x), gyPx, u, g.angle);
      } else {
        // Duduk di mangkuk ketapel.
        drawGnome(ctx, sx(c, tip.tx), sy(c, tip.ty) - GNOME_R * u * 0.9, u, (S.arm - Math.PI) * 0.4);
      }

      // Partikel.
      for (const b of S.bits) {
        ctx.globalAlpha = Math.max(0, b.life / b.max);
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(sx(c, b.x), sy(c, b.y), Math.max(1.2, b.r * u), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Tali tarikan (seret).
      const d = S.drag;
      if (d && S.phase === "aim") {
        const rect = cv.getBoundingClientRect();
        const ax = d.x - rect.left;
        const ay = d.y - rect.top;
        const bx = d.cx - rect.left;
        const by = d.cy - rect.top;
        ctx.strokeStyle = pal.preview;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = pal.preview;
        ctx.beginPath();
        ctx.arc(ax, ay, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx, by, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    let raf = 0;
    let last = 0;
    let hudClock = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      if (document.hidden) return;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) return;

      const run = !S.paused;
      if (run) S.time += dt;

      // Tenaga berayun naik-turun selama Spasi ditahan.
      if (run && S.charge !== null && S.phase === "aim") {
        S.charge += dt;
        const q = (S.charge / 1.3) % 2;
        S.power = clampPower(q < 1 ? q : 2 - q);
        setAim({ angle: S.angle, power: S.power });
      }

      // Lengan ketapel.
      if (S.phase === "aim") {
        const target = armCocked(S.power);
        S.arm += (target - S.arm) * Math.min(1, dt * 14);
        S.armVel = 0;
      } else if (S.swing !== null && run) {
        S.swing += dt;
        const k = Math.min(1, S.swing / SWING);
        const from = armCocked(S.power);
        S.arm = from + (ARM_FWD - from) * k * k;
        if (k >= 1) {
          S.swing = null;
          S.arm = ARM_FWD;
          S.armVel = -6;
          S.gnome = launch(S.angle, S.power);
          S.acc = 0;
        }
      } else if (run) {
        // Pegas: lengan bergetar sedikit lalu diam di posisi depan.
        S.armVel += (-(S.arm - ARM_FWD) * 160 - S.armVel * 9) * dt;
        S.arm += S.armVel * dt;
      }

      // Fisika langkah tetap.
      const g = S.gnome;
      if (g && run && S.phase === "flying") {
        if (g.mode !== "stopped") {
          S.acc += dt;
          let n = 0;
          while (S.acc >= DT && n < 40) {
            onEvents(step(g, S.course));
            S.acc -= DT;
            n++;
            if (Math.round(g.t / DT) % 6 === 0 && g.mode === "air") S.trail.push({ x: g.x, y: g.y });
          }
          if (S.trail.length > 240) S.trail.splice(0, S.trail.length - 240);
          hudClock += dt;
          if (hudClock > 0.07) {
            hudClock = 0;
            setLive(distanceOf(g));
          }
        } else {
          S.rested = (S.rested ?? 0) + dt;
          if (S.rested > 0.7) finish(g);
        }
      }
      // Berhenti di darat: kurcaci pelan-pelan berdiri lagi.
      if (g && g.mode === "stopped" && g.reason !== "pond" && run) {
        const tgt = Math.round(g.angle / (Math.PI * 2)) * Math.PI * 2;
        g.angle += (tgt - g.angle) * Math.min(1, dt * 6);
      }

      if (run) {
        for (const b of S.bits) {
          b.vy -= 14 * dt;
          b.x += b.vx * dt;
          b.y = Math.max(0, b.y + b.vy * dt);
          b.life -= dt;
        }
        S.bits = S.bits.filter((b) => b.life > 0);
      }

      // Kamera.
      const base = baseScale(w);
      const gy = h * 0.8;
      let tx = AIM_CAM_X;
      let ts = base;
      if (g && S.phase !== "aim") {
        // Kamera menjauh secukupnya; di atas itu kurcaci keluar layar dan
        // ditandai panah, supaya taman tetap terbaca.
        ts = Math.max(base * 0.5, Math.min(base, (gy - h * 0.12) / (g.y + 2.6)));
        tx = Math.max(AIM_CAM_X, g.x - (w / ts) * 0.36);
      }
      if (!S.cam) S.cam = { x: tx, s: ts };
      else {
        const k = Math.min(1, dt * (S.phase === "aim" ? 3.5 : 7));
        S.cam.s += (ts - S.cam.s) * Math.min(1, dt * 3);
        S.cam.x += (tx - S.cam.x) * k;
      }
      draw();
    };
    raf = requestAnimationFrame(frame);

    // Jeda saat tab disembunyikan atau jendela kehilangan fokus di tengah lemparan.
    const pause = () => {
      S.charge = null;
      if (S.phase === "flying" && !S.paused) {
        S.paused = true;
        setPaused(true);
      }
    };
    const onVis = () => document.hidden && pause();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", pause);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mq.removeEventListener("change", onMq);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", pause);
    };
  }, []);

  // ---- papan tombol ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tg = e.target as HTMLElement | null;
      if (tg instanceof HTMLTextAreaElement || (tg instanceof HTMLInputElement && tg.type !== "range")) return;
      if (tg?.isContentEditable) return;
      const S = simRef.current;
      const onRange = tg instanceof HTMLInputElement;
      const onButton = tg instanceof HTMLButtonElement;
      const big = e.shiftKey ? 5 : 1;
      if (S.phase === "aim" && !S.paused) {
        if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !onRange) {
          S.angle = clampAngle(S.angle + (e.key === "ArrowUp" ? big : -big));
          syncAim();
          setHint(false);
          e.preventDefault();
          return;
        }
        if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !onRange) {
          S.power = clampPower(Math.round((S.power + (e.key === "ArrowRight" ? 0.02 : -0.02) * big) * 100) / 100);
          syncAim();
          setHint(false);
          e.preventDefault();
          return;
        }
        if (e.key === " " && !onButton) {
          e.preventDefault();
          if (!e.repeat && S.charge === null) {
            S.charge = 0;
            S.power = 0;
            setHint(false);
          }
          return;
        }
      }
      if ((e.key === "Enter" || e.key === " ") && !onButton) {
        e.preventDefault();
        if (!e.repeat) primary();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const S = simRef.current;
      if (e.key === " " && S.charge !== null) {
        e.preventDefault();
        S.charge = null;
        syncAim();
        throwNow();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [primary, syncAim, throwNow]);

  // ---- seret ala ketapel karet ----
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const S = simRef.current;
    if (S.phase !== "aim" || S.paused || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    S.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY };
    setHint(false);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const S = simRef.current;
    const d = S.drag;
    if (!d || d.id !== e.pointerId) return;
    d.cx = e.clientX;
    d.cy = e.clientY;
    const dx = d.x - d.cx;
    const dy = d.cy - d.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) return;
    const full = Math.max(120, e.currentTarget.clientWidth * 0.36);
    S.power = clampPower(len / full);
    S.angle = clampAngle(Math.round((Math.atan2(dy, dx) * 180) / Math.PI));
    syncAim();
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const S = simRef.current;
    const d = S.drag;
    if (!d || d.id !== e.pointerId) return;
    S.drag = null;
    const len = Math.hypot(d.x - d.cx, d.y - d.cy);
    if (e.type === "pointerup" && len > 18) throwNow();
  };

  const setAngle = (v: number) => {
    simRef.current.angle = clampAngle(v);
    syncAim();
  };
  const setPower = (v: number) => {
    simRef.current.power = clampPower(v);
    syncAim();
  };

  const n = throws.length;
  const total = throws.reduce((a, t) => a + t.d, 0);
  const sessionBest = throws.reduce((a, t) => Math.max(a, t.d), 0);
  const lastThrow = throws[n - 1];
  const throwNo = Math.min(THROWS, phase === "aim" || phase === "flying" ? n + 1 : n);
  const primaryLabel = paused
    ? "Lanjut"
    : phase === "aim"
      ? "Lempar"
      : phase === "flying"
        ? "Melayang…"
        : phase === "result"
          ? n >= THROWS
            ? "Lihat hasil"
            : "Lemparan berikutnya"
          : "Main lagi";

  return (
    <div className="flex w-[min(94vw,560px)] flex-col gap-3">
      <div className="flex items-end justify-between gap-3 text-left">
        <div>
          <div className="text-left font-display text-base whitespace-nowrap uppercase tracking-[0.12em] sm:text-lg sm:tracking-[0.16em] text-[var(--fg)]">Garden Gnomes</div>
          <div className="text-xs text-[var(--dim)]">Lontarkan kurcaci sejauh mungkin</div>
        </div>
        <div className="flex gap-1.5">
          <Stat label="Total" value={`${fmtM(total)}`} />
          <Stat label="Terbaik" value={`${fmtM(allBest)}`} />
        </div>
      </div>

      <div
        ref={hostRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative aspect-[16/10] w-full cursor-crosshair touch-none select-none overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)]"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Taman. Lemparan ${throwNo} dari ${THROWS}. Sudut ${aim.angle} derajat, tenaga ${Math.round(aim.power * 100)} persen.`}
          className="absolute inset-0 size-full"
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2">
          <div className="flex gap-1.5">
            <HudChip label="Lempar" value={`${throwNo}/${THROWS}`} />
            <HudChip label="Jarak" value={`${fmtM(live)} m`} wide />
          </div>
          <div className="flex gap-1" aria-hidden="true">
            {Array.from({ length: THROWS }, (_, k) => (
              <span
                key={k}
                className={`size-2 rounded-full border border-[var(--line)] ${k < n ? "bg-[var(--accent)]" : "bg-[var(--card)]"}`}
              />
            ))}
          </div>
        </div>

        {phase === "aim" && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-1 font-display text-xs tabular-nums text-[var(--fg)]">
            {aim.angle}° · {Math.round(aim.power * 100)}%
          </div>
        )}

        {hint && phase === "aim" && (
          <div className="pointer-events-none absolute right-2 bottom-2 max-w-[15rem] rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-right text-xs text-[var(--dim)]">
            <span className="text-[var(--fg)]">Tarik ke kiri-bawah</span> lalu lepas. Atau tahan{" "}
            <kbd className="font-semibold text-[var(--fg)]">Spasi</kbd>.
          </div>
        )}

        {phase === "result" && lastThrow && (
          <div className="absolute inset-x-0 top-12 flex justify-center px-3">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-2.5 text-center shadow-sm">
              <div className="font-display text-2xl tabular-nums text-[var(--fg)]">{fmtM(lastThrow.d)} m</div>
              <div className="text-xs text-[var(--dim)]">
                {reasonText(lastThrow)}
                {lastThrow.bounces > 0 ? ` · ${lastThrow.bounces} pantulan` : ""}
                {record ? " · rekor baru!" : ""}
              </div>
            </div>
          </div>
        )}

        {phase === "done" && (
          <div className="absolute inset-0 grid place-content-center bg-[var(--card)]/90 p-5 text-center">
            <p className="font-display text-xl uppercase tracking-[0.14em] text-[var(--fg)]">Selesai</p>
            <ol className="mx-auto mt-3 grid w-56 gap-1 text-sm">
              {throws.map((t, k) => (
                <li key={k} className="flex justify-between gap-3 border-b border-[var(--line)] pb-1 text-[var(--dim)]">
                  <span>Lemparan {k + 1}</span>
                  <span className={`tabular-nums ${t.d === sessionBest ? "font-semibold text-[var(--fg)]" : ""}`}>
                    {fmtM(t.d)} m
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-3 text-sm text-[var(--dim)]">
              Total <b className="font-display text-base tabular-nums text-[var(--fg)]">{fmtM(total)} m</b> · terjauh{" "}
              <b className="tabular-nums text-[var(--fg)]">{fmtM(sessionBest)} m</b>
            </div>
            <p className="mt-1 text-xs text-[var(--dim)]">
              {sessionBest >= allBest && sessionBest > 0 ? "Rekor pribadi baru!" : `Rekor pribadi ${fmtM(allBest)} m`}
            </p>
          </div>
        )}

        {paused && (
          <div className="absolute inset-0 grid place-content-center bg-[var(--card)]/85 text-center">
            <p className="font-display text-lg uppercase tracking-[0.14em] text-[var(--fg)]">Jeda</p>
            <p className="text-xs text-[var(--dim)]">Tekan Lanjut atau Spasi</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="grid gap-1 text-xs text-[var(--dim)]">
          <span className="flex justify-between">
            Sudut <span className="tabular-nums text-[var(--fg)]">{aim.angle}°</span>
          </span>
          <input
            type="range"
            min={MIN_ANGLE}
            max={MAX_ANGLE}
            step={1}
            value={aim.angle}
            disabled={phase !== "aim"}
            onChange={(e) => setAngle(Number(e.target.value))}
            aria-label="Sudut lontaran"
            className="accent-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
          />
        </label>
        <label className="grid gap-1 text-xs text-[var(--dim)]">
          <span className="flex justify-between">
            Tenaga <span className="tabular-nums text-[var(--fg)]">{Math.round(aim.power * 100)}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(aim.power * 100)}
            disabled={phase !== "aim"}
            onChange={(e) => setPower(Number(e.target.value) / 100)}
            aria-label="Tenaga lontaran"
            className="accent-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
          />
        </label>
        <button
          type="button"
          onClick={primary}
          disabled={phase === "flying" && !paused}
          className="col-span-2 min-w-32 rounded-full sm:col-span-1 bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
        >
          {primaryLabel}
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span className="hidden sm:inline">↑ ↓ sudut · ← → tenaga · tahan Spasi lalu lepas</span>
        <span className="sm:hidden">Tarik dari layar lalu lepas</span>
        <button type="button" onClick={restart} className="underline underline-offset-4 hover:text-[var(--fg)]">
          Ulangi sesi
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {phase === "result" && lastThrow ? `${fmtM(lastThrow.d)} meter. ${reasonText(lastThrow)}.` : ""}
      </span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-16 rounded-lg border border-[var(--line)] px-2 py-1 text-center">
      <div className="text-[0.6rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-sm tabular-nums text-[var(--fg)]">
        {value}
        <span className="ml-0.5 text-[0.6rem] text-[var(--dim)]">m</span>
      </div>
    </div>
  );
}

function HudChip({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={`rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-1 text-center ${wide ? "min-w-20" : ""}`}>
      <div className="text-[0.55rem] uppercase tracking-wider text-[var(--dim)]">{label}</div>
      <div className="font-display text-xs tabular-nums text-[var(--fg)]">{value}</div>
    </div>
  );
}

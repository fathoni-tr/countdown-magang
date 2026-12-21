// Logika murni Block Breaker: level, tumbukan bola (lingkaran) vs balok
// (persegi), pantulan papan, dan langkah fisika bersubstep supaya bola cepat
// tidak menembus balok tipis. Semua satuan = satuan dunia (lapangan W × H);
// komponen yang menskalakan ke piksel layar.
//
// Papan peringkat: seluruh ronde (nyawa, level, power-up) ada di sini sebagai simulasi langkah
// tetap (stepGame dengan STEP) yang digerakkan input per langkah; server memutar ulang rekaman
// input dengan replay(). Karena itu simulasi hanya memakai + - * / dan Math.sqrt (hasilnya
// identik di semua mesin JS): sin/cos diganti deret dsin/dcos, hypot diganti len.
import { readLog } from "./inputlog";
import { rng } from "./rng";

export const W = 384;
export const H = 480;
export const COLS = 12;
export const PITCH_X = W / COLS; // 32
export const PITCH_Y = 18;
export const BRICK_W = PITCH_X - 2;
export const BRICK_H = PITCH_Y - 2;
export const TOP = 44;

export const BALL_R = 6;
export const PADDLE_Y = 444; // tepi atas papan
export const PADDLE_H = 10;
export const PADDLE_W = 64;
export const PADDLE_WIDE = 100;
/** Sudut pantul maksimum dari vertikal saat bola kena ujung papan. */
export const MAX_BOUNCE = (60 * Math.PI) / 180;
/** Bola tidak boleh terlalu datar (bolak-balik horizontal tanpa akhir). */
export const MIN_VY_RATIO = 0.3;

// sin/cos lewat deret Taylor (Horner): hanya + - * /, jadi hasilnya sama persis di browser dan
// server (Math.sin/cos boleh berbeda antar mesin). Galat < 2e-12 untuk |x| <= 1,1 (cukup di sini).
export function dsin(x: number): number {
  const q = x * x;
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - q / 156))))));
}
export function dcos(x: number): number {
  const q = x * x;
  return 1 - (q / 2) * (1 - (q / 12) * (1 - (q / 30) * (1 - (q / 56) * (1 - (q / 90) * (1 - (q / 132) * (1 - q / 182))))));
}
/** Panjang vektor (pengganti Math.hypot yang tidak dijamin sama antar mesin). */
export const len = (x: number, y: number) => Math.sqrt(x * x + y * y);

export type Rect = { x: number; y: number; w: number; h: number };
export type Brick = Rect & {
  hp: number;
  maxHp: number;
  /** Tidak bisa dihancurkan. */
  solid: boolean;
  /** Indeks warna 0..5 (dipetakan ke --bb-1..--bb-6). */
  color: number;
  row: number;
  col: number;
};
export type Ball = { x: number; y: number; vx: number; vy: number; r: number };
export type Paddle = { x: number; w: number }; // x = tengah

export type Level = { name: string; rows: string[] };

// '.' kosong, '1'..'3' = jumlah pukulan, '#' = balok baja (tak bisa pecah).
export const LEVELS: Level[] = [
  {
    name: "Pembuka",
    rows: ["............", "111111111111", "111111111111", "111111111111", "111111111111", "222222222222"],
  },
  {
    name: "Piramida",
    rows: [".....33.....", "....2112....", "...211112...", "..21111112..", ".2111111112.", "211111111112"],
  },
  {
    name: "Benteng",
    rows: ["3..........3", ".2222222222.", ".2111111112.", ".21######12.", ".2111111112.", ".2222222222."],
  },
  {
    name: "Gerbang",
    rows: ["222222222222", "1.1.1.1.1.1.", ".1.1.1.1.1.1", "##..####..##", "............", "111111111111", "111111111111"],
  },
  {
    name: "Penyerbu",
    rows: ["...2....2...", "....2..2....", "...333333...", "..33.33.33..", ".3333333333.", ".3.3....3.3.", "...22..22..."],
  },
  {
    name: "Labirin",
    rows: ["33##3333##33", "222222222222", "1#1#1##1#1#1", "111111111111", "............", "##.##..##.##", "............", "2..2....2..2"],
  },
];

/** Ubah denah teks jadi balok. Melempar error kalau denahnya tidak valid. */
export function parseLevel(rows: string[]): Brick[] {
  const out: Brick[] = [];
  rows.forEach((line, row) => {
    if (line.length !== COLS) throw new Error(`baris ${row} harus ${COLS} karakter, dapat ${line.length}`);
    for (let col = 0; col < COLS; col++) {
      const ch = line[col];
      if (ch === ".") continue;
      const solid = ch === "#";
      const hp = solid ? 1 : Number(ch);
      if (!solid && !(hp >= 1 && hp <= 3)) throw new Error(`karakter '${ch}' tidak dikenal di baris ${row}`);
      out.push({
        x: col * PITCH_X + 1,
        y: TOP + row * PITCH_Y + 1,
        w: BRICK_W,
        h: BRICK_H,
        hp,
        maxHp: hp,
        solid,
        color: row % 6,
        row,
        col,
      });
    }
  });
  return out;
}

export const isAlive = (b: Brick) => b.solid || b.hp > 0;
export const cleared = (bricks: Brick[]) => bricks.every((b) => b.solid || b.hp <= 0);

/**
 * Lingkaran vs persegi. Hasil: normal (dari persegi ke bola) dan kedalaman
 * tembus, atau null kalau tidak bersentuhan. Kalau pusat bola sudah di dalam
 * persegi, normal = sisi terdekat.
 */
export function circleRect(
  cx: number,
  cy: number,
  r: number,
  rc: Rect,
): { nx: number; ny: number; depth: number } | null {
  const qx = Math.max(rc.x, Math.min(cx, rc.x + rc.w));
  const qy = Math.max(rc.y, Math.min(cy, rc.y + rc.h));
  const dx = cx - qx;
  const dy = cy - qy;
  const d2 = dx * dx + dy * dy;
  if (d2 > 0) {
    if (d2 >= r * r) return null;
    const d = Math.sqrt(d2);
    return { nx: dx / d, ny: dy / d, depth: r - d };
  }
  // Pusat di dalam: keluarkan lewat sisi terdekat.
  const left = cx - rc.x;
  const right = rc.x + rc.w - cx;
  const top = cy - rc.y;
  const bottom = rc.y + rc.h - cy;
  const m = Math.min(left, right, top, bottom);
  if (m === top) return { nx: 0, ny: -1, depth: r + top };
  if (m === bottom) return { nx: 0, ny: 1, depth: r + bottom };
  if (m === left) return { nx: -1, ny: 0, depth: r + left };
  return { nx: 1, ny: 0, depth: r + right };
}

/** Pantulan v terhadap normal n (n satuan). */
export function reflect(vx: number, vy: number, nx: number, ny: number): { vx: number; vy: number } {
  const d = vx * nx + vy * ny;
  return { vx: vx - 2 * d * nx, vy: vy - 2 * d * ny };
}

/**
 * Arah bola setelah kena papan: posisi kena di papan (-1 kiri .. 1 kanan)
 * menentukan sudut, kecepatan tetap. Selalu ke atas.
 */
export function paddleBounce(ballX: number, paddle: Paddle, speed: number): { vx: number; vy: number } {
  const t = Math.max(-1, Math.min(1, (ballX - paddle.x) / (paddle.w / 2 + BALL_R)));
  const a = t * MAX_BOUNCE;
  return { vx: dsin(a) * speed, vy: -dcos(a) * speed };
}

/** Jaga supaya bola tidak terlalu datar; kecepatan total tetap. */
export function clampAngle(ball: Ball) {
  const s = len(ball.vx, ball.vy);
  if (s === 0) return;
  if (Math.abs(ball.vy) < s * MIN_VY_RATIO) {
    const vy = (ball.vy < 0 ? -1 : 1) * s * MIN_VY_RATIO;
    const vx = (ball.vx < 0 ? -1 : 1) * Math.sqrt(s * s - vy * vy);
    ball.vx = vx;
    ball.vy = vy;
  }
}

export type StepResult = {
  /** Indeks balok yang kena, berurutan. */
  hits: number[];
  /** Indeks balok yang hancur karena pukulan ini. */
  destroyed: number[];
  paddle: boolean;
  wall: boolean;
  lost: boolean;
};

/**
 * Indeks grid balok (baris*COLS+kolom -> indeks di array, -1 kosong), disimpan per array balok.
 * null = baloknya tidak tersusun di grid standar -> periksa semua balok.
 */
type BrickGrid = { n: number; rows: number; cell: Int16Array } | null;
const GRIDS = new WeakMap<Brick[], BrickGrid>();

function gridOf(bricks: Brick[]): BrickGrid {
  const hit = GRIDS.get(bricks);
  if (hit !== undefined && (hit === null || hit.n === bricks.length)) return hit;
  let rows = 0;
  for (const b of bricks) rows = Math.max(rows, b.row + 1);
  let g: BrickGrid = { n: bricks.length, rows, cell: new Int16Array(rows * COLS).fill(-1) };
  for (let i = 0; i < bricks.length; i++) {
    const b = bricks[i];
    const k = b.row * COLS + b.col;
    const ok =
      Number.isInteger(b.row) && b.row >= 0 && Number.isInteger(b.col) && b.col >= 0 && b.col < COLS &&
      b.x === b.col * PITCH_X + 1 && b.y === TOP + b.row * PITCH_Y + 1 && b.w === BRICK_W && b.h === BRICK_H &&
      // Urutan indeks harus urutan grid (baris lalu kolom) supaya urutan pemeriksaan tidak berubah.
      (i === 0 || k > bricks[i - 1].row * COLS + bricks[i - 1].col);
    if (!ok) {
      g = null;
      break;
    }
    g.cell[k] = i;
  }
  GRIDS.set(bricks, g);
  return g;
}

/** Penampung kontak balok dalam satu substep (dipakai ulang, tanpa alokasi). */
type Contacts = { best: number; bn: { nx: number; ny: number; depth: number }; sx: number; sy: number };
const NO_CONTACT = { nx: 0, ny: 0, depth: 0 };

function visit(k: Contacts, ball: Ball, bricks: Brick[], i: number) {
  const b = bricks[i];
  if (!isAlive(b)) return;
  // Saringan murah sebelum hitungan lengkap.
  if (ball.x + ball.r < b.x || ball.x - ball.r > b.x + b.w) return;
  if (ball.y + ball.r < b.y || ball.y - ball.r > b.y + b.h) return;
  const c = circleRect(ball.x, ball.y, ball.r, b);
  if (!c) return;
  if (ball.vx * c.nx + ball.vy * c.ny >= 0) return; // sudah menjauh
  k.sx += c.nx;
  k.sy += c.ny;
  if (c.depth > k.bn.depth || k.best < 0) {
    k.best = i;
    k.bn = c;
  }
}

/**
 * Majukan satu bola selama dt detik. Gerak dipecah jadi substep yang tidak
 * lebih dari setengah jari-jari, jadi bola tidak pernah melompati balok
 * (balok paling tipis jauh lebih tebal dari itu). Balok yang kena langsung
 * dikurangi hp-nya, jadi substep berikutnya sudah melihat keadaan baru.
 * Balok yang diperiksa hanya yang di sel grid sekitar bola (urutannya tetap urutan
 * indeks), jadi hasilnya sama dengan memeriksa semua balok tapi jauh lebih murah.
 */
export function stepBall(ball: Ball, bricks: Brick[], paddle: Paddle, dt: number): StepResult {
  const res: StepResult = { hits: [], destroyed: [], paddle: false, wall: false, lost: false };
  const speed = len(ball.vx, ball.vy);
  const n = Math.max(1, Math.ceil((speed * dt) / (ball.r * 0.5)));
  const h = dt / n;
  const pr: Rect = { x: paddle.x - paddle.w / 2, y: PADDLE_Y, w: paddle.w, h: PADDLE_H };
  const grid = gridOf(bricks);
  const k: Contacts = { best: -1, bn: NO_CONTACT, sx: 0, sy: 0 };

  for (let s = 0; s < n; s++) {
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;

    // Dinding kiri, kanan, atas. Bawah terbuka.
    if (ball.x < ball.r) {
      ball.x = ball.r;
      ball.vx = Math.abs(ball.vx);
      res.wall = true;
    } else if (ball.x > W - ball.r) {
      ball.x = W - ball.r;
      ball.vx = -Math.abs(ball.vx);
      res.wall = true;
    }
    if (ball.y < ball.r) {
      ball.y = ball.r;
      ball.vy = Math.abs(ball.vy);
      res.wall = true;
      clampAngle(ball);
    }

    // Papan: hanya saat bola turun dan pusatnya masih di atas dasar papan.
    if (ball.vy > 0 && ball.y < PADDLE_Y + PADDLE_H / 2) {
      const c = circleRect(ball.x, ball.y, ball.r, pr);
      if (c) {
        const v = paddleBounce(ball.x, paddle, speed);
        ball.vx = v.vx;
        ball.vy = v.vy;
        ball.y = Math.min(ball.y, PADDLE_Y - ball.r);
        res.paddle = true;
        continue;
      }
    }

    // Balok: semua kontak yang sedang didekati bola digabung jadi satu
    // normal (rata-rata), lalu bola dipantulkan sekali. Jadi bola yang kena
    // sambungan dua balok berdampingan memantul lurus seperti dinding rata,
    // bukan miring karena "pojok" palsu di celah. Yang rusak = kontak terdalam.
    k.best = -1;
    k.bn = NO_CONTACT;
    k.sx = 0;
    k.sy = 0;
    if (grid) {
      const r0 = Math.max(0, Math.floor((ball.y - ball.r - TOP) / PITCH_Y));
      const r1 = Math.min(grid.rows - 1, Math.floor((ball.y + ball.r - TOP) / PITCH_Y));
      const c0 = Math.max(0, Math.floor((ball.x - ball.r) / PITCH_X));
      const c1 = Math.min(COLS - 1, Math.floor((ball.x + ball.r) / PITCH_X));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const i = grid.cell[r * COLS + c];
          if (i >= 0) visit(k, ball, bricks, i);
        }
    } else {
      for (let i = 0; i < bricks.length; i++) visit(k, ball, bricks, i);
    }
    const { best, bn, sx, sy } = k;
    if (best >= 0) {
      let nx = bn.nx;
      let ny = bn.ny;
      const sl = len(sx, sy);
      if (sl > 1e-6 && ball.vx * sx + ball.vy * sy < 0) {
        nx = sx / sl;
        ny = sy / sl;
      }
      const v = reflect(ball.vx, ball.vy, nx, ny);
      ball.vx = v.vx;
      ball.vy = v.vy;
      ball.x += nx * bn.depth;
      ball.y += ny * bn.depth;
      clampAngle(ball);
      const b = bricks[best];
      res.hits.push(best);
      if (!b.solid) {
        b.hp -= 1;
        if (b.hp <= 0) res.destroyed.push(best);
      }
    }

    if (ball.y - ball.r > H) {
      res.lost = true;
      break;
    }
  }
  return res;
}

// ------------------------------------------------------------------ skor
export const HIT_POINTS = 10;
export const BRICK_POINTS = 50;
export const POWER_POINTS = 100;
export const brickScore = (b: Brick) => BRICK_POINTS * b.maxHp;
export const levelBonus = (level: number, lives: number) => 500 * level + 250 * lives;

/** Kecepatan bola per level (index 0 = level 1); makin cepat tiap putaran. */
export function ballSpeed(levelIndex: number): number {
  const loop = Math.floor(levelIndex / LEVELS.length);
  const inLoop = levelIndex % LEVELS.length;
  return Math.min(560, 300 + inLoop * 16 + loop * 60);
}

// ------------------------------------------------------------------ power-up
export type PowerKind = "wide" | "multi" | "slow";
export const POWER_KINDS: PowerKind[] = ["wide", "multi", "slow"];
export const POWER_CHANCE = 0.16;
export const POWER_FALL = 120;
export const POWER_W = 26;
export const POWER_H = 12;
export const WIDE_TIME = 15;
export const SLOW_TIME = 10;
export const SLOW_FACTOR = 0.65;
export const MAX_BALLS = 8;

/** Apakah kapsul power-up (pusat px,py) tertangkap papan. */
export function catches(px: number, py: number, paddle: Paddle): boolean {
  return (
    px + POWER_W / 2 >= paddle.x - paddle.w / 2 &&
    px - POWER_W / 2 <= paddle.x + paddle.w / 2 &&
    py + POWER_H / 2 >= PADDLE_Y &&
    py - POWER_H / 2 <= PADDLE_Y + PADDLE_H
  );
}

/** Pecah satu bola jadi tiga (±25°), kecepatan sama. */
export function splitBall(b: Ball): Ball[] {
  const out: Ball[] = [];
  for (const da of [-0.44, 0.44]) {
    const c = dcos(da);
    const s = dsin(da);
    const nb = { ...b, vx: b.vx * c - b.vy * s, vy: b.vx * s + b.vy * c };
    if (nb.vy > 0 && b.vy < 0) nb.vy = -nb.vy;
    clampAngle(nb);
    out.push(nb);
  }
  return out;
}


// ------------------------------------------------------------------ ronde
// Dulu ada di komponen; dipindah ke sini supaya klien dan server menjalankan kode yang sama.
export const LIVES = 3;
export const KEY_SPEED = 470; // satuan dunia per detik
export const CLEAR_TIME = 1.8;

export type Power = { x: number; y: number; kind: PowerKind; t: number };

export type Game = {
  li: number;
  bricks: Brick[];
  flash: number[];
  balls: Ball[];
  stuck: boolean;
  stuckOff: number;
  paddle: Paddle;
  /** Posisi tujuan papan dari mouse/sentuh; null = dikendalikan tombol. */
  target: number | null;
  left: boolean;
  right: boolean;
  wideT: number;
  slowT: number;
  powers: Power[];
  lives: number;
  score: number;
  speed: number;
  /** > 0 = jeda antar level (detik tersisa). */
  clearT: number;
  over: boolean;
  /** Balok yang hancur di langkah terakhir (komponen membuat partikel dari sini). */
  broken: Brick[];
  rand: () => number;
};

function serve(g: Game) {
  g.balls = [{ x: g.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: 0, r: BALL_R }];
  g.stuck = true;
  g.stuckOff = (g.rand() * 2 - 1) * 12;
  g.powers = [];
  g.wideT = 0;
  g.slowT = 0;
}

function loadLevel(g: Game, li: number) {
  g.li = li;
  g.bricks = parseLevel(LEVELS[li % LEVELS.length].rows);
  g.flash = g.bricks.map(() => 0);
  g.speed = ballSpeed(li);
  serve(g);
}

/** Ronde baru. `rand` = rng(seed tiket) untuk ronde papan peringkat. */
export function newGame(rand: () => number = Math.random): Game {
  const g: Game = {
    li: 0,
    bricks: [],
    flash: [],
    balls: [],
    stuck: true,
    stuckOff: 0,
    paddle: { x: W / 2, w: PADDLE_W },
    target: null,
    left: false,
    right: false,
    wideT: 0,
    slowT: 0,
    powers: [],
    lives: LIVES,
    score: 0,
    speed: 0,
    clearT: 0,
    over: false,
    broken: [],
    rand,
  };
  loadLevel(g, 0);
  return g;
}

export function launch(g: Game) {
  if (!g.stuck) return;
  const b = g.balls[0];
  const v = paddleBounce(b.x, g.paddle, g.speed);
  b.vx = v.vx;
  b.vy = v.vy;
  g.stuck = false;
}

/** "level" = level berikutnya baru dimuat setelah jeda "clear". */
export type GameEvent = "none" | "lost" | "over" | "clear" | "level";

/** Satu langkah simulasi (dt = STEP untuk ronde yang direkam). */
export function stepGame(g: Game, dt: number): GameEvent {
  g.broken.length = 0;
  if (g.over) return "over";
  if (g.clearT > 0) {
    g.clearT -= dt;
    if (g.clearT > 0) return "none";
    loadLevel(g, g.li + 1);
    return "level";
  }
  // Papan: tombol menang atas mouse selama ditekan.
  const p = g.paddle;
  const tw = g.wideT > 0 ? PADDLE_WIDE : PADDLE_W;
  p.w += (tw - p.w) * Math.min(1, dt * 12);
  if (g.left !== g.right) {
    g.target = null;
    p.x += (g.right ? 1 : -1) * KEY_SPEED * dt;
  } else if (g.target !== null) {
    p.x = g.target;
  }
  p.x = Math.max(p.w / 2, Math.min(W - p.w / 2, p.x));

  g.wideT = Math.max(0, g.wideT - dt);
  g.slowT = Math.max(0, g.slowT - dt);
  for (let i = 0; i < g.flash.length; i++) if (g.flash[i] > 0) g.flash[i] = Math.max(0, g.flash[i] - dt * 6);

  if (g.stuck) {
    const lim = p.w / 2 - BALL_R;
    const b = g.balls[0];
    b.x = p.x + Math.max(-lim, Math.min(lim, g.stuckOff));
    b.y = PADDLE_Y - BALL_R;
    return "none";
  }

  const bdt = g.slowT > 0 ? dt * SLOW_FACTOR : dt;
  for (let i = g.balls.length - 1; i >= 0; i--) {
    const ball = g.balls[i];
    const r = stepBall(ball, g.bricks, p, bdt);
    for (const h of r.hits) {
      g.flash[h] = 1;
      const b = g.bricks[h];
      if (!b.solid && b.hp > 0) g.score += HIT_POINTS;
    }
    for (const d of r.destroyed) {
      const b = g.bricks[d];
      g.score += brickScore(b);
      g.broken.push(b);
      if (g.rand() < POWER_CHANCE && g.powers.length < 3) {
        const pool = g.balls.length >= MAX_BALLS ? POWER_KINDS.filter((k) => k !== "multi") : POWER_KINDS;
        g.powers.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, kind: pool[(g.rand() * pool.length) | 0], t: 0 });
      }
    }
    if (r.lost) g.balls.splice(i, 1);
  }

  for (let i = g.powers.length - 1; i >= 0; i--) {
    const pw = g.powers[i];
    pw.y += POWER_FALL * dt;
    pw.t += dt;
    if (catches(pw.x, pw.y, p)) {
      g.powers.splice(i, 1);
      g.score += POWER_POINTS;
      if (pw.kind === "wide") g.wideT = WIDE_TIME;
      else if (pw.kind === "slow") g.slowT = SLOW_TIME;
      else {
        const extra: Ball[] = [];
        for (const b of g.balls) if (g.balls.length + extra.length < MAX_BALLS) extra.push(...splitBall(b));
        g.balls.push(...extra.slice(0, MAX_BALLS - g.balls.length));
      }
    } else if (pw.y - POWER_H > H) {
      g.powers.splice(i, 1);
    }
  }

  if (cleared(g.bricks)) {
    g.score += levelBonus(g.li + 1, g.lives);
    g.clearT = CLEAR_TIME;
    return "clear";
  }
  if (g.balls.length === 0) {
    g.lives -= 1;
    if (g.lives <= 0) {
      g.over = true;
      return "over";
    }
    serve(g);
    return "lost";
  }
  return "none";
}

// ------------------------------------------------- rekaman & pemutaran ulang
/** Satu langkah simulasi tetap (detik). */
export const STEP = 1 / 120;
export const STEP_MS = 1000 / 120;
/** Plafon langkah satu ronde (30 menit permainan nyata). */
export const MAX_STEPS = 120 * 60 * 30;
/** Plafon panjang rekaman (karakter); gerak mouse terus-menerus ~3 karakter per bingkai. */
export const MAX_LOG = 400_000;
/**
 * Input per langkah: [kiri ditahan 0/1, kanan ditahan 0/1, tujuan mouse/sentuh (satuan dunia
 * bulat, -1 = belum ada), paritas luncur (dibalik tiap klik/Spasi/lepas jari)].
 */
export const LOG_SPEC = { fields: 4, init: [0, 0, -1, 0], min: [0, 0, -1, 0], max: [1, 1, W, 1] } as const;

/** Terapkan input langkah ini (`prev` = input langkah sebelumnya). Klien dan server memanggil ini. */
export function applyInput(g: Game, prev: readonly number[], cur: readonly number[]) {
  g.left = cur[0] === 1;
  g.right = cur[1] === 1;
  if (cur[2] !== prev[2] && cur[2]! >= 0) g.target = cur[2]!;
  if (cur[3] !== prev[3]) launch(g);
}

/**
 * Putar ulang satu ronde: tiap langkah applyInput lalu stepGame(g, STEP). Hasil: game yang
 * berakhir (bola habis) tepat di langkah terakhir, atau null kalau rekaman rusak/tidak cocok.
 */
export function replay(seed: number, steps: number, log: unknown): Game | null {
  if (!Number.isInteger(steps) || steps < 1 || steps > MAX_STEPS) return null;
  const changes = readLog(log, LOG_SPEC, steps, MAX_LOG);
  if (!changes) return null;
  const g = newGame(rng(seed));
  let prev: readonly number[] = LOG_SPEC.init;
  let k = 0;
  for (let s = 0; s < steps; s++) {
    if (g.over) return null;
    let cur = prev;
    if (k < changes.length && changes[k]!.step === s) cur = changes[k++]!.vals;
    applyInput(g, prev, cur);
    prev = cur;
    stepGame(g, STEP);
  }
  return g.over ? g : null;
}

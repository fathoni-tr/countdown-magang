// Logika murni Block Breaker: level, tumbukan bola (lingkaran) vs balok
// (persegi), pantulan papan, dan langkah fisika bersubstep supaya bola cepat
// tidak menembus balok tipis. Semua satuan = satuan dunia (lapangan W × H);
// komponen yang menskalakan ke piksel layar.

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
  return { vx: Math.sin(a) * speed, vy: -Math.cos(a) * speed };
}

/** Jaga supaya bola tidak terlalu datar; kecepatan total tetap. */
export function clampAngle(ball: Ball) {
  const s = Math.hypot(ball.vx, ball.vy);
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
 * Majukan satu bola selama dt detik. Gerak dipecah jadi substep yang tidak
 * lebih dari setengah jari-jari, jadi bola tidak pernah melompati balok
 * (balok paling tipis jauh lebih tebal dari itu). Balok yang kena langsung
 * dikurangi hp-nya, jadi substep berikutnya sudah melihat keadaan baru.
 */
export function stepBall(ball: Ball, bricks: Brick[], paddle: Paddle, dt: number): StepResult {
  const res: StepResult = { hits: [], destroyed: [], paddle: false, wall: false, lost: false };
  const speed = Math.hypot(ball.vx, ball.vy);
  const n = Math.max(1, Math.ceil((speed * dt) / (ball.r * 0.5)));
  const h = dt / n;
  const pr: Rect = { x: paddle.x - paddle.w / 2, y: PADDLE_Y, w: paddle.w, h: PADDLE_H };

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
    let best = -1;
    let bn = { nx: 0, ny: 0, depth: 0 };
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < bricks.length; i++) {
      const b = bricks[i];
      if (!isAlive(b)) continue;
      // Saringan murah sebelum hitungan lengkap.
      if (ball.x + ball.r < b.x || ball.x - ball.r > b.x + b.w) continue;
      if (ball.y + ball.r < b.y || ball.y - ball.r > b.y + b.h) continue;
      const c = circleRect(ball.x, ball.y, ball.r, b);
      if (!c) continue;
      if (ball.vx * c.nx + ball.vy * c.ny >= 0) continue; // sudah menjauh
      sx += c.nx;
      sy += c.ny;
      if (c.depth > bn.depth || best < 0) {
        best = i;
        bn = c;
      }
    }
    if (best >= 0) {
      let nx = bn.nx;
      let ny = bn.ny;
      const sl = Math.hypot(sx, sy);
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
    const c = Math.cos(da);
    const s = Math.sin(da);
    const nb = { ...b, vx: b.vx * c - b.vy * s, vy: b.vx * s + b.vy * c };
    if (nb.vy > 0 && b.vy < 0) nb.vy = -nb.vy;
    clampAngle(nb);
    out.push(nb);
  }
  return out;
}

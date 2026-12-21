import assert from "node:assert/strict";
import {
  QUEUE_MAX,
  SIZES,
  START_LENGTH,
  createGame,
  enqueue,
  placeApple,
  swipeDir,
  tick,
  type Game,
} from "../lib/snake";

const noApple = (g: Game) => {
  g.apple = { x: g.w - 1, y: g.h - 1 };
  return g;
};

/* ---------- awal ---------- */

for (const s of Object.values(SIZES)) {
  const g = createGame(s.w, s.h);
  assert.equal(g.snake.length, START_LENGTH);
  assert.equal(g.dir, "right");
  for (const p of g.snake) assert.ok(p.x >= 0 && p.x < s.w && p.y >= 0 && p.y < s.h, "ular di dalam papan");
  assert.ok(g.apple && g.apple.y === g.snake[0]!.y && g.apple.x > g.snake[0]!.x, "apel pertama di depan kepala");
}

/* ---------- gerak ---------- */

{
  const g = noApple(createGame(17, 15));
  const head = { ...g.snake[0]! };
  const tail = { ...g.snake[START_LENGTH - 1]! };
  assert.equal(tick(g), "move");
  assert.deepEqual(g.snake[0], { x: head.x + 1, y: head.y }, "kepala maju ke kanan");
  assert.equal(g.snake.length, START_LENGTH, "panjang tetap tanpa apel");
  assert.ok(!g.snake.some((p) => p.x === tail.x && p.y === tail.y), "ekor ikut maju");
  assert.deepEqual(g.prev[0], head, "posisi sebelumnya disimpan untuk interpolasi");
  assert.equal(g.grew, false);
}

/* ---------- antrean belokan ---------- */

{
  const g = noApple(createGame(17, 15));
  assert.equal(enqueue(g, "left"), false, "balik arah diabaikan");
  assert.equal(enqueue(g, "right"), false, "arah sama diabaikan");
  assert.equal(enqueue(g, "up"), true);
  assert.equal(enqueue(g, "down"), false, "balik dari belokan yang ditabung diabaikan");
  assert.equal(enqueue(g, "left"), true, "atas lalu kiri = dua belokan");
  assert.equal(g.queue.length, QUEUE_MAX);
  assert.equal(enqueue(g, "down"), false, "antrean penuh");
  const h0 = { ...g.snake[0]! };
  tick(g);
  assert.deepEqual(g.snake[0], { x: h0.x, y: h0.y - 1 }, "belokan pertama dipakai di langkah pertama");
  tick(g);
  assert.deepEqual(g.snake[0], { x: h0.x - 1, y: h0.y - 1 }, "belokan kedua di langkah berikutnya");
  assert.equal(g.dir, "left");
  assert.equal(g.queue.length, 0);
}

{
  // Dua tombol cepat "atas, kanan" saat bergerak ke kanan: tidak pernah bunuh diri.
  const g = noApple(createGame(17, 15));
  enqueue(g, "up");
  enqueue(g, "left");
  assert.equal(tick(g), "move");
  assert.equal(tick(g), "move", "putar balik lewat dua belokan aman");
}

/* ---------- makan & tumbuh ---------- */

{
  const g = createGame(17, 15);
  const steps = g.apple!.x - g.snake[0]!.x;
  let r = "";
  for (let i = 0; i < steps; i++) r = tick(g, () => 0);
  assert.equal(r, "eat");
  assert.equal(g.apples, 1);
  assert.equal(g.snake.length, START_LENGTH + 1, "tumbuh satu sel");
  assert.equal(g.grew, true);
  assert.ok(g.apple, "apel baru muncul");
  assert.ok(!g.snake.some((p) => p.x === g.apple!.x && p.y === g.apple!.y), "apel tidak di atas ular");
  tick(g);
  assert.equal(g.grew, false);
  assert.equal(g.snake.length, START_LENGTH + 1);
}

/* ---------- penempatan apel ---------- */

{
  const g = createGame(4, 3);
  for (let i = 0; i < 200; i++) {
    const p = placeApple(g, Math.random)!;
    assert.ok(p.x >= 0 && p.x < 4 && p.y >= 0 && p.y < 3);
    assert.ok(!g.snake.some((s) => s.x === p.x && s.y === p.y), "apel di sel kosong");
  }
  g.snake = Array.from({ length: 12 }, (_, i) => ({ x: i % 4, y: Math.floor(i / 4) }));
  assert.equal(placeApple(g), null, "papan penuh = tidak ada apel");
}

/* ---------- tabrakan ---------- */

{
  const g = noApple(createGame(10, 9));
  let r = "";
  for (let i = 0; i < 20 && r !== "die"; i++) r = tick(g);
  assert.equal(r, "die", "menabrak dinding kanan");
  assert.equal(g.over, true);
  assert.equal(g.snake[0]!.x, 9, "kepala berhenti di sel terakhir");
  assert.equal(tick(g), "die", "tidak bergerak lagi setelah mati");
  assert.equal(enqueue(g, "up"), false);
}

{
  const g = noApple(createGame(10, 9, true));
  for (let i = 0; i < 30; i++) assert.equal(tick(g), "move", "mode tembus: lewat dinding");
  assert.ok(g.snake.every((p) => p.x >= 0 && p.x < 10));
}

{
  // Menabrak badan sendiri: ular panjang 5 berputar kotak kecil.
  const g = noApple(createGame(17, 15));
  g.snake = [
    { x: 5, y: 5 },
    { x: 4, y: 5 },
    { x: 3, y: 5 },
    { x: 3, y: 6 },
    { x: 4, y: 6 },
    { x: 5, y: 6 },
    { x: 6, y: 6 },
  ];
  enqueue(g, "down");
  assert.equal(tick(g), "die", "kepala masuk badan");
}

{
  // Mengejar ekor sendiri boleh: ekor bergeser di langkah yang sama.
  const g = noApple(createGame(17, 15));
  g.snake = [
    { x: 5, y: 5 },
    { x: 4, y: 5 },
    { x: 4, y: 6 },
    { x: 5, y: 6 },
  ];
  enqueue(g, "down");
  assert.equal(tick(g), "move", "kepala masuk sel ekor yang sedang pergi");
}

/* ---------- menang ---------- */

{
  const g = createGame(4, 1);
  g.snake = [{ x: 2, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }];
  g.apple = { x: 3, y: 0 };
  assert.equal(tick(g), "win", "papan penuh = menang");
  assert.equal(g.won, true);
}

/* ---------- geser ---------- */

assert.equal(swipeDir(5, 3), null, "geser pendek diabaikan");
assert.equal(swipeDir(40, 10), "right");
assert.equal(swipeDir(-40, 10), "left");
assert.equal(swipeDir(10, -40), "up");
assert.equal(swipeDir(10, 40), "down");

console.log("snake: ok");

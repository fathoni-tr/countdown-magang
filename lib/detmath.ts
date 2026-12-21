// Sinus/kosinus deterministik untuk keadaan game yang menentukan skor dan diputar ulang server
// (driftboss, gardengnomes). Math.sin/cos boleh berbeda di bit terakhir antar-mesin JS (Chrome,
// Safari, Firefox, Node), sedangkan + - * / dan Math.round selalu identik (IEEE 754). Jadi di sini
// hanya operasi dasar: reduksi sudut ke [-π/2, π/2] lalu deret Taylor (galat < 1e-13).
const TAU = 2 * Math.PI;
const HALF_PI = Math.PI / 2;

export function dsin(x: number): number {
  let r = x - Math.round(x / TAU) * TAU;
  if (r > HALF_PI) r = Math.PI - r;
  else if (r < -HALF_PI) r = -Math.PI - r;
  const r2 = r * r;
  let term = r;
  let sum = r;
  for (let k = 1; k <= 10; k++) {
    term *= -r2 / ((2 * k) * (2 * k + 1));
    sum += term;
  }
  return sum;
}

export const dcos = (x: number): number => dsin(x + HALF_PI);

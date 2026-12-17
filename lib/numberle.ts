// Numberle: Wordle versi persamaan matematika 8 karakter, mis. "12+34=46".
// Ruas kiri berisi bilangan dan operator + - * / (urutan operasi biasa),
// ruas kanan satu bilangan bulat tak negatif. Tanpa angka nol di depan.
import type { Mark } from "./games";

export const LEN = 8;
export const ROWS = 6;
export const CHARS = "0123456789+-*/=";

export type Check = "ok" | "short" | "eq" | "syntax" | "zero" | "false";

const NUM = /^(0|[1-9]\d*)$/;
const LEFT = /^\d+([+\-*/]\d+)+$/;

/** Nilai ruas kiri sebagai pecahan [pembilang, penyebut]; null kalau bagi nol. */
export function evalLeft(expr: string): [number, number] | null {
  const toks = expr.match(/\d+|[+\-*/]/g) ?? [];
  let sumN = 0;
  let sumD = 1;
  let sign = 1;
  let tN = Number(toks[0]);
  let tD = 1;
  const flush = () => {
    sumN = sumN * tD + sign * tN * sumD;
    sumD *= tD;
    const g = gcd(Math.abs(sumN), sumD);
    sumN /= g;
    sumD /= g;
  };
  for (let i = 1; i < toks.length; i += 2) {
    const op = toks[i];
    const v = Number(toks[i + 1]);
    if (op === "*") tN *= v;
    else if (op === "/") {
      if (v === 0) return null;
      tD *= v;
    } else {
      flush();
      sign = op === "+" ? 1 : -1;
      tN = v;
      tD = 1;
    }
    const g = gcd(Math.abs(tN), tD);
    tN /= g;
    tD /= g;
  }
  flush();
  return [sumN, sumD];
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

/** Periksa tebakan: harus persamaan yang benar. */
export function checkEquation(s: string): Check {
  if (s.length !== LEN) return "short";
  const parts = s.split("=");
  if (parts.length !== 2) return "eq";
  const [left, right] = parts;
  if (!LEFT.test(left) || !NUM.test(right)) return "syntax";
  const nums = left.split(/[+\-*/]/);
  if (!nums.every((n) => NUM.test(n))) return "zero";
  const v = evalLeft(left);
  if (!v || v[1] !== 1 || v[0] !== Number(right)) return "false";
  return "ok";
}

/** Warna tiap petak, aturan Wordle (duplikat dihitung sesuai jumlahnya di jawaban). */
export function scoreGuess(guess: string, answer: string): Mark[] {
  const res: Mark[] = Array(guess.length).fill("miss");
  const left = new Map<string, number>();
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) res[i] = "hit";
    else left.set(answer[i], (left.get(answer[i]) ?? 0) + 1);
  }
  for (let i = 0; i < guess.length; i++) {
    if (res[i] === "hit") continue;
    const n = left.get(guess[i]) ?? 0;
    if (n > 0) {
      res[i] = "near";
      left.set(guess[i], n - 1);
    }
  }
  return res;
}

const rint = (lo: number, hi: number, rnd: () => number) => lo + Math.floor(rnd() * (hi - lo + 1));

/** Persamaan acak yang valid dan "ramah": tiap pembagian habis, hasil tidak negatif. */
export function makeTarget(rnd: () => number = Math.random): string {
  for (;;) {
    const ops = rnd() < 0.55 ? 1 : 2;
    const parts: string[] = [];
    for (let k = 0; k <= ops; k++) {
      const digits = rint(1, ops === 1 ? 3 : 2, rnd);
      parts.push(String(rint(digits === 1 ? 1 : 10 ** (digits - 1), 10 ** digits - 1, rnd)));
      if (k < ops) parts.push("+-*/"[rint(0, 3, rnd)]);
    }
    const left = parts.join("");
    // Pembagian harus habis di tempat (a/b dengan b membagi a), supaya tidak ada pecahan.
    if (/\d+\/\d+/.test(left) && [...left.matchAll(/(\d+)\/(\d+)/g)].some((m) => Number(m[1]) % Number(m[2]) !== 0)) continue;
    if (/[*/]1(?!\d)/.test(left)) continue; // kali/bagi 1 terlalu remeh
    const v = evalLeft(left);
    if (!v || v[1] !== 1 || v[0] < 0) continue;
    const eq = `${left}=${v[0]}`;
    if (eq.length === LEN && checkEquation(eq) === "ok") return eq;
  }
}

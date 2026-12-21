// Logika murni Blue Puzzle (lights out): klik membalik kotak itu dan empat tetangganya.
// Papan diacak dari rand (seed tiket) supaya server bisa membuat ulang papan yang sama.

// Level N → (N+2)×(N+2) grid, tapi dibatasi 10×10: di atas itu sel < 25px dan
// susah ditekan di ponsel (bug "kotak tidak bisa dipencet" di level 9+).
// Level lebih tinggi tetap makin sulit lewat jumlah acakan yang bertambah.
export const MAX_GRID = 10;
export const MAX_LEVEL = 99;
export const gridSize = (level: number) => Math.min(level + 2, MAX_GRID);
export const clampLevel = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(MAX_LEVEL, Math.max(1, n)) : 1;
};

const ADJ: [number, number][] = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];

export function flip(grid: boolean[][], r: number, c: number): boolean[][] {
  const n = grid.length;
  const next = grid.map((row) => [...row]);
  for (const [dr, dc] of ADJ) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < n && nc >= 0 && nc < n) next[nr][nc] = !next[nr][nc];
  }
  return next;
}

export function scramble(n: number, level = 1, rand: () => number = Math.random): boolean[][] {
  // Mulai dari semua biru (sudah menang), lalu klik acak → selalu bisa diselesaikan.
  let g: boolean[][] = Array.from({ length: n }, () => Array(n).fill(true));
  const extra = Math.max(0, level + 2 - MAX_GRID) * 2;
  const moves = Math.floor(n * n * 0.45) + Math.floor(rand() * n * 2) + 1 + extra;
  for (let i = 0; i < moves; i++) {
    g = flip(g, Math.floor(rand() * n), Math.floor(rand() * n));
  }
  // Pastikan belum menang di awal.
  if (g.flat().every(Boolean)) g = flip(g, 0, 0);
  return g;
}

export const solved = (g: boolean[][]) => g.every((row) => row.every(Boolean));

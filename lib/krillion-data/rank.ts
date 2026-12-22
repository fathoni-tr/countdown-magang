/**
 * Daftar berurut dari yang paling sering sampai paling jarang ("a|b|c") -> "a:420|b:405|...".
 * Jumlah turun eksponensial (skala sama dengan data lain), jadi cukup urutannya yang ditulis tangan.
 */
export const ranked = (names: string): string =>
  names
    .split("|")
    .map((n, i) => `${n}:${Math.max(2, Math.round(420 * Math.exp(-i / 28)))}`)
    .join("|");

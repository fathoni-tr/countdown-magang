// Format uang untuk game bertema rupiah. Intl ada di browser dan Node, jadi
// fungsi ini aman dipakai di komponen maupun tes.
const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** 1250000 -> "Rp 1.250.000". */
export const formatRupiah = (n: number): string => `Rp ${nf.format(Math.round(n))}`;

/** 1250000 -> "Rp 1,25 jt" untuk ruang sempit (HUD ponsel). */
export function formatRupiahShort(n: number): string {
  const v = Math.round(n);
  if (v >= 1_000_000_000) return `Rp ${(v / 1_000_000_000).toFixed(2).replace(".", ",").replace(/,?0+$/, "")} M`;
  if (v >= 1_000_000) return `Rp ${(v / 1_000_000).toFixed(2).replace(".", ",").replace(/,?0+$/, "")} jt`;
  if (v >= 10_000) return `Rp ${(v / 1_000).toFixed(0)} rb`;
  return formatRupiah(v);
}

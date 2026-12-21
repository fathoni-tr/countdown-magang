// Verifier papan peringkat untuk "globle": ronde TERSEGEL. Jarak batas tiap tebakan dihitung server (peta
// dimuat di server); menyerah = langkah GIVE_UP yang membuka jawaban tapi tidak bisa dikirim. Aturan di lib/globle.ts.
import { GLOBLE } from "../../globle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = GLOBLE;

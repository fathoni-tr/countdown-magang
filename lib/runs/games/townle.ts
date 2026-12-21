// Verifier papan peringkat untuk "townle": ronde TERSEGEL. Kota misteri dari seed rahasia; jarak, arah,
// populasi, negara, benua, dan petunjuk dihitung server. Aturan di lib/townle.ts.
import { TOWNLE } from "../../townle";
import type { Verifier } from "../types";

export const verifier: Verifier | null = TOWNLE;

// Bagian 2 dipecah dua berkas supaya mudah ditulis/ditinjau; digabung di sini.
import { EXTRA as A } from "./part2a";
import { EXTRA as B } from "./part2b";

export const EXTRA: Record<string, { extra: string; aliases: string }> = { ...A, ...B };

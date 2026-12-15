// Bagian 1 dipecah dua berkas supaya mudah ditulis/ditinjau; digabung di sini.
import { EXTRA as A } from "./part1a";
import { EXTRA as B } from "./part1b";

export const EXTRA: Record<string, { extra: string; aliases: string }> = { ...A, ...B };

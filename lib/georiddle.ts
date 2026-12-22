// Logika Geo Riddle: grid 3x3. Tiap baris dan tiap kolom punya satu kriteria,
// dan tiap sel harus diisi negara yang memenuhi kriteria baris + kolomnya.
// Satu negara hanya boleh dipakai sekali dalam grid.
// Ronde tersegel (GEORIDDLE): soal dari seed rahasia dikirim sebagai view, tiap isian dinilai server.
import { COUNTRIES, byCode, type Country } from "./geo/countries";
import { MIN_MS_PER_GUESS } from "./geo/run";
import { rng, type Seed } from "./rng";
import type { Verifier } from "./runs/types";

export const PER_CELL_MIN = 2;
/** Tebakan salah yang masih ditoleransi di samping 9 sel yang harus terisi. */
export const SPARE = 3;
export const CELLS = 9;

type Group = "region" | "sub" | "land" | "border" | "name" | "capital" | "size" | "hemi";

export type Criterion = {
  id: string;
  label: string;
  group: Group;
  /** Kode semua negara yang memenuhi kriteria ini, dihitung sekali saat modul dimuat. */
  codes: readonly string[];
};

export type Riddle = {
  rows: [string, string, string];
  cols: [string, string, string];
};

const mk = (id: string, group: Group, label: string, test: (c: Country) => boolean): Criterion => ({
  id,
  group,
  label,
  codes: COUNTRIES.filter(test).map((c) => c.code),
});

const REGIONS: [string, string][] = [
  ["asia", "Asia"],
  ["afrika", "Afrika"],
  ["eropa", "Eropa"],
  ["amerika", "Amerika"],
  ["oseania", "Oseania"],
];

const SUBREGIONS: [string, string, string, string][] = [
  ["caribbean", "Caribbean", "karibia", "Karibia"],
  ["western-asia", "Western Asia", "asia-barat", "Asia Barat"],
  ["south-eastern-asia", "South-Eastern Asia", "asia-tenggara", "Asia Tenggara"],
  ["southern-asia", "Southern Asia", "asia-selatan", "Asia Selatan"],
  ["south-america", "South America", "amerika-selatan", "Amerika Selatan"],
  ["central-america", "Central America", "amerika-tengah", "Amerika Tengah"],
  ["western-europe", "Western Europe", "eropa-barat", "Eropa Barat"],
  ["southern-europe", "Southern Europe", "eropa-selatan", "Eropa Selatan"],
  ["northern-europe", "Northern Europe", "eropa-utara", "Eropa Utara"],
  ["middle-africa", "Middle Africa", "afrika-tengah", "Afrika Tengah"],
  ["eastern-africa", "Eastern Africa", "afrika-timur", "Afrika Timur"],
  ["western-africa", "Western Africa", "afrika-barat", "Afrika Barat"],
];

const BORDERS: [string, string][] = [
  ["BR", "Brasil"],
  ["FR", "Prancis"],
  ["RU", "Rusia"],
  ["CN", "Tiongkok"],
  ["DE", "Jerman"],
  ["IN", "India"],
  ["CD", "RD Kongo"],
  ["TZ", "Tanzania"],
  ["AT", "Austria"],
];

const list: Criterion[] = [
  ...REGIONS.map(([key, name]) => mk(`region-${key}`, "region", `Ada di ${name}`, (c) => c.region === name)),
  ...SUBREGIONS.filter(([, value]) => COUNTRIES.some((c) => c.subregion === value)).map(([, value, slug, label]) =>
    mk(`sub-${slug}`, "sub", `Ada di kawasan ${label}`, (c) => c.subregion === value),
  ),
  mk("land", "land", "Negara terkurung daratan", (c) => c.landlocked),
  mk("coast", "land", "Negara pesisir", (c) => !c.landlocked),
  ...BORDERS.map(([code, name]) => mk(`border-${code.toLowerCase()}`, "border", `Berbatasan dengan ${name}`, (c) => c.borders.includes(code))),
  mk("size-big", "size", "Luasnya lebih dari 1 juta km²", (c) => c.area > 1_000_000),
  mk("size-huge", "size", "Luasnya lebih dari 2 juta km²", (c) => c.area > 2_000_000),
  mk("size-small", "size", "Luasnya kurang dari 100.000 km²", (c) => c.area < 100_000),
  mk("size-tiny", "size", "Luasnya kurang dari 50.000 km²", (c) => c.area < 50_000),
  mk("hemi-utara", "hemi", "Terletak di belahan utara", (c) => c.lat > 0),
  mk("hemi-selatan", "hemi", "Terletak di belahan selatan", (c) => c.lat < 0),
];

// Huruf awal hanya dipakai kalau negaranya cukup banyak; kalau tidak, sel
// gabungan hampir pasti kosong dan soal cuma diulang terus.
for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
  const names = COUNTRIES.filter((c) => c.name.startsWith(letter)).length;
  const capitals = COUNTRIES.filter((c) => c.capital.startsWith(letter)).length;
  if (names >= 7) list.push(mk(`name-${letter.toLowerCase()}`, "name", `Namanya diawali huruf ${letter}`, (c) => c.name.startsWith(letter)));
  if (capitals >= 7) list.push(mk(`capital-${letter.toLowerCase()}`, "capital", `Ibu kotanya diawali huruf ${letter}`, (c) => c.capital.startsWith(letter)));
}

export const CRITERIA: readonly Criterion[] = list;
export const CRITERIA_BY_ID = new Map(CRITERIA.map((c) => [c.id, c]));

const byGroup = new Map<Group, Criterion[]>();
for (const c of CRITERIA) {
  const group = byGroup.get(c.group) ?? [];
  group.push(c);
  byGroup.set(c.group, group);
}
const GROUPS = [...byGroup.keys()];

const shuffle = <T,>(a: readonly T[], rand: () => number): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.max(0, Math.floor(rand() * (i + 1))));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export const labelOf = (id: string) => CRITERIA_BY_ID.get(id)?.label ?? "";

/** Apakah satu negara memenuhi satu kriteria. */
export const fitsCriterion = (id: string, code: string) => CRITERIA_BY_ID.get(id)?.codes.includes(code) ?? false;

/** Semua negara yang memenuhi kriteria baris `ri` DAN kolom `ci`. */
export function cellAnswers(r: Riddle, ri: number, ci: number): string[] {
  const row = CRITERIA_BY_ID.get(r.rows[ri]);
  const col = CRITERIA_BY_ID.get(r.cols[ci]);
  if (!row || !col) return [];
  const inCol = new Set(col.codes);
  return row.codes.filter((code) => inCol.has(code));
}

export function validAnswer(r: Riddle, ri: number, ci: number, code: string): boolean {
  const row = CRITERIA_BY_ID.get(r.rows[ri]);
  const col = CRITERIA_BY_ID.get(r.cols[ci]);
  return !!row && !!col && row.codes.includes(code) && col.codes.includes(code);
}

/**
 * Satu jawaban lengkap: 9 kode negara berbeda (indeks = baris * 3 + kolom).
 * Dipakai generator untuk memastikan soal benar-benar bisa diselesaikan.
 */
export function solveRiddle(r: Riddle): string[] | null {
  const cands = Array.from({ length: CELLS }, (_, i) => cellAnswers(r, Math.floor(i / 3), i % 3));
  const order = cands.map((_, i) => i).sort((a, b) => cands[a].length - cands[b].length);
  const used = new Set<string>();
  const out: string[] = Array(CELLS).fill("");

  const dfs = (k: number): boolean => {
    if (k === CELLS) return true;
    const cell = order[k];
    for (const code of cands[cell]) {
      if (used.has(code)) continue;
      used.add(code);
      out[cell] = code;
      if (dfs(k + 1)) return true;
      used.delete(code);
      out[cell] = "";
    }
    return false;
  };

  return dfs(0) ? out : null;
}

/** Soal sah: 6 kriteria berbeda + tiap sel punya >= 2 jawaban + ada solusi lengkap. */
export function isRiddleValid(r: Riddle): boolean {
  if (!r || !Array.isArray(r.rows) || !Array.isArray(r.cols) || r.rows.length !== 3 || r.cols.length !== 3) return false;
  const ids = [...r.rows, ...r.cols];
  if (!ids.every((id) => typeof id === "string" && CRITERIA_BY_ID.has(id))) return false;
  if (new Set(ids).size !== ids.length) return false;
  for (let i = 0; i < CELLS; i++) {
    if (cellAnswers(r, Math.floor(i / 3), i % 3).length < PER_CELL_MIN) return false;
  }
  return solveRiddle(r) !== null;
}

const pickId = (group: Group, rand: () => number): string => {
  const options = byGroup.get(group) ?? [];
  const i = Math.min(options.length - 1, Math.max(0, Math.floor(rand() * options.length)));
  return options[i].id;
};

/** Cadangan kalau pengacakan gagal terus (harus tetap sah; diuji di tests/test-georiddle.ts). */
const FALLBACKS: Riddle[] = [
  { rows: ["region-eropa", "land", "size-small"], cols: ["name-m", "capital-a", "hemi-utara"] },
  { rows: ["region-amerika", "coast", "size-small"], cols: ["name-a", "capital-s", "hemi-selatan"] },
];

/**
 * Soal acak yang dijamin sah: 3 kriteria baris + 3 kriteria kolom dari kelompok
 * berbeda, tiap sel >= 2 jawaban, dan selalu ada 9 negara berbeda untuk mengisi grid.
 */
export function newGeoRiddle(rand = Math.random): Riddle {
  for (let attempt = 0; attempt < 800; attempt++) {
    const groups = shuffle(GROUPS, rand);
    if (groups.length < 6) break;
    const rows = [pickId(groups[0], rand), pickId(groups[1], rand), pickId(groups[2], rand)] as Riddle["rows"];
    const cols = [pickId(groups[3], rand), pickId(groups[4], rand), pickId(groups[5], rand)] as Riddle["cols"];
    const riddle: Riddle = { rows, cols };
    if (isRiddleValid(riddle)) return riddle;
  }
  return FALLBACKS.find(isRiddleValid) ?? FALLBACKS[0];
}

/** Satu tebakan pemain: [indeks sel 0..8, kode negara], urut kronologis. */
export type Move = [number, string];
/** Tebakan terbanyak dalam satu ronde: 9 benar + (SPARE + 1) salah. */
export const MAX_MOVES = CELLS + SPARE + 1;

export type Played = { filled: (string | null)[]; wrongs: number; won: boolean; lost: boolean };

/**
 * Putar ulang tebakan dengan aturan yang sama dengan komponen: sel harus masih kosong, negara yang
 * sudah ada di grid tidak bisa ditebak lagi, salah menambah `wrongs`, ronde berhenti saat menang
 * (9 sel terisi) atau kalah (wrongs > SPARE). null = rekaman mustahil (mis. tebakan setelah selesai).
 */
export function playMoves(r: Riddle, moves: readonly Move[]): Played | null {
  const filled: (string | null)[] = Array(CELLS).fill(null);
  const used = new Set<string>();
  let wrongs = 0;
  for (const [cell, code] of moves) {
    if (used.size === CELLS || wrongs > SPARE) return null;
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS || filled[cell] !== null) return null;
    if (!byCode.has(code) || used.has(code)) return null;
    if (validAnswer(r, Math.floor(cell / 3), cell % 3, code)) {
      filled[cell] = code;
      used.add(code);
    } else wrongs++;
  }
  return { filled, wrongs, won: used.size === CELLS, lost: wrongs > SPARE };
}

/** Rekaman tebakan dari data tak tepercaya; null bila bentuknya salah. */
export function readMoves(raw: unknown): Move[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_MOVES) return null;
  for (const m of raw) {
    if (!Array.isArray(m) || m.length !== 2 || typeof m[0] !== "number" || typeof m[1] !== "string" || m[1].length > 8) return null;
  }
  return raw as Move[];
}

const readRiddle = (raw: unknown): Riddle | null => {
  const s = raw as Partial<Riddle> | null;
  if (!s || !Array.isArray(s.rows) || !Array.isArray(s.cols) || s.rows.length !== 3 || s.cols.length !== 3) return null;
  const rows = s.rows as unknown[];
  const cols = s.cols as unknown[];
  if (![...rows, ...cols].every((id) => typeof id === "string" && CRITERIA_BY_ID.has(id))) return null;
  return { rows: rows as Riddle["rows"], cols: cols as Riddle["cols"] };
};

/** Soal sah dari server / localStorage (view ronde tersegel). */
export const isRiddle = (v: unknown): v is Riddle => {
  const r = readRiddle(v);
  return !!r && isRiddleValid(r);
};

/** Soal ronde dari seed (server; klien hanya untuk tiket lokal). */
export const riddleFromSeed = (seed: Seed): Riddle => newGeoRiddle(rng(seed));

/** Umpan balik satu isian. `solution` = contoh jawaban lengkap, hanya saat kalah. */
export type RiddleF = { ok: boolean; rowOk: boolean; colOk: boolean; won: boolean; done: boolean; solution?: string[] };

export const isMove = (m: unknown): m is Move =>
  Array.isArray(m) && m.length === 2 && Number.isInteger(m[0]) && m[0] >= 0 && m[0] < CELLS && typeof m[1] === "string" && byCode.has(m[1]);

export const isRiddleF = (f: unknown): f is RiddleF => {
  const x = f as RiddleF | null;
  return (
    typeof x === "object" &&
    x !== null &&
    [x.ok, x.rowOk, x.colOk, x.won, x.done].every((b) => typeof b === "boolean") &&
    (x.solution === undefined || (Array.isArray(x.solution) && x.solution.length === CELLS && x.solution.every((c) => typeof c === "string")))
  );
};

/**
 * Ronde Geo Riddle tersegel. Langkah = [sel, kode negara]; server memutar ulang semua langkah (playMoves)
 * sehingga sel terisi / negara terpakai / langkah setelah selesai ditolak. Menang = 9 sel terisi -> skor 1,
 * best = jumlah salah.
 */
export const GEORIDDLE: Verifier = {
  mode: "add",
  dailyCap: 60,
  sealed: {
    view: (seed) => riddleFromSeed(seed),
    maxMoves: MAX_MOVES,
    minStepMs: MIN_MS_PER_GUESS,
    step(seed, _opt, moves, move) {
      if (!isMove(move)) return null;
      const r = riddleFromSeed(seed);
      const before = playMoves(r, moves as Move[]);
      const after = playMoves(r, [...(moves as Move[]), move]);
      if (!before || !after) return null;
      const [cell, code] = move;
      const done = after.won || after.lost;
      const f: RiddleF = {
        ok: after.wrongs === before.wrongs,
        rowOk: fitsCriterion(r.rows[Math.floor(cell / 3)], code),
        colOk: fitsCriterion(r.cols[cell % 3], code),
        won: after.won,
        done,
        ...(after.lost ? { solution: solveRiddle(r) ?? [] } : {}),
      };
      return { feedback: f, done };
    },
  },
  // data = { opt, moves } dari token tersegel (langkah sudah dinilai server).
  verify(data, ctx) {
    if (typeof data !== "object" || data === null) return null;
    const moves = readMoves((data as { moves?: unknown }).moves);
    if (!moves) return null;
    const r = playMoves(riddleFromSeed(ctx.seed), moves);
    if (!r || (!r.won && !r.lost)) return null;
    return r.won ? { score: 1, best: r.wrongs } : { score: 0 };
  },
};

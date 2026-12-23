"use client";

import { Suspense, useLayoutEffect, useState, type ComponentType } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { isGame } from "@/lib/leaderboard";
import { GAME_LIST, isGameId, type GameId } from "@/lib/game-list";
import { store } from "@/lib/storage";
import BluePuzzle from "./BluePuzzle";
import Game2048 from "./Game2048";
import { Leaderboard, RankNotice, UsernamePrompt } from "./Leaderboard";

// ponytail: Furdle membawa lib/words.ts (95 KB kamus) dan Block Blast/Minesweeper
// jarang dipakai. Muat hanya saat pemain benar-benar membukannya, bukan tiap
// pengunjung halaman utama.
const Furdle = dynamic(() => import("./Furdle"), { ssr: false });
const BlockBlast = dynamic(() => import("./BlockBlast"), { ssr: false });
const Minesweeper = dynamic(() => import("./Minesweeper"), { ssr: false });
const Sudoku = dynamic(() => import("./Sudoku"), { ssr: false });
const Multidle = dynamic(() => import("./Multidle"), { ssr: false });
const SpellBee = dynamic(() => import("./SpellBee"), { ssr: false });
const Weaver = dynamic(() => import("./Weaver"), { ssr: false });
const Waffle = dynamic(() => import("./Waffle"), { ssr: false });
const Squares = dynamic(() => import("./Squares"), { ssr: false });
const Combinations = dynamic(() => import("./Combinations"), { ssr: false });
const Connect = dynamic(() => import("./Connect"), { ssr: false });
const Phrazle = dynamic(() => import("./Phrazle"), { ssr: false });
const Strands = dynamic(() => import("./Strands"), { ssr: false });
const Krillion = dynamic(() => import("./Krillion"), { ssr: false });
const CloseWord = dynamic(() => import("./CloseWord"), { ssr: false });
const Crosswordle = dynamic(() => import("./Crosswordle"), { ssr: false });
const WordSearch = dynamic(() => import("./WordSearch"), { ssr: false });
const Unwordle = dynamic(() => import("./Unwordle"), { ssr: false });
const Mothshot = dynamic(() => import("./Mothshot"), { ssr: false });
const Numberle = dynamic(() => import("./Numberle"), { ssr: false });
const Worldle = dynamic(() => import("./Worldle"), { ssr: false });
const Globle = dynamic(() => import("./Globle"), { ssr: false });
const Flagle = dynamic(() => import("./Flagle"), { ssr: false });
const GeoRiddle = dynamic(() => import("./GeoRiddle"), { ssr: false });
const Townle = dynamic(() => import("./Townle"), { ssr: false });
const GeoGuesser = dynamic(() => import("./GeoGuesser"), { ssr: false });
const Solitaire = dynamic(() => import("./Solitaire"), { ssr: false });
const SnowRider = dynamic(() => import("./SnowRider"), { ssr: false });
const DriftBoss = dynamic(() => import("./DriftBoss"), { ssr: false });
const FlappyRupiah = dynamic(() => import("./FlappyRupiah"), { ssr: false });
const Ishihara = dynamic(() => import("./Ishihara"), { ssr: false });
const WarnaBeda = dynamic(() => import("./WarnaBeda"), { ssr: false });
const Cryptarithm = dynamic(() => import("./Cryptarithm"), { ssr: false });
const Tetris = dynamic(() => import("./Tetris"), { ssr: false });
const Snake = dynamic(() => import("./Snake"), { ssr: false });
const BlockBreaker = dynamic(() => import("./BlockBreaker"), { ssr: false });
const PacMan = dynamic(() => import("./PacMan"), { ssr: false });
const MemoryGame = dynamic(() => import("./MemoryGame"), { ssr: false });
const TicTacGo = dynamic(() => import("./TicTacGo"), { ssr: false });
const ColorTiles = dynamic(() => import("./ColorTiles"), { ssr: false });
const GardenGnomes = dynamic(() => import("./GardenGnomes"), { ssr: false });
const DinoRun = dynamic(() => import("./DinoRun"), { ssr: false });
const SpaceInvaders = dynamic(() => import("./SpaceInvaders"), { ssr: false });
const ConnectFour = dynamic(() => import("./ConnectFour"), { ssr: false });
const Puzzle15 = dynamic(() => import("./Puzzle15"), { ssr: false });
const Simon = dynamic(() => import("./Simon"), { ssr: false });
const GeoTimeline = dynamic(() => import("./GeoTimeline"), { ssr: false });
const Blocade = dynamic(() => import("./Blocade"), { ssr: false });
const SizeMatch = dynamic(() => import("./SizeMatch"), { ssr: false });
const ColorMatch = dynamic(() => import("./ColorMatch"), { ssr: false });
const Word500 = dynamic(() => import("./Word500"), { ssr: false });

// Daftar, nama, dan urutan game ada di lib/game-list.ts; di sini cuma
// pemetaan id -> komponen. Record<GameId, ...> memaksa setiap game baru di
// daftar punya komponennya. onBoard: untuk game yang modenya punya papan peringkat sendiri (Globle).
const COMPONENTS: Record<GameId, ComponentType<{ onBoard?: (game: string | null) => void }>> = {
  tetris: Tetris,
  snake: Snake,
  blockbreaker: BlockBreaker,
  pacman: PacMan,
  memory: MemoryGame,
  tictacgo: TicTacGo,
  colortiles: ColorTiles,
  gardengnomes: GardenGnomes,
  dinorun: DinoRun,
  spaceinvaders: SpaceInvaders,
  connectfour: ConnectFour,
  puzzle15: Puzzle15,
  simon: Simon,
  geotimeline: GeoTimeline,
  blocade: Blocade,
  sizematch: SizeMatch,
  colormatch: ColorMatch,
  word500: Word500,
  flappyrupiah: FlappyRupiah,
  ishihara: Ishihara,
  warnabeda: WarnaBeda,
  cryptarithm: Cryptarithm,
  worldle: Worldle,
  globle: Globle,
  flagle: Flagle,
  georiddle: GeoRiddle,
  townle: Townle,
  geoguesser: GeoGuesser,
  solitaire: Solitaire,
  snowrider: SnowRider,
  driftboss: DriftBoss,
  numberle: Numberle,
  mothshot: Mothshot,
  wordsearch: WordSearch,
  unwordle: Unwordle,
  krillion: Krillion,
  closeword: CloseWord,
  spellbee: SpellBee,
  connect: Connect,
  squares: Squares,
  combinations: Combinations,
  phrazle: Phrazle,
  waffle: Waffle,
  crosswordle: Crosswordle,
  strands: Strands,
  multidle: Multidle,
  weaver: Weaver,
  sudoku: Sudoku,
  furdle: Furdle,
  game2048: Game2048,
  bluepuzzle: BluePuzzle,
  blockblast: BlockBlast,
  minesweeper: Minesweeper,
};

const Puzzle = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className="size-5" aria-hidden>
    {/* Satu keping jigsaw: badan kotak dengan tonjolan di atas dan kanan. */}
    <path d="M4 8.4h4.5a2.2 2.2 0 1 1 3 0H16v3.5a2.2 2.2 0 1 1 0 3v4.1H4Z" />
  </svg>
);

/** Tombol bulat kiri bawah: ke halaman semua game. */
function GamesButton() {
  return (
    <Link
      href="/games"
      title="Semua game"
      aria-label="Semua game"
      // Ukuran & bentuk disamakan dengan tombol bulat lain di halaman
      // (pengalih tema, pengalih mode hitung).
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 grid size-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] shadow-lg transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
    >
      <Puzzle />
    </Link>
  );
}

// Game yang terbuka = ?game=<id> di URL, jadi bisa dibagikan dan dibuka dari
// kartu di /games. useSearchParams membuat bagian ini dirender di klien saja
// (halaman "/" tetap statis); Suspense membatasi efeknya ke GameDock -- HTML
// statis cuma berisi tombol bulatnya (fallback).
export default function GameDock() {
  return (
    <Suspense fallback={<GamesButton />}>
      <Dock />
    </Suspense>
  );
}

function Dock() {
  const params = useSearchParams();
  const raw = params.get("game");
  const id = isGameId(raw) ? raw : null;
  const Comp = id ? COMPONENTS[id] : null;
  const [board, setBoard] = useState<string | null>(null);
  const [rename, setRename] = useState(false);
  const [modeBoard, setModeBoard] = useState<string | null>(null);
  const ranked = modeBoard ?? id;

  // Halaman perlu tahu ada game yang jalan supaya jam flip mengecil dan
  // dekorasi dilepas. Lewat atribut di <html> saja: page.tsx tetap komponen
  // server. Layout effect = sebelum paint, jadi halaman tidak sempat tampil
  // sekali dengan tata letak lama.
  //
  // Kartu Dordle..Sedecordle membawa &mode=<0..3>: tulis ke kunci yang dibaca
  // Multidle saat mount (efek biasa, jadi berjalan setelah layout effect ini),
  // lalu buang dari URL supaya ganti mode di dalam game tidak bertabrakan
  // dengan URL yang basi.
  const mode = params.get("mode");
  useLayoutEffect(() => {
    if (id === "multidle" && mode !== null && /^[0-3]$/.test(mode)) {
      store.set("multidle-mode", mode);
    }
    if (mode !== null) {
      const url = new URL(window.location.href);
      url.searchParams.delete("mode");
      window.history.replaceState(null, "", url);
    }
  }, [id, mode]);

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-game", !!id);
    return () => document.documentElement.removeAttribute("data-game");
  }, [id]);

  // Tutup game: kembali ke "/" tanpa query. replaceState ikut diketahui
  // router Next, jadi useSearchParams di atas langsung ikut berubah.
  const close = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("game");
    url.searchParams.delete("mode");
    window.history.replaceState(null, "", url);
  };

  return (
    <>
      {id && Comp && (
        <div className="relative z-10 mt-6 flex justify-center pb-24">
          <div className="flex flex-col items-center gap-4">
            <div className="flex w-[min(94vw,480px)] items-center justify-between text-[var(--dim)]">
              <Link
                // Hash = tab kategori game ini (dibaca GamesGrid).
                href={`/games#${GAME_LIST.find((g) => g.id === id)!.cat}`}
                title="Semua game"
                aria-label="Semua game"
                className="-ml-1.5 grid size-8 place-items-center rounded-full transition-colors hover:bg-[var(--line)] hover:text-[var(--fg)]"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
                  <path d="M19 12H5M11 6l-6 6 6 6" />
                </svg>
              </Link>
              <button
                type="button"
                onClick={close}
                title="Tutup game"
                aria-label="Tutup game"
                className="-mr-1.5 grid size-8 place-items-center rounded-full transition-colors hover:bg-[var(--line)] hover:text-[var(--fg)]"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="size-5">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <Comp key={id} onBoard={setModeBoard} />
            {isGame(ranked) && (
              <>
                <RankNotice game={ranked} onRename={() => setRename(true)} />
                <button
                  type="button"
                  onClick={() => setBoard((b) => (b === id ? null : id))}
                  className="text-xs text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]"
                >
                  {board === id ? "Tutup peringkat" : "Lihat peringkat"}
                </button>
                {board === id && <Leaderboard game={ranked} onRename={() => setRename(true)} />}
              </>
            )}
          </div>
        </div>
      )}
      {/* Nama pemain ditanyakan hanya saat game terbuka (kalau belum pernah dibuat). */}
      {id && <UsernamePrompt forceOpen={rename} onClose={() => setRename(false)} />}
      <GamesButton />
    </>
  );
}

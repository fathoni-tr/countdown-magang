"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import BluePuzzle from "./BluePuzzle";
import Game2048 from "./Game2048";
import { Leaderboard, UsernamePrompt } from "./Leaderboard";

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

// Urutan siklus tombol puzzle (lihat GAMES di bawah).
const GAMES = [
  { name: "Furdle", Comp: Furdle, lb: "furdle" },
  { name: "2048", Comp: Game2048, lb: "game2048" },
  { name: "Blue Puzzle", Comp: BluePuzzle, lb: "bluepuzzle" },
  { name: "Block Blast", Comp: BlockBlast, lb: "blockblast" },
  { name: "Minesweeper", Comp: Minesweeper },
  { name: "Sudoku", Comp: Sudoku, lb: "sudoku" },
  { name: "Dordle / Quordle / Octordle / Sedecordle", Comp: Multidle, lb: "multidle" },
  { name: "SpellBee", Comp: SpellBee, lb: "spellbee" },
  { name: "Combinations", Comp: Combinations, lb: "combinations" },
  { name: "Weaver", Comp: Weaver, lb: "weaver" },
  { name: "Strands", Comp: Strands, lb: "strands" },
  { name: "Krillion", Comp: Krillion, lb: "krillion" },
  { name: "CloseWord", Comp: CloseWord, lb: "closeword" },
  { name: "Crosswordle", Comp: Crosswordle, lb: "crosswordle" },
  { name: "Waffle", Comp: Waffle, lb: "waffle" },
  { name: "Squares", Comp: Squares, lb: "squares" },
  { name: "Phrazle", Comp: Phrazle, lb: "phrazle" },
  { name: "Connect Game", Comp: Connect, lb: "connect" },
] as readonly { name: string; Comp: React.ComponentType; lb?: string }[];

const OFF = -1;

const Puzzle = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className="size-5" aria-hidden>
    {/* Satu keping jigsaw: badan kotak dengan tonjolan di atas dan kanan. */}
    <path d="M4 8.4h4.5a2.2 2.2 0 1 1 3 0H16v3.5a2.2 2.2 0 1 1 0 3v4.1H4Z" />
  </svg>
);

export default function GameDock() {
  const [i, setI] = useState(OFF);
  const [board, setBoard] = useState(false);
  const [rename, setRename] = useState(false);
  const active = GAMES[i];

  // Bersihkan penanda kalau komponennya dilepas.
  useEffect(() => () => document.documentElement.removeAttribute("data-game"), []);

  // Halaman perlu tahu ada game yang jalan supaya jam flip mengecil dan
  // dekorasi dilepas. Lewat atribut di <html> saja: page.tsx tetap komponen
  // server, tidak perlu context atau prop drilling.
  //
  // Atribut dipasang di sini, bukan di useEffect: kalau menunggu effect,
  // browser menata ulang halaman sekali dengan gaya lama lalu sekali lagi
  // setelah atributnya berubah -- dua kali kerja tiap kali ganti game.
  const [menu, setMenu] = useState(false);
  const pick = (v: number) => {
    document.documentElement.toggleAttribute("data-game", v !== OFF);
    setI(v);
    setBoard(false);
    setMenu(false);
  };
  const label = "Pilih game";
  return (
    <>
      {active && (
        <div className="relative z-10 mt-6 flex justify-center pb-24">
          <div className="flex flex-col items-center gap-4">
            <active.Comp key={i} />
            {active.lb && (
              <>
                <button
                  type="button"
                  onClick={() => setBoard((b) => !b)}
                  className="text-xs text-[var(--dim)] underline underline-offset-4 hover:text-[var(--fg)]"
                >
                  {board ? "Tutup peringkat" : "Lihat peringkat"}
                </button>
                {board && <Leaderboard game={active.lb} onRename={() => setRename(true)} />}
              </>
            )}
          </div>
        </div>
      )}

      {menu && (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-4 z-40 flex max-h-[70vh] w-56 flex-col gap-1 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--card)] p-2 text-sm shadow-2xl">
          {GAMES.map((g, k) => (
            <button
              key={g.name}
              type="button"
              onClick={() => pick(k)}
              className={
                "rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--line)] " +
                (k === i ? "text-[var(--accent)]" : "text-[var(--fg)]")
              }
            >
              {g.name}
            </button>
          ))}
          {active && (
            <button type="button" onClick={() => pick(OFF)} className="rounded-lg px-3 py-2 text-left text-[var(--dim)] hover:bg-[var(--line)]">
              Tutup game
            </button>
          )}
        </div>
      )}
      <UsernamePrompt forceOpen={rename} onClose={() => setRename(false)} />

      <button
        type="button"
        onClick={() => setMenu((m) => !m)}
        title={label}
        aria-label={label}
        // Ukuran & bentuk disamakan dengan tombol bulat lain di halaman
        // (pengalih tema, pengalih mode hitung).
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 grid size-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--fg)] shadow-lg transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        <Puzzle />
      </button>
    </>
  );
}

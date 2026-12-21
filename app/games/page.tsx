import type { Metadata } from "next";
import Link from "next/link";
import { GamesGrid } from "@/components/games/GamesGrid";
import { AnimatedThemeToggler } from "@/components/magicui/animated-theme-toggler";
import { GAME_LIST } from "@/lib/game-list";
import { HEADING, SITE_NAME } from "@/lib/seo";

const TITLE = `Semua Game — ${SITE_NAME}`;
const DESCRIPTION = `${GAME_LIST.length} mini game gratis buat teman-teman magang, dibagi lima kategori: game kata (Furdle, Dordle sampai Sedecordle, SpellBee, Connect, Strands), game geografi (Worldle, Globle, Flagle, Townle), matematika & logika (Sudoku, 2048, Numberle, Cryptarithm, Connect Four, Tic-Tac-Go, Memory, Puzzle 15), arkade (Tetris, Snake, PAC-MAN, Block Breaker, Space Invaders, Dino Run, Flappy Rupiah bertema chart USD/IDR), dan lainnya (Block Blast, Minesweeper, Solitaire, Simon, Tes Buta Warna, Warna Beda). Lengkap dengan papan peringkat.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/games" },
  openGraph: {
    type: "website",
    url: "/games",
    siteName: SITE_NAME,
    locale: "id_ID",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function GamesPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-7xl px-4 pb-16 pt-6 sm:px-6">
      <AnimatedThemeToggler className="fixed right-4 top-4 z-10" />

      <header className="mb-6 flex flex-col gap-3 pr-12 sm:mb-8">
        <Link href="/" className="w-fit text-sm text-[var(--dim)] transition-colors hover:text-[var(--accent)]">
          ← Kembali ke hitung mundur
        </Link>
        <h1 className="font-display text-2xl uppercase tracking-[0.14em] text-[var(--fg)] sm:text-3xl">Semua Game</h1>
        <div className="text-sm text-[var(--dim)]">
          {GAME_LIST.length} mini game untuk mengisi jeda magang di {HEADING}. Pilih satu, skor terbaik masuk papan peringkat.
        </div>
      </header>

      <GamesGrid />
    </main>
  );
}

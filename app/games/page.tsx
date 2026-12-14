import type { Metadata } from "next";
import Link from "next/link";
import { GameArt } from "@/components/games/GameArt";
import { UsernamePrompt } from "@/components/games/Leaderboard";
import { AnimatedThemeToggler } from "@/components/magicui/animated-theme-toggler";
import { GAME_LIST, gameHref } from "@/lib/game-list";
import { HEADING, SITE_NAME } from "@/lib/seo";

const TITLE = `Semua Game — ${SITE_NAME}`;
const DESCRIPTION = `${GAME_LIST.length} mini game gratis buat teman-teman magang: Wordle bahasa Indonesia (Furdle), Dordle sampai Sedecordle, SpellBee, Connect, Strands, Sudoku, 2048, Block Blast, Minesweeper, dan lainnya. Lengkap dengan papan peringkat.`;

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

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {GAME_LIST.map((g, k) => (
          <li key={`${g.id}-${"mode" in g ? g.mode : ""}`}>
            <Link
              href={gameHref(g)}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] text-left transition-[translate,box-shadow,border-color] duration-200 ease-out hover:-translate-y-1 hover:border-[var(--accent)] hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div className="relative aspect-[16/10] w-full" style={{ background: g.color }}>
                <GameArt id={g.id} mode={"mode" in g ? g.mode : undefined} />
                {/* Kartu pertama = game terbaru di daftar. */}
                {k === 0 && (
                  <span className="absolute left-2 top-2 rounded-full bg-[#ef4444] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                    Baru
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
                <h2 className="text-sm font-bold leading-tight text-[var(--fg)] sm:text-base">{g.name}</h2>
                <div className="line-clamp-2 text-xs leading-snug text-[var(--dim)] sm:text-sm">{g.desc}</div>
                <span className="mt-auto pt-2">
                  <span className="inline-block rounded-full border-2 border-[var(--accent)] px-4 py-1 text-xs font-bold uppercase tracking-widest text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-[var(--bg)]">
                    Main
                  </span>
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Kunjungan pertama: minta nama pemain di sini juga, sebelum main. */}
      <UsernamePrompt />
    </main>
  );
}

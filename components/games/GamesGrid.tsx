"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { GameArt } from "./GameArt";
import { CATS, GAME_LIST, gameHref, type GameCat } from "@/lib/game-list";

const isCat = (v: string): v is GameCat => CATS.some((c) => c.id === v);

/** Tab kategori + kartu game. Tab aktif disimpan di hash (#geo) supaya bisa dibagikan. */
export function GamesGrid() {
  const [cat, setCat] = useState<GameCat>("word");

  useEffect(() => {
    const h = window.location.hash.slice(1);
    // Hash baru terbaca di klien; halaman tetap statis.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isCat(h)) setCat(h);
  }, []);

  const pick = (c: GameCat) => {
    setCat(c);
    window.history.replaceState(null, "", `#${c}`);
  };

  return (
    <>
      <div
        role="tablist"
        aria-label="Kategori game"
        className="mb-6 flex flex-wrap justify-center gap-2 border-y border-[var(--line)] py-4 sm:gap-3"
      >
        {CATS.map((c) => {
          const on = c.id === cat;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => pick(c.id)}
              className={
                "rounded-xl border-2 px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors sm:px-6 sm:text-sm " +
                (on
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)] shadow-lg"
                  : "border-[var(--line)] bg-[var(--card)] text-[var(--dim)] hover:border-[var(--accent)] hover:text-[var(--fg)]")
              }
            >
              {c.label}
            </button>
          );
        })}
      </div>

      {/* Semua kartu tetap ada di HTML (baik untuk pencarian); tab cuma menyembunyikan.
          Pembungkus <div> dipakai supaya atribut hidden tidak kalah oleh kelas grid. */}
      {CATS.map((c) => (
        <div key={c.id} hidden={c.id !== cat}>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {GAME_LIST.filter((g) => g.cat === c.id).map((g) => (
              <li key={`${g.id}-${"mode" in g ? g.mode : ""}`}>
                <Link
                  href={gameHref(g)}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] text-left transition-[translate,box-shadow,border-color] duration-200 ease-out hover:-translate-y-1 hover:border-[var(--accent)] hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  <div
                    className="relative aspect-[16/10] w-full"
                    style={{ background: g.color }}
                  >
                    <GameArt
                      id={g.id}
                      mode={"mode" in g ? g.mode : undefined}
                    />
                    {/* Kartu pertama di daftar = game terbaru. */}
                    {g === GAME_LIST[0] && (
                      <span className="absolute right-2 top-2 rounded-full bg-[#ef4444] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                        Baru
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
                    <h2 className="text-sm font-bold leading-tight text-[var(--fg)] sm:text-base">
                      {g.name}
                    </h2>
                    <div className="line-clamp-2 text-xs leading-snug text-[var(--dim)] sm:text-sm">
                      {g.desc}
                    </div>
                    <span className="mt-auto pt-3">
                      <span className="block rounded-xl border-2 border-[var(--accent)] py-1.5 text-center text-xs font-bold uppercase tracking-widest text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-[var(--bg)]">
                        Main
                      </span>
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

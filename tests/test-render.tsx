// Cek semua komponen game bisa di-import dan dirender (SSR) tanpa crash.
// Efek klien (canvas/localStorage) tidak jalan di sini, tapi error import-time
// dan render awal ketahuan tanpa perlu membuka browser.
import { renderToString } from "react-dom/server";
import { createElement, type ComponentType } from "react";

const GAMES: Record<string, () => Promise<{ default: ComponentType }>> = {
  geotimeline: () => import("../components/games/GeoTimeline"),
  blocade: () => import("../components/games/Blocade"),
  sizematch: () => import("../components/games/SizeMatch"),
  colormatch: () => import("../components/games/ColorMatch"),
  word500: () => import("../components/games/Word500"),
  blockblast: () => import("../components/games/BlockBlast"),
  bluepuzzle: () => import("../components/games/BluePuzzle"),
  closeword: () => import("../components/games/CloseWord"),
  combinations: () => import("../components/games/Combinations"),
  connect: () => import("../components/games/Connect"),
  cryptarithm: () => import("../components/games/Cryptarithm"),
  crosswordle: () => import("../components/games/Crosswordle"),
  driftboss: () => import("../components/games/DriftBoss"),
  flagle: () => import("../components/games/Flagle"),
  flappyrupiah: () => import("../components/games/FlappyRupiah"),
  furdle: () => import("../components/games/Furdle"),
  game2048: () => import("../components/games/Game2048"),
  geoguesser: () => import("../components/games/GeoGuesser"),
  georiddle: () => import("../components/games/GeoRiddle"),
  globle: () => import("../components/games/Globle"),
  ishihara: () => import("../components/games/Ishihara"),
  krillion: () => import("../components/games/Krillion"),
  minesweeper: () => import("../components/games/Minesweeper"),
  mothshot: () => import("../components/games/Mothshot"),
  multidle: () => import("../components/games/Multidle"),
  numberle: () => import("../components/games/Numberle"),
  phrazle: () => import("../components/games/Phrazle"),
  snowrider: () => import("../components/games/SnowRider"),
  solitaire: () => import("../components/games/Solitaire"),
  spellbee: () => import("../components/games/SpellBee"),
  squares: () => import("../components/games/Squares"),
  strands: () => import("../components/games/Strands"),
  sudoku: () => import("../components/games/Sudoku"),
  townle: () => import("../components/games/Townle"),
  unwordle: () => import("../components/games/Unwordle"),
  waffle: () => import("../components/games/Waffle"),
  warnabeda: () => import("../components/games/WarnaBeda"),
  weaver: () => import("../components/games/Weaver"),
  wordsearch: () => import("../components/games/WordSearch"),
  worldle: () => import("../components/games/Worldle"),
  tetris: () => import("../components/games/Tetris"),
  snake: () => import("../components/games/Snake"),
  blockbreaker: () => import("../components/games/BlockBreaker"),
  pacman: () => import("../components/games/PacMan"),
  memory: () => import("../components/games/MemoryGame"),
  tictacgo: () => import("../components/games/TicTacGo"),
  colortiles: () => import("../components/games/ColorTiles"),
  gardengnomes: () => import("../components/games/GardenGnomes"),
  dinorun: () => import("../components/games/DinoRun"),
  spaceinvaders: () => import("../components/games/SpaceInvaders"),
  connectfour: () => import("../components/games/ConnectFour"),
  puzzle15: () => import("../components/games/Puzzle15"),
  simon: () => import("../components/games/Simon"),
};

async function main() {
  let bad = 0;
  for (const [id, load] of Object.entries(GAMES)) {
    try {
      const m = await load();
      if (typeof m.default !== "function") throw new Error("default export bukan komponen");
      const html = renderToString(createElement(m.default));
      console.log(`ok  ${id.padEnd(12)} ${html.length} byte`);
    } catch (e) {
      bad++;
      console.log(`ERR ${id.padEnd(12)} ${String((e as Error).message).split("\n")[0]}`);
    }
  }
  console.log(bad ? `${bad} game gagal` : "semua game ter-render");
  process.exit(bad ? 1 : 0);
}

void main();

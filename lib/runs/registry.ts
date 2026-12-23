// Daftar verifier per game (satu file per game di ./games). Game tanpa verifier (null) = skornya ditolak.
import type { Verifier } from "./types";
import { verifier as flappyrupiah } from "./games/flappyrupiah";
import { verifier as ishihara } from "./games/ishihara";
import { verifier as warnabeda } from "./games/warnabeda";
import { verifier as cryptarithm } from "./games/cryptarithm";
import { verifier as furdle } from "./games/furdle";
import { verifier as multidle } from "./games/multidle";
import { verifier as spellbee } from "./games/spellbee";
import { verifier as sudoku } from "./games/sudoku";
import { verifier as bluepuzzle } from "./games/bluepuzzle";
import { verifier as game2048 } from "./games/game2048";
import { verifier as blockblast } from "./games/blockblast";
import { verifier as weaver } from "./games/weaver";
import { verifier as waffle } from "./games/waffle";
import { verifier as squares } from "./games/squares";
import { verifier as combinations } from "./games/combinations";
import { verifier as connect } from "./games/connect";
import { verifier as phrazle } from "./games/phrazle";
import { verifier as strands } from "./games/strands";
import { verifier as krillion } from "./games/krillion";
import { verifier as closeword } from "./games/closeword";
import { verifier as crosswordle } from "./games/crosswordle";
import { verifier as wordsearch } from "./games/wordsearch";
import { verifier as unwordle } from "./games/unwordle";
import { verifier as mothshot } from "./games/mothshot";
import { verifier as numberle } from "./games/numberle";
import { verifier as worldle } from "./games/worldle";
import { verifier as globle } from "./games/globle";
import { verifier as globleindo } from "./games/globleindo";
import { verifier as globlekab } from "./games/globlekab";
import { verifier as flagle } from "./games/flagle";
import { verifier as georiddle } from "./games/georiddle";
import { verifier as townle } from "./games/townle";
import { verifier as geoguesser } from "./games/geoguesser";
import { verifier as solitaire } from "./games/solitaire";
import { verifier as snowrider } from "./games/snowrider";
import { verifier as driftboss } from "./games/driftboss";
import { verifier as minesweeper } from "./games/minesweeper";
import { verifier as tetris } from "./games/tetris";
import { verifier as snake } from "./games/snake";
import { verifier as blockbreaker } from "./games/blockbreaker";
import { verifier as pacman } from "./games/pacman";
import { verifier as memory } from "./games/memory";
import { verifier as tictacgo } from "./games/tictacgo";
import { verifier as colortiles } from "./games/colortiles";
import { verifier as gardengnomes } from "./games/gardengnomes";
import { verifier as dinorun } from "./games/dinorun";
import { verifier as spaceinvaders } from "./games/spaceinvaders";
import { verifier as connectfour } from "./games/connectfour";
import { verifier as puzzle15 } from "./games/puzzle15";
import { verifier as simon } from "./games/simon";
import { verifier as geotimeline } from "./games/geotimeline";
import { verifier as blocade } from "./games/blocade";
import { verifier as sizematch } from "./games/sizematch";
import { verifier as colormatch } from "./games/colormatch";
import { verifier as word500 } from "./games/word500";

export const VERIFIERS: Record<string, Verifier | null> = {
  flappyrupiah,
  ishihara,
  warnabeda,
  cryptarithm,
  furdle,
  multidle,
  spellbee,
  sudoku,
  bluepuzzle,
  game2048,
  blockblast,
  weaver,
  waffle,
  squares,
  combinations,
  connect,
  phrazle,
  strands,
  krillion,
  closeword,
  crosswordle,
  wordsearch,
  unwordle,
  mothshot,
  numberle,
  worldle,
  globle,
  globleindo,
  globlekab,
  flagle,
  georiddle,
  townle,
  geoguesser,
  solitaire,
  snowrider,
  driftboss,
  minesweeper,
  tetris,
  snake,
  blockbreaker,
  pacman,
  memory,
  tictacgo,
  colortiles,
  gardengnomes,
  dinorun,
  spaceinvaders,
  connectfour,
  puzzle15,
  simon,
  geotimeline,
  blocade,
  sizematch,
  colormatch,
  word500,
};

// Entry point of the lazily loaded battle bundle (site/battle/battle.js, built by tools/build_battle.mjs).
import { BattleScreen } from './screen.js';
import { Catalog, BattleCore, chooseAction, rollRewards, Action, KIND, RESULT } from './core.js';

const BUILD = '9.15.0';
let screen = null;
const get = () => screen || (screen = new BattleScreen());

/** window.TVbattle: open / close / state, plus the engine pieces the tests drive. */
export const TVbattle = {
  version: BUILD,
  /** opts: { encounter, seed, difficulty: easy|normal|hard, auto, rewards:false, pace, onClose(result, rewards) } */
  open: (opts) => get().openBattle(opts),
  openPicker: (opts) => get().openPicker(opts || {}),
  close: () => screen && screen.close(),
  isOpen: () => !!(screen && screen.open),
  screen: () => screen,
  engine: { Catalog, BattleCore, chooseAction, rollRewards, Action, KIND, RESULT },
};
window.TVbattle = TVbattle;
export default TVbattle;

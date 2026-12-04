// Auto-party win-rate simulation (Godot tests/battle_test.gd _balance_bands): the party is driven by BattleAI,
// seeds 100..100+runs-1, at Normal for 300 runs per encounter, then Easy/Normal/Hard summed over 100 runs.
// Usage: node tools/battle_sim.mjs [runs]
import fs from 'fs';
import { Catalog, BattleCore, RESULT } from '../battle_src/core.js';
const data = JSON.parse(fs.readFileSync(new URL('../site/data/battle.json', import.meta.url)));
const cat = new Catalog(data);
function winRate(id, runs, diff) {
  const enc = cat.encounter(id); let wins = 0, turns = 0;
  for (let i = 0; i < runs; i++) {
    const c = new BattleCore(cat); c.setup(enc, 100 + i, diff); c.start();
    for (let g = 0; !c.isOver() && g < 1000; g++) c.autoAct();
    if (c.result === RESULT.VICTORY) wins++; turns += c.turn_count;
  }
  return { rate: wins / runs, turns: turns / runs };
}
const bands = { frost_patrol: [0.85, 0.95], frost_ambush: [0.65, 0.80], inferno_pack: [0.45, 0.60], frost_colossus: [0.20, 0.35], frost_titan: [0.28, 0.45], inferno_harpwarden: [0.22, 0.40], abyss_queen: [0.18, 0.36],
  void_god: [0.14, 0.32], void_god_2: [0.14, 0.32], void_god_3: [0.14, 0.32], void_god_4: [0.14, 0.34], void_god_5: [0.14, 0.34], inferno_ashwing: [0.50, 0.68], inferno_rune_gaol: [0.45, 0.63] };
const runs = +process.argv[2] || 300; let ok = true; const report = {};
for (const [id, [lo, hi]] of Object.entries(bands)) {
  const { rate, turns } = winRate(id, runs, '');
  const pass = rate >= lo && rate <= hi; ok &&= pass; report[id] = { rate, band: [lo, hi], pass, avgTurns: +turns.toFixed(1) };
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id.padEnd(20)} ${(rate * 100).toFixed(1)}% in ${lo * 100}-${hi * 100}%  (${runs} seeds, avg ${turns.toFixed(1)} turns)`);
}
let e = 0, n = 0, h = 0;
for (const id of Object.keys(bands)) { e += winRate(id, 100, 'easy').rate; n += winRate(id, 100, 'normal').rate; h += winRate(id, 100, 'hard').rate; }
const ord = e > n + 0.4 && n > h + 0.4; ok &&= ord;
console.log(`${ord ? 'PASS' : 'FAIL'} Easy > Normal > Hard summed win rates ${e.toFixed(2)} / ${n.toFixed(2)} / ${h.toFixed(2)} of ${Object.keys(bands).length}.00`);
console.log(`${data.rules.difficulty_id === 'normal' ? 'PASS' : 'FAIL'} default difficulty is Normal`);
if (process.argv.includes('--json')) fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify({ report, easy: e, normal: n, hard: h }, null, 1));
process.exit(ok ? 0 : 1);

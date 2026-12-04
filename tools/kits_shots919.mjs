// Web side of Godot tests/void_kits_shots.gd (Dec 3 kits): every kit special firing on the battle screen plus each rotation god's
// phase shift, mid-pose with the callout. Same steps as Godot (seed 11, pace 1, enemy forced to act on party[1]).
// Usage: BASE=http://127.0.0.1:8919/ OUT=/dir/ node tools/kits_shots919.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8919/';
const OUT = process.env.OUT || '/workspace/web_parity_void_1203/shots/web/kits/'; fs.mkdirSync(OUT, { recursive: true });
const SHOTS = [
  ['inferno_ashwing', 'winged_demoness', 'nyx_ashfall_dive'], ['inferno_rune_gaol', 'runebound_abyssal_warden', 'gor_abyssal_verdict'],
  ['inferno_ashwing', 'crimson_hellwing', 'ilv_cinder_rain'], ['void_god_2', 'void_god_2', 'mol_caldera_eruption'], ['void_god_2', 'void_god_2', 'phase'],
  ['void_god_2', 'void_god_2', 'mol_furnace_heart'], ['void_god_3', 'void_god_3', 'krg_tectonic_maw'], ['void_god_3', 'void_god_3', 'phase'],
  ['void_god_4', 'void_god_4', 'vae_plummeting_dark'], ['void_god_4', 'void_god_4', 'phase'], ['void_god_4', 'void_god_4', 'vae_black_sky'],
  ['void_god_5', 'void_god_5', 'orv_seven_seals'], ['void_god_5', 'void_god_5', 'phase'], ['void_god_5', 'void_god_5', 'orv_unsealed_verdict'],
];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const pg = await ctx.newPage();
const errors = []; pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
let fails = 0; const ok = (n, p, i = '') => { if (!p) fails++; console.log((p ? 'PASS ' : 'FAIL ') + n + (i ? ' — ' + i : '')); };
let n = 0;
for (const [enc, who, what] of SHOTS) {
  n++;
  await pg.goto(`${BASE}battle/index.html?encounter=${enc}&seed=11`);
  await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
  await pg.waitForTimeout(1200);
  const r = await pg.evaluate(([who, what]) => {
    const s = TVbattle.screen(), c = s.core, w = c.enemies.find((x) => x.def.id === who), target = c.party[1]; let ev = [];
    if (what === 'phase') { const pr = w.def.phase_hp_ratios; w.hp = Math.trunc(w.max_hp * (pr[pr.length - 1] - 0.01)); c._checkPhase(w, ev); }
    else {
      const mv = w.basic.constructor.fromAbility(c.catalog.ability(what), c.rules); w.moves.push(mv);
      for (const x of c.allBattlers()) x.ticks = 1e6; w.ticks = 0; c._current = w; w.mp = w.max_mp;
      ev = c.perform(TVbattle.engine.Action.ability(mv, mv.isSelfMove() ? w : target));
    }
    s.play(ev, s.gen);
    return ev.map((e) => e.kind + (e.move && e.move.is_special ? '*' : '') + (e.kind === 'phase' ? ':' + e.text : ''));
  }, [who, what]);
  await pg.waitForTimeout(what === 'phase' ? 450 : 500);
  const name = `kit_${String(n).padStart(2, '0')}_${who}_${what}`;
  await pg.screenshot({ path: OUT + name + '.png' });
  ok(`${name}: ${what === 'phase' ? 'PHASE event' : 'special action'} fires`, what === 'phase' ? r.some((k) => k.startsWith('phase:')) : r.some((k) => k === 'action*'), r.join(' '));
}
ok('no console / page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);

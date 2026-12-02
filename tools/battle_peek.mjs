// Quick look: node tools/battle_peek.mjs <encounter> [w h] [waitMs] [outfile]
import { chromium } from 'playwright-core';
const [enc = 'frost_patrol', w = 1280, h = 720, wait = 4000, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const pg = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = []; pg.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'))); pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || /MEASURE/.test(m.text())) errs.push(m.type() + ': ' + m.text()); }); pg.on('requestfailed', (r) => errs.push('reqfail ' + r.url()));
await pg.goto(`http://127.0.0.1:8915/battle/index.html?encounter=${enc}&seed=7`);
await new Promise((r) => setTimeout(r, +wait));
await pg.screenshot({ path: out || `/workspace/void_web_battle_shots/peek_${enc}.png` });
console.log(JSON.stringify(await pg.evaluate(() => { const s = TVbattle.screen(); return s && { phase: s.phase, first: s.firstMenuMs, ready: s.readyMs, views: [...s.stage.views.values()].map((v) => [v.battler.display_name, v.ready, v.rig && Object.keys(v.rig.clips||{}).length]) }; }), null, 1));
console.log(errs.join('\n') || 'no errors'); await b.close();

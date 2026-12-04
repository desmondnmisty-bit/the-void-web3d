// Web shots for the Godot-vs-web side-by-side sheet: close camera at run start (archer, 14 s like the Godot shot) and the
// battle-screen command view for the Void Draw gods and the two kit fights. node tools/sbs_shots919.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8919/';
const OUT = '/workspace/web_parity_void_1203/shots/web/'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('console', (m) => m.type() === 'error' && errs.push(m.text())); pg.on('pageerror', (e) => errs.push(String(e)));
await pg.goto(BASE + '?nocold=1&auto=archer'); 
await pg.waitForFunction(() => window.TV && TV.state === 'play', null, { timeout: 180000 });
await pg.waitForTimeout(6000); await pg.screenshot({ path: OUT + 'close_camera.png' });
for (const enc of ['void_god', 'void_god_2', 'void_god_3', 'void_god_4', 'void_god_5', 'inferno_ashwing', 'inferno_rune_gaol']) {
  await pg.goto(`${BASE}battle/index.html?encounter=${enc}&seed=11`);
  await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
  await pg.waitForTimeout(2500); await pg.screenshot({ path: OUT + `battle_${enc}.png` });
}
console.log('errors', errs.length, errs.slice(0, 5).join(' | ')); await b.close(); process.exit(errs.length ? 1 : 0);

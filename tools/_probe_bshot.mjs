import { chromium } from 'playwright-core';
const enc = process.argv[2], out = process.argv[3];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await pg.goto(`http://127.0.0.1:8919/battle/index.html?encounter=${enc}&seed=${process.argv[4] || 11}`);
await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
await pg.waitForTimeout(+(process.argv[5] || 2500)); await pg.screenshot({ path: out }); console.log('errors', errs); await b.close();

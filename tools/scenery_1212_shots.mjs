// Before / after shots of Misty's Dec 12 scenery from the same overhead cameras as Godot tests/misty_scenery_shots.gd.
// Usage: OLD=1 TAG=before node scenery_1212_shots.mjs [baseUrl]   (OLD=1 adds ?oldscenery=1)
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8841/index.html';
const OUT = process.env.OUT || '/workspace/void_explore_1208/report/scenery_1212/';
const TAG = process.env.TAG || 'after';
fs.mkdirSync(OUT, { recursive: true });
const SPOTS = {"frost": [["gate_valley", 0.0, 112.0, 60.0], ["molten_gate_border", 70.0, 58.0, 40.0], ["west_valley", -40.0, 40.0, 55.0]], "inferno": [["arrival_gate_border", 0.0, 136.0, 45.0], ["mid_valley", 20.0, 80.0, 60.0]]};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const errs = [];
let fail = 0;
for (const realm of ['frost', 'inferno']) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} window.__tvNoLoot = true; });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errs.push(realm + ' pageerror: ' + e.message));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(realm + ' console: ' + m.text()); });
  await pg.goto(BASE + '?nocold=1&nocut=1&hub=0&skipTo=' + realm + (process.env.OLD ? '&oldscenery=1' : ''));
  const t0 = Date.now(); let ok = false;
  while (Date.now() - t0 < 240000) {
    ok = await pg.evaluate((r) => !!(window.TVw && TVw.state && TVw.state.on && TVw.state.realm === r && window.TV && TV.state === 'play'), realm).catch(() => false);
    if (ok) break;
    await pg.evaluate(() => { if (window.TV && TV.cine) { TV.cine.skip = true; TV.cine.advance = true; } }).catch(() => {});
    await sleep(500);
  }
  if (!ok) { console.log('FAIL ' + realm + ' overworld did not start'); fail++; await ctx.close(); continue; }
  await sleep(3000);
  console.log('MISTY ' + realm + ' ' + JSON.stringify(await pg.evaluate(() => TVw.state.misty || null)));
  for (const [name, cx, cz, h] of SPOTS[realm]) {
    await pg.evaluate(([cx, cz, h]) => {
      const P = TV3.P(), B = TV3.B();
      TV.cine = { skip: false, advance: false, camFn: () => { B.pos.set(cx + P.position.x, h, cz + P.position.z + h * 0.55); B.look.set(cx + P.position.x, 0, cz + P.position.z); B.fov = 55; } };
    }, [cx, cz, h]);
    await sleep(2000);
    const fps = await pg.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(f); else res(n / ((performance.now() - t) / 1000)); }; requestAnimationFrame(f); }));
    console.log('FPS ' + realm + '_' + name + ' ' + fps.toFixed(1));
    await pg.screenshot({ path: OUT + 'web_' + realm + '_' + name + '_' + TAG + '.png' });
  }
  await ctx.close();
}
await b.close();
console.log('errors: ' + errs.length); for (const e of errs.slice(0, 10)) console.log('  ' + e);
process.exit(fail ? 1 : 0);

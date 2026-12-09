import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} window.__tvNoLoot = true; });
const pg = await ctx.newPage(); pg.on('pageerror', e => console.log('PAGEERR', e.message));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
await pg.goto((process.argv[2] || 'http://127.0.0.1:8841/index.html') + '?nocold=1&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
await pg.waitForFunction(() => TVex.inKeep() && TV.state==='play' && !TV.cine, null, {timeout:120000});
console.log('keep', JSON.stringify(await pg.evaluate(() => ({ mode: TVex.state.cam.mode, blend: TVex.state.cam.blend, swaps: TVex.state.cam.swaps, installed: !!TVx.__tvexCam }))));
await pg.evaluate(() => TVex.launch('frost'));
await pg.waitForFunction(() => !TVex.inKeep() && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine && !!TVw.state.target, null, { timeout: 180000 });
for (let i = 0; i < 5; i++) { await sleep(1500); console.log('frost', JSON.stringify(await pg.evaluate(() => ({ mode: TVex.state.cam.mode, blend: TVex.state.cam.blend, swaps: TVex.state.cam.swaps, exitT: TVex.state.cam.exitT, scanT: TVex.state.cam.scanT, target: TVw.state.target, en: TV.enemies.length, cine: !!TV.cine, installed: !!TVx.__tvexCam, hm: TVex.explore().heroMap() })))); }
await pg.evaluate(() => { const g = TVw.state.lay.locs.gate; TVex.place(g.x + 6, g.z - 30, g.x, g.z); });
for (let i = 0; i < 5; i++) { await sleep(1500); console.log('gate', JSON.stringify(await pg.evaluate(() => ({ mode: TVex.state.cam.mode, blend: TVex.state.cam.blend, swaps: TVex.state.cam.swaps, exitT: TVex.state.cam.exitT, target: TVw.state.target, en: TV.enemies.length, cine: !!TV.cine, hm: TVex.explore().heroMap() })))); }
await b.close();

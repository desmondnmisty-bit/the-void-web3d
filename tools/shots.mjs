// Showcase shots: og image source (desktop 1200x630) + phone portrait / landscape at the default camera.
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_web_parity/shots/';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function play(pg) {
  await pg.waitForFunction(() => window.TVx && TVx.camFollow && !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
  await pg.evaluate(() => { localStorage.setItem('tvCoachSeen5', '1'); const v = JSON.parse(localStorage.getItem('tvRunVariability') || '{}'); v.druid = true; v.lineSeen = true; localStorage.setItem('tvRunVariability', JSON.stringify(v)); });
  await pg.waitForFunction(() => TV.state === 'play' && !TV.cine && TV.enemies.some((e) => e.alive), null, { timeout: 240000 });
  const t = await pg.evaluate(() => TV.time); await pg.waitForFunction((t) => TV.time > t + 2.5, t, { timeout: 240000 });
}
async function charge(pg, secs) {
  await pg.evaluate(() => { const h = TVdbg.player(); h.atkCD = 0; h.druidBusy = 0; const i = TVdbg.inp(); i.R.down = true; i.Me(); h.iframe = 99; });
  const t = await pg.evaluate(() => TV.time); await pg.waitForFunction(([t, s]) => TV.time > t + s, [t, secs], { timeout: 240000 });
}
// desktop og source
{
  const pg = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await pg.goto(BASE + '?nocold=1&auto=druid&nocut=1'); await play(pg);
  await pg.evaluate(() => { const h = TVdbg.player(); const e = TV.enemies.find((x) => x.alive); if (e) { const p = e.root.position; h.root.position.set(p.x + 1.5, 0, p.z + 4); } });
  await charge(pg, 0.95);
  await pg.screenshot({ path: OUT + 'og_src_druid_charge.png' });
  await pg.evaluate(() => { const i = TVdbg.inp(); i.R.down = false; i.Ne(); }); await sleep(120);
  await pg.screenshot({ path: OUT + 'og_src_druid_slam.png' });
  await pg.close();
}
for (const [tag, vp] of [['portrait', { width: 412, height: 915 }], ['landscape', { width: 915, height: 412 }]]) {
  const mc = await __nc(await b.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }));
  const mp = await mc.newPage();
  await mp.goto(BASE + '?auto=druid&nocut=1'); await play(mp);
  await mp.waitForFunction(() => document.body.classList.contains('tc-on'), null, { timeout: 60000 });
  await mp.screenshot({ path: OUT + `v912_40_phone_${tag}_controls.png` });
  await charge(mp, 0.7);
  await mp.screenshot({ path: OUT + `v912_41_phone_${tag}_druid_charge.png` });
  await mc.close();
}
await b.close();
console.log('shots done');

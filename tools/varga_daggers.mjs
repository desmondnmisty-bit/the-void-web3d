// Varga dagger shots + checks for v9.12.1
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_web_parity/shots/';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const watch = (pg, tag) => {
  pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
};
async function toPlay(pg) {
  await pg.waitForFunction(() => window.TVx && TVx.camFollow && !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const s = await pg.evaluate(() => ({ cine: !!TV.cine, state: TV.state, paused: TV.paused, pick: document.getElementById('pick').classList.contains('show') }));
    if (s.pick) await pg.evaluate(() => document.querySelector('#pickOpts .opt')?.click());
    else if (s.state === 'play' && !s.cine && !s.paused) return true;
    else await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; const c = document.querySelector('#dlgChoices > *'); c && c.click(); } if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]')?.click(); });
    await sleep(400);
  }
  throw new Error('play timeout');
}
async function settle(pg) {
  const t1 = Date.now();
  while (!(await pg.evaluate(() => TV.state === 'play' && !TV.cine && TV.enemies.some((e) => e.alive)))) {
    if (Date.now() - t1 > 240000) throw new Error('settle timeout');
    // v9.19 overworld: the run opens with the walk to Arena I (no enemies yet), so warp onto the objective
    await pg.evaluate(() => { if (TV.state === 'play' && !TV.cine && window.TVw && TVw.state && TVw.state.target && !TV.enemies.some((e) => e.alive)) TVw.dbg.warp(TVw.state.target); });
    await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; const c = document.querySelector('#dlgChoices > *'); c && c.click(); } if (document.getElementById('pick').classList.contains('show')) document.querySelector('#pickOpts .opt')?.click(); });
    await sleep(400);
  }
  const t = await pg.evaluate(() => TV.time);
  await pg.waitForFunction((t) => TV.time > t + 2.0, t, { timeout: 240000 });
  await pg.evaluate(() => {
    const h = TVdbg.player();
    const e = TV.enemies.find((x) => x.alive);
    if (e) { const p = e.root.position; h.root.position.set(p.x + 1.4, 0, p.z + 3.6); }
    h.iframe = 99;
  });
  await sleep(700);
}
const inspectFn = () => {
  const h = TVfx.hero();
  const st = TVx.vargaStats;
  const left = h && h.varga && h.varga.left, right = h && h.varga && h.varga.right;
  const wp = (n) => { if (!n) return null; const p = n.getWorldPosition(new TVfx.T.V3()); return { x:+p.x.toFixed(3), y:+p.y.toFixed(3), z:+p.z.toFixed(3) }; };
  return { hero: h && h.hero, version: TVx.version, count: st && st.count, baked: st && st.bakedHidden, bones: !!(h && h.varga && h.varga.leftBone && h.varga.rightBone), left: wp(left), right: wp(right), parts: !!(left && ['Blade','Guard','Grip'].every((n) => left.getObjectByName(n))), druid: !!(h && h.druid) };
};

{
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  watch(pg, 'desk');
  await pg.goto(BASE + '?auto=orc&nocut=1&nocold=1');
  await toPlay(pg); await settle(pg);
  console.log('desktop', JSON.stringify(await pg.evaluate(inspectFn)));
  await pg.screenshot({ path: OUT + 'v9121_desktop_varga_daggers_idle.png' });
  await pg.evaluate(() => { const i = TVdbg.inp(); i.R.up = true; });
  await sleep(1000);
  await pg.screenshot({ path: OUT + 'v9121_desktop_varga_daggers_run.png' });
  await pg.evaluate(() => { const i = TVdbg.inp(); i.R.up = false; const h = TVdbg.player(); h.atkCD = 0; i.Me(); });
  await sleep(180);
  await pg.screenshot({ path: OUT + 'v9121_desktop_varga_daggers_combo.png' });
  await pg.close();
}
{
  const ctx = await __nc(await b.newContext({ viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }));
  const pg = await ctx.newPage();
  watch(pg, 'phone');
  await pg.goto(BASE + '?auto=orc&nocut=1');
  await toPlay(pg); await settle(pg);
  console.log('phone', JSON.stringify(await pg.evaluate(inspectFn)));
  await pg.screenshot({ path: OUT + 'v9121_phone_landscape_varga_daggers.png' });
  await ctx.close();
}
await b.close();
if (errors.length) { console.log('ERRORS', errors.join(' | ')); process.exit(1); }
console.log('varga shots done');

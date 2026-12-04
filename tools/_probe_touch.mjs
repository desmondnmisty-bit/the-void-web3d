import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const errs = []; const [w, h] = [1280, 720];
const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await pg.goto('http://127.0.0.1:8919/?nocold=1&auto=orc&start=void&fused-index=2');
let shotCut = false; const t0 = Date.now();
while (Date.now() - t0 < 500000) {
  const st = await pg.evaluate(() => ({ cut: !!(window.TV && TV.cine), play: !!(window.TV && TV.boss && TV.boss.alive && !TV.cine && TV.state === 'play') }));
  if (st.cut && !shotCut) { await new Promise((r) => setTimeout(r, 1500)); await pg.screenshot({ path: '/workspace/web_parity_void_1203/shots/web/touch_dialogue_1280.png' }); shotCut = true; }
  if (st.play) break;
  await pg.evaluate(() => { if (window.TV && TV.cine) { TV.cine.skip = true; TV.cine.advance = true; document.querySelector('#dlgChoices > *')?.click(); }
    const pk = document.getElementById('pick'); if (pk && pk.classList.contains('show')) document.querySelector('#pickOpts .opt')?.click(); });
  await new Promise((r) => setTimeout(r, 500));
}
await pg.touchscreen.tap(640, 5);
await pg.evaluate(() => { TVdbg.player().iframe = 999; if (TVx.powers.owned.indexOf('ymir') < 0) TVx.powers.owned.push('ymir'); TVx.powers.selected = TVx.powers.selected || 'ymir'; });
await new Promise((r) => setTimeout(r, 2500));
await pg.screenshot({ path: '/workspace/web_parity_void_1203/shots/web/touch_hud_1280.png' });
console.log(JSON.stringify(await pg.evaluate(() => { const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height), getComputedStyle(e).display, e.innerText.replace(/\n/g, '|')]; };
  return { body: document.body.className, ...Object.fromEntries(['tcAtk','tcDash','tcUse','tcMagic','tcSwap','tcCycle','tcAuto','tcPause','tcHold','vmShopBtn','tvwMap','hp'].map((k) => [k, r(k)])) }; })));
console.log('errors', errs.slice(0, 5)); await b.close();

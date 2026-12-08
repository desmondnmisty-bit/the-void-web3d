import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html', OUT = process.argv[3] || '/workspace/void_audio_1208/shots/web/wip_';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errs = [];
for (const [n, o] of [['desk', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ['short', { viewport: { width: 700, height: 390 } }]]) {
  const c = await b.newContext(o); const p = await c.newPage();
  p.on('pageerror', (e) => errs.push(n + ' ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(n + ' ' + m.text()); });
  await p.goto(BASE + '?nocold=1'); await p.waitForFunction(() => window.TV && !document.getElementById('loading').classList.contains('show'), null, { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 2500));
  const info = await p.evaluate(() => { const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; }; return { head: r('tmcHeader'), menu: r('tmcMenu'), foot: r('tmcFooter'), btns: [...document.querySelectorAll('#tmcMenu button')].map((b) => b.textContent) }; });
  console.log(n, JSON.stringify(info));
  await p.screenshot({ path: OUT + 'title_' + n + '.png' }); await c.close();
}
console.log('errors', errs.join(' | ') || 'none'); await b.close();

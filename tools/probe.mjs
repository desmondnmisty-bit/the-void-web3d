import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
const pg = await (await b.newContext({ viewport: { width: 1024, height: 576 } })).newPage();
pg.on('pageerror', e => console.log('ERR', e.message));
await pg.goto((process.argv[2] || 'http://127.0.0.1:8841/index.html') + '?nocold=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
const r = await pg.evaluate(() => ({ tv3: Object.keys(TV3), re: Object.keys(TV3.re || {}).sort(), qe: TVtripo && TVtripo.ENEMIES ? Object.keys(TVtripo.ENEMIES) : null, tvx: Object.keys(TVx), fg: Object.keys(TVfg), lo: String(TV3.lo).slice(0,60), shop: document.getElementById('vmShop') ? 'vmShop' : [...document.querySelectorAll('[data-tab]')].map(x=>x.closest('[id]')?.id).slice(0,3) }));
console.log(JSON.stringify(r, null, 1));
await b.close();

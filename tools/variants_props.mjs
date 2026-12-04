// v9.16 crate model + Void Draw props check. node tools/variants_props.mjs [url]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_web_parity/shots/variants/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--no-sandbox'] });
const errors = []; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const ok = (n, p, i = '') => { results.push(p); console.log((p ? 'PASS ' : 'FAIL ') + n + (i ? ' — ' + i : '')); };
const pg = await (await b.newContext({ viewport: { width: 1024, height: 576 } })).newPage();
pg.on('pageerror', (e) => errors.push('pageerror ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push('requestfailed ' + r.url()); });
await pg.goto(BASE + '?nocold=1'); await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 }); await sleep(1500);
const c = await pg.evaluate(() => {
  const L = { crateN: 0 }; const seq = [];
  seq.push(TVtripo.crate('frost', L)); L.crateN = 1; // first crate of the run is always the realm's own
  const rest = []; for (let i = 0; i < 400; i++) { rest.push(TVtripo.crate('frost', L)); }
  return { first: seq[0], second: rest[0], gold: rest.filter((x) => x === 'gold_chest').length };
});
ok('Frostreach crate 1 = frostcrate', c.first === 'frostcrate', JSON.stringify(c));
const c2 = await pg.evaluate(() => { const L = { crateN: 0 }; const out = []; out.push(TVtripo.crate('frost', L)); L.crateN = 1; for (let i = 0; i < 2000; i++) { const x = TVtripo.crate('frost', L); out.push(x); } return { n: out.length, gold: out.filter((x) => x === 'gold_chest').length }; });
ok('rare gold chest roll ~12% after the first crate', c2.gold > 150 && c2.gold < 330, JSON.stringify(c2));
const inf = await pg.evaluate(() => { const L = { crateN: 0 }; return TVtripo.crate('inferno', L); });
ok('Inferno crate = lavacrate', inf === 'lavacrate');
// Void Draw realm props
const v = await pg.evaluate(async () => { TVsafeI('void'); await new Promise((r) => setTimeout(r, 1200)); let tree = 0, chest = 0; const P = TVfx.scene; let treeMeshes = 0; P.traverse((o) => { if (o.isMesh) { treeMeshes++; } });
  return { meshes: treeMeshes, realm: TV.realmKey }; });
console.log(JSON.stringify(v));
await sleep(1500); await pg.screenshot({ path: OUT + 'void_draw_props.png' });
console.log('ERRORS', errors.length, errors.slice(0, 5));
ok('no console errors', errors.length === 0);
await b.close(); process.exit(results.every(Boolean) ? 0 : 1);

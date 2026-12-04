import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await pg.goto('http://127.0.0.1:8919/?nocold=1&auto=orc&start=void&fused-index=1');
const t0 = Date.now();
while (Date.now() - t0 < 500000) {
  const ok = await pg.evaluate(() => { if (window.TV && TV.cine) { TV.cine.skip = true; TV.cine.advance = true; document.querySelector('#dlgChoices > *')?.click(); }
    const pk = document.getElementById('pick'); if (pk && pk.classList.contains('show')) document.querySelector('#pickOpts .opt')?.click();
    return !!(window.TV && TV.boss && TV.boss.alive && !TV.cine && TV.state === 'play'); });
  if (ok) break; await new Promise((r) => setTimeout(r, 500));
}
await pg.evaluate(() => { TVdbg.player().iframe = 999; });
await new Promise((r) => setTimeout(r, 2000));
const gt = +(process.argv[2] || 1.0);
await pg.evaluate(async (gt) => { const B = TV.boss; B.state = 'idle'; B.t = 0; B.hp = B.maxHp * 0.55; while (B.phase < 2) await new Promise((r) => requestAnimationFrame(r)); const t = TV.time; while (TV.time < t + gt) await new Promise((r) => requestAnimationFrame(r)); }, gt);
await pg.screenshot({ path: `/workspace/web_parity_void_1203/shots/web/fused_god_1_phase_ring.png` });
console.log('errors', errs.slice(0, 5)); await b.close();

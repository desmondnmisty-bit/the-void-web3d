import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto(`http://127.0.0.1:8919/battle/index.html?encounter=frost_ambush&seed=7`);
await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
await pg.waitForTimeout(1800);
const dump = () => pg.evaluate(() => { const out = []; const sel = ['.bnTop', '.bnBanner', '.bnTurns', '.bnChip', '.bnChip img', '.bnChip span', '.bnInfo', '.bnStage', '.bnBottom', '.bnRow', '.bnParty', '.bnCard', '.bnCard .bnName', '.bnCard .bnBar', '.bnMid', '.bnEnemy', '.bnEnemy .bnName', '.bnEnemy .bnBar', '.bnCmd', '.bnBtn', '.bnHint', '.bnSub', '.bnSubL', '.bnSubD'];
  for (const s of sel) document.querySelectorAll(s).forEach((e, i) => { if (i > 2 && s !== '.bnBtn') return; const r = e.getBoundingClientRect(); if (!r.width) return; const cs = getComputedStyle(e); out.push(`${s}#${i} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} fs=${cs.fontSize} ${(e.innerText || '').replace(/\n/g, '|').slice(0, 50)}`); }); return out.join('\n'); });
console.log(await dump());
if (process.argv[2]) { await pg.keyboard.press('2'); await pg.waitForTimeout(500); console.log('--- ability'); console.log(await dump()); await pg.screenshot({ path: '/workspace/web_parity_void_1203/shots/web/battle_frost_ability.png' }); }
await b.close();

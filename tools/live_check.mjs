import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'https://desmondnmisty-bit.github.io/the-void-web3d/';
const OUT = '/workspace/void_web_parity/shots/live/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--no-sandbox'] });
const errors = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const watch = (pg, tag) => {
  pg.on('pageerror', e => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', m => { if (m.type()==='error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  pg.on('requestfailed', r => errors.push(`[${tag}] requestfailed: ${r.url()}`));
  pg.on('response', r => { if (r.status()>=400) errors.push(`[${tag}] HTTP ${r.status()} ${r.url()}`); });
};
// main game
let ctx = await b.newContext({ viewport: { width: 1024, height: 576 } });
let pg = await ctx.newPage(); watch(pg, 'main');
await pg.goto(BASE + '?nocold=1', { waitUntil: 'load' });
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await sleep(3000);
console.log('menu shown', await pg.evaluate(() => document.getElementById('menu').classList.contains('show')), 'version', await pg.evaluate(() => window.TVx && TVx.version));
await pg.screenshot({ path: OUT + 'menu.png' });
// start play
const btns = await pg.evaluate(() => [...document.querySelectorAll('#menu button, #menu .btn, #menu [data-act]')].map(e => e.textContent.trim() + '|' + (e.dataset.act||'')));
console.log('menu buttons', btns);
await ctx.close();
// battle
ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
pg = await ctx.newPage(); watch(pg, 'battle');
await pg.goto(BASE + 'battle/index.html?encounter=frost_titan&seed=11', { waitUntil: 'load' });
await pg.waitForFunction(() => window.TVbattle && TVbattle.screen && TVbattle.screen() && TVbattle.screen().phase === 1, null, { timeout: 120000 });
await sleep(3000);
await pg.screenshot({ path: OUT + 'battle_cmd.png' });
console.log('battle phase', await pg.evaluate(() => TVbattle.screen().phase));
// play a few turns via keyboard
for (let i=0;i<4;i++){ await pg.keyboard.press('1'); await sleep(300); await pg.keyboard.press('Enter'); await sleep(2500); }
await pg.screenshot({ path: OUT + 'battle_after.png' });
console.log('after phase', await pg.evaluate(() => TVbattle.screen().phase));
await ctx.close();
console.log('ERRORS', errors.length); errors.forEach(e => console.log(e));
await b.close();

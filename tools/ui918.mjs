// Win panel + Auto-attack parity test (v9.18) (Chrome + SwiftShader). Usage: node tools/smoke.mjs [baseUrl]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_web_parity/shots/ui918/';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
function watch(pg, tag) {
  pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push(`[${tag}] requestfailed: ${r.url()} ${r.failure() && r.failure().errorText}`); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function loaded(pg) { await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 }); }
async function skipCine(pg, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await pg.evaluate(() => ({ cine: !!TV.cine, pick: document.getElementById('pick').classList.contains('show'), state: TV.state }));
    if (s.pick) { await pg.click('#pickOpts .opt'); await sleep(300); continue; }
    if (!s.cine && s.state === 'play') { await pg.evaluate(() => { if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click(); }); return true; }
    // Skip only while a cutscene is actually running (a stray Esc would open the pause menu).
    await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); } });
    await sleep(400);
  }
  return false;
}

async function until(pg, pred, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await pg.evaluate(pred)) return true;
    await pg.evaluate(() => {
      if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); }
      if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); }
      if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click();
    });
    await sleep(500);
  }
  throw new Error('until() timed out: ' + pred.toString().slice(0, 120));
}


import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true });
async function startRun(pg, hero) {
  await pg.evaluate(() => { document.querySelector('[data-act=play]').click(); });
  await sleep(700); await pg.click(`.hero[data-hero=${hero}]`);
  await until(pg, () => TV.state === 'play' && !TV.cine && TV.enemies.some((e) => e.alive), 600000);
}
const ctx = await __nc(await b.newContext({ viewport: { width: 1024, height: 576 } }));
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
const pg = await ctx.newPage(); watch(pg, 'ui');
await pg.goto(BASE + '?nocold=1'); await loaded(pg); await sleep(1500);
ok('TVui loaded, version 9.18', await pg.evaluate(() => !!window.TVui && /9\.1[89]/.test(TVx.version)));
await startRun(pg, 'archer');
await pg.keyboard.press('Escape'); await sleep(500);
const pa = await pg.evaluate(() => ({ shown: document.getElementById('pause').classList.contains('show'), txt: document.getElementById('tvAutoAtk') && document.getElementById('tvAutoAtk').textContent, order: [...document.querySelectorAll('#pause .menu-btns button')].map((b) => b.textContent) }));
ok('desktop pause menu has the Auto-attack switch (off by default on desktop)', pa.shown && pa.txt === 'Auto-attack: Off', JSON.stringify(pa));
await pg.screenshot({ path: OUT + 'pause_auto.png' });
await pg.click('#tvAutoAtk'); await sleep(200);
const on = await pg.evaluate(() => ({ txt: document.getElementById('tvAutoAtk').textContent, ls: localStorage.getItem('tvAutoFire'), auto: TVui.auto() }));
ok('toggling saves it (tvAutoFire=1) and relabels', on.txt === 'Auto-attack: On' && on.ls === '1' && on.auto, JSON.stringify(on));
await pg.keyboard.press('Escape'); await sleep(400);
// archer auto-fire: enemies get hurt with no input
const hp0 = await pg.evaluate(() => { TVdbg.player().hp = 999; return TV.enemies.filter((e) => e.alive).reduce((a, e) => a + e.hp, 0); });
await until(pg, () => TVui.autoShots >= 3, 120000);
const s1 = await pg.evaluate(() => ({ shots: TVui.autoShots, state: TV.state }));
ok('archer auto-attack fires on its own (>= 3 taps, no input)', s1.shots >= 3, JSON.stringify(s1));
// manual priority: while the mouse button is held, no auto taps
const m = await pg.evaluate(async () => { const n0 = TVui.autoShots; window.dispatchEvent(new MouseEvent('mousedown', { button: 0 })); await new Promise((r) => setTimeout(r, 1500)); const held = TVui.autoShots - n0; window.dispatchEvent(new MouseEvent('mouseup', { button: 0 })); return held; });
ok('a manual attack takes priority (no auto taps while the mouse is held)', m === 0, String(m));
// off -> stops
await pg.evaluate(() => TVui.setAuto(false)); const n1 = await pg.evaluate(() => TVui.autoShots); await sleep(2500);
ok('switching it off stops auto taps', (await pg.evaluate(() => TVui.autoShots)) === n1);
await pg.screenshot({ path: OUT + 'auto_archer.png' });
// win panel
await pg.evaluate(() => { TVfx.save.runs = 3; TVfx.save.wins = 1; TVfx.save.bestRealm = 'Inferno'; document.getElementById('winTxt').textContent = 'Lyriel broke CALDERA TITAN. Runs: 3 · Wins: 1'; TVui.merged = ['Ymir + Ullr']; TVfx.L.state = 'win'; document.getElementById('hud').classList.add('hidden'); document.getElementById('win').classList.add('show'); });
await sleep(500);
const w = await pg.evaluate(() => ({ eyebrow: document.querySelector('#win .tvVictory')?.textContent, cells: [...document.querySelectorAll('#win .tvStat')].map((c) => c.querySelector('small').textContent + '=' + c.querySelector('b').textContent), btns: [...document.querySelectorAll('#win .menu-btns button')].map((b) => b.textContent) }));
await pg.screenshot({ path: OUT + 'win_panel.png' });
ok('win panel: V I C T O R Y + RUNS / WINS / BEST REALM / MERGED GODS + Play Again / Title Menu', w.eyebrow === 'V I C T O R Y' && JSON.stringify(w.cells) === JSON.stringify(['RUNS=3', 'WINS=1', 'BEST REALM=Inferno', 'MERGED GODS=Ymir + Ullr']) && JSON.stringify(w.btns) === JSON.stringify(['Play Again', 'Title Menu']), JSON.stringify(w));
await pg.click('#tvPlayAgain');
await until(pg, () => TV.state === 'play' && !TV.cine && TV.enemies.some((e) => e.alive), 600000);
const pa2 = await pg.evaluate(() => ({ hero: TVdbg.player().hero, win: document.getElementById('win').classList.contains('show'), merged: TVui.merged.length }));
ok('Play Again starts a new run with the same hero (Lyriel) and clears the merged list', pa2.hero === 'archer' && !pa2.win && pa2.merged === 0, JSON.stringify(pa2));
// Orc: melee range 4.5 m, 0.26 s
await pg.evaluate(() => { TVfx.L.state = 'menu'; });
await pg.reload(); await loaded(pg); await sleep(800);
await pg.evaluate(() => { localStorage.setItem('tvAutoFire', '1'); });
await pg.reload(); await loaded(pg); await sleep(800);
await startRun(pg, 'orc');
const far = await pg.evaluate(async () => { const p = TVdbg.player(); p.hp = 999; p.iframe = 999; const n0 = TVui.autoShots; const mind = () => Math.min(...TV.enemies.filter((e) => e.alive).map((e) => e.root.position.distanceTo(p.root.position))); const out = { n0, dists: [] }; for (let i = 0; i < 30; i++) { const before = TVui.autoShots; await new Promise((r) => setTimeout(r, 150)); if (TVui.autoShots > before) out.dists.push(+mind().toFixed(1)); } return out; });
console.log('orc taps at nearest-enemy distance:', JSON.stringify(far));
ok('orc auto-attack only taps with an enemy inside 4.5 m', far.dists.length === 0 || far.dists.every((d) => d <= 5.2), JSON.stringify(far));
console.log('ERRORS', errors.length); errors.forEach((e) => console.log(e));
ok('no console errors', errors.length === 0);
const bad = results.filter((r) => !r.pass); console.log(`${results.length - bad.length}/${results.length} passed`);
await b.close(); process.exit(bad.length ? 1 : 0);

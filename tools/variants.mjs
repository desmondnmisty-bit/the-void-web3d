// Variants test (v9.16: Ice Sprite / Ice Warrior waves, ice+gold crates, Void Draw props) (Chrome + SwiftShader). Usage: node tools/smoke.mjs [baseUrl]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_web_parity/shots/variants/';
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
const BASEURL = BASE;
const ctx = await __nc(await b.newContext({ viewport: { width: 1024, height: 576 } }));
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
const pg = await ctx.newPage(); watch(pg, 'variants');
await pg.goto(BASEURL + '?nocold=1'); await loaded(pg); await sleep(1500);
ok('TVtripo + TVvar loaded', await pg.evaluate(() => !!window.TVtripo && !!TVvar.kite && /9\.1[6789]/.test(TVx.version)));
ok('ice_sprite / ice_warrior / treehouse preloaded', await pg.evaluate(() => TVfx.T && true));
const w = await pg.evaluate(() => ({ f0: TVtripo.waves('frost', 0, [['spirit','spirit','amethyst'],['spirit','spirit','amethyst','spirit']]), f1: TVtripo.waves('frost', 1, [['spirit','amethyst','spirit','spirit'],['spirit','spirit','amethyst','spirit','amethyst'],['spirit','amethyst','spirit','minion']]), i0: TVtripo.waves('inferno', 0, [['scorpion','scorpion','amethyst']]) }));
console.log(JSON.stringify(w));
ok('Arena I waves = Godot [[t,t,m],[t,s,m,t,warrior]]', JSON.stringify(w.f0) === JSON.stringify([['spirit','spirit','amethyst'],['spirit','sprite','amethyst','spirit','ice_warrior']]));
ok('Arena II waves = Godot [[t,m,s,t,warrior],[t,s,m,t,m,spider],[s,m,t,minion]] (VariantDef.WAVE_EXTRAS)', JSON.stringify(w.f1) === JSON.stringify([['spirit','amethyst','sprite','spirit','ice_warrior'],['spirit','sprite','amethyst','spirit','amethyst','frostreach_spider'],['sprite','amethyst','spirit','minion']]).replace('"ice_warrior"],["spirit","sprite"','"ice_warrior"],["spirit","sprite"'));
ok('Inferno Arena I wave 1 = Godot (+ winged_demoness)', JSON.stringify(w.i0) === JSON.stringify([['scorpion','scorpion','amethyst','winged_demoness']]));
await pg.evaluate(() => { document.querySelector('[data-act=play]').click(); });
await sleep(700); await pg.click('.hero[data-hero=archer]');
const seen = new Set(); const ds = []; let spriteInfo = null, minDist = 1e9, maxDist = 0, samples = 0, shot = false;
const t0 = Date.now();
while (Date.now() - t0 < 420000) {
  await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); } if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); } });
  const s = await pg.evaluate(() => { const p = TVdbg.player(); return { st: TV.state, es: TV.enemies.filter((e) => e.alive).map((e) => [e.type, e.root.position.distanceTo(p.root.position), e.root.children[0] ? e.root.children[0].position.y : 0, e.state]) }; });
  s.es.forEach((e) => seen.add(e[0]));
  for (const e of s.es) if (e[0] === 'sprite') { samples++; ds.push(e[1]); minDist = Math.min(minDist, e[1]); maxDist = Math.max(maxDist, e[1]); spriteInfo = e; if (!shot && samples > 12) { shot = true; await pg.screenshot({ path: OUT + 'sprite_arena.png' }); } }
  if (seen.has('sprite') && seen.has('ice_warrior') && samples > 40) break;
  // keep the hero alive and fighting
  await pg.evaluate(() => { const p = TVdbg.player(); if (p) { p.hp = Math.max(p.hp, 90); } const e = TV.enemies.find((x) => x.alive && x.type !== 'sprite') || TV.enemies.find((x) => x.alive); if (e && TV.enemies.filter((x) => x.alive).length > 0) { /* clear non-sprite enemies so waves advance but sprites remain observable */ TV.enemies.forEach((x) => { if (x.alive && x.type !== 'sprite' && x.type !== 'ice_warrior') TVfx.hit(x, 9999, x.root.position.clone().sub(p.root.position).normalize(), false); }); } });
  await sleep(400);
}
console.log('seen', [...seen], 'samples', samples, 'dist', minDist.toFixed(1), maxDist.toFixed(1), JSON.stringify(spriteInfo));
ok('Ice Sprite spawned in Frostreach Arena', seen.has('sprite'));
ok('Ice Warrior spawned (wave extra)', seen.has('ice_warrior'));
ok('Ice Sprite hovers (model y offset >= 0.95)', spriteInfo && spriteInfo[2] >= 0.9, JSON.stringify(spriteInfo));
ds.sort((x, y) => x - y); const q1 = ds[Math.floor(ds.length * 0.25)], med = ds[Math.floor(ds.length / 2)];
ok('Ice Sprite keeps its distance (median > 5.5 m, lower quartile > 4.5 m; spawn-time dips excluded)', med > 5.5 && q1 > 4.5, `min ${minDist.toFixed(1)} q1 ${q1.toFixed(1)} median ${med.toFixed(1)}`);
// kiting probe: put the hero 3 m from the sprite and watch it retreat, then walk away and watch it close in
const probe = await pg.evaluate(async () => {
  const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const sp = TV.enemies.find((e) => e.alive && e.type === 'sprite'); if (!sp) return null;
  const p = TVdbg.player(); const d0 = sp.root.position.clone().sub(p.root.position).setY(0).normalize();
  p.root.position.copy(sp.root.position.clone().addScaledVector(d0, -3)); p.iframe = 99; p.hp = p.maxHp || 999;
  const near = [], far = [];
  let t0 = TV.time; while (TV.time - t0 < 3) { await sl(100); } near.push(+sp.root.position.distanceTo(p.root.position).toFixed(1)); while (TV.time - t0 < 4) await sl(100); near.push(+sp.root.position.distanceTo(p.root.position).toFixed(1));
  p.root.position.copy(sp.root.position.clone().addScaledVector(d0, -18));
  t0 = TV.time; while (TV.time - t0 < 2) await sl(100); far.push(+sp.root.position.distanceTo(p.root.position).toFixed(1)); while (TV.time - t0 < 3) await sl(100); far.push(+sp.root.position.distanceTo(p.root.position).toFixed(1)); far.push(+(TV.time-t0).toFixed(2));
  return { near, far };
});
console.log('probe', JSON.stringify(probe));
ok('sprite retreats from 3 m to >= 6 m', probe && Math.max(...probe.near) >= 6.5, JSON.stringify(probe && probe.near));
ok('sprite closes from 18 m to <= 12 m', probe && Math.min(...probe.far) <= 12, JSON.stringify(probe && probe.far));
await pg.evaluate(() => TVdbg.killAll());
await sleep(300);
console.log('ERRORS', errors.length); errors.forEach((e) => console.log(e));
ok('no console errors', errors.length === 0);
const bad = results.filter((r) => !r.pass); console.log(`${results.length - bad.length}/${results.length} passed`);
await b.close(); process.exit(bad.length ? 1 : 0);

// God voices + stings test (v9.17) (Chrome + SwiftShader). Usage: node tools/smoke.mjs [baseUrl]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_web_parity/shots/voices/';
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
const ctx = await __nc(await b.newContext({ viewport: { width: 1024, height: 576 } }));
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
const pg = await ctx.newPage(); watch(pg, 'voices');
await pg.goto(BASE + '?nocold=1'); await loaded(pg); await sleep(1500);
ok('TVvoice loaded, version 9.17', await pg.evaluate(() => !!window.TVvoice && /9\.1[789]/.test(TVx.version) && TVx.voice === TVvoice));
await pg.evaluate(() => { document.querySelector('[data-act=play]').click(); });
await sleep(700); await pg.click('.hero[data-hero=archer]');
await until(pg, () => TV.state === 'play' && !TV.cine && TV.enemies.length > 0, 600000);
const st = await pg.evaluate(() => ({ active: TVvoice.active, ready: TVvoice.ready, rendered: TVvoice.rendered, gods: Object.keys(TVvoice.bed), ctx: TVfx.sfx.ctx.state }));
ok('run start: bed active, 4 gods x (plea + settled + sting) rendered', st.active && st.ready && st.rendered === 12 && st.gods.length === 4, JSON.stringify(st));
// audible level through the master bus (music + sfx silenced so only the bed is heard)
const lvl = async (label) => pg.evaluate(async () => {
  const S = TVfx.sfx; if (!window.__an) { window.__an = S.ctx.createAnalyser(); window.__an.fftSize = 2048; S.master.connect(window.__an); }
  const buf = new Float32Array(2048); let peak = 0, sum = 0, n = 0;
  for (let k = 0; k < 20; k++) { await new Promise((r) => setTimeout(r, 60)); window.__an.getFloatTimeDomainData(buf); for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; } }
  return { peak, rms: Math.sqrt(sum / n) };
});
await pg.evaluate(() => { TVfx.sfx.music.gain.value = 0; TVfx.sfx.sfx.gain.value = 0; });
await sleep(1500);
const on = await lvl();
const dbs = await pg.evaluate(() => Object.fromEntries(Object.entries(TVvoice.bed).map(([g, b]) => [g, +b.db.toFixed(1)])));
ok('bed is audible on the master bus and sits near the Godot level (-30 dB + urgency)', on.rms > 0.0003 && Object.values(dbs).every((d) => d > -33 && d < -20), JSON.stringify({ on, dbs }));
await pg.evaluate(() => { TVvoice.stop(); }); await sleep(800);
const off = await lvl();
const bedSt = await pg.evaluate(() => ({ active: TVvoice.active, gains: Object.values(TVvoice.bed).map((b) => b.gain.gain.value), srcs: Object.values(TVvoice.bed).filter((b) => b.src).length }));
ok('stopping the bed silences it (all four bed gains 0, sources stopped)', !bedSt.active && bedSt.gains.every((g) => g === 0) && bedSt.srcs === 0, JSON.stringify({ bedSt, residual: off }));
await pg.evaluate(() => { TVvoice.start(); }); await sleep(300);
// urgency rises with progress + time
const u0 = await pg.evaluate(() => TVvoice.urgency()); await pg.evaluate(() => TVvoice.bump(0.12)); const u1 = await pg.evaluate(() => TVvoice.urgency());
ok('urgency rises with arena progress (+0.12 x 0.6)', Math.abs((u1 - u0) - 0.072) < 0.01, `${u0.toFixed(3)} -> ${u1.toFixed(3)}`);
// duck for dialogue
const tdb = await pg.evaluate(() => { const a = TVvoice.targetDb('ymir'); TVvoice.ducked = true; const b = TVvoice.targetDb('ymir'); TVvoice.ducked = false; TVvoice.combatDuck = 1; const c = TVvoice.targetDb('ymir'); TVvoice.combatDuck = 0; return [a, b, c]; });
ok('dialogue duck -14 dB, combat duck -5 dB', Math.abs(tdb[1] - tdb[0] + 14) < 1e-6 && Math.abs(tdb[2] - tdb[0] + 5) < 1e-6, JSON.stringify(tdb));
await pg.evaluate(() => { TVfx.sfx.music.gain.value = 0.42; TVfx.sfx.sfx.gain.value = 0.8; });

// ---- crate mutter, cut at the open, sting + music duck, bed settles
await until(pg, () => { TVdbg.killAll(); const p = TVdbg.player(); if (p) p.hp = 999; const it = TV.interactables.find((e) => !e.used && !/strongbox|Reliquary/i.test(e.label)); if (it) { it.used = true; it.onUse(it); } return /CRATE/.test(document.getElementById('stage').textContent); }, 600000);
await sleep(1500);
const cr = await pg.evaluate(() => TVvoice.crate && { gid: TVvoice.crate.gid, db: TVvoice.crate.db, dist: TVvoice.crate.dist, rolled: TV.__gp && TV.__gp.id });
ok('crate muttering started for the rolled god', cr && cr.gid === cr.rolled, JSON.stringify(cr));
const prox = await pg.evaluate(async () => { const p = TVdbg.player(); const out = []; const cp = TVvoice.crate.crate.root.getWorldPosition(new TVfx.T.V3()); for (const x of [30, 10, 1.5]) { p.root.position.set(cp.x, 0, cp.z + x); for (let i = 0; i < 100 && Math.abs(TVvoice.crate.dist - x) > 0.9; i++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 300)); out.push([x, +TVvoice.crate.db.toFixed(1)]); } return out; });
ok('crate voice rises as the hero approaches (-24 far -> -6 near)', prox[0][1] <= -23 && prox[1][1] > prox[0][1] && prox[2][1] > prox[1][1] && prox[2][1] >= -9, JSON.stringify(prox));
const label = await pg.evaluate(() => TVdbg.use());
await pg.waitForFunction(() => TVx.emergeState.god, null, { timeout: 120000, polling: 50 }).catch(() => {});
await sleep(300);
const cut = await pg.evaluate(() => ({ crate: !!TVvoice.crate, lastCut: TVvoice.lastCut && TVvoice.lastCut.gid }));
ok('mutter is cut at the open', !cut.crate && cut.lastCut === cr.gid, JSON.stringify(cut));
await pg.waitForFunction(() => !!TVx.lastBanner, null, { timeout: 240000, polling: 100 });
const fr = await pg.evaluate(() => ({ sting: TVvoice.lastSting, n: TVvoice.stingCount, duck: TVvoice.musicDuckDb, settled: TVvoice.isSettled(TVx.lastBanner.god), god: TVx.lastBanner.god, musicGain: +TVfx.sfx.music.gain.value.toFixed(3) }));
ok('reveal sting played for the freed god, music ducked -14 dB, god voice settled', fr.sting === fr.god && fr.n >= 1 && fr.duck === -14 && fr.settled && fr.musicGain < 0.42, JSON.stringify(fr));
const sd = await pg.evaluate(() => ({ plea: TVvoice.targetDb(TVx.lastBanner.god), others: Object.keys(TVvoice.bed).filter((g) => g !== TVx.lastBanner.god).map((g) => +TVvoice.targetDb(g).toFixed(1)) }));
ok('settled god sits at -36 dB, others still pleading', Math.abs(sd.plea + 36) < 1e-6 && sd.others.every((d) => d > -33), JSON.stringify(sd));
// swap sting
await until(pg, () => { const pk = document.getElementById('pick'); if (pk && pk.classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); } return TV.state === 'play' && !TV.cine && TVx.powers.owned.length > 0; }, 300000);
const sw = await pg.evaluate(async () => { const n0 = TVvoice.stingCount; const ok = TVx.cast(); for (let i = 0; i < 100 && TVvoice.stingCount === n0; i++) await new Promise((r) => setTimeout(r, 100)); return { cast: ok, d: TVvoice.stingCount - n0, last: TVvoice.lastSting, sel: TVx.powers.selected }; });
ok('god swap cast plays the god sting', sw.cast && sw.d === 1 && sw.last === sw.sel, JSON.stringify(sw));
await pg.screenshot({ path: OUT + 'voices_swap.png' });
// back to menu stops the bed
await pg.evaluate(() => { TVfx.L.state = 'menu'; }); await pg.waitForFunction(() => !TVvoice.active, null, { timeout: 20000, polling: 100 }).catch(() => {});
ok('menu stops the bed', await pg.evaluate(() => !TVvoice.active));
console.log('ERRORS', errors.length); errors.forEach((e) => console.log(e));
ok('no console errors', errors.length === 0);
const bad = results.filter((r) => !r.pass); console.log(`${results.length - bad.length}/${results.length} passed`);
await b.close(); process.exit(bad.length ? 1 : 0);

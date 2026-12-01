// Headless shots of the four confirmed gods (web v9.12.2). Usage: node tools/gods_shots.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = '/workspace/void_port_work/god_integrate_1125/shots/';
mkdirSync(OUT, { recursive: true });
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
function watch(pg, tag) {
  pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  pg.on('requestfailed', (r) => errors.push(`[${tag}] requestfailed: ${r.url()} ${r.failure() && r.failure().errorText}`));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function loaded(pg) { await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 }); }
async function skipCine(pg, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await pg.evaluate(() => ({ cine: !!TV.cine, pick: document.getElementById('pick').classList.contains('show'), state: TV.state }));
    if (s.pick) { await pg.click('#pickOpts .opt'); await sleep(300); continue; }
    if (!s.cine && s.state === 'play') { await pg.evaluate(() => { if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click(); }); return true; }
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
  throw new Error('until() timed out');
}

const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
watch(pg, 'gods');
const url = BASE + (BASE.includes('?') ? '&' : '?') + 'nocold=1';
await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await loaded(pg);
const ver = await pg.evaluate(() => document.querySelector('meta[name=void-build]')?.content);
ok('build is v9.12.2', ver === 'v9.12.2', ver);
await pg.evaluate(() => document.querySelector('[data-act=play]').click());
await pg.waitForSelector('#heroSelect.screen:not(.hidden), #heroSelect.screen', { timeout: 15000 }).catch(() => {});
await sleep(400);
await pg.click('[data-hero=archer]');
await skipCine(pg, 90000);
ok('reached play', await pg.evaluate(() => TV.state === 'play'));
await until(pg, () => { try { TVdbg.killAll(); const p = TVdbg.player(); if (p) p.hp = 999; } catch (_) {} return TV.state === 'play' && !!TVdbg.player(); }, 60000);

const expected = {
  ymir: 'Throne_of_Rime',
  ullr: 'Heart_Crystal_Volley',
  pele: 'Lava_Vortex',
  sekhmet: 'Sun_Wrath_Feast',
};
const preload = await pg.evaluate(() => ({
  version: TVx.version,
  models: ['ymir', 'ullr', 'pele', 'sekhmet'].map((k) => ({ k, ok: !!(window.TV3 && TV3.model && TV3.model(k, 1) && TV3.model(k, 1).root) })),
  clips: TVx.clips,
}));
ok('TVx.version is 9.12.2', preload.version === 'v9.12.2', preload.version);
ok('all four god GLBs instantiate', preload.models.every((m) => m.ok), JSON.stringify(preload.models));

for (const gid of ['ymir', 'ullr', 'pele', 'sekhmet']) {
  const info = await pg.evaluate(async (gid) => {
    const f = TVfx;
    if (TVx.emergeState.god) { try { f.scene.remove(TVx.emergeState.god); } catch (_) {} TVx.emergeState.god = null; TVx.emergeState.rig = null; }
    const p = TVdbg.player();
    const crate = { root: { position: p.root.position.clone().set(p.root.position.x, 0, p.root.position.z - 6) } };
    await TVx.emerge(crate, gid === 'pele' || gid === 'sekhmet' ? 'inferno' : 'frost', gid);
    const rig = TVx.emergeState.rig;
    const clips = TVx.clips[gid];
    const has = (n) => !!(rig && rig.has && rig.has(n));
    const god = TVx.emergeState.god;
    // orbit camera onto the god
    if (god && f.cam) {
      try {
        const pos = god.position.clone();
        f.cam.position.set(pos.x + 4.2, pos.y + 3.2, pos.z + 7.5);
        f.cam.lookAt(pos.x, pos.y + 1.6, pos.z);
      } catch (_) {}
    }
    return {
      gid,
      awakened: !!(TVx.emergeState.last && TVx.emergeState.last.awakened),
      model: TVx.emergeState.last && TVx.emergeState.last.model,
      hasIdle: has(clips.idle), hasWalk: has(clips.walk), hasHit: has(clips.hit), hasSig: has(clips.signature),
      cur: rig && rig.cur && rig.cur.getClip ? rig.cur.getClip().name : null,
      meshes: (() => { let n = 0; if (god) god.traverse((m) => { if (m.isMesh) n++; }); return n; })(),
    };
  }, gid);
  ok(`${gid} emerges with clips`, info.awakened && info.model === gid && info.hasIdle && info.hasWalk && info.hasHit && info.hasSig && info.meshes > 0,
    JSON.stringify(info));
  await sleep(400);
  await pg.screenshot({ path: OUT + `web_${gid}_awake.png` });
  // play signature once for a second frame
  await pg.evaluate((gid) => {
    const rig = TVx.emergeState.rig, clips = TVx.clips[gid];
    if (rig && clips) rig.play(clips.signature, { once: true });
  }, gid);
  await sleep(500);
  await pg.screenshot({ path: OUT + `web_${gid}_signature.png` });
  await pg.evaluate(() => { if (TVx.emergeState.god) { try { TVfx.scene.remove(TVx.emergeState.god); } catch (_) {} TVx.emergeState.god = null; TVx.emergeState.rig = null; } });
}

const unique = [...new Set(errors)];
ok('no console errors', unique.length === 0, unique.join(' | '));
const failed = results.filter((r) => !r.pass);
console.log(failed.length ? `RESULT: FAIL (${failed.length} failed)` : `RESULT: PASS (${results.filter((r) => r.pass).length} passed)`);
await b.close();
process.exit(failed.length ? 1 : 0);

// Quick scenario shots for the parity round (one browser boot, several Frostreach views). Usage:
//   OUT=/dir/ node probe_shots.mjs [baseUrl] [scenarios: lair,trial,gate,snow,camp]   (env NOCLEAR=1 disables the clear-view swing)
import { chromium } from 'playwright-core'; import fs from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8842/index.html', WANT = (process.argv[3] || 'lair,trial,gate,snow').split(',');
const OUT = process.env.OUT || '/tmp/probe/'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pg, pred, ms, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(pred, arg)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); }); await sleep(400); } return false; }
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('pq')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('pq', '1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('PAGEERR', e.message)); pg.on('console', (m) => { if (m.type() === 'error') console.log('CONERR', m.text().slice(0, 300)); });
const camSettle = async (pg) => { const pos = () => pg.evaluate(() => { const c = TV3.f.position; return [c.x, c.y, c.z]; }), frames = () => pg.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })); for (let k = 0; k < 80; k++) { const a = await pos(); await frames(); const b = await pos(); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.02) return k; } return -1; }; // headless swiftshader runs ~1 fps with dt clamped to 0.05, so the camera smoothing needs frames, not wall time: wait until the lens stops moving
const shot = async (n) => { await camSettle(pg); await pg.evaluate(() => TVex.shotMode(true)); await pg.screenshot({ path: OUT + n + '.png' }); await pg.evaluate(() => TVex.shotMode(false)); console.log('shot', n); };
const info = (tag) => pg.evaluate((t) => { const h = TVfx.hero().root.position, c = TV3.f.position, P = TVw.state.P.position; return { tag: t, hero: [+(h.x - P.x).toFixed(1), +(h.z - P.z).toFixed(1)], cam: [+(c.x - P.x).toFixed(1), +(c.z - P.z).toFixed(1), +c.y.toFixed(1)], hit: +TVx.cam.hit.toFixed(2), clear: +TVx.cam.clear.toFixed(2), hud: !document.getElementById('hud').classList.contains('hidden') }; }, tag).then((o) => console.log(JSON.stringify(o)));
await pg.goto(BASE + '?nocold=1&nocut=1'); await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000); await sleep(2500);
await pg.evaluate(() => TVex.launch('frost'));
await until(pg, () => !TVex.inKeep() && TVw.state.on && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine && !!TVw.state.target, 360000); await sleep(2000);
if (process.env.NOCLEAR) await pg.evaluate(() => { TVx.clr.enabled = false; });

const camProbe = (tag) => pg.evaluate((t) => {
  const P = TVw.state.P.position, h = TVfx.hero().root, c = TV3.f.position, C = TVx.cam;
  const hm = [h.position.x - P.x, h.position.z - P.z], cm = [c.x - P.x, c.z - P.z];
  const dir = new h.position.constructor(0, 0, -1).applyQuaternion(TV3.f.quaternion);
  const toHero = [hm[0] - cm[0], hm[1] - cm[1]];
  const ang = (a, b) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
  const heroFace = [Math.sin(h.rotation.y), Math.cos(h.rotation.y)];
  return { tag: t, hero: hm.map((v) => +v.toFixed(2)), cam: cm.map((v) => +v.toFixed(2)), camY: +c.y.toFixed(2), heroYaw: +h.rotation.y.toFixed(3), sYaw: +C.sYaw.toFixed(3), yaw: +C.yaw.toFixed(3), clear: +C.clear.toFixed(3), clearGoal: +C.clearGoal.toFixed(3), hit: +C.hit.toFixed(2), sDist: +C.sDist.toFixed(2), sPitch: +C.sPitch.toFixed(3), mode: TVex.state.cam.mode, blend: +TVex.state.cam.blend.toFixed(2),
    // angle between lens->hero and the hero's facing: ~180 deg = lens in front of the hero (hero faces camera), ~0 = lens behind her
    lensVsFaceDeg: +(ang([dir.x, dir.z], heroFace) * 180 / Math.PI).toFixed(1),
    armFromHeroToCam: +Math.hypot(toHero[0], toHero[1]).toFixed(2), circles: TVw.state.circles.length };
}, tag).then((o) => console.log('PROBE', JSON.stringify(o)));

await until(pg, () => !!(TVex.explore() && TVex.explore().data), 240000);
const lm = await pg.evaluate(() => { const D = TVex.explore().data, f = (k, id) => D[k].find((q) => q.id === id), L = TVw.state.lay.locs; return { ymir: f('landmarks', 'lm_ymir'), gate: f('gates', 'gate_inferno'), west: f('gates', 'gate_west_pocket'), lair: D.god_lairs[0], trial: D.trial }; });
const settle = (ms) => until(pg, () => false, ms);
for (const s of WANT) {
  if (s === 'snow') { await pg.evaluate((p) => TVex.place(p.x + 26, p.z + 6, p.x, p.z), lm.ymir); await settle(3000); await shot('10_snow'); await info('snow'); await camProbe('10'); }
  if (s === 'gate') { await pg.evaluate((p) => TVex.place(p.x - 10, p.z, p.x, p.z), lm.gate); await settle(2500); await shot('12_gate'); await info('gate'); }
  if (s === 'trial') { await pg.evaluate((p) => TVex.place(p.x + 12, p.z + 12, p.x, p.z), lm.trial); await camProbe('14-placed'); await settle(3000); await shot('14_trial'); await info('trial'); await camProbe('14'); }
  if (s === 'lair') {
    await pg.evaluate((p) => TVex.place(p.x, p.z - 4, p.x, p.z), lm.west); await settle(600); await pg.evaluate(() => TVex.godPower('ymir'));
    await until(pg, () => TVex.explore().save.has('gates', 'gate_west_pocket'), 8000);
    await pg.evaluate((p) => TVex.place(p.x + 2, p.z, p.x, p.z), lm.lair); await settle(800); await info('lair-before');
    await pg.evaluate(() => TVex.use());
    await until(pg, () => TVex.lairBusy() && TV.boss && TV.boss.alive && !TV.cine, 60000); await settle(1500);
    await shot('25_lair'); await info('lair-fight');
    await pg.evaluate(() => { const b = TV.boss; if (b && b.alive) { b.hp = 0; b.alive = false; TV.onBossDeath && TV.onBossDeath(b); } });
    await until(pg, () => !TVex.lairBusy(), 60000); await settle(1500); await info('lair-after');
  }
}
await b.close();

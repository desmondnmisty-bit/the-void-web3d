// Web close-ups of every character for the smoothing pass. Same 3/4 framing as the Godot tests/smooth_shots.gd, drawn by the
// game's own renderer / lights / materials (TV3.model + TVfx scene), so what you see is what the web build ships.
// Usage: BASE=http://127.0.0.1:8960/ OUT=/abs/dir node tools/smooth_shots.mjs [key,key,...]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8960/';
const OUT = process.env.OUT || '/workspace/void_smooth_1206/shots/web_before/'; fs.mkdirSync(OUT, { recursive: true });
const KEYS = (process.argv[2] ? process.argv[2].split(',') : ['archer', 'orc', 'druid', 'colossus', 'lyra', 'golem', 'enchantress', 'void_god', 'void_god_2', 'void_god_3', 'void_god_4', 'spirit', 'ice_sprite', 'amethyst', 'scorpion', 'ice_warrior', 'ice_monster', 'ice_queen', 'lioness', 'fire_demon', 'minion', 'frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen', 'void_orc', 'void_orc_2', 'winged_demoness', 'runebound_abyssal_warden', 'crimson_hellwing', 'horned_blight_demon', 'tartarus_crystal_golem', 'frostreach_spider', 'ymir', 'ullr', 'pele', 'sekhmet']);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('console', (m) => m.type() === 'error' && errs.push(m.text())); pg.on('pageerror', (e) => errs.push(String(e)));
await pg.goto(BASE + '?nocold=1&auto=archer');
await pg.waitForFunction(() => window.TV && TV.state === 'play', null, { timeout: 240000 });
let calm = 0;
for (let i = 0; i < 200 && calm < 6; i++) {
  const st = await pg.evaluate(() => ({ cine: !!TV.cine, pick: document.getElementById('pick').classList.contains('show') }));
  if (st.pick) await pg.evaluate(() => { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); });
  calm = (!st.cine && !st.pick) ? calm + 1 : 0;
  await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); } });
  await pg.waitForTimeout(400);
}
await pg.evaluate(() => { const p = TVdbg.player(); window.__shotBase = p ? p.root.position.clone() : new TVfx.T.V3(); });
await pg.waitForTimeout(1500);
await pg.evaluate(() => { try { TVdbg.killAll(); const p = TVdbg.player(); if (p) { p.hp = 9999; p.root.visible = false; } } catch (_) {} });
for (const k of KEYS) {
  const info = await pg.evaluate(async (k) => {
    const f = TVfx; const THREE_Box3 = TV3.Box3;
    if (window.__shotRig) { f.scene.remove(window.__shotRig.root); window.__shotRig = null; }
    const rig = TV3.model(k, 1);
    if (!rig || !rig.root) return { k, err: 'no rig' };
    const holder = rig.root; f.scene.add(holder);
    holder.position.copy(window.__shotBase); holder.rotation.set(0, 28 * Math.PI / 180, 0);
    try { rig.play('Idle'); } catch (_) {}
    holder.updateMatrixWorld(true);
    const bb = new THREE_Box3().setFromObject(holder);
    const size = bb.getSize(new bb.min.constructor()), ctr = bb.getCenter(new bb.min.constructor());
    const dy = window.__shotBase.y - bb.min.y; holder.position.y += dy; ctr.y += dy; holder.updateMatrixWorld(true);
    window.__shotRig = rig; window.__shotBox = { size, ctr };
    let tris = 0; holder.traverse((m) => { if (m.isMesh && m.visible) { const g = m.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return { k, h: +size.y.toFixed(2), w: +Math.max(size.x, size.z).toFixed(2), tris };
  }, k);
  if (info.err) { console.log('SKIP', k, info.err); continue; }
  // aim: keep re-applying the camera for a couple of frames (the game loop may steer it)
  for (let i = 0; i < 3; i++) {
    await pg.evaluate(() => {
      const f = TVfx, { size, ctr } = window.__shotBox, fov = 30;
      window.__shotCam = { fov }; TV.cine = { skip: false, advance: false, camFn: () => { const c = window.__shotCam; if (!c.pos) return; f.cam.pos.copy(c.pos); f.cam.look.copy(c.look); f.cam.lookTarget.copy(c.look); f.cam.fov = c.fov; } }; document.getElementById('hud').classList.add('hidden'); const mm = document.getElementById('minimap'); if (mm) mm.style.display = 'none';
      const fit = Math.max(size.y, Math.max(size.x, size.z) * 9 / 16 * 1.15);
      const dist = fit * 0.5 * 1.08 / Math.tan(fov * Math.PI / 360);
      window.__shotCam.pos = new f.T.V3(ctr.x, ctr.y + size.y * 0.04, ctr.z + dist); window.__shotCam.look = new f.T.V3(ctr.x, ctr.y, ctr.z);
    });
    await pg.waitForTimeout(250);
  }
  await pg.screenshot({ path: OUT + k + '.png' });
  console.log('shot', k, JSON.stringify(info));
}
console.log('errors', errs.length, errs.slice(0, 5).join(' | ')); await b.close();

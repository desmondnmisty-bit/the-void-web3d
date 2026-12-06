// Close-ups of the battle roster through the battle bundle's own Rig / stage / lights / bloom (what the Battle screen ships).
// Usage: BASE=http://127.0.0.1:8960/ OUT=/abs/dir node tools/smooth_shots_battle.mjs [key,key,...]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8960/';
const OUT = process.env.OUT || '/workspace/void_smooth_1206/shots/webbattle_after/'; fs.mkdirSync(OUT, { recursive: true });
const BATTLE_ONLY = ['frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen', 'ice_sprite', 'ice_warrior'];
const KEYS = process.argv[2] ? process.argv[2].split(',') : ['archer', 'orc', 'druid', 'spirit', 'minion', 'scorpion', 'amethyst', 'ice_sprite', 'ice_warrior', 'ice_monster', 'ice_queen', 'lioness', 'fire_demon', 'void_god', 'void_god_2', 'void_god_3', 'void_god_4', 'void_orc', 'void_orc_2', 'winged_demoness', 'runebound_abyssal_warden', 'crimson_hellwing', 'horned_blight_demon', 'tartarus_crystal_golem', 'frostreach_spider', 'frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen'];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const pg = await b.newPage({ viewport: { width: Number(process.env.W || 1000), height: Number(process.env.H || 1000) } });
pg.on('console', (m) => m.type() === 'error' && errs.push(m.text())); pg.on('pageerror', (e) => errs.push(String(e)));
await pg.goto(BASE + 'battle/index.html?encounter=frost_patrol&seed=7');
await pg.waitForFunction(() => window.TVbattle && TVbattle.screen() && TVbattle.screen().stage && [...TVbattle.screen().stage.views.values()].some((v) => v.rig && v.rig.model), null, { timeout: 240000 });
await pg.waitForTimeout(1500);
await pg.evaluate(() => {
  const s = TVbattle.screen(), st = s.stage;
  st.actors.visible = false; st.camera.update = () => {};
  for (const m of st.markers || []) { try { m.visible = false; } catch (_) {} }
  for (const el of st.canvas.parentElement.children) if (el !== st.canvas) el.style.display = 'none';
  for (const el of document.body.children) if (!el.contains(st.canvas) && el.tagName !== 'SCRIPT') el.style.display = 'none';
  window.__st = st; window.__RigC = [...st.views.values()].find((v) => v.rig && v.rig.model).rig.constructor;
});
let cur = null;
for (const k of KEYS) {
  const info = await pg.evaluate(async ({ k, bo, base, Z }) => {
    const st = window.__st; if (window.cur) st.scene.remove(window.cur);
    const rig = new window.__RigC();
    const url = new URL(bo.includes(k) ? `models/battle/${k}.glb` : `models/${k}.glb`, base).href;
    try { await rig.setup(url, 1); } catch (e) { return { k, err: String(e) }; }
    if (!rig.model) return { k, err: 'no model' };
    const holder = rig.root; holder.position.set(0, 0, 0); holder.rotation.set(0, 28 * Math.PI / 180, 0);
    st.scene.add(holder); window.cur = holder;
    try { rig.play && rig.play('Idle'); } catch (_) {}
    holder.updateMatrixWorld(true);
    const V = st.cam.position.constructor;
    const box = { min: new V(1e9, 1e9, 1e9), max: new V(-1e9, -1e9, -1e9) };
    let tris = 0;
    holder.traverse((m) => { if (m.isMesh && m.visible && m.geometry) { m.geometry.computeBoundingBox && m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox; if (!bb) return; const corners = []; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) corners.push(new V(x, y, z).applyMatrix4(m.matrixWorld)); for (const c of corners) { box.min.min(c); box.max.max(c); } const g = m.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    const size = box.max.clone().sub(box.min), ctr = box.min.clone().add(box.max).multiplyScalar(0.5);
    holder.position.y -= box.min.y; ctr.y -= box.min.y; holder.updateMatrixWorld(true);
    const fov = 30, asp = st.cam.aspect || 3, fit = Math.max(size.y, Math.max(size.x, size.z) / asp * 1.15), dist = fit * 0.5 * 1.08 / Math.tan(fov * Math.PI / 360) * Z; if (Z < 1) ctr.y += size.y * 0.22;
    st.cam.fov = fov; st.cam.position.set(ctr.x, ctr.y + size.y * 0.04, ctr.z + dist); st.cam.lookAt(ctr.x, ctr.y, ctr.z); st.cam.updateProjectionMatrix();
    return { k, h: +size.y.toFixed(2), tris: Math.round(tris) };
  }, { k, bo: BATTLE_ONLY, base: BASE, Z: Number(process.env.ZOOM || 0.6) }).catch((e) => ({ k, err: String(e) }));
  if (info.err) { console.log('SKIP', k, info.err); continue; }
  await pg.waitForTimeout(1200);
  const cr = await pg.evaluate(() => { const r = window.__st.canvas.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await pg.screenshot({ path: OUT + k + '.png', clip: cr });
  await pg.evaluate(() => { const st = window.__st; if (window.cur) st.scene.remove(window.cur); });
  console.log('shot', k, JSON.stringify(info));
}
console.log('errors', errs.length, errs.slice(0, 5).join(' | ')); await b.close();

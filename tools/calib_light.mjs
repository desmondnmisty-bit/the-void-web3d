// Frostreach lighting calibration: boots once, parks the hero at shots 10 / 12 / 13, applies each parameter set live (TVgfx hook) and writes a png per set.
// Usage: OUT=/dir/ SETS='[{"n":"a","hemi":1,"sun":2,"exp":0.9}]' node calib_light.mjs [baseUrl]
import { chromium } from 'playwright-core'; import fs from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8842/index.html', OUT = process.env.OUT || '/tmp/cal/', SETS = JSON.parse(process.env.SETS || '[]'), SC = (process.env.SCENES || '10,12,13').split(',');
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pg, pred, ms, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(pred, arg)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); }); await sleep(400); } return false; }
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('pq')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('pq', '1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
const frames = (n = 3) => pg.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const camSettle = async () => { const pos = () => pg.evaluate(() => { const c = TV3.f.position; return [c.x, c.y, c.z]; }); for (let k = 0; k < 80; k++) { const a = await pos(); await frames(); const c = await pos(); if (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) < 0.02) return k; } return -1; };
await pg.goto(BASE + '?nocold=1&nocut=1'); await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000); await sleep(2500);
await pg.evaluate(() => TVex.launch('frost'));
await until(pg, () => !TVex.inKeep() && TVw.state.on && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine && !!TVw.state.target, 360000); await sleep(2000);
await until(pg, () => !!(TVex.explore() && TVex.explore().data), 240000);
console.log('gfx', JSON.stringify(await pg.evaluate(() => ({ vig: TVgfx.h.uniforms.vig.value, con: TVgfx.h.uniforms.con.value, sat: TVgfx.h.uniforms.sat.value, bloom: TVgfx.m.strength, bt: TVgfx.m.threshold, env: TVgfx.d.environmentIntensity, hemi: TVgfx.g.intensity, sun: TVgfx._.intensity, exp: TVgfx.r.toneMappingExposure, sunO: window.TVsunO }))));
const lm = await pg.evaluate(() => { const D = TVex.explore().data, f = (k, id) => D[k].find((q) => q.id === id); return { ymir: f('landmarks', 'lm_ymir'), gate: f('gates', 'gate_inferno'), camp: f('camps', 'camp_ridge'), trial: D.trial }; });
const apply = (s) => pg.evaluate((s) => { const G = TVgfx; if (s.hemi != null) G.g.intensity = s.hemi; if (s.sun != null) G._.intensity = s.sun; if (s.rim != null) G.v.intensity = s.rim; if (s.exp != null) G.r.toneMappingExposure = s.exp; if (s.env != null) G.d.environmentIntensity = s.env; if (s.con != null) G.h.uniforms.con.value = s.con; if (s.sat != null) G.h.uniforms.sat.value = s.sat; if (s.tint) G.h.uniforms.tint.value.setRGB(...s.tint); if (s.gc != null) { TV3.P().traverse((o) => { if (o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 200 && o.geometry.parameters.height === 240 && !o.material.transparent) o.material.color.set(s.gc); }); } if (s.hg != null) G.g.groundColor.set(s.hg); if (s.sunO !== undefined) window.TVsunO = s.sunO; if (s.sh != null) { G._.castShadow = !!s.sh; } if (s.vig != null) G.h.uniforms.vig.value = s.vig; if (s.bs != null) G.m.strength = s.bs; if (s.bt != null) G.m.threshold = s.bt; if (s.br != null) G.m.radius = s.br; }, s);
const scenes = {
  '10': async () => { await pg.evaluate((p) => TVex.place(p.x + 26, p.z + 6, p.x, p.z), lm.ymir); await until(pg, () => false, 3000); },
  '12': async () => { await pg.evaluate((p) => TVex.place(p.x - 10, p.z, p.x, p.z), lm.gate); await until(pg, () => false, 2500); },
  '13': async () => { const a = Math.PI * 2 * (+process.env.K13 || 3) / 8, o = { x: 5 * Math.cos(a) - 12 * Math.sin(a), z: 5 * Math.sin(a) + 12 * Math.cos(a) }; await pg.evaluate(([p, o]) => TVex.place(p.x + o.x, p.z + o.z, p.x, p.z), [lm.camp, o]); await until(pg, () => TVex.state.cam.mode === 'combat' && TVex.state.cam.blend > 0.95, 15000); await until(pg, () => false, 800); },
};
for (const sc of SC) {
  await scenes[sc](); await camSettle(); await pg.evaluate(() => TVex.shotMode(true));
  for (const s of SETS) { await apply(s); await frames(3); await pg.screenshot({ path: `${OUT}${sc}_${s.n}.png` }); console.log(sc, s.n, JSON.stringify(await pg.evaluate(() => { const h = TVfx.hero().root.position, c = TV3.f.position; return [+h.x.toFixed(1), +h.z.toFixed(1), +c.x.toFixed(1), +c.z.toFixed(1)]; }))); }
  await pg.evaluate(() => TVex.shotMode(false)); console.log('scene', sc, 'done');
}
await b.close();

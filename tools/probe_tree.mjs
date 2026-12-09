// Shot 13 / 11 / 14 probe: meshes between the lens and the hero / camp enemies (name, type, size, distance).
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('i')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('i','1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.evaluate(f)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); o && o.click(); } }); await sleep(500); } return false; };
await pg.goto('http://127.0.0.1:8842/index.html?nocold=1&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
await until(() => TVex.inKeep() && TV.state === 'play' && !TV.cine, 300000);
let built = false; for (let k = 0; k < 4 && !built; k++) { await pg.evaluate(() => { if (TVex.inKeep()) TVex.launch('frost'); }); built = await until(() => !TVex.inKeep() && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine, 200000); }
const ex = () => pg.evaluate(() => TVex.explore().data);
const D = await ex();
const spot = process.env.SPOT || 'camp';
if (spot === 'camp') {
  const camp = D.camps.find((c) => c.id === 'camp_ridge');
  await pg.evaluate(([c]) => TVex.place(c.x + 10, c.z + 28, c.x, c.z), [camp]); await sleep(3000);
  await pg.evaluate(([c]) => TVex.place(c.x + 5, c.z + 12, c.x, c.z), [camp]);
  await until(() => TVex.state.cam.mode === 'combat' && TVex.state.cam.blend > 0.95, 30000);
} else if (spot === 'totem') {
  const t = D.totems.find((c) => c.id === 'totem_ullr');
  await pg.evaluate(([c]) => TVex.place(c.x + 8, c.z, c.x, c.z), [t]);
} else if (spot === 'trial') {
  const t = D.trial; await pg.evaluate(([c]) => TVex.place(c.x + 12, c.z + 12, c.x, c.z), [t]);
}
await sleep(3000);
console.log(JSON.stringify(await pg.evaluate(() => {
  const S = TVw.state, P = S.P.position, cam = TV3.f, h = TVfx.hero().root.position;
  const cm = { x: cam.position.x - P.x, y: cam.position.y, z: cam.position.z - P.z }, hm = { x: h.x - P.x, y: h.y, z: h.z - P.z };
  const M4 = S.P.matrixWorld.constructor; const targets = [{ n: 'hero', p: { x: hm.x, y: hm.y + 1.0, z: hm.z } }];
  for (const e of TV.enemies) if (e.alive && e.root.position.distanceTo(h) < 20) targets.push({ n: 'enemy', p: { x: e.root.position.x - P.x, y: e.root.position.y + 1, z: e.root.position.z - P.z } });
  const segDist = (a, b, c) => { const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }; const t = Math.max(0, Math.min(1, (ab.x * ac.x + ab.y * ac.y + ab.z * ac.z) / (ab.x * ab.x + ab.y * ab.y + ab.z * ab.z || 1))); return { d: Math.hypot(ac.x - ab.x * t, ac.y - ab.y * t, ac.z - ab.z * t), t }; };
  const hits = [];
  S.P.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const n = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < n; i++) {
      let mw = o.matrixWorld; if (o.isInstancedMesh) { const im = new M4(); o.getMatrixAt(i, im); mw = new M4().multiplyMatrices(o.matrixWorld, im); }
      const wb = o.geometry.boundingBox.clone().applyMatrix4(mw); wb.translate({ x: -P.x, y: 0, z: -P.z });
      const c = wb.getCenter(new (S.P.position.constructor)()); const sz = wb.getSize(new (S.P.position.constructor)());
      const r = Math.max(sz.x, sz.z) / 2;
      for (const tg of targets) { const q = segDist(cm, tg.p, c); if (q.d < r + 0.3 && q.t < 0.95) hits.push({ tgt: tg.n, mesh: o.name || o.type, geo: o.geometry.type, inst: o.isInstancedMesh ? i : null, cx: +c.x.toFixed(1), cy: +c.y.toFixed(1), cz: +c.z.toFixed(1), sx: +sz.x.toFixed(1), sy: +sz.y.toFixed(1), sz2: +sz.z.toFixed(1), d: +q.d.toFixed(2), t: +q.t.toFixed(2) }); }
    }
  });
  hits.sort((a, b) => a.t - b.t);
  return { cm, hm, nTargets: targets.length, hits: hits.slice(0, 14) };
})));
await pg.screenshot({ path: '/workspace/void_explore_1208/report/int_web/probe_' + spot + '.png' });
await b.close();

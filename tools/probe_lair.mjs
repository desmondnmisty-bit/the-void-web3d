// Lair-fight camera probe: which collision circles shorten the boss camera arm.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('i')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('i','1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.evaluate(f)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); o && o.click(); } }); await sleep(400); } return false; };
await pg.goto((process.argv[2] || 'http://127.0.0.1:8841/index.html') + '?nocold=1&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
await until(() => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000);
let built = false; for (let k = 0; k < 4 && !built; k++) { await pg.evaluate(() => { if (TVex.inKeep()) TVex.launch('frost'); }); built = await until(() => !TVex.inKeep() && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine, 150000); console.log('try', k, built, JSON.stringify(await pg.evaluate(() => ({ keep: TVex.inKeep(), st: TV.state, cine: !!TV.cine, ex: !!TVex.explore() })))); }
await pg.evaluate(() => { TVex.openGate('gate_west_pocket'); const d = TVex.explore().data.god_lairs[0]; TVex.place(d.x + 2, d.z, d.x, d.z); });
await sleep(3000);
await pg.evaluate(() => TVex.exUse('lair', 'lair_kryos_vane'));
await until(() => TVex.lairBusy() && TV.boss && TV.boss.alive && !TV.cine, 90000); await sleep(4000);
console.log(JSON.stringify(await pg.evaluate(async () => {
  const o = TVx.camFollow, rec = []; TVx.camFollow = function (e, B, V, L) { const r = o.apply(this, arguments); if (rec.length < 3) { const C = TVx.cam, CAM = TVx.camCfg, S = TVw.state, vy = C.sYaw + CAM.sideAngle, cp = Math.cos(C.sPitch), dx = Math.sin(vy) * cp, dy = -Math.sin(C.sPitch), dz = Math.cos(vy) * cp; const px = C.pivot.x, py = C.pivot.y, pz = C.pivot.z, ox = px - S.P.position.x, oz = pz - S.P.position.z; let best = C.sDist, who = null; for (const c of S.circles) { const R = c.r + CAM.collisionRadius, fx = ox - c.x, fz = oz - c.z; const A = dx*dx+dz*dz, B2 = 2*(fx*dx+fz*dz), Cc = fx*fx+fz*fz-R*R; if (Cc <= 0) continue; const disc = B2*B2-4*A*Cc; if (disc < 0) continue; const t = (-B2-Math.sqrt(disc))/(2*A); if (t >= 0 && t < best) { best = t; who = { x: c.x, z: c.z, r: c.r, keys: Object.keys(c).join(',') }; } } const floor = (py + dy*best < CAM.collisionRadius && dy < 0); rec.push({ mine: best, who, floor, dy, sDist: C.sDist, ox, oz,  Bpos: [B.pos.x - TVw.state.P.position.x, B.pos.y, B.pos.z - TVw.state.P.position.z], cine: !!L.cine }); } return r; };
  await new Promise((res) => setTimeout(res, 3000)); TVx.camFollow = o;
  const S = TVw.state, P = S.P.position, piv = TVx.cam.pivot, near = S.circles.filter((c) => Math.hypot(c.x - (piv.x - P.x), c.z - (piv.z - P.z)) < 12).map((c) => [+c.x.toFixed(1), +c.z.toFixed(1), c.r]);
  return { rec, near, f: [TV3.f.position.x - P.x, TV3.f.position.y, TV3.f.position.z - P.z] };
})));
console.log(JSON.stringify(await pg.evaluate(() => {
  const S = TVw.state, P = S.P.position, C = TVx.cam, cfg = TVx.camCfg, c = TV3.f.position, h = TVfx.hero().root.position;
  const piv = C.pivot, vy = C.sYaw + cfg.sideAngle, cp = Math.cos(C.sPitch), dx = Math.sin(vy) * cp, dz = Math.cos(vy) * cp;
  const ox = piv.x - P.x, oz = piv.z - P.z, hits = [];
  for (const k of S.circles) { const R = k.r + (cfg.collisionRadius || 0.28), fx = ox - k.x, fz = oz - k.z, A = dx*dx+dz*dz, B = 2*(fx*dx+fz*dz), Cc = fx*fx+fz*fz-R*R; const disc = B*B-4*A*Cc; if (disc < 0 || Cc <= 0) continue; const t = (-B - Math.sqrt(disc))/(2*A); if (t >= 0 && t < 12) hits.push({ x: k.x, z: k.z, r: k.r, t: +t.toFixed(2), keys: Object.keys(k).join(',') }); }
  const lr = TVex.explore().nodes.lair_kryos_vane, g = TVex.explore().gates.gate_west_pocket; return { piv: { x: piv.x - P.x, y: piv.y, z: piv.z - P.z }, dir: [dx, -Math.sin(C.sPitch), dz], nCirc: S.circles.length, label: lr && lr.userData.nameLabel ? lr.userData.nameLabel.visible : 'none', slab: g ? g.ice.visible : 'nogate', hit: C.hit, sDist: C.sDist, yaw: C.sYaw, pitch: C.sPitch, heroMap: { x: h.x - P.x, z: h.z - P.z }, camMap: { x: c.x - P.x, z: c.z - P.z, y: c.y }, hits };
})));
for (let k = 0; k < 3; k++) { console.log('t', k, JSON.stringify(await pg.evaluate(() => { const P = TVw.state.P.position, b = TV.boss, h = TVfx.hero().root.position, c = TV3.f.position; return { boss: b ? [b.root.position.x - P.x, b.root.position.z - P.z, b.root.scale.y] : null, hero: [h.x - P.x, h.z - P.z], cam: [c.x - P.x, c.y, c.z - P.z], look: [TVx.cam.look.x - P.x, TVx.cam.look.y, TVx.cam.look.z - P.z] }; }))); await pg.screenshot({ path: '/tmp/lairprobe' + k + '.png' }); await sleep(2500); }
await b.close();

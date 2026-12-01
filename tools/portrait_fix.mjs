// v9.12 portrait fixes: stage/WAVE line must not overlap the Choice/buff list; Druid must be in frame at spawn. Also checks landscape is unchanged.
import { chromium } from 'playwright-core';
const BASE = 'http://127.0.0.1:8792/index.html', OUT = '/workspace/void_web_parity/shots/';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const probe = () => {
  const B = TVfx.cam, h = TVdbg.player().root.position, A = innerWidth / innerHeight;
  const f = [B.look.x - B.pos.x, B.look.y - B.pos.y, B.look.z - B.pos.z], n = Math.hypot(...f); f.forEach((v, i) => f[i] = v / n);
  let r = [-f[2], 0, f[0]]; const rn = Math.hypot(...r); r = r.map((v) => v / rn);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const pts = [0.2, 1.0, 1.8].map((y) => { const d = [h.x - B.pos.x, h.y + y - B.pos.y, h.z - B.pos.z]; const dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]; const t = Math.tan(B.fov * Math.PI / 360); return [dot(r) / (dot(f) * t * A), dot(u) / (dot(f) * t)]; });
  const s = document.getElementById('stage').getBoundingClientRect(), bf = document.getElementById('buffs').getBoundingClientRect();
  return { pts, stageBottom: s.bottom, buffsTop: bf.top, buffsText: document.getElementById('buffs').textContent.trim(), stage: document.getElementById('stage').textContent, fov: B.fov };
};
for (const [tag, vp] of [['portrait', { width: 412, height: 915 }], ['landscape', { width: 915, height: 412 }]]) {
  const mc = await __nc(await b.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }));
  const mp = await mc.newPage();
  await mp.goto(BASE + '?auto=druid&nocut=1');
  await mp.waitForFunction(() => window.TVx && TVx.camFollow && !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
  await mp.evaluate(() => { localStorage.setItem('tvCoachSeen5', '1'); });
  await mp.waitForFunction(() => TV.state === 'play' && !TV.cine && TV.enemies.some((e) => e.alive), null, { timeout: 240000 });
  const t = await mp.evaluate(() => TV.time); await mp.waitForFunction((t) => TV.time > t + 2.0, t, { timeout: 240000 });
  const r = await mp.evaluate(probe);
  console.log(tag, JSON.stringify(r));
  const inFrame = r.pts.every(([x, y]) => Math.abs(x) < 0.92 && Math.abs(y) < 0.95);
  ok(inFrame, `${tag}: Druid feet/chest/head in frame at spawn`);
  if (r.buffsText) ok(r.stageBottom <= r.buffsTop + 1, `${tag}: WAVE line (bottom ${r.stageBottom.toFixed(0)}) clears Choice list (top ${r.buffsTop.toFixed(0)})`);
  else ok(false, `${tag}: no Choice text present to check`);
  if (tag === 'landscape') ok(Math.abs(r.fov - 46) < 1, 'landscape: lens unchanged (46)');
  await mp.screenshot({ path: OUT + `v912_50_phone_${tag}_spawn_fixed.png` });
  await mc.close();
}
await b.close();
console.log(fail ? `FAILED ${fail}` : 'ALL PASS'); process.exit(fail ? 1 : 0);

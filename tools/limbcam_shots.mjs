// Web twin of tests/limbcam_shots.gd: 01-camera, 02/03-walk (W held), 04-strafe (D held), 05-closeup (3/4 front of the hero).
// BASE=... OUT=dir SUFFIX=_after [TOUCH=1 VW=915 VH=412] node webshots.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8971/';
const OUT = process.env.OUT || '/workspace/void_limbcam_1208/shots/web/'; fs.mkdirSync(OUT, { recursive: true });
const SUF = process.env.SUFFIX || '';
const VW = +(process.env.VW || 1280), VH = +(process.env.VH || 720), TOUCH = !!process.env.TOUCH;
const HERO = process.env.HERO || 'archer';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext(TOUCH ? { viewport: { width: VW, height: VH }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: VW, height: VH } });
const pg = await ctx.newPage(); const errs = [];
pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await pg.goto(BASE + `?nocold=1&auto=${HERO}` + (process.env.QS || ''));
await pg.waitForFunction(() => window.TV && TV.state === 'play', null, { timeout: 240000 });
for (let i = 0, calm = 0; i < 200 && calm < 6; i++) {
  const st = await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; document.querySelector('#dlgChoices > *')?.click(); } const pk = document.getElementById('pick').classList.contains('show'); if (pk) document.querySelector('#pickOpts .opt')?.click(); return !TV.cine && !pk; });
  calm = st ? calm + 1 : 0; await pg.waitForTimeout(400);
}
await pg.evaluate(() => { const p = TVdbg.player(); p.hp = 9999; });
const shot = async (n) => { await pg.screenshot({ path: `${OUT}web_${n}${SUF}.png` }); console.log('shot', n); };
await pg.waitForTimeout(1500); await shot('01-camera');
const info = await pg.evaluate(() => { const c = TVfx.cam, h = TVdbg.player(); return { cam: c.pos.toArray().map((x) => +x.toFixed(2)), look: c.look.toArray().map((x) => +x.toFixed(2)), hero: h.root.position.toArray().map((x) => +x.toFixed(2)), dist: +c.pos.distanceTo(c.look).toFixed(2), cfg: TVx.camCfg, look_ok: window.__tvLook }; });
console.log(JSON.stringify(info));
const hold = async (key, ms) => { if (TOUCH) { await pg.keyboard.down(key); } else await pg.keyboard.down(key); await pg.waitForTimeout(ms); };
await hold('KeyW', 1200); await shot('02-walk'); await pg.waitForTimeout(170); await shot('03-walk'); await pg.keyboard.up('KeyW');
await hold('KeyD', 1000); await shot('04-strafe'); await pg.keyboard.up('KeyD');
await pg.waitForTimeout(1200);
await pg.evaluate(() => { const f = TVfx, h = TVdbg.player(), p = h.root.position, ry = h.root.rotation.y;
  const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); // hero faces +Z local
  const pos = new f.T.V3(p.x + fx * 3.2 - rx * 1.6, p.y + 1.7, p.z + fz * 3.2 - rz * 1.6), look = new f.T.V3(p.x, p.y + 1.05, p.z);
  TV.cine = { skip: false, advance: false, camFn: () => { f.cam.pos.copy(pos); f.cam.look.copy(look); f.cam.lookTarget.copy(look); f.cam.fov = 40; } }; });
await pg.waitForTimeout(1500); await shot('05-closeup');
await pg.evaluate(() => { TV.cine = null; });
console.log('errors', errs.length, errs.slice(0, 5).join(' | ')); await b.close();

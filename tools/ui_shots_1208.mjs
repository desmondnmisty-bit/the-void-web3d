// Title + Frostreach HUD screenshots (desktop 1280x720, phone landscape 844x390 touch). Usage:
//   node tools/ui_shots_1208.mjs <tag> [baseUrl] [outDir]
import { chromium } from 'playwright-core';
const TAG = process.argv[2] || 'shot';
const BASE = process.argv[3] || 'http://127.0.0.1:8792/index.html';
const OUT = (process.argv[4] || '/workspace/void_audio_1208/shots/web') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const errors = [];
const loaded = (pg) => pg.waitForFunction(() => window.TV && document.getElementById('loading') && !document.getElementById('loading').classList.contains('show'), null, { timeout: 90000 });
const sizes = [{ n: 'desktop_1280x720', o: { viewport: { width: 1280, height: 720 } } }, { n: 'phone_844x390', o: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }];
for (const s of sizes) {
  const ctx = await b.newContext(s.o);
  await ctx.addInitScript(() => { window.__tvwAutowalk = false; window.__tvNoLoot = true; try { localStorage.clear(); } catch (_) {} });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(`[${s.n}] ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${s.n}] console.error: ${m.text()}`); });
  await pg.goto(BASE + '?nocold=1'); await loaded(pg); await sleep(3000);
  // Godot's title backdrop (CameraRig MENU) orbits at 0.08 rad per second of its own clock; the shot (tests/probe_title.gd) is taken at clock 3.96 s = camera (19.0, 7, 6.23). The web orbit
  // runs on wall-clock seconds since page load, so the shot used to show another side of the arena (the near pillar gem filled the frame as a big cyan orb). Pin the same phase.
  await pg.evaluate(() => { window.TVmenuT = 3.96; }); await sleep(600);
  await pg.screenshot({ path: `${OUT}web_title_${s.n}_${TAG}.png` });
  await pg.goto(BASE + '?nocold=1&auto=archer&nocut=1'); await loaded(pg);
  await pg.waitForFunction(() => TV.state === 'play' && !TV.cine, null, { timeout: 90000 });
  if (s.o.hasTouch) { await pg.touchscreen.tap(420, 200); }
  // Godot's HUD shot (tests/ui_audio_shots.gd --mode=hud, probed by tests/probe_hud.gd): the run starts in the Arena I clearing, hero at map (-38, 129) facing -Z (rotation.y = PI),
  // the close action camera in combat (arm 7.4 m, side angle 0.7). Same spot, same facing, same camera on the web.
  await pg.waitForFunction(() => window.TVex && TVex.explore && TVex.explore() && TVex.explore().built, null, { timeout: 120000 }).catch(() => {});
  await pg.evaluate(() => { try { TVex.cam.enabled = false; TVex.state.cam.mode = 'combat'; TVex.state.cam.blend = 1; TVex.place(-38, 129, -38, 100); TVex.setFacing(Math.PI); } catch (_) {} });
  await sleep(3500);
  await sleep(1500);
  await pg.evaluate(() => { for (const t of ['Choice: +15% dmg', 'Choice: +15 max HP']) TV.buffs.push(t); document.getElementById('buffs').innerHTML = TV.buffs.map((e) => '• ' + e).join('<br>'); });
  await sleep(1500);
  await pg.screenshot({ path: `${OUT}web_hud_${s.n}_${TAG}.png` });
  await ctx.close();
}
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await b.close();

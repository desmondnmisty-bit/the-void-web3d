// Same frozen frame, v9.11.4 look vs v9.12.0 frost idle / combat / flash, to check the ice floor is not washed out.
import { chromium } from 'playwright-core';
const OUT = '/workspace/void_web_parity/shots/';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const pg = await b.newPage({ viewport: { width: 1024, height: 576 } });
await pg.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
await pg.goto('http://127.0.0.1:8792/index.html?nocold=1&auto=archer&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.waitForFunction(() => TV.state === 'play' && TV.enemies.length >= 2, null, { timeout: 240000 });
await pg.evaluate(() => { TV.paused = true; window.__tick = TVx.tick; TVx.tick = () => {}; });
const set = async (name, fn) => { await pg.evaluate(fn); await new Promise((r) => setTimeout(r, 1500)); await pg.screenshot({ path: OUT + name }); };
await set('ab_0_v9114_look.png', () => { const f = TVfx; f.rim.color.set(f.realm.frost.rim); f.rim.intensity = 1.2; f.post.uniforms.con.value = 1; f.post.uniforms.sat.value = 1; f.post.uniforms.vig.value = 1; f.bloom.strength = 0.6; f.snowGeo.setDrawRange(0, 900); });
await set('ab_1_v912_idle.png', () => { const f = TVfx; f.rim.color.setRGB(0.22, 0.78, 1, 'srgb'); f.rim.intensity = 1.2 * TVx.atmoCfg.frostRimBase; f.post.uniforms.con.value = TVx.atmoCfg.contrast; f.post.uniforms.sat.value = TVx.atmoCfg.saturation; f.snowGeo.setDrawRange(0, 415); });
await set('ab_2_v912_combat.png', () => { const f = TVfx; f.rim.color.setRGB(0.55, 0.92, 1, 'srgb'); f.rim.intensity = 1.2 * TVx.atmoCfg.frostRimBase * 1.25; f.snowGeo.setDrawRange(0, 900); });
await set('ab_3_v912_flash.png', () => { const f = TVfx; f.bloom.strength = 0.6 * (1 + 0.36 / 0.52); f.post.uniforms.vig.value = 1.3; });
await b.close();

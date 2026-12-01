// Phone landscape shot of a Void Draw fusion boss (Lyra + Magma Golem = STEAMSONG GOLEM via ?start=void).
import { chromium } from 'playwright-core';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const mc = await __nc(await b.newContext({ viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true }));
const mp = await mc.newPage();
await mp.goto('http://127.0.0.1:8792/index.html?auto=druid&start=void&nocut=1');
await mp.waitForFunction(() => window.TVx && TVx.camFollow && !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await mp.evaluate(() => localStorage.setItem('tvCoachSeen5', '1'));
await mp.waitForFunction(() => TV.boss && TV.boss.alive && TV.state === 'play' && !TV.cine, null, { timeout: 400000, polling: 500 });
const t = await mp.evaluate(() => TV.time); await mp.waitForFunction((t) => TV.time > t + 2, t, { timeout: 240000 });
const info = await mp.evaluate(() => ({ name: TV.boss.def.name, hp: TV.boss.maxHp, scale: TV.boss.def.scale, fused: TV.boss.def.fused && TV.boss.def.fused.name }));
await mp.screenshot({ path: '/workspace/void_web_parity/shots/v912_42_phone_landscape_fusion_boss.png' });
console.log(JSON.stringify(info));
await b.close();

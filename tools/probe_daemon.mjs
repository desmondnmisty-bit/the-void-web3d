// Persistent probe session: boots the game once (MODE=keep stops in the Keep, MODE=frost launches Frostreach and waits for the explore data), then runs every
// command module dropped at $DIR/cmd.mjs (default export async ({pg, ctx, b, until, frames, camSettle, sleep, lm, fs, DIR}) => result). The result goes to $DIR/out.txt,
// $DIR/done is touched when finished. Touch $DIR/quit to stop. Usage: DIR=/tmp/r5 MODE=frost node probe_daemon.mjs [baseUrl]
import { chromium } from 'playwright-core'; import fs from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8842/index.html', DIR = process.env.DIR || '/tmp/r5', MODE = process.env.MODE || 'frost', W = +process.env.W || 1280, H = +process.env.H || 720;
fs.mkdirSync(DIR, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pg, pred, ms, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(pred, arg)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } }).catch(() => {}); await sleep(500); } return false; }
const ctx = await b.newContext({ viewport: { width: W, height: H } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('pq')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('pq', '1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage(); pg.on('pageerror', (e) => fs.appendFileSync(DIR + '/log.txt', 'PAGEERR ' + e.message + '\n'));
pg.on('console', (m) => { if (m.type() === 'error') fs.appendFileSync(DIR + '/log.txt', 'CONSOLE ' + m.text().slice(0, 200) + '\n'); });
const frames = (n = 3) => pg.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const camSettle = async () => { const pos = () => pg.evaluate(() => { const c = TV3.f.position; return [c.x, c.y, c.z]; }); for (let k = 0; k < 80; k++) { const a = await pos(); await frames(); const c = await pos(); if (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) < 0.01) { await frames(); const d = await pos(); if (Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]) < 0.01) return; } } };
await pg.goto(BASE + (process.env.QS || '?nocold=1&nocut=1')); await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 300000 });
let lm = null;
if (MODE !== 'title') {
  await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
  await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 180000); await sleep(2500);
  if (MODE === 'frost') {
    await pg.evaluate(() => TVex.launch('frost'));
    await until(pg, () => !TVex.inKeep() && TVw.state.on && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine && !!TVw.state.target, 420000); await sleep(2000);
    await until(pg, () => !!(TVex.explore() && TVex.explore().data), 300000);
    lm = await pg.evaluate(() => { const D = TVex.explore().data, f = (k, id) => D[k].find((q) => q.id === id); return { ymir: f('landmarks', 'lm_ymir'), gate: f('gates', 'gate_inferno'), camp: f('camps', 'camp_ridge'), trial: D.trial }; });
  }
}
fs.writeFileSync(DIR + '/out.txt', 'READY ' + MODE + '\n'); fs.writeFileSync(DIR + '/done', String(Date.now()));
let last = 0;
while (!fs.existsSync(DIR + '/quit')) {
  const p = DIR + '/cmd.mjs';
  if (fs.existsSync(p) && fs.statSync(p).mtimeMs > last) {
    last = fs.statSync(p).mtimeMs; try { fs.unlinkSync(DIR + '/done'); } catch (_) {}
    let res; try { const m = await import(p + '?t=' + last); res = await m.default({ pg, ctx, b, until, frames, camSettle, sleep, lm, fs, DIR }); } catch (e) { res = 'ERR ' + (e && e.stack || e); }
    fs.writeFileSync(DIR + '/out.txt', typeof res === 'string' ? res : JSON.stringify(res, null, 1)); fs.writeFileSync(DIR + '/done', String(Date.now()));
  }
  await sleep(400);
}
await b.close();

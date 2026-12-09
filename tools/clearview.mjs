// Clear-view camera web test (mirrors godot/tests/clear_view_test.gd). Derived from keep.mjs boot (v12.08). Mirrors godot/tests/explore_shots.gd shot for shot
// (same names, same positions) and drives the KEEP flow end to end: stations, MISSIONS board, selling, locks,
// Frostreach (Misty's lore, Dec 8): four landmarks, 3 lore pickups, magma vent / ice wall gates, Ice Colossus + Totem Choice,
// camp, Pele trial / crate, molten gate (opens when the Frostfire Titan falls) -> THE KEEP, THE CONVERGENCE (5 phases).
// Every wait polls a condition (headless swiftshader runs ~2 fps; game timers only advance per frame).
// Usage: node webtools/keep.mjs [baseUrl]   (OUT env = screenshot dir)
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8841/index.html';
const OUT = process.env.OUT || '/workspace/void_explore_1208/report/web_shots/';
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
const watch = (pg, tag) => { pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`)); pg.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /TVex/.test(m.text()))) errors.push(`[${tag}] console: ${m.text()}`); }); pg.on('requestfailed', (r) => { if (!/favicon|posthog/.test(r.url())) errors.push(`[${tag}] requestfailed ${r.url()}`); }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pg, pred, ms, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(pred, arg)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); o && o.click(); } }); await sleep(400); } return false; }
const shot = async (pg, n) => { await pg.evaluate(() => TVex.shotMode(true)); await pg.screenshot({ path: OUT + n + '.png' }); await pg.evaluate(() => TVex.shotMode(false)); }; // toasts / lore card are hidden in screenshots so they compare with Godot's
const st = (pg) => pg.evaluate(() => ({ state: TV.state, cine: !!TV.cine, keep: TVex.inKeep(), prompt: TVex.prompt(), toasts: TVex.state.toasts.map((t) => t.text), err: TVex.state.err || '' }));

const toastHas = (pg, re) => until(pg, (r) => TVex.state.toasts.some((t) => new RegExp(r).test(t.text)), 15000, re.source);
const promptIs = (pg, re) => until(pg, (r) => new RegExp(r).test(TVex.prompt()), 15000, re.source);
const settle = (pg, ms = 1500) => until(pg, () => false, ms);
// headless swiftshader runs ~1 fps and the game dt is clamped to 0.05 s, so the clear-view smoothing (rate 5/s of game time) needs rendered frames, not wall time
const camSettle = async (pg) => { const st = () => pg.evaluate(() => { const c = TV3.f.position; return [c.x, c.y, c.z, TVx.cam.clear, TVx.cam.clearGoal]; }), frames = () => pg.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })); let still = 0; for (let k = 0; k < 120; k++) { const a = await st(); await frames(); const b = await st(); const moved = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (moved < 0.02 && Math.abs(b[3] - b[4]) < 0.005) { if (++still >= 2) return k; } else still = 0; } return -1; };

const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('tvexInit')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('tvexInit', '1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage(); watch(pg, 'keep');
await pg.goto(BASE + '?nocold=1&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
ok('Play -> THE KEEP (hub, not straight into Frostreach)', await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000));
await settle(pg, 2500);
await pg.evaluate(() => TVex.launch('frost'));
ok('Frostreach expedition builds', await until(pg, () => !TVex.inKeep() && TVw.state.on && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine, 180000));
await settle(pg, 1500);
// Godot tests/clear_view_test.gd calls arm.force_mode(&"combat"): pin the combat rig so the explore<->combat blend (side 0.18..0.7, arm 11..7)
// cannot drift between placing the tree and reading the swing (the drift made the tree sit ~0.26 rad off the lens base -> goal -0.35, mid-swing read).
await pg.evaluate(() => { TVex.cam.enabled = false; TVex.state.cam.mode = 'combat'; TVex.state.cam.blend = 1; });
const heroAt = () => pg.evaluate(() => { const h = TVfx.hero().root.position, c = TV3.f.position; return { hx: h.x, hz: h.z, cx: c.x, cz: c.z, hit: TVx.cam.hit, clear: TVx.cam.clear, goal: TVx.cam.clearGoal, dist: Math.hypot(c.x - h.x, c.z - h.z), blend: +TVex.state.cam.blend.toFixed(3), mode: TVex.state.cam.mode }; });
// open ground on the glacial road by the realm gate
const g = await pg.evaluate(() => { const L = TVw.state.lay.locs.gate; return { x: L.x, z: L.z }; });
await pg.evaluate((p) => TVex.place(p.x + 6, p.z - 30, p.x, p.z), g); await settle(pg, 2500); await camSettle(pg);
let a1 = await heroAt(); console.log('open ground', JSON.stringify(a1));
ok('open ground: lens not swung', Math.abs(a1.clear) < 1e-6 && a1.hit >= 6.9, JSON.stringify(a1));
// a tree-sized circle 2.5 m behind the hero along the lens arm
const dir = { x: (a1.cx - a1.hx) / a1.dist, z: (a1.cz - a1.hz) / a1.dist };
await pg.evaluate(([d]) => { const S = TVw.state, P = S.P.position, h = TVfx.hero().root.position; S.circles.push({ x: h.x - P.x + d.x * 2.5, z: h.z - P.z + d.z * 2.5, r: 1.0, __cv: 1 }); }, [dir]);
await pg.evaluate((p) => TVex.place(p.x + 6, p.z - 30, p.x, p.z), g); await settle(pg, 2500); await camSettle(pg);
let a2 = await heroAt(); console.log('tree behind', JSON.stringify(a2));
ok('a tree 2.5 m behind: the arm is not a face-filling close-up (>= 5 m)', a2.hit >= 5 && a2.dist >= 4.5, JSON.stringify(a2));
ok('the lens swung round the hero by >= 0.34 rad and <= 1.75 rad', Math.abs(a2.clear) >= 0.34 && Math.abs(a2.clear) <= 1.751, 'clear=' + a2.clear.toFixed(2));
ok('control yaw untouched by the swing', await pg.evaluate(() => Math.abs(TVx.cam.sYaw - TVx.cam.yaw) < 0.5));
await shot(pg, 'cv_swung');
await pg.evaluate(() => { const S = TVw.state; S.circles = S.circles.filter((c) => !c.__cv); });
await pg.evaluate((p) => TVex.place(p.x + 6, p.z - 30, p.x, p.z), g); await settle(pg, 2500); await camSettle(pg);
let a3 = await heroAt(); console.log('cleared', JSON.stringify(a3));
ok('swings back when the way is clear', Math.abs(a3.clear) < 1e-6 && a3.hit >= 6.9, JSON.stringify(a3));
await b.close();
const bad = results.filter((r) => !r.pass).length; console.log(`clearview: ${results.length - bad}/${results.length} passed`); process.exit(bad ? 1 : 0);

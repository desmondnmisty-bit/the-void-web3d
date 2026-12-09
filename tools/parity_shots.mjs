// Parity shots for the 15 Godot scenes in report/int_godot (title, HUD, THE KEEP views, Frostreach). Usage: node parity_shots.mjs [baseUrl]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8842/index.html';
const OUT = process.env.OUT || '/workspace/void_explore_1208/report/int_web/parity/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pg, pred, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(pred)) return true; await pg.evaluate(() => { if (TV.cine && TV.cine.lines !== undefined) { TV.cine.skip = true; TV.cine.advance = true; } const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); o && o.click(); } }); await sleep(500); } return false; }
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('p')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('p', '1'); } });
let pg = await ctx.newPage(); pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
const shot = async (n) => { await pg.evaluate(() => window.TVex && TVex.shotMode(true)); await pg.screenshot({ path: OUT + n + '.png' }); await pg.evaluate(() => window.TVex && TVex.shotMode(false)); }; // parity fix 6: toasts / lore card hidden, like keep.mjs
// THE KEEP
pg = await ctx.newPage();
await pg.goto(BASE + '?nocold=1&nocut=1'); await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
console.log('keep', await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 300000)); await sleep(2500);
await pg.evaluate(() => TVex.place(0, -22, 0, -42)); await sleep(2500); await shot('02_keep_frostreach_gate');
// Godot's shot save has Frostreach + Inferno cleared, 1338 shards and the Blood Charm as the only sellable item (06 / 07 are taken at the healing station like explore_shots.gd)
await pg.evaluate(() => { TVkeep.recordCleared('frost'); TVkeep.recordCleared('inferno'); TVx.grant(1338 - (TVx.state.shards || 0)); TVx.grantItem('blood_charm'); });
await pg.evaluate(() => TVex.place(-14, 14, -20, 20)); await sleep(1500);
await pg.evaluate(() => TVex.keepUse('board', 'board')); await sleep(900); await shot('06_keep_missions_board'); await pg.evaluate(() => TVex.closePanel());
await pg.evaluate(() => TVex.keepUse('station', 'st_sell')); await sleep(900); await shot('07_keep_selling'); await pg.evaluate(() => TVex.closePanel());
await b.close();

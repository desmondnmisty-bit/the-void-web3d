// Web parity check for Misty's VoidPlayerController + EnemyDummy3D (void-combat-1208).
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8831/index.html';
const OUT = process.env.OUT || '/workspace/void_combat_1208/shots/web/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const pg = await ctx.newPage(); pg.setDefaultNavigationTimeout(180000);
pg.on('pageerror', e => errors.push('pageerror: ' + e.message));
pg.on('console', m => { if (m.type() === 'error' && !/posthog|favicon/i.test(m.text())) errors.push('console.error: ' + m.text()); });
await pg.goto(BASE + '?nocold=1&auto=orc&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.waitForFunction(() => window.TVc && TVc.dummies().length === 3 && TV.state === 'play', null, { timeout: 120000 });
await sleep(1500);
const P = await pg.evaluate(() => TVc.P);
ok(P.dodgeSpeed === 18 && P.dodgeDur === 0.22 && P.dodgeCD === 0.45, 'dodge tuning');
ok(P.baseDmg === 25 && P.range === 2.6 && P.comboWindow === 0.75 && P.knock === 11 && P.hitstop === 0.045, 'combo tuning');
ok(P.dummy.hp === 120 && P.dummy.stagger === 0.22 && P.dummy.damping === 16 && P.dummy.heavy === 14, 'dummy tuning');
// Face the middle dummy from 1.6 m and freeze its neighbours out of the cone.
const setup = async () => pg.evaluate(() => {
  const h = TVfx.hero(), d = TVc.dummies()[1]; // test only: put the dummy back at its spawn spot at rest so impulses don't stack
  window.__home = window.__home || d.root.position.clone(); if (d.alive && d.hp > 0 && !d.__reset) { d.root.position.copy(window.__home); d.vel.x = d.vel.z = 0; }
  const w = d.root.getWorldPosition(new TVfx.T.V3());
  h.root.position.set(w.x, 0, w.z + 1.6); h.facing = Math.PI; h.root.rotation.y = Math.PI;
  const R = TVdbg.inp().R; R.ta = { x: 0, z: -1 }; // aim straight at the dummy (gamepad-style aim)
  TVfx.L.enemies.forEach(e => e.alive && (e.root.position.x += 60));
  return { hp: d.hp };
});
const press = async () => pg.evaluate(() => { TVdbg.inp().Me(); TVdbg.inp().Ne(); });
const waitHit = async (n) => { try { await pg.waitForFunction((n) => TVc.log.filter(e => e.ev === 'hit').length >= n, n, { timeout: 90000 }); } catch (err) { console.log('WAITHIT DBG', n, JSON.stringify(await pg.evaluate(() => { const h = TVfx.hero(); const d = TVc.dummies()[1]; return { cs: h.cstate, atkT: h.atkT, dealt: h.dealt, step: h.step, held: TVc.S.held, buf: TVc.S.buffer, dodgeT: h.dodgeT, hp: h.hp, alive: h.alive, st: TV.state, paused: TV.paused, cine: !!TV.cine, hs: TV.hitStop, h: h.root.position, d: d && d.root.getWorldPosition(new TVfx.T.V3()), dhp: d && d.hp, dalive: d && d.alive, ndum: TVc.dummies().length, log: TVc.log.slice(-4) }; }))); throw err; } };
const waitIdle = async () => pg.waitForFunction(() => TVfx.hero().cstate !== 'attack', null, { timeout: 180000 });
const waitGame = async (sec) => pg.evaluate((sec) => new Promise(r => { const t0 = TVfx.L.time; const f = () => (TVfx.L.time - t0 >= sec ? r() : requestAnimationFrame(f)); f(); }), sec);
let s0 = await setup();
ok(s0.hp === 120, 'dummy 120 HP');
// hit 1
await press(); await waitHit(1); await sleep(30);
let r1 = await pg.evaluate(() => { const d = TVc.dummies()[1]; return { hp: d.hp, flash: d.flashCol, stag: d.stagT, scale: TVfx.L.hitScale, log: TVc.log.slice(-3) }; });
await pg.screenshot({ path: OUT + 'web_hit1_pink.png' });
const dm = await pg.evaluate(() => (TVfx.L.mods && TVfx.L.mods.dmgMul) || 1);
ok(r1.hp === 120 - Math.round(25 * dm), 'hit 1 = round(25 x dmgMul ' + dm + ') (hp ' + r1.hp + ')'); ok(r1.flash === 0xff2d92, 'hit 1 pink flash'); ok(r1.stag > 0, 'stagger');
const hs = await pg.evaluate(() => TVc.log.filter(e => e.ev === 'hitstop'));
ok(hs.length >= 1 && Math.abs(hs[0].dur - 0.045) < 1e-6 && hs[0].scale === 0.12, 'hitstop 0.045 @ 0.12');
await pg.waitForFunction(() => !(TVfx.L.hitStop > 0) && !TVfx.L.hitScale, null, { timeout: 180000 }).then(() => ok(true, ''), () => ok(false, 'hitstop restored'));
await waitIdle();
// hit 2
await setup(); await press(); await waitHit(2); await sleep(30);
let r2 = await pg.evaluate(() => ({ hp: TVc.dummies()[1].hp, flash: TVc.dummies()[1].flashCol, step: TVc.log.filter(e => e.ev === 'hit').slice(-1)[0] }));
await pg.screenshot({ path: OUT + 'web_hit2_pink.png' });
ok(r2.step.step === 2 && r2.step.dmg === Math.round(25 * 1.25 * dm), 'hit 2 = 25 x 1.25 x dmgMul (' + JSON.stringify(r2.step) + ')');
await waitIdle();
// hit 3: finisher knockback + cyan + hop
await setup(); await press(); await waitHit(3); await sleep(45);
let r3 = await pg.evaluate(() => { const d = TVc.dummies()[1]; return { hp: d.hp, flash: d.flashCol, y: d.root.position.y, vz: d.vel.z, last: TVc.log.filter(e => e.ev === 'hit').slice(-1)[0] }; });
await pg.screenshot({ path: OUT + 'web_hit3_cyan_knockback.png' });
ok(r3.last.step === 3 && r3.last.dmg === Math.round(25 * 1.75 * dm), 'hit 3 = 25 x 1.75 x dmgMul'); ok(Math.abs(r3.last.impulse - 20.35) < 0.01, 'finisher impulse 20.35');
ok(r3.flash === 0x3aedff, 'finisher cyan flash'); ok(r3.y > 0, 'heavy hop (y ' + r3.y.toFixed(3) + ')'); ok(r3.vz < 0, 'pushed away');
await pg.waitForFunction(() => { const d = TVc.dummies()[1]; return d.vel.x === 0 && d.vel.z === 0 && d.flashT === 0; }, null, { timeout: 120000 });
{ const fr = await pg.evaluate(() => ({ f: TVc.dummies()[1].flashCol, v: TVc.dummies()[1].vel, ft: TVc.dummies()[1].flashT })); ok(fr.f === null && Math.abs(fr.v.z) < 1e-6 && Math.abs(fr.v.x) < 1e-6, 'flash restored + damping to rest ' + JSON.stringify(fr)); }
// combo window reset after 0.75 s
ok(await pg.evaluate(() => TVfx.hero().step === 0), 'combo window expired');
// dodge
const dd = await pg.evaluate(async () => {
  const h = TVfx.hero(); TVfx.L.paused = false; h.stam = h.maxStam; h.dashCD = 0;
  const p0 = h.root.position.clone(); TVdbg.inp().R.mv = { x: 1, z: 0 };
  TVc.dodge(); const t0 = performance.now(), dT = h.dodgeT, cd = h.dodgeCD;
  return { dT, cd, x0: p0.x };
});
await waitGame(0.08);
await pg.screenshot({ path: OUT + 'web_dodge.png' });
await pg.waitForFunction(() => TVfx.hero().dodgeT <= 0, null, { timeout: 180000 });
const d2 = await pg.evaluate((x0) => { const h = TVfx.hero(); const again = (TVc.dodge(), h.dodgeT); TVdbg.inp().R.mv = null; return { dx: h.root.position.x - x0, again }; }, dd.x0);
ok(Math.abs(dd.dT - 0.22) < 1e-6 && Math.abs(dd.cd - 0.45) < 1e-6, 'dodge 0.22 s / 0.45 s cd');
ok(!(d2.again > 0), 'dodge cooldown blocks an immediate re-dodge');
ok(d2.dx > 3.4 && d2.dx < 4.8, 'dodge travel ~3.96 m (18 x 0.22): ' + d2.dx.toFixed(2));
// defeat: drain the middle dummy
await waitGame(0.5);
for (let i = 0; i < 8; i++) { const alive = await pg.evaluate(() => TVc.dummies()[1] && TVc.dummies()[1].alive && TVc.dummies().length === 3); if (!alive) break; await setup(); await press(); try { await waitHit(4 + i); } catch (err) { console.log('DEFEAT DBG', JSON.stringify(await pg.evaluate(() => { const h = TVfx.hero(); const d = TVc.dummies()[1]; return { cs: h.cstate, atkT: h.atkT, dealt: h.dealt, dodgeT: h.dodgeT, held: TVc.S.held, buf: TVc.S.buffer, aim: h.aim, hp: h.hp, alive: h.alive, st: TV.state, paused: TV.paused, cine: !!TV.cine, h: h.root.position, d: d && d.root.getWorldPosition(new TVfx.T.V3()), dhp: d && d.hp, log: TVc.log.slice(-4) }; }))); throw err; } await waitIdle(); }
await waitGame(0.1);
await pg.screenshot({ path: OUT + 'web_dummy_defeat.png' });
const df = await pg.evaluate(() => ({ n: TVc.dummies().length, defeated: TVc.S.defeated, ev: TVc.log.filter(e => e.ev === 'dummyDefeated').length }));
await waitGame(0.5);
const df2 = await pg.evaluate(() => TVc.dummies().length);
ok(df.defeated === 1 && df.ev === 1, 'dummy defeated once'); ok(df2 === 2, 'defeated dummy removed after shrink');
// footsteps cadence
const st = await pg.evaluate(async () => { const s0 = TVc.steps(); TVdbg.inp().R.mv = { x: 0, z: 1 }; await new Promise(r => { const t0 = TVfx.L.time; const f = () => (TVfx.L.time - t0 >= 2 ? r() : requestAnimationFrame(f)); f(); }); TVdbg.inp().R.mv = null; return TVc.steps() - s0; });
ok(st >= 3, 'footsteps counted every 3.2 m (' + st + ' in 2 s)');
// archer tap shot hits a dummy
await pg.goto(BASE + '?nocold=1&auto=archer&nocut=1');
await pg.waitForFunction(() => window.TVc && TVc.dummies().length === 3 && TV.state === 'play', null, { timeout: 120000 });
await sleep(1200);
await pg.evaluate(() => { const h = TVfx.hero(), d = TVc.dummies()[1], w = d.root.getWorldPosition(new TVfx.T.V3()); h.root.position.set(w.x, 0, w.z + 5); TVdbg.inp().R.ta = { x: 0, z: -1 }; TVfx.L.enemies.forEach(e => e.alive && (e.root.position.x += 60)); TVdbg.inp().Me(); TVdbg.inp().Ne(); });
await waitGame(0.6);
const ar = await pg.evaluate(() => TVc.dummies()[1].hp);
const dmA = await pg.evaluate(() => (TVfx.L.mods && TVfx.L.mods.dmgMul) || 1);
ok(ar === 120 - Math.round(25 * dmA), 'Lyriel tap shot hits a dummy for round(25 x dmgMul) (' + ar + ')');
console.log(JSON.stringify({ r1, r2, r3, dd, d2, df, footsteps: st }, null, 0));
console.log('errors:', errors.length ? errors : 'none');
console.log(`RESULT: ${fail ? 'FAIL' : 'PASS'} (${pass} passed, ${fail} failures)`);
await b.close();

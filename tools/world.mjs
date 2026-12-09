// v9.13.1 overworld test: layout sanity, walking, map edges, a full Frostreach -> Inferno -> Void Draw run,
// phone touch layout. Usage: node tools/world.mjs [baseUrl] [--quick]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:8797/index.html';
const OUT = process.env.OUT || '/workspace/void_explore_1208/report/world_shots/';
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
const watch = (pg, tag) => { pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`)); pg.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /TVw/.test(m.text()))) errors.push(`[${tag}] ${m.type()}: ${m.text()}`); }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loaded = (pg) => pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
async function until(pg, pred, ms, arg) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await pg.evaluate(pred, arg)) return true;
    await pg.evaluate(() => {
      if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); }
      if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); }
      if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click();
      if (document.getElementById('gameover').classList.contains('show')) { window.__deaths = (window.__deaths || 0) + 1; document.querySelector('#gameover [data-act=respawn]').click(); }
    });
    await sleep(300);
  }
  throw new Error('until() timed out: ' + pred.toString().slice(0, 140));
}
// in-page autopilot: follows the route to the current objective with the real movement input
const AUTOPILOT = () => {
  clearInterval(window.__ap); window.__apStuck = 0; let last = null, still = 0;
  window.__ap = setInterval(() => {
    const w = TVw.state; if (!w.target || TV.cine || TV.state !== 'play') { TVw.dbg.steer(null); return; }
    const h = TVw.dbg.heroMap(), r = TVw.dbg.route(w.target); if (!h || !r.length) return;
    let p = r[0]; if (Math.hypot(p[0] - h.x, p[1] - h.z) < 1.6 && r[1]) p = r[1];
    TVw.dbg.steer(p[0] - h.x, p[1] - h.z);
    if (last && Math.hypot(h.x - last.x, h.z - last.z) < 0.02) { still++; if (still > 60) window.__apStuck++; } else still = 0;
    last = h;
  }, 50);
};

async function shotOverview(pg, file, cx, cz, h) {
  await pg.evaluate(([cx, cz, h]) => {
    const P = TV3.P(), B = TV3.B(); window.__ovPrev = TV.cine;
    TV.cine = { skip: false, advance: false, camFn: () => { B.pos.set(cx + P.position.x, h, cz + P.position.z + h * 0.55); B.look.set(cx + P.position.x, 0, cz + P.position.z); B.fov = 55; } };
  }, [cx, cz, h]);
  await sleep(2500); await pg.screenshot({ path: OUT + file });
  await pg.evaluate(() => { TV.cine = window.__ovPrev || null; });
}

// ---------------------------------------------------------------- 1. desktop run
const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} window.__tvNoLoot = true; });
await ctx.addInitScript(() => { setInterval(() => { try { const h = TVfx.hero(); if (h && TV.state === 'play') { h.hp = Math.max(h.hp, 60); } } catch (_) {} }, 200); });
const pg = await ctx.newPage(); watch(pg, 'desktop');
await pg.goto(BASE + '?nocold=1&auto=archer&nocut=1'); await loaded(pg);
await until(pg, () => TV.state === 'play' && !TV.cine && window.TVw && TVw.state.target === 'arena1', 300000);
ok('version v9.13+ / v12.x with the overworld', await pg.evaluate(() => /(9\.1[3-9]\.|9\.2\d\.|12\.\d+\.)\d/.test(TVx.version) && !!TVw.version));
ok('frost overworld on, hero at the gate', await pg.evaluate(() => { const w = TVw.dbg.where(); return w.on && w.realm === 'frost' && Math.abs(w.hero.x - 0) < 0.5 && Math.abs(w.hero.z - 146) < 0.5; }));
// layout sanity: every path is walkable (no collider on it) and every location is free
const lay = await pg.evaluate(() => {
  const S = TVw.state, bad = []; const t = { x: 0, z: 0 };
  // Godot rule: tests/overworld_test.gd checks the layout (river, ridges, border) only, and the Godot paths are 5 m ribbons (Overworld.path_width) whose centre line
  // runs 0.9 m / 1.2 m from the crate1 / crate2 pillar-ring pillars (collider r 0.8). A path sample is walkable when a body (r 0.5) fits somewhere within half the
  // path width of it; locations must be free at their centre.
  const free = (x, z) => { const h = TV3.P(); const e = { x: x + h.position.x, z: z + h.position.z }; TVw.collide(e, 0.5); return Math.hypot(e.x - h.position.x - x, e.z - h.position.z - z) <= 0.05; };
  const test = (x, z, tag) => { let ok = free(x, z); if (!ok && tag === 'path') for (const r of [1.0, 1.75, 2.5]) { for (let k = 0; k < 8 && !ok; k++) ok = free(x + r * Math.cos(k * Math.PI / 4), z + r * Math.sin(k * Math.PI / 4)); if (ok) break; } if (!ok) bad.push(tag + ' ' + x.toFixed(1) + ',' + z.toFixed(1)); };
  for (const pl of S.lay.paths) for (let i = 0; i < pl.length - 1; i++) { const [ax, az] = pl[i], [bx, bz] = pl[i + 1], L = Math.hypot(bx - ax, bz - az); for (let s = 0; s <= L; s += 1) test(ax + (bx - ax) * s / L, az + (bz - az) * s / L, 'path'); }
  for (const k in S.lay.locs) { if (k === 'lair') continue; const l = S.lay.locs[k]; test(l.x, l.z, k); }
  return { bad: bad.slice(0, 12), n: bad.length, circles: S.circles.length };
});
ok('frost: all paths and places are walkable', lay.n === 0, JSON.stringify(lay));
await pg.screenshot({ path: OUT + 'w01_frost_gate_closecam.png' });
// map edges: walk at the four walls and two corners
const edges = await pg.evaluate(async () => {
  const S = TVw.state, b = S.lay.bounds, out = [];
  const tryDir = async (sx, sz, dx, dz) => { TVw.dbg.tp(sx, sz); for (let i = 0; i < 40; i++) { TVw.dbg.steer(dx, dz); await new Promise((r) => setTimeout(r, 50)); } TVw.dbg.steer(null); const h = TVw.dbg.heroMap(); return h; };
  // the hero is teleported next to each wall and pushes into it
  out.push(['W', await tryDir(b.x0 + 3, 130, -1, 0)]); out.push(['E', await tryDir(b.x1 - 3, 130, 1, 0)]);
  out.push(['S', await tryDir(-20, b.z1 - 3, 0, 1)]); out.push(['N', await tryDir(40, b.z0 + 3, 0, -1)]);
  out.push(['river', await tryDir(-20, 108, 0, -1)]); out.push(['lairSealed', await tryDir(0, 31, 0, -1)]);
  TVw.dbg.tp(0, 146);
  return out.map(([k, h]) => ({ k, x: +h.x.toFixed(2), z: +h.z.toFixed(2), inside: h.x >= b.x0 && h.x <= b.x1 && h.z >= b.z0 && h.z <= b.z1 }));
});
const eOk = edges.every((e) => e.inside) && edges.find((e) => e.k === 'river').z > 102 && edges.find((e) => e.k === 'lairSealed').z > 28;
ok('map edges hold (walls, river, sealed lair gate)', eOk, JSON.stringify(edges));
await pg.evaluate(AUTOPILOT);
// real walk gate -> Arena I (~47 m)
const t0 = Date.now();
await until(pg, () => TV.enemies.some((e) => e.alive), 900000);
ok('walked from the gate into Arena I, encounter triggered on entry', await pg.evaluate(() => TVw.state.done.has('arena1') && TVw.dbg.where().anchor.x === -38), `walk ${(Date.now() - t0) / 1000 | 0}s real time, stuck=${await pg.evaluate(() => window.__apStuck)}`);
await sleep(1500); await pg.screenshot({ path: OUT + 'w02_frost_arena1_fight.png' });
// classic 3/4 camera look
const hasSet = await pg.evaluate(() => !!(TVx.setCamera));
if (hasSet) { await pg.evaluate(() => TVx.setCamera(false)); await sleep(1500); await pg.screenshot({ path: OUT + 'w03_frost_arena1_classic_cam.png' }); await pg.evaluate(() => TVx.setCamera(true)); }
const proj = await pg.evaluate(() => TV.projectiles.length);
// clear waves (kill helper), then let the autopilot walk the rest. Long legs are shortened with a teleport to
// ~8 m short of the trigger, then the hero walks in.
async function clearArena(label) {
  await until(pg, (l) => { if (TV.enemies.some((e) => e.alive)) TVdbg.killAll(); return TVw.state.target && TVw.state.target !== l; }, 900000, label);
}
async function approach(key) {
  await pg.evaluate((key) => { const r = TVw.dbg.route(key), l = TVw.state.lay.locs[key]; const n = r.length; let p = r[Math.max(0, n - 2)]; const dx = l.x - p[0], dz = l.z - p[1], d = Math.hypot(dx, dz) || 1, k = Math.max(0, (d - (l.r + 8)) / d); TVw.dbg.tp(p[0] + dx * k, p[1] + dz * k); }, key);
}
await clearArena('arena1');
ok('after Arena I the objective is Arena II', await pg.evaluate(() => TVw.state.target === 'arena2'));
await shotOverview(pg, 'w04_frost_overview.png', 0, 64, 150);
await approach('arena2');
await until(pg, () => TV.enemies.some((e) => e.alive), 600000);
ok('Arena II encounter triggered by walking in', await pg.evaluate(() => TVw.state.done.has('arena2')));
await clearArena('arena2');
ok('objective: god essence crate', await pg.evaluate(() => TVw.state.target === 'crate1'));
await approach('crate1');
await until(pg, () => TV.interactables.some((i) => !i.used), 600000);
const crate1 = await pg.evaluate(() => { const i = TV.interactables.find((i) => !i.used); const h = TVfx.hero().root.position; return { label: i.label, d: Math.hypot(i.pos.x - h.x, i.pos.z - h.z) }; });
ok('crate 1 appears at its place in the world', crate1.d < 12, JSON.stringify(crate1));
await pg.screenshot({ path: OUT + 'w05_frost_crate1.png' });
// walk onto the crate and press E for real
await pg.evaluate(() => { clearInterval(window.__ap); });
await pg.evaluate(async () => { for (let i = 0; i < 200; i++) { const it = TV.interactables.find((x) => !x.used); if (!it) break; const h = TVfx.hero().root.position; const dx = it.pos.x - h.x, dz = it.pos.z - h.z; if (Math.hypot(dx, dz) < it.r * 0.6) break; TVw.dbg.steer(dx, dz); await new Promise((r) => setTimeout(r, 50)); } TVw.dbg.steer(null); });
await pg.keyboard.press('KeyE');
await pg.evaluate(AUTOPILOT);
await until(pg, () => TVw.state.target === 'crate2' || TVw.state.target === 'shrine', 600000);
const tgt = await pg.evaluate(() => TVw.state.target);
if (tgt === 'crate2') {
  await approach('crate2');
  await until(pg, () => TV.interactables.some((i) => !i.used), 600000);
  await pg.evaluate(() => TVdbg.use());
  await until(pg, () => TVw.state.target === 'shrine', 600000);
}
ok('frost: crate 2 location used before the shrine', tgt === 'crate2');
await approach('shrine');
await until(pg, () => TV.interactables.some((i) => !i.used), 600000);
await pg.screenshot({ path: OUT + 'w06_frost_shrine.png' });
await until(pg, () => { const u = TV.interactables.find((i) => !i.used); if (u) TVdbg.use(); return TVw.state.target === 'lair'; }, 600000);
ok('portal: lair gate opens, hero at the approach', await pg.evaluate(() => { const w = TVw.dbg.where(); return !w.sealed && w.anchor.x === 0 && w.anchor.z === 0 && w.hero.z > 30; }));
await sleep(800); await pg.screenshot({ path: OUT + 'w07_frost_lair_gate.png' });
await until(pg, () => TV.boss && TV.boss.alive && !TV.cine, 600000);
ok('walked into the lair, realm boss up', true, await pg.evaluate(() => TV.boss.def.name));
await sleep(1200); await pg.screenshot({ path: OUT + 'w08_frost_boss.png' });
ok('boss fight keeps the lair clamp (radius 19)', await pg.evaluate(async () => { if (TVw.active()) return false; clearInterval(window.__ap); const h = TVfx.hero(); h.root.position.set(0, 0, 17); for (let i = 0; i < 40; i++) { TVw.dbg.steer(0, 1); await new Promise((r) => setTimeout(r, 50)); } TVw.dbg.steer(null); const p = h.root.position; return Math.hypot(p.x, p.z) < 19.6; }));
await pg.evaluate(AUTOPILOT);
// Round 4 (c): the autopilot keeps steering while the realm switches, so it could walk the hero off the Inferno gate before the check below (flaky).
// Record the hero's map position on the first poll that sees Inferno, then stop the autopilot so the check reads the arrival position.
await pg.evaluate(() => { window.__infGate = null; clearInterval(window.__infWatch); window.__infWatch = setInterval(() => { if (window.__infGate === null && TV.realmKey === 'inferno' && TVw.state.on && TVw.state.target === 'arena1' && !TV.cine) { window.__infGate = TVw.dbg.where().hero; clearInterval(window.__ap); } }, 20); });
await until(pg, () => { if (TV.boss && TV.boss.alive && !TV.cine) TV.boss.hp = 0; return TV.realmKey === 'inferno' && TVw.state.target === 'arena1' && !TV.cine; }, 900000);
await pg.evaluate(() => { clearInterval(window.__infWatch); });
await pg.evaluate(AUTOPILOT); // the later legs (Inferno arenas, shrine, lair) need the autopilot again; it was paused only for the gate check
ok('Inferno overworld on, hero at the gate', await pg.evaluate(() => { const w = TVw.dbg.where(); const h = window.__infGate || w.hero; console.log('inferno gate hero', JSON.stringify({ arrival: window.__infGate, now: w.hero })); return w.on && w.realm === 'inferno' && Math.abs(h.z - 146) < 0.5; }));
const lay2 = await pg.evaluate(() => { const S = TVw.state, bad = []; const test = (x, z, tag) => { const h = TV3.P(); const e = { x: x + h.position.x, z: z + h.position.z }; TVw.collide(e, 0.5); if (Math.hypot(e.x - h.position.x - x, e.z - h.position.z - z) > 0.05) bad.push(tag + ' ' + x.toFixed(1) + ',' + z.toFixed(1)); }; for (const pl of S.lay.paths) for (let i = 0; i < pl.length - 1; i++) { const [ax, az] = pl[i], [bx, bz] = pl[i + 1], L = Math.hypot(bx - ax, bz - az); for (let s = 0; s <= L; s += 1) test(ax + (bx - ax) * s / L, az + (bz - az) * s / L, 'path'); } return { n: bad.length, bad: bad.slice(0, 10) }; });
ok('inferno: all paths walkable', lay2.n === 0, JSON.stringify(lay2));
await pg.screenshot({ path: OUT + 'w09_inferno_gate.png' });
await shotOverview(pg, 'w10_inferno_overview.png', 0, 64, 150);
for (const key of ['arena1', 'arena2']) {
  await approach(key); await until(pg, () => TV.enemies.some((e) => e.alive), 600000);
  if (key === 'arena1') { await sleep(1500); await pg.screenshot({ path: OUT + 'w11_inferno_arena1.png' }); }
  await clearArena(key);
}
ok('inferno: objective crate after the arenas', await pg.evaluate(() => TVw.state.target === 'crate1'));
await approach('crate1'); await until(pg, () => TV.interactables.some((i) => !i.used), 600000); await pg.evaluate(() => TVdbg.use());
await until(pg, () => TVw.state.target === 'shrine', 600000);
ok('inferno: one crate (second crate was in Frostreach), then the shrine', true);
await approach('shrine');
await until(pg, () => { const u = TV.interactables.find((i) => !i.used); if (u) TVdbg.use(); return TVw.state.target === 'lair'; }, 600000);
await sleep(600); await pg.screenshot({ path: OUT + 'w12_inferno_lair_gate.png' });
await until(pg, () => TV.boss && TV.boss.alive && !TV.cine, 600000);
await until(pg, () => { if (TV.boss && TV.boss.alive && !TV.cine) TV.boss.hp = 0; return TV.realmKey === 'void' && TV.state === 'play'; }, 900000);
ok('Void Draw keeps its classic arena (overworld off)', await pg.evaluate(() => !TVw.on() && TV.realmKey === 'void'));
await until(pg, () => { if (TV.boss && TV.boss.alive && !TV.cine) TV.boss.hp = 0; return TV.state === 'win'; }, 900000);
ok('full run to the win screen', true, await pg.evaluate(() => document.getElementById('winTxt').textContent));
const fpsW = await pg.evaluate(() => 0);
await ctx.close();

// ---------------------------------------------------------------- 2. phone (Pixel-size portrait + landscape, touch)
for (const [tag, vp] of [['portrait', { width: 412, height: 915 }], ['landscape', { width: 915, height: 412 }]]) {
  const mc = await b.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await mc.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
  const mp = await mc.newPage(); watch(mp, tag);
  await mp.goto(BASE + '?nocold=1&auto=orc&nocut=1'); await loaded(mp);
  await until(mp, () => TV.state === 'play' && !TV.cine && window.TVw && TVw.state.target === 'arena1', 300000);
  await sleep(1500);
  const ui = await mp.evaluate(() => { const m = document.getElementById('tvwMap').getBoundingClientRect(), p = document.getElementById('tcPause')?.getBoundingClientRect(), s = document.getElementById('vmHud')?.getBoundingClientRect(); const ov = (a, b) => a && b && b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; return { touch: document.body.classList.contains('touch'), map: [m.left | 0, m.top | 0, m.width | 0, m.height | 0], hitPause: ov(m, p), hitShop: ov(m, s), inView: m.right <= innerWidth && m.bottom <= innerHeight }; });
  ok(`${tag}: touch HUD + minimap fit, no overlap`, ui.touch && !ui.hitPause && !ui.hitShop && ui.inView, JSON.stringify(ui));
  // drive the on-screen stick with real touch events toward Arena I for a few seconds
  const before = await mp.evaluate(() => TVw.dbg.heroMap());
  const cdp = await mc.newCDPSession(mp);
  const sx = vp.width * 0.22, sy = vp.height * 0.72;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy, id: 1 }] });
  for (let i = 0; i < 30; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx - 25, y: sy - 50, id: 1 }] }); await sleep(100); }
  await mp.screenshot({ path: OUT + `w13_phone_${tag}.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const after = await mp.evaluate(() => TVw.dbg.heroMap());
  ok(`${tag}: touch stick moves the hero in the overworld`, Math.hypot(after.x - before.x, after.z - before.z) > 0.8, JSON.stringify({ before, after }));
  await mc.close();
}

// ---------------------------------------------------------------- 3. ?arena=1 fallback still works
{
  const c3 = await b.newContext({ viewport: { width: 800, height: 450 } }); const p3 = await c3.newPage(); watch(p3, 'arena');
  await p3.goto(BASE + '?nocold=1&auto=archer&nocut=1&arena=1'); await loaded(p3);
  await until(p3, () => TV.state === 'play' && TV.enemies.length > 0, 300000);
  ok('?arena=1 keeps the classic ring', await p3.evaluate(() => !TVw.on() && TV.enemies.length > 0));
  await c3.close();
}
ok('no console errors / page errors', errors.length === 0, errors.slice(0, 8).join(' | '));
const pass = results.filter((r) => r.pass).length;
console.log(`\n${pass}/${results.length} passed`);
await b.close();
process.exit(pass === results.length ? 0 : 1);

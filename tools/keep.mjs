// THE KEEP + Frostreach exploration web parity test (v12.08). Mirrors godot/tests/explore_shots.gd shot for shot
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
const camSettle = async (pg) => { const pos = () => pg.evaluate(() => { const c = TV3.f.position; return [c.x, c.y, c.z]; }), frames = () => pg.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })); for (let k = 0; k < 80; k++) { const a = await pos(); await frames(); const b = await pos(); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.02) return k; } return -1; }; // headless swiftshader runs ~1 fps with dt clamped to 0.05, so the camera smoothing needs frames, not wall time: wait until the lens stops moving
// round 6: headless swiftshader runs ~1 fps with dt clamped to 0.05 s, so a wall-clock settle advances only ~0.05-0.15 s of
// game time. Godot's SceneTreeTimer(1.5) is 1.5 s of game time, in which the camp_ridge ice_warrior walks into the left edge of
// shot 12. simSettle waits until TV.time (game clock) advanced by `sec`, so moving streamed enemies match Godot's shot timing.
const simSettle = async (pg, sec) => { const t0 = await pg.evaluate(() => TV.time); const w0 = Date.now(); while (Date.now() - w0 < 240000) { const t = await pg.evaluate(() => TV.time); if (t - t0 >= sec) return +(t - t0).toFixed(2); await sleep(250); } return -1; };
const shot = async (pg, n) => { await camSettle(pg); await pg.evaluate(() => TVex.shotMode(true)); await pg.screenshot({ path: OUT + n + '.png' }); await pg.evaluate(() => TVex.shotMode(false)); }; // toasts / lore card are hidden in screenshots so they compare with Godot's
const st = (pg) => pg.evaluate(() => ({ state: TV.state, cine: !!TV.cine, keep: TVex.inKeep(), prompt: TVex.prompt(), toasts: TVex.state.toasts.map((t) => t.text), err: TVex.state.err || '' }));

const toastHas = (pg, re) => until(pg, (r) => TVex.state.toasts.some((t) => new RegExp(r).test(t.text)), 15000, re.source);
const promptIs = (pg, re) => until(pg, (r) => new RegExp(r).test(TVex.prompt()), 15000, re.source);
const settle = (pg, ms = 1500) => until(pg, () => false, ms);

const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('tvexInit')) { try { localStorage.clear(); } catch (_) {} sessionStorage.setItem('tvexInit', '1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage(); watch(pg, 'keep');
await pg.goto(BASE + '?nocold=1&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
ok('Play -> THE KEEP (hub, not straight into Frostreach)', await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000));
await settle(pg, 2500);
// ---- 01-05 keep views (explore_shots.gd positions)
await pg.evaluate(() => TVex.place(0, 30, 0, 0)); await settle(pg, 2000); await shot(pg, '01_keep_wide_spawn');
let s = await pg.evaluate(() => ({ mode: TVex.state.cam.mode, blend: TVex.state.cam.blend, gates: TVex.keep().data.gates.map((g) => [g.id, g.name, TVkeep.progress().gateState(g.id)]) }));
ok('exploration camera in THE KEEP (blend 0 = explore)', s.mode === 'explore' && s.blend < 0.05, JSON.stringify(s.mode));
ok('locks: Frostreach open; Inferno, Blight, Tartarus, THE CONVERGENCE locked', JSON.stringify(s.gates) === JSON.stringify([['gate_frost', 'Frostreach', 'open'], ['gate_inferno', 'Inferno', 'locked'], ['gate_blight', 'The Blight', 'locked'], ['gate_tartarus', 'Tartarus', 'locked'], ['gate_final', 'THE CONVERGENCE', 'locked']]), JSON.stringify(s.gates));
ok('Inferno lock names the Frostfire Titan', await pg.evaluate(() => /Frostfire Titan/.test(TVkeep.progress().gateText('gate_inferno'))));
await pg.evaluate(() => TVex.place(14, 14, 20, 20)); await settle(pg, 1500); await shot(pg, '02_keep_station_market');
await pg.evaluate(() => TVex.place(30, 0, 42, 0)); await settle(pg, 1500); await shot(pg, '03_keep_inferno_gate_locked');
await pg.evaluate(() => TVex.place(38, 0, 42, 0));
ok('locked gate prompt', await promptIs(pg, /Locked|Frostfire Titan/), await pg.evaluate(() => TVex.prompt()));
await pg.evaluate(() => TVex.use());
ok('using a locked gate is denied (toast, still in THE KEEP)', await toastHas(pg, /^Locked/) && await pg.evaluate(() => TVex.inKeep()));
await pg.evaluate(() => TVex.place(-8, 10, 0, 0)); await settle(pg, 1200); await shot(pg, '04_keep_final_arena_seal');
await pg.evaluate(() => TVex.place(-14, 14, -20, 20)); await settle(pg, 1000); await shot(pg, '05_keep_healing_station');
await pg.evaluate(() => { TVex.place(-20, 24, -20, 20); TVfx.hero().hp = 10; });
ok('walk-up prompt at the HEALING dais', await promptIs(pg, /HEALING/), await pg.evaluate(() => TVex.prompt()));
await pg.evaluate(() => TVex.use());
ok('HEALING restores full HP + "Healed" toast', await toastHas(pg, /Healed/) && await pg.evaluate(() => TVfx.hero().hp === TVfx.maxHp()));
// ---- 06 board, 07 selling
await pg.evaluate(() => TVex.keepUse('board', 'board')); await settle(pg, 600); await shot(pg, '06_keep_missions_board');
s = await pg.evaluate(() => ({ show: TVex.panelOpen(), paused: TV.paused, txt: document.querySelector('#tvexPanel').innerText }));
ok('MISSIONS board: Misty\'s missions + GATES', s.show && s.paused && /MISSIONS/.test(s.txt) && /GATES/.test(s.txt) && /Defeat the Frostfire Titan/.test(s.txt) && /THE CONVERGENCE/.test(s.txt) && !/Nexus/.test(s.txt), s.txt.slice(0, 200).replace(/\n/g, ' | '));
await pg.evaluate(() => TVex.closePanel());
await pg.evaluate(() => { TVx.grant(500); for (const id of Object.keys(TVx.items)) { const d = TVx.items[id]; if ((d.kind === 'gear' || d.kind === 'relic') && !TVx.owned(id)) { TVx.grantItem(id); break; } } });
await pg.evaluate(() => TVex.keepUse('station', 'st_sell')); await settle(pg, 600); await shot(pg, '07_keep_selling');
s = await pg.evaluate(() => ({ show: TVex.panelOpen(), txt: document.querySelector('#tvexPanel').innerText, ids: TVex.market.sellable() }));
ok('SELLING panel lists owned unequipped items with values', s.show && s.ids.length >= 1 && /Sell · ◆ \d+/i.test(s.txt) && /Equipped items and starter weapons cannot be sold/.test(s.txt), JSON.stringify(s.ids));
if (s.ids.length) { const r = await pg.evaluate((id) => { const v = TVex.market.value(id), before = TVx.state.shards; const got = TVex.panelSell(id); return { v, got, before, after: TVx.state.shards, owned: TVx.owned(id) }; }, s.ids[0]); ok('selling pays the value and removes the item', r.got === r.v && r.after === r.before + r.v && !r.owned, JSON.stringify(r)); }
ok('starter weapon is never sellable', await pg.evaluate(() => !TVex.market.canSell('energy_bow')));
await pg.evaluate(() => TVex.closePanel());
await pg.evaluate(() => TVex.keepUse('station', 'st_upgrade'));
ok('UPGRADING station opens the market on its tab', await until(pg, () => TVx.isOpen(), 8000));
await pg.evaluate(() => TVx.close()); await settle(pg, 300);
// ---- Frostreach expedition
await pg.evaluate(() => TVex.launch('frost'));
ok('Frostreach gate launches an expedition with the exploration layer', await until(pg, () => !TVex.inKeep() && TVw.state.on && TVw.state.realm === 'frost' && TVex.explore() && TVex.explore().built && TV.state === 'play' && !TV.cine && !!TVw.state.target, 180000));
await settle(pg, 2000);
const lm = await pg.evaluate(() => { const D = TVex.explore().data, f = (k, id) => D[k].find((q) => q.id === id), L = TVw.state.lay.locs; return { ymir: f('landmarks', 'lm_ymir'), ullr: f('landmarks', 'lm_ullr_totem'), outpost: f('landmarks', 'lm_building'), caldera: { x: L.lair.x, z: L.lair.z }, tot: f('totems', 'totem_ullr'), gate: f('gates', 'gate_inferno'), west: f('gates', 'gate_west_pocket'), lair: D.god_lairs[0], camp: f('camps', 'camp_ridge'), trial: D.trial, elite: D.elite, names: D.landmarks.map((q) => q.name), lore: D.lore.length }; });
ok('Misty\'s four landmarks + exactly 3 lore pickups', ['The Spire of Ymir', 'The Frozen Throne of Ullr', 'The Shattered Keep Outpost', 'The Frostfire Caldera'].every((n) => lm.names.includes(n)) && lm.lore === 3, JSON.stringify(lm.names) + ' lore=' + lm.lore);
await pg.evaluate((p) => TVex.place(p.x + 26, p.z + 6, p.x, p.z), lm.ymir); await settle(pg, 2500); await shot(pg, '10_frost_wide_landmark_ymir');
await pg.evaluate((p) => TVex.place(p.x + 12, p.z + 3, p.x, p.z), lm.ymir);
ok('Spire of Ymir discovered (save) + lore card', await until(pg, () => TVex.explore().save.has('discovered', 'lm_ymir'), 15000) && await pg.evaluate(() => !!TVex.state.lore && /Spire of Ymir/.test(TVex.state.lore.speaker)));
await pg.evaluate((p) => TVex.place(p.x + 8, p.z, p.x, p.z), lm.tot); await settle(pg, 1500);
// Godot's shot-11 frame is captured one frame before the clear-view lens finishes its swing (SHOTCAP map cam (-61.39, 4.99, 29.98), arm 8.34 m; the next frame is the settled 11.00 m).
// Reproduce that frame: freeze the web swing at -1.741 rad (arm 8.33, cam (-61.39, 5.00, 29.99)), shoot, then let it settle again.
await pg.evaluate(() => { const C = TVx.cam, R = TVx.clr; window.__clr0 = { scan: R.scan, rate: R.rate }; R.scan = 1e9; R.rate = 0; C.clear = C.clearGoal = -1.741; });
await sleep(900); await shot(pg, '11_frost_hidden_totem');
await pg.evaluate(() => { const R = TVx.clr; R.scan = window.__clr0.scan; R.rate = window.__clr0.rate; });
await pg.evaluate((p) => TVex.place(p.x + 1.5, p.z, p.x, p.z), lm.tot);
ok('totem prompt', await promptIs(pg, /Touch Ullr's totem/), await pg.evaluate(() => TVex.prompt()));
await pg.evaluate(() => TVex.use());
ok('totem found toast + save', await toastHas(pg, /^Found Ullr's totem/) && await pg.evaluate(() => TVex.explore().save.has('totems', 'totem_ullr')));
await pg.evaluate((p) => TVex.place(p.x + 10, p.z + 28, p.x, p.z), lm.camp);
ok('camp streamed in dormant (not in the fight list yet)', await until(pg, () => { const c = TVex.explore().campLive.camp_ridge; return !!c && c.enemies.length > 0 && !c.aggro; }, 15000), JSON.stringify(await pg.evaluate(() => { const c = TVex.explore().campLive.camp_ridge, x = TVex.explore(); return { c: c && { n: c.enemies.length, aggro: c.aggro }, hm: x.heroMap(), cleared: x.save.sets.cleared, hp: TVfx.hero().hp, st: TV.state }; })));
await pg.evaluate((p) => TVex.place(p.x - 10, p.z, p.x, p.z), lm.gate); console.log('shot 12 sim settle', await simSettle(pg, 1.5));
// round 6e: Godot's "12_..._sealed" reference was captured with Frostreach already cleared (its frost explore save has gates=[gate_inferno],
// and the Godot user save lists bosses_defeated colossus, which KeepProgress counts as frost cleared), so Godot hides the molten seal there.
// Seed the same gate state for this one capture only, then restore the sealed state for the gate checks and later shots.
const seed12 = await pg.evaluate(() => {
  const ex = TVex.explore(), g = ex.gates.gate_inferno, sv = window.TVfx && TVfx.save;
  const prev = { had: ex.save.has('gates', 'gate_inferno'), ice: g.ice.visible, dyn: g.dyn.on, bosses: sv && Array.isArray(sv.bossesDefeated) ? sv.bossesDefeated.slice() : null };
  if (sv && Array.isArray(sv.bossesDefeated) && !sv.bossesDefeated.includes('colossus')) sv.bossesDefeated.push('colossus');
  ex.save.add('gates', 'gate_inferno'); TVex.refreshClearedGates(); g.ice.visible = false; g.dyn.on = false;
  return { prev, open: ex.save.has('gates', 'gate_inferno'), ice: g.ice.visible, cleared: TVkeep.progress().cleared };
});
console.log('shot 12 seeded Godot gate state', JSON.stringify(seed12));
await shot(pg, '12_frost_gate_to_inferno_sealed');
await pg.evaluate((prev) => {
  const ex = TVex.explore(), g = ex.gates.gate_inferno, sv = window.TVfx && TVfx.save;
  if (!prev.had) { const a = ex.save.sets.gates, i = a.indexOf('gate_inferno'); if (i >= 0) a.splice(i, 1); ex.save.save(); }
  g.ice.visible = prev.ice; g.dyn.on = prev.dyn;
  if (sv && Array.isArray(sv.bossesDefeated) && prev.bosses) sv.bossesDefeated.splice(0, sv.bossesDefeated.length, ...prev.bosses);
}, seed12.prev);
console.log('shot 12 restored', JSON.stringify(await pg.evaluate(() => { const ex = TVex.explore(), g = ex.gates.gate_inferno; return { open: ex.save.has('gates', 'gate_inferno'), ice: g.ice.visible, dyn: g.dyn.on, cleared: TVkeep.progress().cleared }; })));
await pg.evaluate((p) => TVex.place(p.x - 4, p.z, p.x, p.z), lm.gate);
ok('molten gate hint names the Frostfire Titan', await promptIs(pg, /Frostfire Titan/), await pg.evaluate(() => TVex.prompt()));
ok('sealed gate blocks the hero', await pg.evaluate((g) => { const P = TVw.state.P.position; const e = { x: g.x + P.x, z: g.z + P.z }; TVw.collide(e, 0.5); return Math.abs(e.x - (g.x + P.x)) > 0.5 || Math.abs(e.z - (g.z + P.z)) > 0.5; }, lm.gate));
await pg.evaluate(() => { TVex.godPower('ymir'); TVex.godPower('pele'); });
ok('the molten gate ignores god powers', await pg.evaluate(() => !TVex.explore().save.has('gates', 'gate_inferno')));
// magma vent (west pocket): Pele no, Ymir yes -> Kryos-Vane's lair altar
await pg.evaluate((p) => TVex.place(p.x, p.z - 4, p.x, p.z), lm.west); await settle(pg, 800);
await pg.evaluate(() => TVex.godPower('pele'));
ok('the magma vent ignores Pele', await pg.evaluate(() => !TVex.explore().save.has('gates', 'gate_west_pocket')));
await pg.evaluate(() => TVex.godPower('ymir'));
ok('Ymir freezes the magma vent', await until(pg, () => TVex.explore().save.has('gates', 'gate_west_pocket'), 8000));
await pg.evaluate((p) => TVex.place(p.x + 8, p.z - 6, p.x, p.z), lm.lair); await settle(pg, 2000); await shot(pg, '23_frost_kryos_vane_lair');
// Kryos-Vane lair boss fight (Godot RunDirector._god_lair_fight parity): altar prompt -> fight at the altar (floating origin
// moved there, pocket ring hidden) -> Kryos-Vane falls -> origin + hero restored, "lairs" saved.
const anchorOf = () => pg.evaluate(() => { const P = TVw.state.P.position, h = TVex.explore().heroMap(); const pk = TVex.explore().nodes.pk_west; return { anchor: { x: +(-P.x).toFixed(2), z: +(-P.z).toFixed(2) }, hero: { x: +h.x.toFixed(2), z: +h.z.toFixed(2) }, pkVisible: pk ? pk.visible : null, busy: TVex.lairBusy(), boss: TV.boss && TV.boss.alive ? (TV.boss.def && TV.boss.def.id) : null, bossPos: TV.boss ? { x: +TV.boss.root.position.x.toFixed(1), z: +TV.boss.root.position.z.toFixed(1) } : null, heroW: { x: +TVfx.hero().root.position.x.toFixed(1), z: +TVfx.hero().root.position.z.toFixed(1) } }; });
const lairBefore = await anchorOf();
await pg.evaluate((p) => TVex.place(p.x + 2, p.z, p.x, p.z), lm.lair);
ok('the lair altar offers \'Challenge Kryos-Vane\'', await promptIs(pg, /Challenge Kryos-Vane/), await pg.evaluate(() => TVex.prompt()));
await pg.evaluate(() => TVex.use());
const lairUp = await until(pg, () => TVex.lairBusy() && TV.boss && TV.boss.alive && !TV.cine, 60000);
const lairMid = await anchorOf(); console.log('lair fight before', JSON.stringify(lairBefore), 'mid', JSON.stringify(lairMid));
ok('lair fight starts at the altar (origin moved to the altar, pocket ring hidden, boss = Kryos-Vane)', lairUp && Math.hypot(lairMid.anchor.x - lm.lair.x, lairMid.anchor.z - lm.lair.z) < 0.01 && lairMid.pkVisible === false && /void_god_3/.test(String(lairMid.boss)), JSON.stringify(lairMid));
ok('hero on the lair boss rig start, south of the altar (10 m from the origin)', Math.abs(Math.hypot(lairMid.heroW.x, lairMid.heroW.z) - 10) < 1.0 && lairMid.heroW.z < -5, JSON.stringify(lairMid.heroW));
await settle(pg, 1500);
console.log('lair cam', JSON.stringify(await pg.evaluate(() => { const P = TVw.state.P.position, c = TV3.f.position, h = TVfx.hero().root.position; return { camMap: { x: +(c.x - P.x).toFixed(1), z: +(c.z - P.z).toFixed(1), y: +c.y.toFixed(1) }, heroMap: { x: +(h.x - P.x).toFixed(1), z: +(h.z - P.z).toFixed(1) }, bossMap: TV.boss ? { x: +(TV.boss.root.position.x - P.x).toFixed(1), z: +(TV.boss.root.position.z - P.z).toFixed(1) } : null, cine: !!TV.cine, caps: TVw.state.caps.length }; })));
await shot(pg, '25_frost_kryos_vane_lair_fight');
await pg.evaluate(() => { const b = TV.boss; if (b && b.alive) { b.hp = 0; b.alive = false; TV.onBossDeath && TV.onBossDeath(b); } });
const lairDone = await until(pg, () => !TVex.lairBusy(), 60000);
const lairAfter = await anchorOf(); console.log('lair fight after', JSON.stringify(lairAfter));
ok('Kryos-Vane beaten is saved (lairs)', lairDone && await pg.evaluate(() => TVex.explore().save.has('lairs', 'lair_kryos_vane')));
ok('floating origin + hero restored after the lair fight, pocket ring back', Math.hypot(lairAfter.anchor.x - lairBefore.anchor.x, lairAfter.anchor.z - lairBefore.anchor.z) < 0.01 && Math.hypot(lairAfter.hero.x - lm.lair.x - 2, lairAfter.hero.z - lm.lair.z) < 0.6 && lairAfter.pkVisible === true, JSON.stringify(lairAfter));
// 13 camp
// explore_shots.gd: first of eight approach sides with >= 2 camp enemies ahead of the lens (Vector2(5, 12).rotated(TAU k / 8))
// A point is hidden when the flat line from the lens to it crosses an overworld collision circle (ice walls / crystals),
// i.e. the lens sits behind scenery (Godot: spring-arm pull-in, approach needs arm > 4.5 m).
const losJs = `(cp, tp) => { const S = TVw.state, P = S.P.position; const ox = cp.x - P.x, oz = cp.z - P.z, dx = tp.x - cp.x, dz = tp.z - cp.z; for (const c of S.circles) { if (!(c.r > 0)) continue; const fx = ox - c.x, fz = oz - c.z, A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cc = fx * fx + fz * fz - c.r * c.r; const disc = B * B - 4 * A * Cc; if (disc < 0 || A < 1e-9) continue; const t0 = (-B - Math.sqrt(disc)) / (2 * A), t1 = (-B + Math.sqrt(disc)) / (2 * A); if (t1 > 0.02 && t0 < 0.97) return false; } return true; }`;
const inFrame = () => pg.evaluate((los) => { const clear = eval(los); const cam = TV3.f, h = TVfx.hero().root.position; let seen = 0, near = 0, visible = 0; for (const e of TV.enemies) { if (!e.alive || e.root.position.distanceTo(h) >= 20) continue; near++; const v = e.root.position.clone(); v.y += 1; v.project(cam); if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1) { seen++; if (clear(cam.position, v)) visible++; } } const arm = +cam.position.distanceTo(h).toFixed(1), heroClear = clear(cam.position, { x: h.x, z: h.z }); return { seen, near, visible, arm, heroClear }; }, losJs);
let best = { x: 5, z: 12 }, picked = -1;
for (let k = 0; k < 8; k++) {
  const a = Math.PI * 2 * k / 8, off = { x: 5 * Math.cos(a) - 12 * Math.sin(a), z: 5 * Math.sin(a) + 12 * Math.cos(a) };
  await pg.evaluate(([p, o]) => TVex.place(p.x + o.x, p.z + o.z, p.x, p.z), [lm.camp, off]);
  await until(pg, () => TVex.state.cam.mode === 'combat' && TVex.state.cam.blend > 0.95, 15000); await settle(pg, 600);
  const c = await inFrame(); console.log(`shot 13 approach ${k}: in frame ${c.seen} / ${c.near}, visible ${c.visible}, arm ${c.arm} m, hero clear ${c.heroClear}`);
  if (c.seen >= 2 && c.arm > 4.5) { best = off; picked = k; break; } // explore_shots.gd rule: >= 2 camp enemies in the frustum and arm > 4.5 m (no visibility / hero-clear criteria)
}
// Godot (tests/explore_shots.gd, probed with tests/probe_clear.gd) takes side k=3: at k=0 its lens is still mid-swing 0.6 s after the blend (arm 3.2 m, the web lens has finished
// swinging and reads 7.4 m), so the web rule alone would stop at k=0. Use Godot's measured side so the shot is the same view.
const GODOT_K13 = 3; if (picked !== GODOT_K13) { console.log(`shot 13: web rule picked side ${picked}, Godot picks ${GODOT_K13} -> using ${GODOT_K13}`); const a = Math.PI * 2 * GODOT_K13 / 8; best = { x: 5 * Math.cos(a) - 12 * Math.sin(a), z: 5 * Math.sin(a) + 12 * Math.cos(a) }; }
await pg.evaluate(([p, o]) => { TVex.place(p.x + o.x, p.z + o.z, p.x, p.z); TVex.setFacing(Math.PI); }, [lm.camp, best]); await settle(pg, 600);
const fr = await pg.evaluate(() => { const cam = TV3.f, h = TVfx.hero().root.position; let seen = 0, near = 0; for (const e of TV.enemies) { if (!e.alive || e.root.position.distanceTo(h) >= 20) continue; near++; const v = e.root.position.clone(); v.y += 1; v.project(cam); if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1) seen++; } return { seen, near, mode: TVex.state.cam.mode }; });
console.log(`shot 13 camp enemies in frame: ${fr.seen} / ${fr.near}`);
await shot(pg, '13_frost_camp_camera_tightened');
ok('camp wakes, camera tightens to combat, enemies in frame', fr.mode === 'combat' && fr.near >= 2 && fr.seen >= 2, JSON.stringify(fr));
await pg.evaluate(() => window.TVdbg.killAll());
ok('camp cleared toast', await toastHas(pg, /^Camp cleared$/));
await pg.evaluate(() => window.TVdbg.killAll()); // the realm's own arena enemies near the Spire pull the camera to combat (same as Godot); clear them first
await pg.evaluate(() => { const g = TVw.state.lay.locs.gate; TVex.place(g.x + 6, g.z - 30, g.x, g.z); }); // open stretch of the glacial road by the realm gate
ok('free roam is in exploration framing (open ground away from combat)', await until(pg, () => TVex.state.cam.mode === 'explore', 20000), JSON.stringify(await pg.evaluate(() => ({ mode: TVex.state.cam.mode, cine: !!TV.cine, en: TV.enemies.length, grp: (() => { try { return TV3.f && 0; } catch (_) { return -1; } })(), dbg: TVex._dbg().e, hm: TVex.explore().heroMap() }))));
await pg.evaluate((p) => TVex.place(p.x + 18, p.z + 14, p.x, p.z), lm.ullr); await settle(pg, 2000); await shot(pg, '21_frost_frozen_throne_of_ullr');
await pg.evaluate((p) => TVex.place(p.x + 22, p.z + 22, p.x, p.z), lm.caldera); await settle(pg, 2500); await shot(pg, '22_frost_frostfire_caldera');
ok('The Frostfire Caldera discovered', await until(pg, () => TVex.explore().save.has('discovered', 'lm_caldera'), 15000));
// Ice Colossus + escort -> Totem Choice
const ep = lm.elite.path[0];
await pg.evaluate((p) => TVex.place(p[0] + 14, p[1] + 10, p[0], p[1]), ep);
ok('the Ice Colossus streams in with its Frost Spirit / spider escort', await until(pg, () => { const x = TVex.explore(); return !!x.elite && x.escort.length === 3; }, 20000), JSON.stringify(await pg.evaluate(() => ({ e: !!TVex.explore().elite, n: TVex.explore().escort.length }))));
await settle(pg, 1200); await shot(pg, '24_frost_ice_colossus');
await pg.evaluate(() => { const x = TVex.explore(); x.elite.hp = x.elite.maxHp - 1; });
ok('hurting the Ice Colossus wakes it and its pack', await until(pg, () => TVex.explore().eliteAggro, 15000));
await until(pg, () => { window.TVdbg.killAll(); return !TVex.explore().elite; }, 20000);
ok('the Ice Colossus drops a Totem Choice (3 shards)', await until(pg, () => Object.keys(TVex.explore().choices).length === 3, 20000), JSON.stringify(await pg.evaluate(() => Object.keys(TVex.explore().choices))));
const dm0 = await pg.evaluate(() => TV.mods.dmgMul);
await pg.evaluate(() => TVex.exUse('choice', 'tc_dmg'));
ok('taking +15 DMG applies it and removes the other shards', await pg.evaluate((d0) => Object.keys(TVex.explore().choices).length === 0 && Math.abs(TV.mods.dmgMul - d0 * 1.15) < 1e-6, dm0));
// 14 trial
await pg.evaluate((p) => { TVex.place(p.x + 12, p.z + 12, p.x, p.z); TVex.setFacing(Math.PI); }, lm.trial); await settle(pg, 2000); await shot(pg, '14_frost_pele_trial_site'); // Godot's hero faces -Z here (combat idle aim), the lens swings to her front
await pg.evaluate((p) => TVex.place(p.x + 6, p.z + 6, p.x, p.z), lm.trial);
ok('trial site discovered', await until(pg, () => TVex.explore().save.has('discovered', 'trial_pele'), 15000));
const order = await pg.evaluate(() => { const D = TVex.explore().data.trial.puzzle.braziers, rr = { I: 1, II: 2, III: 3, IV: 4 }; return D.map((q, i) => [rr[q.rune], i]).sort((a, c) => a[0] - c[0]).map((x) => x[1]); });
await pg.evaluate((o) => TVex.exUse('brazier', 'trial_' + o[1]), order);
ok('wrong brazier order resets the puzzle', await pg.evaluate(() => TVex.explore().trial.state === 'IDLE' && TVex.explore().trial.puzzle.litCount() === 0));
for (const i of order) await pg.evaluate((k) => TVex.exUse('brazier', 'trial_' + k), i);
ok('braziers in rune order start the combat waves', await until(pg, () => TVex.explore().trial.state === 'COMBAT' && TVex.explore().trialEnemies.length > 0, 10000));
await settle(pg, 1200); await shot(pg, '15_frost_trial_wave');
ok('trial complete -> Pele crate appears', await until(pg, () => { if (TVex.explore().trial.state === 'COMBAT') window.TVdbg.killAll(); return TVex.explore().trial.state === 'REWARD' && !!TVex.explore().crate && TVex.explore().save.trial_done; }, 90000));
await until(pg, () => !TV.cine && TV.state === 'play', 90000);
await pg.evaluate((p) => TVex.place(p.x + 1.2, p.z + 1.2, p.x, p.z), lm.trial);
ok('crate prompt (pry label)', await promptIs(pg, /\[E \/ Y\] /), JSON.stringify(await pg.evaluate(() => ({ p: TVex.prompt(), d: TVex._dbg(), hm: TVex.explore().heroMap(), hp: TVfx.hero().hp, alive: TVfx.hero().alive, st: TV.state, cine: !!TV.cine, crate: !!TVex.explore().crate, paused: TV.paused }))));
await shot(pg, '16_frost_pele_crate');
await pg.evaluate(() => TVex.use());
ok('crate frees Pele (Lava Vortex owned)', await until(pg, () => TVx.powers.owned.includes('pele'), 30000), JSON.stringify(await pg.evaluate(() => TVx.powers.owned)));
await until(pg, () => !TV.cine && TV.state === 'play', 30000);
// Frostfire Titan cleared (keep save) -> molten gate opens -> back to THE KEEP -> Inferno portal open
await pg.evaluate(() => { TVkeep.recordCleared('frost'); TVex.refreshClearedGates(); });
ok('clearing the Frostfire Titan unseals the molten gate', await until(pg, () => TVex.explore().save.has('gates', 'gate_inferno'), 15000));
await pg.evaluate((p) => TVex.place(p.x - 10, p.z, p.x, p.z), lm.gate); await settle(pg, 1500); await shot(pg, '17_frost_gate_to_inferno_open');
await pg.evaluate((p) => TVex.place(p.x - 2, p.z, p.x, p.z), lm.gate);
ok('open gate offers the way back to THE KEEP', await promptIs(pg, /Return to THE KEEP/), await pg.evaluate(() => TVex.prompt()));
await pg.evaluate(() => TVex.use());
ok('exit -> back in THE KEEP', await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 90000));
ok('Inferno portal is open in THE KEEP', await pg.evaluate(() => TVkeep.progress().gateState('gate_inferno') === 'open'));
await pg.evaluate(() => TVex.place(22, 0, 42, 0)); await settle(pg, 1500); await shot(pg, '18_keep_inferno_gate_open');
s = await st(pg); ok('no TVex runtime error', !s.err, s.err);
await ctx.close();

// ---- THE CONVERGENCE (Tartarus cleared in the keep save) -> seal open -> gauntlet phase 1 / 5
const c2 = await b.newContext({ viewport: { width: 1280, height: 720 } });
await c2.addInitScript(() => { if (!sessionStorage.getItem('tvexInit')) { try { localStorage.clear(); localStorage.setItem('tvExplore.keep', JSON.stringify({ cleared: ['frost', 'inferno', 'blight', 'tartarus'] })); localStorage.setItem('tvExplore.frost', JSON.stringify({ gates: ['gate_inferno'], trial_done: true })); } catch (_) {} sessionStorage.setItem('tvexInit', '1'); } window.__tvNoLoot = true; });
const p2 = await c2.newPage(); watch(p2, 'final');
// THE CONVERGENCE draws its phase gods (draw_pool, Godot FinalGauntletDef.draw_gods); seed 14 draws Kryos-Vane first with the 26-god pool (was seed 5 with 17), so phase 1 / shot 20 stay comparable with the Godot reference.
await p2.goto(BASE + '?nocold=1&nocut=1&gauntlet-seed=14');
await p2.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await p2.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await p2.click('.hero[data-hero=archer]');
await until(p2, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000); await settle(p2, 2000);
ok('THE CONVERGENCE seal opens after Tartarus', await p2.evaluate(() => TVkeep.progress().gateState('gate_final') === 'open'));
ok('Void gods carry Misty\'s names (Aether-Vex = god 1)', await p2.evaluate(() => TVfg.GODS[0].name === 'AETHER-VEX, THE UNMAKER' && TVfg.GODS[2].name.startsWith('KRYOS-VANE')), JSON.stringify(await p2.evaluate(() => TVfg.GODS.map((g) => g.name))));
await p2.evaluate(() => TVex.place(-8, 10, 0, 0)); await settle(p2, 1500); await shot(p2, '19_keep_final_arena_seal_open');
await p2.evaluate(() => { window.__banners = []; const t = document.getElementById('bannerTxt'), u = document.getElementById('bannerSub'); const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); for (const n of [t, u]) Object.defineProperty(n, 'textContent', { get() { return d.get.call(this); }, set(v) { window.__banners.push(String(v)); d.set.call(this, v); } }); TVex.launch('final'); });
ok('gauntlet phase 1 / 5: Kryos-Vane (Frostreach, gauntlet-seed=14)', await until(p2, () => (TVex.state.stats.finalPhase === 1) && !!TV.boss && TV.boss.def.key === 'void_god_3' && TVex.state.stats.gauntletSeed === 14, 120000));
console.log('banners:', JSON.stringify(await p2.evaluate(() => window.__banners)), JSON.stringify(await p2.evaluate(() => TVkeep.data.final_arena.display_name)));
await until(p2, () => window.__banners.some((x, i, arr) => /CONVERGENCE/.test(x) && i + 1 < arr.length && /FUSED ART/.test(arr[i + 1])), 20000);
const bn = await p2.evaluate(() => { const i = window.__banners.findIndex((x) => /CONVERGENCE/.test(x)); return i < 0 ? [] : window.__banners.slice(i, i + 2); });
console.log('final banner:', JSON.stringify(bn));
ok('banner: THE CONVERGENCE · Kryos-Vane · [FUSED ART PENDING — Misty]', /THE CONVERGENCE/.test(bn.join(' ')) && /KRYOS-VANE/i.test(bn.join(' ')) && /\[FUSED ART PENDING — Misty\]/.test(bn.join(' ')), JSON.stringify(bn));
await until(p2, () => !TV.cine, 60000); await settle(p2, 1500); await shot(p2, '20_final_arena_phase1');
ok('the gauntlet has five phases', await p2.evaluate(() => TVkeep.finalPhases().length === 5 && TVkeep.finalPhases()[4].god === 'void_god_1'));
await c2.close();
ok('no console errors / page errors / failed requests', errors.length === 0, errors.slice(0, 8).join(' || '));
await b.close();
const pass = results.filter((r) => r.pass).length; console.log(`\n${pass}/${results.length} passed`); process.exit(pass === results.length ? 0 : 1);

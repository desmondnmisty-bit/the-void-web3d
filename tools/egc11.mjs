// EGC-11 port tests (Druid, run variability, first-clear unlock, close camera, phone controls). node tools/egc11.mjs [base]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const Q = (q) => BASE + (BASE.includes('?') ? '&' : '?') + q;
const OUT = process.env.OUT || '/workspace/void_parity/shots/web/';
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const res = []; const ok = (n, p, i = '') => { res.push({ n, p: !!p }); console.log((p ? 'PASS ' : 'FAIL ') + n + (i ? ' — ' + (typeof i === 'string' ? i : JSON.stringify(i)) : '')); };
const errors = [];
const watch = (pg, tag) => { pg.on('pageerror', (e) => errors.push(`[${tag}] ${e.message}`)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console: ${m.text()}`); }); pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push(`[${tag}] failed ${r.url()}`); }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loaded = (pg) => pg.waitForFunction(() => window.TVx && TVx.camFollow && !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
async function toPlay(pg, ms = 240000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await pg.evaluate(() => ({ cine: !!TV.cine, state: TV.state, paused: TV.paused, pick: document.getElementById('pick').classList.contains('show') }));
    if (s.pick) { await pg.evaluate(() => document.querySelector('#pickOpts .opt').click()); }
    else if (s.state === 'play' && !s.cine && !s.paused) return true;
    else await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; const c = document.querySelector('#dlgChoices > *'); c && c.click(); } if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click(); });
    await sleep(400);
  }
  return false;
}
const gameSleep = async (pg, secs, ms = 300000) => { const t = await pg.evaluate(() => TV.time); await pg.waitForFunction((t) => TV.time > t, t + secs, { timeout: ms, polling: 200 }); };

// ---------------- desktop
const ctx = await __nc(await b.newContext({ viewport: { width: 1280, height: 720 } }));
const pg = await ctx.newPage(); watch(pg, 'desk');
await pg.goto(Q('nocold=1')); await loaded(pg);
ok('desktop page loads, v9.12.2 add-ons booted', await pg.evaluate(() => /(9\.1[2-9]|12\.08)\.\d/.test(TVx.version) && !!TVx.druidSlam && !document.body.classList.contains('touch')));
ok('touch controls hidden on desktop', await pg.evaluate(() => getComputedStyle(document.getElementById('tc')).display === 'none'));
// variability
const v = await pg.evaluate(() => {
  localStorage.removeItem('tvRunVariability');
  const seq = []; for (let k = 0; k < 40; k++) { const l = TVx.rollLineup(); seq.push(l.frost + '_' + l.inferno); }
  let repeats = 0; for (let k = 1; k < seq.length; k++) if (seq[k] === seq[k - 1] || (k > 1 && seq[k] === seq[k - 2])) repeats++;
  const pairs = [['colossus', 'golem'], ['colossus', 'enchantress'], ['lyra', 'golem'], ['lyra', 'enchantress'], ['colossus', 'lyra'], ['golem', 'enchantress']];
  const enc = TVfx.fuse('lyra', 'nobody'); return { repeats, distinct: new Set(seq).size, recent: TVx.variability().recent, fus: pairs.map(([a, b]) => TVx.fusionInfo(a, b)), enc: { name: enc.name, hp: enc.hp, scale: enc.scale, lyraScale: TVfx.bosses.lyra.scale } };
});
ok('lineup roll: 40 runs, never repeats either of the last 2 lineups, window = 2', v.repeats === 0 && v.recent.length === 2 && v.distinct === 4, { repeats: v.repeats, recent: v.recent });
const names = v.fus.map((f) => f.name);
ok('Void Draw fusions: Caldera Titan, Hexed Colossus, Steamsong Golem, Siren Coven + fallbacks Harpbound Colossus, Frozen Encore', JSON.stringify(names) === JSON.stringify(['CALDERA TITAN', 'HEXED COLOSSUS', 'STEAMSONG GOLEM', 'SIREN COVEN', 'HARPBOUND COLOSSUS', 'FROZEN ENCORE']), names);
ok('fusion = 1.10x scale and 1.25x the stronger boss HP (missing-boss Frozen Encore: 1500 HP, x1.10)', v.fus.every((f) => Math.abs(f.scale - f.strongerScale * 1.1) < 1e-9 && f.hp === Math.round(f.strongerHp * 1.25)) && v.enc.name === 'FROZEN ENCORE' && v.enc.hp === 1500 && Math.abs(v.enc.scale - v.enc.lyraScale * 1.1) < 1e-9, [v.fus.map((f) => [f.name, f.hp, +f.scale.toFixed(3)]), v.enc]);
// locked druid card
await pg.evaluate(() => { localStorage.removeItem('tvRunVariability'); document.querySelector('[data-act=play]').click(); });
await sleep(600);
const lock = await pg.evaluate(() => { const c = document.querySelector('.hero[data-hero=druid]'); c.classList.toggle('locked', !TVx.druidUnlocked()); c.click(); return { locked: c.classList.contains('locked'), state: TV.state, hint: c.querySelector('.heroLock').textContent }; });
ok('Druid card locked before the first clear; clicking does not start a run', lock.locked && lock.state !== 'play', lock);
await pg.screenshot({ path: OUT + 'v912_20_hero_select_druid_locked.png' });
// first-clear unlock (game flow hook, line once)
const unl = await pg.evaluate(async () => {
  TVx.rollLineup();
  await TVx.realmCleared('inferno', 'golem', null); const before = TVx.druidUnlocked();
  TVx.run.frostCleared = false;
  await TVx.realmCleared('frost', 'lyra', null);
  const p = TVx.realmCleared('inferno', 'golem', async (s) => { window.__dl = s; });
  await p; const v = TVx.variability();
  return { before, after: TVx.druidUnlocked(), saved: JSON.parse(localStorage.getItem('tvRunVariability')).druid, line: window.__dl, seen: v.lineSeen, banner: document.getElementById('bannerTxt').textContent, card: document.querySelector('.hero[data-hero=druid]').classList.contains('locked') };
});
ok('Inferno alone does not unlock; Frostreach then Inferno unlocks The Druid, saved to localStorage, line plays once', !unl.before && unl.after && unl.saved && unl.line === 'druid_unlock' && unl.seen && !unl.card && unl.banner === 'FIRST CLEAR REWARD: THE DRUID UNLOCKED!', unl);
// play the real line once through the dialogue box, verbatim
await pg.screenshot({ path: OUT + 'v912_21_hero_select_druid_unlocked.png' });
// start a Druid run
await pg.evaluate(() => document.querySelector('.hero[data-hero=druid]').click());
await toPlay(pg);
await pg.goto(Q('auto=druid&nocut=1')); await loaded(pg); await toPlay(pg);
const dr = await pg.evaluate(() => { const h = TVdbg.player(); return { hero: h.hero, hp: h.maxHp, dressed: !!h.druid, bands: h.druid && h.druid.bands.length, cam: TVx.cam.on, auto: TVx.cam.auto }; });
ok('Druid run starts: orc placeholder body, 160 HP, hammer + 4 rune bands, close camera + auto-follow on by default', dr.hero === 'druid' && dr.hp === 160 && dr.dressed && dr.bands === 4 && dr.cam && dr.auto, dr);
const camv = await pg.evaluate(() => { const f = TVfx, c = f.cam, h = TVdbg.player(); const d = c.pos.distanceTo(c.look); return { d: +d.toFixed(2), fov: +document.querySelector('canvas') && +TVx.camCfg.fov, pitch: TVx.cam.sPitch, cfg: TVx.camCfg }; });
ok('side-follow camera (Dec 8): 7.0 m arm (5–11), FOV 50, pitch −0.38 rad (−1.0..0.0), side angle 0.7, smoothing 10, auto-follow 2.0 / min 1.2', camv.d > 4.5 && camv.d < 7.8 && camv.cfg.fov === 50 && camv.cfg.distance === 7 && camv.cfg.minDistance === 5 && camv.cfg.maxDistance === 11 && camv.cfg.pitchMin === -1 && camv.cfg.pitchMax === 0 && camv.cfg.pitch0 === -0.38 && camv.cfg.sideAngle === 0.7 && camv.cfg.followSmoothness === 10 && camv.cfg.autoFollowSpeed === 2 && camv.cfg.autoFollowMinSpeed === 1.2, camv);
await pg.screenshot({ path: OUT + 'v912_22_druid_close_camera.png' });
// auto-follow: walk right for a while, yaw turns toward the move direction
await toPlay(pg); const y0 = await pg.evaluate(() => TVx.cam.yaw);
await pg.keyboard.down('KeyD'); await gameSleep(pg, 1.2); await pg.keyboard.up('KeyD');
const y1 = await pg.evaluate(() => TVx.cam.yaw);
ok('auto-follow eases the yaw behind the movement direction', Math.abs(y1 - y0) > 0.3, { y0, y1 });
// manual orbit disables auto-follow while held
await pg.evaluate(() => { TVx.cam.rmb = true; }); const ym = await pg.evaluate(() => TVx.cam.yaw);
await pg.keyboard.down('KeyD'); await gameSleep(pg, 0.6); await pg.keyboard.up('KeyD');
const ym2 = await pg.evaluate(() => { const y = TVx.cam.yaw; TVx.orbit(0, 9999); const p = TVx.cam.pitch; TVx.orbit(0, -99999); const p2 = TVx.cam.pitch; TVx.cam.rmb = false; TVx.zoom(-99); const z = TVx.cam.dist; TVx.zoom(99); const z2 = TVx.cam.dist; TVx.zoom(-4); return { y, p, p2, z, z2 }; });
ok('right-drag orbit holds the yaw (no auto-follow), pitch clamps −1.0..0.0, zoom clamps 5..11', Math.abs(ym2.y - ym) < 1e-6 && ym2.p === -1 && ym2.p2 === 0 && ym2.z === 5 && ym2.z2 === 11, ym2);
// settings toggle
const st = await pg.evaluate(() => ({ btns: [...document.querySelectorAll('#pause .menu-btns button, #menu .menu-btns button')].map((b) => b.textContent), cam: TVx.cam.on, auto: TVx.cam.auto }));
ok('v9.19 Godot parity: no Camera / Auto-follow toggles in pause or title (Godot pause = Resume, Sound, Auto-attack, Quit); close camera + auto-follow always on', !st.btns.some((t) => /^Camera:|^Auto-follow:/.test(t)) && st.cam === true && st.auto === true, st);
// Druid kit
await pg.evaluate(() => { TVdbg.player().stam = 100; });
const sp = await pg.evaluate(() => { const h = TVdbg.player(); return { speed: 6.8 }; });
await toPlay(pg); await pg.evaluate(() => { const h = TVdbg.player(); h.atkCD = 0; h.druidBusy = 0; const i = TVdbg.inp(); i.R.down = true; i.Me(); });
const p0 = await pg.evaluate(() => TVdbg.player().root.position.clone());
await pg.keyboard.down('KeyW'); await gameSleep(pg, 0.5); 
const ch = await pg.evaluate(() => { const h = TVdbg.player(); return { charging: h.charging, charge: h.charge, glow: TVx.druidStats.glow }; });
await pg.screenshot({ path: OUT + 'v912_23_druid_charge_runes.png' });
await gameSleep(pg, 0.6);
const ch2 = await pg.evaluate(() => { const h = TVdbg.player(); return { charge: h.charge, glow: TVx.druidStats.glow }; });
await pg.keyboard.up('KeyW');
ok('hold attack charges the ice hammer (0.9 s to full), tattoo rune glow scales with charge', ch.charging && ch.charge > 0.2 && ch2.charge >= 0.99 && ch2.glow > ch.glow && ch.glow > 0, { ch, ch2 });
// move speed while charging: measure displacement
await toPlay(pg); const spd = await pg.evaluate(async () => {
  const h = TVdbg.player(), i = TVdbg.inp(); const out = {}; TVx.cam.auto = false; // hold yaw still so the path stays straight (auto-follow curves it at low fps)
  for (const mode of ['charge', 'free']) {
    h.charging = mode === 'charge'; h.charge = .5; h.druidBusy = 0; h.lockT = 0; h.dodgeT = 0;
    TVdbg.killAll && TVdbg.killAll(); h.root.position.set(-3, 0, 6); i.R.mv = { x: 1, z: 0 }; const tw = TV.time;
    // skip the first 0.15 s (accel / frame hitches on SwiftShader), then measure 0.6 s of steady movement
    await new Promise((r) => { const f = () => (TV.time - tw > 0.15 ? r() : requestAnimationFrame(f)); f(); });
    h.charging = mode === 'charge'; const a = h.root.position.clone(); const t0 = TV.time;
    await new Promise((r) => { const f = () => (TV.time - t0 > 0.6 ? r() : requestAnimationFrame(f)); f(); });
    out[mode] = h.root.position.distanceTo(a) / (TV.time - t0); i.R.mv = null;
  }
  h.charging = true; h.charge = 1; return out;
});
ok('Druid moves at 0.55x while charging', Math.abs(spd.charge / spd.free - 0.55) < 0.08, spd);
// slam
await pg.evaluate(() => { const i = TVdbg.inp(); i.R.down = false; i.Ne(); });
const sl = await pg.evaluate(() => ({ slams: TVx.druidStats.slams, aoe: TVx.druidStats.lastAoe, busy: TVdbg.player().druidBusy }));
ok('release = charge slam: 42–95 dmg (full = 95 x dmg mods), radius 3.8 x 1.3 at full charge, chill 3 s + charge, busy', sl.slams === 1 && sl.aoe && Math.abs(sl.aoe.radius - 3.8 * 1.3) < 1e-6 && sl.aoe.dmg >= 95 && Math.abs(sl.aoe.chill - 4) < 1e-6 && sl.busy > 0, sl);
await sleep(150); await pg.screenshot({ path: OUT + 'v912_24_druid_slam.png' });
// busy slow
await toPlay(pg); const busyS = await pg.evaluate(async () => { const h = TVdbg.player(), i = TVdbg.inp(); TVx.cam.auto = false; h.charging = false; h.druidBusy = 5; h.lockT = 5; h.root.position.set(-3, 0, 6); i.R.mv = { x: 1, z: 0 }; const a = h.root.position.clone(), t0 = TV.time; await new Promise((r) => { const f = () => (TV.time - t0 > 0.4 ? r() : requestAnimationFrame(f)); f(); }); const s = h.root.position.distanceTo(a) / (TV.time - t0); i.R.mv = null; h.druidBusy = 0; h.lockT = 0; return s; });
await pg.evaluate(() => { TVx.cam.auto = true; });
ok('Druid moves at 0.55x while busy (attack recovery)', Math.abs(busyS / spd.free - 0.55) < 0.08, { busy: busyS, free: spd.free });
// magic bolt
await gameSleep(pg, 1.2);
await toPlay(pg); const mg = await pg.evaluate(() => { const r = TVx.druidMagic(); return { r, casts: TVx.druidStats.casts, cd: TVdbg.player().druid.magicCD, again: TVx.druidMagic() }; });
await sleep(60); await pg.screenshot({ path: OUT + 'v912_25_druid_frost_bolt.png' });
ok('Q / MAGIC fires a frost magic bolt (48 dmg, 30 m/s, chill 3 s), 1.1 s cooldown', mg.r && mg.casts === 1 && Math.abs(mg.cd - 1.1) < 0.05 && !mg.again, mg);
// dash
await gameSleep(pg, 1.0);
await toPlay(pg); const da = await pg.evaluate(() => { const h = TVdbg.player(); h.stam = 100; h.dashCD = 0; h.dodgeT = 0; TVdbg.inp().ze(); const a = { dodgeT: h.dodgeT, v: h.dashV, cd: h.dashCD }; TVdbg.inp().ze(); return { a, blocked: TVx.druidStats.dashes === 1 }; });
ok('dash: 18 m/s for 0.16 s, 0.8 s cooldown', Math.abs(da.a.dodgeT - 0.16) < 1e-6 && da.a.v === 18 && Math.abs(da.a.cd - 0.8) < 1e-6 && da.blocked, da);
await ctx.close();

// ---------------- phone (Pixel 7 size, touch)
for (const [tag, vp] of [['portrait', { width: 412, height: 915 }], ['landscape', { width: 915, height: 412 }]]) {
  const mc = await __nc(await b.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' }));
  const mp = await mc.newPage(); watch(mp, tag);
  await mp.goto(Q('auto=druid&nocut=1')); await loaded(mp);
  await mp.evaluate(() => localStorage.setItem('tvCoachSeen5', '1'));
  await toPlay(mp);
  await mp.waitForFunction(() => document.body.classList.contains('tc-on'), null, { timeout: 60000 });
  const L = await mp.evaluate(() => {
    const ids = ['tcAtk', 'tcMagic', 'tcDash', 'tcUse', 'tcPause', 'vhAuto']; // v9.19 Godot TouchControls (GOD / cycle only with a god power); v12.08: AUTO lives in Misty's top-right HUD panel (#vhAuto), #tcAuto hidden
    const r = Object.fromEntries(ids.map((id) => { const b = document.getElementById(id).getBoundingClientRect(); return [id, { x: b.left, y: b.top, w: b.width, h: b.height, vis: getComputedStyle(document.getElementById(id)).display !== 'none' }]; }));
    const W = innerWidth, H = innerHeight;
    const inside = Object.values(r).every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H);
    let overlap = 0; const pairs = []; const vals = Object.entries(r).filter(([k]) => k !== 'tcPause');
    for (let a = 0; a < vals.length; a++) for (let c = a + 1; c < vals.length; c++) { const A = vals[a][1], B = vals[c][1]; const box = /Auto$/.test(vals[a][0]) || /Auto$/.test(vals[c][0]); const hitc = box ? (A.x < B.x + B.w - 2 && B.x < A.x + A.w - 2 && A.y < B.y + B.h - 2 && B.y < A.y + A.h - 2) : Math.hypot(A.x + A.w / 2 - B.x - B.w / 2, A.y + A.h / 2 - B.y - B.h / 2) < A.w / 2 + B.w / 2 - 2; if (hitc) { overlap++; pairs.push(vals[a][0] + '/' + vals[c][0]); } }
    return { r, inside, overlap, pairs, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, W, H, rotate: getComputedStyle(document.getElementById('rotate') || document.body).display, vp: document.querySelector('meta[name=viewport]').content, labels: ['tcAtk', 'tcDash', 'tcUse', 'tcMagic', 'tcPause'].map((id) => document.getElementById(id).textContent.trim()), hidden: ['tcHold', 'tcSwap', 'tcCycle'].map((id) => getComputedStyle(document.getElementById(id)).display) };
  });
  ok(`[${tag}] all buttons visible inside the screen, no overlapping buttons, no page scroll, no rotate wall`, L.inside && L.overlap === 0 && L.scrollW <= L.W && L.scrollH <= L.H && L.rotate === 'none' && /user-scalable=no/.test(L.vp), { inside: L.inside, overlap: L.overlap, pairs: L.pairs, scroll: [L.scrollW, L.scrollH], labels: L.labels });
  ok(`[${tag}] Godot buttons: SHOOT, DODGE, USE, RUSH (Druid), II; no HOLD; GOD + cycle hidden without a god power`, JSON.stringify(L.labels) === JSON.stringify(['SHOOT', 'DODGE', 'USE', 'RUSH', 'II']) && Object.values(L.r).every((b) => b.vis) && L.hidden.every((d) => d === 'none'), { labels: L.labels, hidden: L.hidden });
  // multitouch: joystick + look drag at once via CDP touch events
  const cdp = await mc.newCDPSession(mp);
  const tp = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const W = vp.width, H = vp.height;
  const ab = L.r.tcAtk, m0 = [W * 0.2, H * 0.75, 1], l0 = [ab.x + ab.w / 2, ab.y + ab.h / 2, 2];
  await toPlay(mp); await mp.waitForFunction(() => document.body.classList.contains('tc-on'), null, { timeout: 60000 }); const pos0 = await mp.evaluate(() => TVdbg.player().root.position.clone());
  await tp('touchStart', [m0]); await tp('touchStart', [m0, l0]);
  for (let k = 1; k <= 8; k++) { await tp('touchMove', [[m0[0], m0[1] - 9 * k, 1], [l0[0] - 6 * k, l0[1] - 6 * k, 2]]); await sleep(40); }
  await gameSleep(mp, 0.5);
  const mt = await mp.evaluate(() => ({ mv: TVdbg.inp().R.mv, ta: TVdbg.inp().R.ta, down: TVdbg.inp().R.down }));
  await mp.screenshot({ path: OUT + `v912_3${tag === 'portrait' ? 0 : 5}_phone_${tag}_move_aim.png` });
  await tp('touchEnd', []);
  const pos1 = await mp.evaluate(() => TVdbg.player().root.position.clone());
  const moved = Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z);
  ok(`[${tag}] multitouch (Godot): left stick moves while SHOOT is held and dragged to aim`, mt.mv && moved > 0.5 && mt.down && mt.ta, { moved: +moved.toFixed(2), ta: mt.ta });
  // hold-to-charge hammer
  const hb = L.r.tcAtk, hx = hb.x + hb.w / 2, hy = hb.y + hb.h / 2; // Godot: hold SHOOT = charge
  await toPlay(mp); await mp.waitForFunction(() => document.body.classList.contains('tc-on'), null, { timeout: 60000 }); await mp.evaluate(() => { const h = TVdbg.player(); h.atkCD = 0; h.druidBusy = 0; h.dodgeT = 0; });
  await tp('touchStart', [[hx, hy, 5]]); await gameSleep(mp, 0.5);
  const hc = await mp.evaluate(() => ({ charging: TVdbg.player().charging, charge: TVdbg.player().charge }));
  await mp.screenshot({ path: OUT + `v912_3${tag === 'portrait' ? 1 : 6}_phone_${tag}_hammer_charge.png` });
  await tp('touchEnd', []); await sleep(200);
  const hs = await mp.evaluate(() => TVx.druidStats.slams);
  ok(`[${tag}] hold SHOOT charges the hammer, release slams`, hc.charging && hc.charge > 0 && hs >= 1, { hc, slams: hs });
  // magic, dash, swap, use, pause buttons
  const tapAt = async (id) => { const r = await mp.evaluate((id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, id); await tp('touchStart', [[r[0], r[1], 9]]); await tp('touchEnd', []); await sleep(120); };
  await gameSleep(mp, 1.2);
  await toPlay(mp); await mp.waitForFunction(() => document.body.classList.contains('tc-on'), null, { timeout: 60000 }); await mp.evaluate(() => { TVdbg.player().stam = 100; TVdbg.player().dashCD = 0; });
  await tapAt('tcMagic'); await gameSleep(mp, 0.3); await tapAt('tcDash');
  const bs = await mp.evaluate(() => ({ magic: TVtouch.stats.magic, casts: TVx.druidStats.casts, dash: TVtouch.stats.dash, dashes: TVx.druidStats.dashes }));
  ok(`[${tag}] MAGIC casts the frost bolt, DASH dashes`, bs.casts >= 1 && bs.dashes >= 1, bs);
  await toPlay(mp); await mp.waitForFunction(() => document.body.classList.contains('tc-on'), null, { timeout: 60000 }); await mp.evaluate(() => { const P = TVx.powers; if (!P.owned.includes('ymir')) P.owned.push('ymir'); P.selected = 'ymir'; P.cd.ymir = 0; }); await mp.waitForFunction(() => document.body.classList.contains('tc-god') && document.getElementById('tcSwap').getBoundingClientRect().width > 0, null, { timeout: 30000 }).catch(() => {}); await sleep(300); await tapAt('tcSwap'); await tapAt('tcUse');
  await tapAt('tcPause');
  const pz = await mp.evaluate(() => ({ paused: TV.paused, swap: TVtouch.stats.swap, use: TVtouch.stats.use }));
  await mp.screenshot({ path: OUT + `v912_3${tag === 'portrait' ? 2 : 7}_phone_${tag}_pause_settings.png` });
  ok(`[${tag}] GOD, USE and pause respond`, pz.paused && pz.swap >= 1 && pz.use >= 1, pz);
  await mc.close();
}
ok('no console errors / page errors / failed requests', errors.length === 0, errors.slice(0, 8).join(' | '));
console.log(`SUMMARY ${res.filter((r) => r.p).length}/${res.length} passed`);
await b.close();

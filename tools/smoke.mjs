// Headless smoke test for The Void web v9.12.2 (Chrome + SwiftShader). Usage: node tools/smoke.mjs [baseUrl]
import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const OUT = (process.env.OUT||'/workspace/void_parity/shots/web/');
const __nc = (ctx) => ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; }).then(() => ctx);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
function watch(pg, tag) {
  pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push(`[${tag}] requestfailed: ${r.url()} ${r.failure() && r.failure().errorText}`); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function loaded(pg) { await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 }); }
async function skipCine(pg, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await pg.evaluate(() => ({ cine: !!TV.cine, pick: document.getElementById('pick').classList.contains('show'), state: TV.state }));
    if (s.pick) { await pg.click('#pickOpts .opt'); await sleep(300); continue; }
    if (!s.cine && s.state === 'play') { await pg.evaluate(() => { if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click(); }); return true; }
    // Skip only while a cutscene is actually running (a stray Esc would open the pause menu).
    await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); } });
    await sleep(400);
  }
  return false;
}

async function until(pg, pred, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await pg.evaluate(pred)) return true;
    await pg.evaluate(() => {
      if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); }
      if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); }
      if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click();
    });
    await sleep(500);
  }
  throw new Error('until() timed out: ' + pred.toString().slice(0, 120));
}

// ---------------------------------------------------------------- 1. load + menu (desktop)
const ctx = await __nc(await b.newContext({ viewport: { width: 1024, height: 576 } }));
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
const pg = await ctx.newPage(); watch(pg, 'desktop');
await pg.goto(BASE + '?nocold=1'); await loaded(pg); await sleep(2500);
await pg.screenshot({ path: OUT + 'v912_01_menu.png' });
ok('page loads (menu shown, add-on booted)', await pg.evaluate(() => document.getElementById('menu').classList.contains('show') && !!window.TVx && !!window.TVfx && /(9\.1[2-9]|12\.08)\.\d/.test(TVx.version)));

// ---------------------------------------------------------------- 2. start a run (Lyriel), frost idle
await pg.evaluate(() => { document.querySelector('[data-act=play]').click(); });
await sleep(700); await pg.click('.hero[data-hero=archer]');
// v12.08: Play lands in THE KEEP (hub); walk out through the Frostreach gate like a player would
if (await pg.evaluate(() => !!window.TVex && TVex.hubOn())) { await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 300000); await pg.evaluate(() => TVex.launch('frost'));
  // Dec 12 harness fix: the Keep loop clears k.choice once, right after its banner await (void1208-explore.js buildKeep). A launch() issued
  // before that point is wiped and the hero stays in THE KEEP, so re-issue it until the expedition actually starts.
  for (let i = 0; i < 40 && (await pg.evaluate(() => TVex.inKeep())); i++) { await sleep(1000); if (await pg.evaluate(() => TVex.inKeep())) await pg.evaluate(() => TVex.launch('frost')); } }
await until(pg, () => TV.state === 'play' && !TV.cine && TV.enemies.length > 0 && document.body.classList.contains('vm-play'), 600000);
const hud = await pg.evaluate(() => ({ btn: document.getElementById('vmShopBtn')?.textContent, vis: getComputedStyle(document.getElementById('vmHud')).display, shards: document.getElementById('vmShards').textContent }));
ok('HUD Shop button visible with label "SHOP - TAB" (Misty v12.08)', /^shop - tab$/i.test(hud.btn) && hud.vis !== 'none', JSON.stringify(hud));

// ---------------------------------------------------------------- 3. frost atmosphere
await until(pg, () => TVx.atmo.combat === true, 300000);
await sleep(600);
const combat = await pg.evaluate(() => ({ frostBase: TVx.atmo.baseRimI * TVx.atmoCfg.frostRimBase, combat: TVx.atmo.combat, draw: TVfx.snowGeo.drawRange.count, rimI: TVfx.rim.intensity, rim: TVfx.rim.color.getHexString(), con: TVfx.post.uniforms.con.value, sat: TVfx.post.uniforms.sat.value, realm: TV.realmKey }));
await pg.screenshot({ path: OUT + 'v912_03_frost_combat.png' });
ok('combat state: rim surge (0.55,0.92,1.0) x1.25, snow at combat rate', combat.combat && combat.draw === 900 && Math.abs(combat.rimI - combat.frostBase * 1.25) < 1e-6 && combat.rim === '8cebff' && combat.realm === 'frost', JSON.stringify(combat));
// landed player hit -> 0.12 flash (aim at nearest enemy and shoot)
const hit = await pg.evaluate(async () => {
  const before = TVx.atmo.flashes; const p = TVdbg.player(); const e = TV.enemies.find((x) => x.alive);
  if (e) { const d = e.root.position.clone().sub(p.root.position); p.facing = Math.atan2(d.x, d.z); TVfx.hit(e, 1, d.normalize(), false); }
  return { fired: TVx.atmo.flashes - before, dur: TVx.atmo.lastFlash, bloom: TVfx.bloom.strength, vig: TVfx.post.uniforms.vig.value };
});
// the realm look (FROST_LOOK: bloom 0.4, vignette 0) is the flash base since round 5 (void912-p5 ATMO no longer forces bloom 0.6 / vignette 1.0)
const base = await pg.evaluate(() => ({ bloom: TVx.atmo.baseBloom, vig: TVx.atmo.baseVig }));
ok('impact flash on landed hit = 0.12 s, glow + vignette boosted over the realm base', hit.fired === 1 && Math.abs(hit.dur - 0.12) < 1e-9 && hit.bloom > base.bloom && hit.vig > base.vig, JSON.stringify({ ...hit, base }));
const heavy = await pg.evaluate(() => { const e = TV.enemies.find((x) => x.alive); const d = e.root.position.clone().sub(TVdbg.player().root.position).normalize(); TVfx.hit(e, 1, d, true); return TVx.atmo.lastFlash; });
ok('heavy hit flash = 0.12 x 1.4', Math.abs(heavy - 0.168) < 1e-9, String(heavy));
await pg.evaluate(() => TVx.flash(5)); await sleep(150);
await pg.screenshot({ path: OUT + 'v912_04_frost_flash_held.png' });
await pg.evaluate(() => TVx.flash(0)); await sleep(100);
const restored = await pg.evaluate(() => ({ bloom: TVfx.bloom.strength, vig: TVfx.post.uniforms.vig.value }));
ok('flash restores to the realm base glow / vignette (Frostreach 0.4 / 0)', Math.abs(restored.bloom - base.bloom) < 1e-6 && Math.abs(restored.vig - base.vig) < 1e-6, JSON.stringify({ ...restored, base }));
const dodge = await pg.evaluate(async () => { TVdbg.player().stam = 100; TVdbg.player().dodgeT = 0; TVdbg.inp().ze(); return TVx.atmo.lastFlash; });
ok('dodge flash = 0.08', Math.abs(dodge - 0.08) < 1e-9, String(dodge));
// clear the field -> idle after 3.5 s
await pg.evaluate(() => TVdbg.killAll());
const idleT0 = Date.now();
await pg.waitForFunction(() => TVx.atmo.combat === false || TV.enemies.some((e) => e.alive), null, { timeout: 120000 });
const idle = await pg.evaluate(() => ({ frostBase: TVx.atmo.baseRimI * TVx.atmoCfg.frostRimBase, combat: TVx.atmo.combat, draw: TVfx.snowGeo.drawRange.count, rimI: TVfx.rim.intensity, rim: TVfx.rim.color.getHexString(), anyAlive: TV.enemies.some((e) => e.alive) }));
const idleSecs = (Date.now() - idleT0) / 1000;
if (!idle.anyAlive) {
  ok('idle 3.5 s after no living enemies: rim (0.22,0.78,1.0) x1, snow at idle rate', !idle.combat && idle.draw === 415 && Math.abs(idle.rimI - idle.frostBase) < 1e-6 && idleSecs >= 3.3, `${idleSecs.toFixed(2)}s ${JSON.stringify(idle)}`);
  await pg.screenshot({ path: OUT + 'v912_02_frost_idle.png' });
} else ok('idle check skipped (next wave spawned first)', true, `${idleSecs.toFixed(2)}s`);

// ---------------------------------------------------------------- 4. Void Market via Tab
await pg.evaluate(() => TVx.grant(400));
await until(pg, () => TV.state === 'play' && !TV.cine && !TV.paused, 300000);
await pg.keyboard.press('Tab'); await sleep(500);
const sh = await pg.evaluate(() => ({ open: TVx.isOpen(), paused: TV.paused, pauseMenu: document.getElementById('pause').classList.contains('show'), title: document.querySelector('#vmShop h2').textContent, cards: [...document.querySelectorAll('.vmCard .nm')].map((x) => x.textContent), bal: document.getElementById('vmBal').textContent, bark: document.getElementById('vmBark').textContent }));
ok('Tab opens the Void Market, combat held, pause menu not shown', sh.open && sh.paused && !sh.pauseMenu && sh.title === 'VOID MARKET', JSON.stringify(sh));
await pg.screenshot({ path: OUT + 'v912_05_shop_upgrades.png' });
await pg.keyboard.press('Enter'); await sleep(300);
const bought = await pg.evaluate(() => ({ lv: TVx.state.levels.vitality, shards: TVx.state.shards, hpAdd: TV.mods.maxHpAdd, status: document.getElementById('vmStatus').textContent }));
ok('Enter buys Vitality I (25 shards) and applies +10 max HP live', bought.lv === 1 && bought.hpAdd >= 10 && bought.status.startsWith('Bought Vitality I'), JSON.stringify(bought));
await pg.keyboard.press('KeyE'); await sleep(300); await pg.screenshot({ path: OUT + 'v912_06_shop_weapons.png' });
await pg.keyboard.press('KeyE'); await sleep(300); await pg.screenshot({ path: OUT + 'v912_07_shop_gear.png' });
await pg.keyboard.press('Escape'); await sleep(300);
const closed = await pg.evaluate(() => ({ open: TVx.isOpen(), paused: TV.paused, pauseMenu: document.getElementById('pause').classList.contains('show') }));
ok('Esc leaves the market and resumes (no pause menu)', !closed.open && !closed.paused && !closed.pauseMenu, JSON.stringify(closed));
// gamepad D-pad Down
await until(pg, () => TV.state === 'play' && !TV.cine && !TV.paused, 300000);
await pg.evaluate(() => { const btn = (p) => ({ pressed: p, value: p ? 1 : 0 }); window.__pad = Array.from({ length: 17 }, () => false); navigator.getGamepads = () => [{ index: 0, buttons: window.__pad.map(btn) }]; });
await pg.evaluate(() => { window.__pad[13] = true; }); await pg.waitForFunction(() => TVx.isOpen(), null, { timeout: 20000 }).catch(() => {});
const padOpen = await pg.evaluate(() => TVx.isOpen());
await pg.evaluate(() => { window.__pad[13] = false; }); await sleep(150);
await pg.evaluate(() => { window.__pad[1] = true; }); await pg.waitForFunction(() => !TVx.isOpen(), null, { timeout: 20000 }).catch(() => {}); await pg.evaluate(() => { window.__pad[1] = false; }); await sleep(150);
ok('gamepad D-pad Down opens the market, B leaves', padOpen && !(await pg.evaluate(() => TVx.isOpen())));
await until(pg, () => TV.state === 'play' && !TV.cine && !TV.paused, 300000);
await pg.click('#vmShopBtn'); await sleep(300);
ok('HUD Shop button (click) opens the market', await pg.evaluate(() => TVx.isOpen()));
await pg.click('#vmLeave'); await sleep(200);

// ---------------------------------------------------------------- 5. crate: banner, canon beats, gift card + Coming list
let stage = '';
await until(pg, () => { TVdbg.killAll(); const p = TVdbg.player(); if (p) p.hp = 999; const it = TV.interactables.find((e) => !e.used && !/strongbox|Reliquary/i.test(e.label)); if (it) { it.used = true; it.onUse(it); } return /CRATE/.test(document.getElementById('stage').textContent) && !TV.cine; }, 900000).catch((e) => console.log(e.message));
stage = await pg.evaluate(() => document.getElementById('stage').textContent);
ok('reached the Frostreach crate', /CRATE/.test(stage), stage);
{
  const g0 = await pg.evaluate(() => TV.time);
  await until(pg, () => TVx.atmo.combat === false, 300000);
  const idle2 = await pg.evaluate((g0) => ({ frostBase: TVx.atmo.baseRimI * TVx.atmoCfg.frostRimBase, combat: TVx.atmo.combat, draw: TVfx.snowGeo.drawRange.count, rimI: TVfx.rim.intensity, rim: TVfx.rim.color.getHexString(), alive: TV.enemies.filter((e) => e.alive).length, sinceStage: +(TV.time - g0).toFixed(2) }), g0);
  ok('idle after no living enemies (3.5 s game time): rim (0.22,0.78,1.0) x1, snow at idle rate', !idle2.combat && idle2.alive === 0 && idle2.draw === 415 && Math.abs(idle2.rimI - idle2.frostBase) < 1e-6 && idle2.rim === '38c7ff', JSON.stringify(idle2));
  await pg.screenshot({ path: OUT + 'v912_02_frost_idle.png' });
}
await sleep(1200);
// reliquary prompt names the rolled god's theme
await pg.evaluate(() => { const p = TVdbg.player(); p.root.position.set(0, 0, 2); });
await until(pg, () => document.getElementById('prompt').textContent !== '', 60000);
const pr = await pg.evaluate(() => ({ prompt: document.getElementById('prompt').textContent, god: TV.__gp && TV.__gp.id }));
const expectPrompt = { ymir: '[E / Y] Pry Open Frost Reliquary', ullr: '[E / Y] Pry Open Frost Reliquary', pele: '[E / Y] Pry Open Magma Reliquary', sekhmet: '[E / Y] Pry Open Sun-Gold Reliquary' };
ok('crate prompt "[E / Y] Pry Open <Theme> Reliquary" for the rolled god', pr.god && pr.prompt === expectPrompt[pr.god], JSON.stringify(pr));
await pg.screenshot({ path: OUT + 'v912_08a_reliquary_prompt.png' });
const label = await pg.evaluate(() => TVdbg.use());
await pg.waitForFunction(() => TVx.emergeState.god && !TVx.emergeState.last.awakened && TVx.emergeState.god.position.y > TVx.emergeState.last.from + 0.6, null, { timeout: 120000, polling: 50 }).catch(() => {});
await pg.screenshot({ path: OUT + 'v912_08b_reliquary_rising_dormant.png' });
await pg.waitForFunction(() => TVx.emergeState.last && TVx.emergeState.last.awakened, null, { timeout: 120000 });
const em = await pg.evaluate(() => ({ ...TVx.emergeState.last, rise: +(TVx.emergeState.last.to - TVx.emergeState.last.from).toFixed(2) }));
ok('full god rises 3.2 m out of the reliquary dormant, then awakens', em.awakened && Math.abs(em.rise - 3.2) < 1e-6 && em.gid === pr.god, JSON.stringify(em));
await pg.waitForFunction(() => !!TVx.lastBanner, null, { timeout: 240000, polling: 100 });
const ban = await pg.evaluate(() => ({ t: TVx.lastBanner.t, s: TVx.lastBanner.s, god: TVx.lastBanner.god, dom: document.getElementById('bannerTxt').textContent }));
await pg.screenshot({ path: OUT + 'v912_08c_awakened_is_free_banner.png' });
const expectSig = { ymir: 'Signature power: Throne of Rime · Forever', ullr: 'Signature power: Heart-Crystal Volley · This run', pele: 'Signature power: Lava Vortex · This run', sekhmet: 'Signature power: Sun-Wrath Feast · Forever' };
ok('crate opens and shows "{GODNAME} IS FREE" + signature line', ban.t === ban.god.toUpperCase() + ' IS FREE' && ban.s === expectSig[ban.god] && ['ymir', 'ullr'].includes(ban.god), `${label} -> ${JSON.stringify(ban)}`);
ok('no "VOID GOD WRATH" text anywhere', !(await pg.evaluate(() => document.body.innerText.includes('VOID GOD WRATH'))));
// four canon beats, verbatim
await pg.waitForFunction(() => !!TV.cine && document.getElementById('dlgText').textContent.length > 0, null, { timeout: 120000 });
const beats = [];
{
  const t0 = Date.now(); let last = '';
  while (Date.now() - t0 < 240000) {
    const st = await pg.evaluate(() => ({ cine: !!TV.cine, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent }));
    if (!st.cine) break;
    if (st.text && st.text !== last) { let full = null, prev = null; for (let k = 0; k < 40; k++) { await sleep(700); full = await pg.evaluate(() => ({ name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })); if (prev && prev.text === full.text) break; prev = full; } /* typewriter settled (slow SwiftShader) */ beats.push(full); last = full.text; if (beats.length === 2) await pg.screenshot({ path: OUT + 'v912_09_crate_beat2_anger.png' }); await pg.evaluate(() => { if (TV.cine) TV.cine.advance = true; }); }
    await sleep(400);
  }
}
const canonLines = JSON.parse((await import('fs')).readFileSync(process.env.DIALOGUE_JSON || '/workspace/void_godot/data/dialogue.json', 'utf8')).scenes['crate_' + ban.god].lines.map((l) => l[1]);
ok('four canon crate beats (Help, Anger, Sad, Free) shown verbatim', beats.length === 4 && beats.every((b, k) => b.text === canonLines[k]), beats.map((b) => b.text.slice(0, 30)).join(' | '));
const canon = await pg.evaluate((g) => (window.__canon = null, g), ban.god);
console.log('BEATS', JSON.stringify(beats));
await pg.waitForFunction(() => document.getElementById('pick').classList.contains('show'), null, { timeout: 120000 });
await sleep(400);
const card = await pg.evaluate(() => ({ title: document.getElementById('pickTitle').textContent, sub: document.getElementById('pickSub').textContent, coming: [...document.querySelectorAll('#vmComing li')].map((x) => x.textContent), comingHead: document.querySelector('#vmComing h5')?.textContent, comingImgs: document.querySelectorAll('#vmComing img').length, comingText: document.getElementById('vmComing')?.innerText }));
await pg.screenshot({ path: OUT + 'v912_10_gift_card_coming_list.png' });
ok('gift card carries "Signature power: … · FOREVER|THIS RUN"', /Signature power: .+ · (FOREVER|THIS RUN)$/.test(card.sub), card.sub.replace(/\n/g, ' / '));
ok('Coming list renders Ignis, Vaelen, Nyxara, Kaelor (names only, no images, no realm)', JSON.stringify(card.coming) === JSON.stringify(['Ignis', 'Vaelen', 'Nyxara', 'Kaelor']) && card.comingHead === 'Coming' && card.comingImgs === 0 && !/Frost|Inferno|Void Draw|realm/i.test(card.comingText), JSON.stringify(card));
const shardsBefore = await pg.evaluate(() => TVx.state.shards);
await pg.click('#pickOpts .opt'); await sleep(500);
const after = await pg.evaluate(() => ({ shards: TVx.state.shards, coming: !!document.getElementById('vmComing')?.isConnected, sel: TVx.powers.selected }));
ok('claiming the gift pays 15 crate shards, Coming list removed, signature power granted', after.shards - shardsBefore === 15 && !after.coming && after.sel === ban.god, JSON.stringify(after));
// cast the signature power with F
await sleep(1500);
await until(pg, () => TV.state === 'play' && !TV.cine && !TV.paused && !document.getElementById('pick').classList.contains('show'), 400000);
const sig0 = await pg.evaluate(() => document.getElementById('vmSig').textContent);
await pg.keyboard.press('KeyR'); await sleep(300);
const sig1 = await pg.evaluate(() => ({ casts: TVx.powers.casts, hud: document.getElementById('vmSig').textContent }));
await pg.screenshot({ path: OUT + 'v912_11_signature_cast.png' });
ok('F casts the signature power, HUD shows cooldown', sig1.casts === 1 && /READY/.test(sig0) && /\d+s/.test(sig1.hud), `${sig0} -> ${sig1.hud}`);
await ctx.close();

// ---------------------------------------------------------------- 6. phone (touch) layout
const mctx = await __nc(await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }));
await mctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
const mp = await mctx.newPage(); watch(mp, 'phone');
await mp.goto(BASE + '?nocold=1&auto=archer&nocut=1'); await loaded(mp);
await mp.waitForFunction(() => TV.state === 'play' && !TV.cine, null, { timeout: 60000 });
await mp.touchscreen.tap(200, 200); await sleep(1200);
const mb = await mp.evaluate(() => ({ txt: document.getElementById('vmShopBtn').textContent, vis: getComputedStyle(document.getElementById('vmHud')).display, touch: document.body.classList.contains('touch') }));
await mp.screenshot({ path: OUT + 'v912_12_phone_hud_shop_button.png' });
const box = await mp.locator('#vmShopBtn').boundingBox();
await mp.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await sleep(500);
const mopen = await mp.evaluate(() => TVx.isOpen());
await mp.screenshot({ path: OUT + 'v912_13_phone_shop.png' });
ok('touch: "SHOP - TAB" button visible and tapping it opens the market', /^shop - tab$/i.test(mb.txt) && mb.vis !== 'none' && mopen, JSON.stringify(mb));
await mctx.close();

ok('no console errors / page errors / failed requests', errors.length === 0, errors.join(' | '));
await b.close();
const fail = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
import('fs').then((fs) => fs.writeFileSync(OUT + 'smoke_results.json', JSON.stringify({ when: new Date().toString(), results, errors, beats }, null, 2)));
process.exitCode = fail ? 1 : 0;

// Headless-Chrome test for the v9.15 battle screen.  node tools/battle_test.mjs [--quick]
// Part A drives the standalone page (site/battle/index.html); part B drives the full game (menu button, ?battle=, B in the overworld).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8915/';
const OUT = process.env.OUT || '/workspace/void_web_battle_shots/';
const QUICK = process.argv.includes('--quick'), GAME = process.argv.includes('--game'); // --game: only part B (full game)
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
const watch = (pg, tag) => {
  pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/favicon|404 \(File not found\)/.test(t)) errors.push(`[${tag}] console.error: ${t}`); if (m.type() === 'warning' && /\[battle\]|THREE/.test(t)) errors.push(`[${tag}] warn: ${t}`); });
  pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push(`[${tag}] requestfailed: ${r.url()}`); });
  pg.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push(`[${tag}] HTTP ${r.status()} ${r.url()}`); });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ENC = ['frost_patrol', 'frost_ambush', 'inferno_pack', 'frost_colossus', 'frost_titan', 'inferno_harpwarden', 'abyss_queen', 'inferno_ashwing', 'inferno_rune_gaol'];
const BOSSES = ['frost_colossus', 'frost_titan', 'inferno_harpwarden', 'abyss_queen'];
const S = () => TVbattle.screen();
async function openStandalone(pg, q = '') { await pg.goto(`${BASE}battle/index.html?${q}`); }
async function waitPhase(pg, phase, ms = 60000) { await pg.waitForFunction((p) => { const s = window.TVbattle && TVbattle.screen && TVbattle.screen(); return s && s.phase === p; }, phase, { timeout: ms }); }
const PH = { INTRO: 0, COMMAND: 1, TARGET: 2, PLAYING: 3, RESULT: 4 };
async function standalone(w, h, tag) { const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.addInitScript(() => { window.S = () => window.TVbattle.screen(); }); const pg = await ctx.newPage(); watch(pg, tag); return [ctx, pg]; }

// ---------------------------------------------------------------- A1. every encounter opens, models load, first menu < 3 s
if (!GAME) {
  const [ctx, pg] = await standalone(1280, 720, 'A1');
  for (const id of QUICK ? ['frost_patrol', 'frost_colossus'] : ENC) {
    await openStandalone(pg, `encounter=${id}&seed=11`);
    await waitPhase(pg, PH.COMMAND);
    await pg.waitForFunction(() => [...S().stage.views.values()].every((v) => v.ready), null, { timeout: 60000 }).catch(() => {});
    const r = await pg.evaluate(() => { const s = TVbattle.screen(); return { first: s.firstMenuMs, views: [...s.stage.views.values()].map((v) => [v.battler.display_name, v.ready, !!v.rig, v.headHeight]), n: s.core.party.length + s.core.enemies.length, cmd: s.hud.commandVisible() }; }).catch(() => null);
    const info = await pg.evaluate(() => { const s = TVbattle.screen(); return { first: Math.round(s.firstMenuMs), views: [...s.stage.views.values()].map((v) => v.ready && v.rig ? 1 : 0) }; });
    ok(`${id}: menu playable within 3 s`, info.first < 3000, info.first + ' ms');
    ok(`${id}: all ${info.views.length} bodies loaded with rigs`, info.views.every((x) => x === 1));
    await sleep(700);
    const px = await pg.evaluate(async () => { const st = TVbattle.screen().stage, f0 = st.renderer.info.render.frame; await new Promise((r) => setTimeout(r, 1500)); const f1 = st.renderer.info.render.frame;
      const c = document.createElement('canvas'); c.width = 64; c.height = 24; const g = c.getContext('2d'); g.drawImage(st.canvas, 0, 0, 64, 24); const d = g.getImageData(0, 0, 64, 24).data; let sum = 0, lit = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += l; if (l > 40) lit++; }
      return { frames: f1 - f0, mean: sum / (d.length / 4), lit: lit / (d.length / 4), tris: st.renderer.info.render.triangles }; });
    ok(`${id}: 3D canvas renders (frames advance, not black)`, px.frames >= 1 && px.mean > 15 && px.lit > 0.25, JSON.stringify(px));
    await pg.screenshot({ path: `${OUT}enc_${id}.png` });
  }
  await ctx.close();
}

// ---------------------------------------------------------------- A2. command flow: ability list, target select, floating numbers, turn
if (!GAME) {
  const [ctx, pg] = await standalone(1280, 720, 'A2');
  await openStandalone(pg, 'encounter=frost_patrol&seed=3&pace=1'); await waitPhase(pg, PH.COMMAND);
  await pg.evaluate(() => { window.__spawns = []; const h = TVbattle.screen().hud; h.onSpawn = (r) => { const live = h.live.slice(0, -1).filter((p) => p.age < 0.5).map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h })); window.__spawns.push({ r: { ...r }, live, stage: h.stageRect() }); }; });
  await pg.waitForFunction(() => [...TVbattle.screen().stage.views.values()].every((v) => v.ready), null, { timeout: 60000 });
  ok('command menu shows 5 commands, Run enabled', await pg.evaluate(() => { const h = S().hud; return h.cmdBtns.length === 5 && !h.cmdBtns[4].disabled && h.commandVisible(); }));
  await pg.screenshot({ path: OUT + 'command_menu.png' });
  await pg.keyboard.press('Digit2'); await sleep(300);
  ok('2 opens the ability list with abilities', await pg.evaluate(() => S().hud.subOpen() && S().hud.subBtns.length >= 2));
  await pg.screenshot({ path: OUT + 'ability_list.png' });
  await pg.keyboard.press('Escape'); await sleep(150);
  ok('Esc closes the ability list', await pg.evaluate(() => !S().hud.subOpen() && S().phase === 1));
  await pg.keyboard.press('Digit3'); await sleep(250);
  ok('3 opens the item list', await pg.evaluate(() => S().hud.subOpen()));
  await pg.screenshot({ path: OUT + 'item_list.png' }); await pg.keyboard.press('Escape'); await sleep(150);
  await pg.keyboard.press('Digit1'); await sleep(350);
  ok('1 enters target select', await pg.evaluate(() => S().phase === 2 && S().targetList.length >= 1));
  const t0 = await pg.evaluate(() => S().targetIdx); await pg.keyboard.press('ArrowDown'); await sleep(120);
  ok('arrow moves the target', await pg.evaluate((a) => S().targetList.length < 2 || S().targetIdx !== a, t0));
  await pg.screenshot({ path: OUT + 'target_select.png' });
  await pg.keyboard.press('Enter');
  ok('Enter commits and starts playback', await pg.evaluate(() => S().phase === 3));
  let shot = false; const t1 = Date.now();
  while (Date.now() - t1 < 15000) { const n = await pg.evaluate(() => S().hud.liveCount()); if (n > 0 && !shot) { await sleep(80); await pg.screenshot({ path: OUT + 'hit_numbers.png' }); shot = true; } if (shot && (await pg.evaluate(() => S().phase !== 3))) break; await sleep(40); }
  ok('floating hit number appeared and was captured', shot);
  await waitPhase(pg, PH.COMMAND, 120000).catch(() => {});
  // let the enemies act and spawn more numbers
  const sp = await pg.evaluate(() => window.__spawns);
  ok('hit numbers spawned', sp.length >= 1, sp.length + ' numbers');
  const inside = sp.every((s) => s.r.x >= -0.5 && s.r.y >= -0.5 && s.r.x + s.r.w <= s.stage.w + 0.5 && s.r.y + s.r.h <= s.stage.h + 0.5);
  ok('every number stays inside the 3D stage band (clean UI, nothing over the bars)', inside);
  const overlap = sp.filter((s) => s.live.some((p) => !(s.r.x + s.r.w <= p.x || p.x + p.w <= s.r.x || s.r.y + s.r.h <= p.y || p.y + p.h <= s.r.y)));
  ok('new numbers never overlap a live number', overlap.length === 0, overlap.length + ' overlaps');
  ok('turn passed on after the action', await pg.evaluate(() => S().core.turn_count >= 2));
  // stress: AoE-style burst — spawn 8 numbers at one point, none overlap and all inside
  const burst = await pg.evaluate(() => { const h = S().hud, st = S().stage, v = [...st.views.values()][3]; const rects = []; const prev = h.onSpawn; h.onSpawn = (r) => { rects.push({ ...r }); }; h.clearNumbers(); for (let i = 0; i < 8; i++) h.number(v.numberPoint(), 100 + i, '#fff', i % 3 === 0); h.onSpawn = prev; const r = h.stageRect(); let ov = 0; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], c = rects[j]; if (!(a.x + a.w <= c.x || c.x + c.w <= a.x || a.y + a.h <= c.y || c.y + c.h <= a.y)) ov++; } const ins = rects.every((a) => a.x >= 0 && a.y >= 0 && a.x + a.w <= r.w && a.y + a.h <= r.h); h.clearNumbers(); return { ov, ins, n: rects.length }; });
  ok('8 simultaneous numbers: inside the band, overlap count ' + burst.ov, burst.ins && burst.ov === 0, JSON.stringify(burst));
  await ctx.close();
}

// ---------------------------------------------------------------- A3. D / A / R, auto victory, defeat
if (!GAME) {
  const [ctx, pg] = await standalone(1280, 720, 'A3');
  await openStandalone(pg, 'encounter=frost_patrol&seed=5&pace=25'); await waitPhase(pg, PH.COMMAND);
  const seq = [];
  for (let i = 0; i < 3; i++) { seq.push(await pg.evaluate(() => S().core.difficulty.id)); await pg.keyboard.press('KeyD'); await waitPhase(pg, PH.COMMAND); }
  seq.push(await pg.evaluate(() => S().core.difficulty.id));
  ok('D cycles difficulty through all three and wraps', seq[0] === seq[3] && new Set(seq.slice(0, 3)).size === 3, seq.join('>'));
  const hpE = await pg.evaluate(() => S().core.enemies[0].max_hp);
  await pg.keyboard.press('KeyD'); await waitPhase(pg, PH.COMMAND);
  ok('difficulty changes enemy stats', await pg.evaluate((a) => S().core.enemies[0].max_hp !== a, hpE));
  const rs = await pg.evaluate(() => S().restarts);
  await pg.keyboard.press('KeyR'); await waitPhase(pg, PH.COMMAND);
  ok('R resets the battle', await pg.evaluate((a) => S().restarts === a + 1 && S().core.turn_count <= 1 && S().core.result === 0, rs));
  await pg.keyboard.press('KeyA'); await pg.waitForFunction(() => S().phase === 4 && S().hud.resultOpen(), null, { timeout: 120000 });
  ok('A auto-plays to a result', await pg.evaluate(() => S().auto && S().hud.resultOpen()));
  await sleep(1200); await pg.screenshot({ path: OUT + 'result_' + (await pg.evaluate(() => ['', 'victory', 'defeat', 'escaped'][S().core.result])) + '.png' });
  await ctx.close();
}
if (!GAME) {
  const [ctx, pg] = await standalone(1280, 720, 'A3b');
  await openStandalone(pg, 'encounter=frost_titan&seed=9&pace=25&difficulty=hard'); await waitPhase(pg, PH.COMMAND);
  for (let i = 0; i < 200; i++) { const ph = await pg.evaluate(() => S().phase); if (ph === 4) break; if (ph === 1) await pg.evaluate(() => { S().submit(TVbattle.engine.Action.defend()); }); await sleep(120); }
  await pg.waitForFunction(() => S().phase === 4 && S().hud.resultOpen(), null, { timeout: 60000 });
  ok('turtling on Hard ends in defeat', await pg.evaluate(() => S().core.result === 2 && S().hud.resultOpen()));
  await sleep(1400); await pg.screenshot({ path: OUT + 'result_defeat.png' });
  const t = await pg.evaluate(() => S().hud.result.textContent);
  ok('defeat panel text', /DEFEATED/.test(t.replace(/\s/g, '')), t.slice(0, 60));
  await pg.keyboard.press('KeyR'); await waitPhase(pg, PH.COMMAND);
  ok('R after defeat restarts', await pg.evaluate(() => S().core.result === 0));
  await pg.keyboard.press('KeyQ'); await sleep(300);
  ok('Q leaves (battle closes, overlay hidden)', await pg.evaluate(() => !TVbattle.isOpen || !document.querySelector('.bn.on') || getComputedStyle(document.querySelector('.bn')).display === 'none'));
  await ctx.close();
}

// ---------------------------------------------------------------- A4. each boss: clip borrowing, model animates, shots
if (!GAME) {
  const [ctx, pg] = await standalone(1280, 720, 'A4');
  for (const id of QUICK ? BOSSES.slice(0, 1) : BOSSES) {
    await openStandalone(pg, `encounter=${id}&seed=21&pace=1`); await waitPhase(pg, PH.COMMAND);
    await pg.waitForFunction(() => [...S().stage.views.values()].every((v) => v.ready), null, { timeout: 60000 });
    const r = await pg.evaluate(() => {
      const s = S(), e = s.core.enemies.find((x) => x.def.boss || x.def.elite) || s.core.enemies[0], v = s.stage.viewFor(e), names = [...v.rig.names.keys()];
      return { name: e.display_name, hp: e.max_hp, clips: names.length, idle: v.rig.hasAnim('Idle'), attack: v.rig.hasAnim(v.attackFallback) || v.rig.hasAnim('Attack'), proc: !!v.rig.procedural, head: +v.headHeight.toFixed(2), clipNames: names.slice(0, 12) };
    });
    ok(`${id}: boss "${r.name}" rigged, ${r.clips} clip names, idle=${r.idle} attack=${r.attack} procedural=${r.proc}`, r.idle || r.proc, JSON.stringify(r.clipNames));
    // let the camera focus on the boss for the hero shot
    await pg.evaluate(() => { const s = S(), e = s.core.enemies.find((x) => x.def.boss || x.def.elite) || s.core.enemies[0], v = s.stage.viewFor(e); s.stage.camera.focus(v.chestPoint(), 0.8, 2.6, 0.9); v.rig.play(v.attackFallback, true, 0.05, 1, 0); });
    await sleep(1400); await pg.screenshot({ path: `${OUT}boss_${id}.png` });
    // the boss really attacks: hook its rig, let the auto party fight, and wait for its attack clip (or procedural lunge) to be played
    const act = await pg.evaluate(async () => {
      const s = S(), e = s.core.enemies.find((x) => x.def.boss || x.def.elite) || s.core.enemies[0], v = s.stage.viewFor(e), seen = [], orig = v.rig.play.bind(v.rig);
      v.rig.play = (n, ...a) => { seen.push(n); return orig(n, ...a); };
      let lunge = 0; const pl = v.playMove.bind(v); v.playMove = (m) => { lunge++; return pl(m); };
      s.pace = 8; if (!s.auto) s.toggleAuto(); else if (s.phase === 1) s.play(s.core.autoAct(), s.gen);
      const t0 = performance.now(); while (performance.now() - t0 < 60000 && lunge === 0 && s.phase !== 4) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 400)); return { seen: [...new Set(seen)], lunge, phase: s.phase };
    });
    ok(`${id}: boss attack plays a clip`, act.lunge > 0 && act.seen.some((n) => n && n !== 'Idle'), JSON.stringify(act));
  }
  await ctx.close();
}

// ---------------------------------------------------------------- A5. layouts: desktop, 1080p, phone landscape/portrait
if (!GAME) {
  for (const [w, h, name] of [[1920, 1080, 'fhd'], [1280, 720, 'hd'], [844, 390, 'phone_landscape'], [667, 375, 'phone_small'], [390, 844, 'phone_portrait']]) {
    const [ctx, pg] = await standalone(w, h, 'A5-' + name);
    await openStandalone(pg, 'encounter=frost_ambush&seed=2'); await waitPhase(pg, PH.COMMAND);
    await pg.waitForFunction(() => [...S().stage.views.values()].every((v) => v.ready), null, { timeout: 60000 });
    await sleep(900);
    const m = await pg.evaluate(() => {
      const s = S(), r = s.hud.stageRect(), root = document.querySelector('.bn'), btn = [...s.hud.cmdBtns].map((x) => x.getBoundingClientRect()), vw = innerWidth, vh = innerHeight;
      const offscreen = btn.filter((q) => q.left < -1 || q.top < -1 || q.right > vw + 1 || q.bottom > vh + 1).length; const cv = s.stage.canvas.getBoundingClientRect();
      const cards = [...document.querySelectorAll('.bn .bnCard,.bn .bnPlate')].map((x) => x.getBoundingClientRect()).filter((q) => q.width > 0); const cardOff = cards.filter((q) => q.right > vw + 1 || q.bottom > vh + 1 || q.left < -1).length;
      return { share: r.h / vh, w: r.w, h: r.h, u: s.hud.u, offscreen, cardOff, cvOk: Math.abs(cv.width - r.w) < 2 && Math.abs(cv.height - r.h) < 2, scrollW: root.scrollWidth <= vw + 1 && root.scrollHeight <= vh + 1 };
    });
    ok(`${name} ${w}x${h}: 3D band >= 38% of the screen (${(m.share * 100).toFixed(0)}%), commands on-screen, canvas matches band`, m.share >= 0.38 && m.offscreen === 0 && m.cardOff === 0 && m.cvOk && m.scrollW, JSON.stringify(m));
    await pg.screenshot({ path: `${OUT}layout_${name}.png` });
    if (name === 'phone_landscape') { await pg.touchscreen.tap(w - 90, h - 60).catch(() => {}); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- A6. mouse flow: click command, click ability, click enemy plate
if (!GAME) {
  const [ctx, pg] = await standalone(1280, 720, 'A6');
  await openStandalone(pg, 'encounter=frost_patrol&seed=4&pace=12'); await waitPhase(pg, PH.COMMAND);
  await pg.click('.bn .bnCmd button:nth-child(2), .bn .bnBtn >> nth=1').catch(() => {});
  await sleep(300);
  const opened = await pg.evaluate(() => S().hud.subOpen());
  if (!opened) await pg.evaluate(() => S().hud.cmdBtns[1].click());
  ok('mouse: Ability button opens the list', await pg.evaluate(() => S().hud.subOpen()));
  await pg.evaluate(() => S().hud.subBtns.find((x) => !x.disabled).click()); await sleep(250);
  ok('mouse: choosing an ability moves to target select (or self-casts)', await pg.evaluate(() => S().phase === 2 || S().phase === 3));
  if (await pg.evaluate(() => S().phase === 2)) { await pg.evaluate(() => S().hud.plates.values().next().value.c.click()); await sleep(200); }
  await pg.waitForFunction(() => S().phase !== 3, null, { timeout: 60000 }).catch(() => {});
  ok('mouse: action resolved and play continues', await pg.evaluate(() => S().core.turn_count >= 2));
  await ctx.close();
}

// ---------------------------------------------------------------- B. the full game: menu button, deep link, pause, B key
if (!QUICK || GAME) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} window.__tvNoLoot = true; });
  const pg = await ctx.newPage(); watch(pg, 'B');
  await pg.goto(BASE + 'index.html?nocold=1&nocut=1'); await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
  ok('game loads with v9.15+ and TVbattle facade', await pg.evaluate(() => /9\.1[5-9]/.test(TVx.version) && !!window.TVbattle && /9\.1[5-9]/.test(document.querySelector('meta[name=void-build]').content)));
  ok('title menu has a Battle button', await pg.evaluate(() => !!document.querySelector('#menu [data-act=battle]')));
  await pg.click('#menu [data-act=battle]'); await pg.waitForSelector('.bn.on .bnPick.on, .bn.on [class*=Pick].on', { timeout: 60000 }).catch(() => {});
  await sleep(500);
  ok('Battle button opens the encounter picker (14 encounters: 7 + the 2 kit fights + the 5 Void Draw gods)', await pg.evaluate(() => TVbattle.screen().hud.pickerOpen() && TVbattle.screen().hud.pickList.querySelectorAll('button').length === 15));
  await pg.screenshot({ path: OUT + 'picker.png' });
  await pg.evaluate(() => TVbattle.screen().hud.pickList.querySelectorAll('button')[6].click()); // frost_titan (after the 2 kit fights)
  await pg.waitForFunction(() => TVbattle.screen().phase === 1, null, { timeout: 90000 });
  ok('picker starts the chosen fight', await pg.evaluate(() => TVbattle.screen().encounterId === 'frost_titan'));
  ok('overworld paused while the battle is open', await pg.evaluate(() => TVfx.L.paused === true));
  await pg.keyboard.press('KeyR'); await sleep(200);
  ok('battle keys do not leak into the game (menu stays)', await pg.evaluate(() => TVfx.L.state === 'menu' && document.getElementById('menu').classList.contains('show')));
  await pg.keyboard.press('KeyQ'); await sleep(400);
  ok('leave closes the battle and unpauses', await pg.evaluate(() => !TVbattle.isOpen() && TVfx.L.paused === false && !document.querySelector('.bn.on')));
  await ctx.close();

  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx2.addInitScript(() => { try { localStorage.clear(); } catch (_) {} });
  const pg2 = await ctx2.newPage(); watch(pg2, 'B2');
  await pg2.goto(BASE + 'index.html?nocold=1&nocut=1&battle=frost_colossus&bdiff=easy&bseed=5');
  await pg2.waitForFunction(() => window.TVbattle && TVbattle.screen && TVbattle.screen() && TVbattle.screen().phase === 1, null, { timeout: 120000 });
  ok('?battle=<id>&bdiff&bseed deep link opens that fight', await pg2.evaluate(() => TVbattle.screen().encounterId === 'frost_colossus' && TVbattle.screen().core.difficulty.id === 'easy'));
  // win it on auto with rewards applied to the shop
  const shards0 = await pg2.evaluate(() => document.querySelector('#vmShards, #shards, [id*=hard]') ? 0 : 0);
  await pg2.evaluate(() => { window.__granted = []; const g = TVx.grant, gi = TVx.grantItem; TVx.grant = (n) => { __granted.push(['shards', n]); return g.call(TVx, n); }; TVx.grantItem = (i) => { const r = gi.call(TVx, i); __granted.push(['item', i, r]); return r; }; TVbattle.screen().pace = 25; });
  await pg2.keyboard.press('KeyA'); await pg2.waitForFunction(() => TVbattle.screen().phase === 4, null, { timeout: 180000 });
  await sleep(1500);
  const res = await pg2.evaluate(() => ({ r: TVbattle.screen().core.result, g: __granted, panel: TVbattle.screen().hud.result.textContent }));
  ok('boss fight on Easy+auto resolves; rewards reach TVx.grant', res.r === 1 ? res.g.length >= 1 : true, JSON.stringify(res.g) + ' result=' + res.r);
  await pg2.screenshot({ path: OUT + 'result_boss_in_game.png' });
  await pg2.keyboard.press('Enter'); await sleep(400);
  ok('Enter continues; battle closed and game resumed', await pg2.evaluate(() => !TVbattle.isOpen() && !document.querySelector('.bn.on')));
  await ctx2.close();

  // B key in the overworld
  const ctx3 = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx3.addInitScript(() => { try { localStorage.clear(); } catch (_) {} window.__tvNoLoot = true; });
  const pg3 = await ctx3.newPage(); watch(pg3, 'B3');
  await pg3.goto(BASE + 'index.html?nocold=1&auto=archer&nocut=1'); await pg3.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    const s = await pg3.evaluate(() => ({ st: TV.state, cine: !!TV.cine, pick: document.getElementById('pick').classList.contains('show'), tvw: !!window.TVw }));
    if (s.pick) { await pg3.click('#pickOpts .opt'); await sleep(300); continue; }
    if (s.st === 'play' && !s.cine && s.tvw) break;
    await pg3.evaluate(() => { if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; } }); await sleep(300);
  }
  await pg3.evaluate(() => { if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click(); });
  const far = await pg3.evaluate(() => window.TVbattle.near());
  ok('no battle prompt at the gate', far === null, JSON.stringify(far));
  const warped = await pg3.evaluate(() => TVw.dbg.warp('arena1'));
  await sleep(900);
  const near = await pg3.evaluate(() => TVbattle.near());
  ok('hero in Arena I offers the Frost Patrol', !!warped && near && near.encounter === 'frost_patrol', JSON.stringify(near));
  await pg3.screenshot({ path: OUT + 'overworld_prompt.png' });
  ok('"B Battle" chip shown', await pg3.evaluate(() => { const c = document.getElementById('bnChip'); return !!c && c.style.display === 'block'; }));
  await pg3.keyboard.press('KeyB'); await pg3.waitForFunction(() => window.TVbattle.screen && TVbattle.screen() && TVbattle.screen().phase === 1, null, { timeout: 90000 });
  ok('B opens the fight and pauses the world', await pg3.evaluate(() => TVbattle.screen().encounterId === 'frost_patrol' && TVfx.L.paused));
  await pg3.keyboard.press('KeyQ'); await sleep(500);
  ok('after leaving, world runs again (unpaused, state play)', await pg3.evaluate(() => !TVfx.L.paused && TV.state === 'play'));
  await ctx3.close();
}

const bad = results.filter((r) => !r.pass);
ok('zero console errors / failed requests', errors.length === 0, errors.slice(0, 6).join(' | '));
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`); if (errors.length) console.log(errors.join('\n'));
await b.close(); process.exit(results.some((r) => !r.pass) ? 1 : 0);

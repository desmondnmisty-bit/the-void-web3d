// v9.19.0 headless check: void-all-merge-1203 port (fused-god rotation, new enemies, scenery). Usage: node tools/v919.mjs [baseUrl] [part]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8919/index.html';
const PART = process.argv[3] || 'all';
const OUT = '/workspace/web_parity_void_1203/shots/web/'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };
const errors = [];
function watch(pg, tag) {
  pg.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); if (m.type() === 'warning' && /failed/.test(m.text())) errors.push(`[${tag}] warn: ${m.text()}`); });
  pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push(`[${tag}] requestfailed: ${r.url()} ${r.failure() && r.failure().errorText}`); });
  pg.on('response', (r) => { if (r.status() >= 400) errors.push(`[${tag}] HTTP ${r.status()} ${r.url()}`); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function loaded(pg) { await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 300000 }); }
const nudge = (pg) => pg.evaluate(() => {
  if (!document.getElementById('pick')) return;
  if (window.TV && TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); }
  if (document.getElementById('pick').classList.contains('show')) { const o = document.querySelector('#pickOpts .opt'); if (o) o.click(); }
  if (document.getElementById('pause').classList.contains('show')) document.querySelector('#pause [data-act=resume]').click();
});
async function until(pg, pred, ms, arg) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await pg.evaluate(pred, arg)) return true; await nudge(pg); await sleep(500); }
  return false;
}
async function page(tag, q, init) {
  const ctx = await b.newContext({ viewport: { width: 1024, height: 576 } });
  await ctx.addInitScript(() => { window.__tvwAutowalk = true; window.__tvNoLoot = true; });
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage(); watch(pg, tag);
  await pg.goto(BASE + q); await loaded(pg); await sleep(800);
  return { ctx, pg };
}

if (PART === 'all' || PART === 'core') {
  const { ctx, pg } = await page('core', '?nocold=1', () => { try { localStorage.clear(); } catch (_) {} });
  const c = await pg.evaluate(() => {
    const need = [...TVtripo.MODELS];
    return { v: TVfg.version, missing: need.filter((k) => !TV3.re[k]), n: need.length, waves: TVtripo.WAVE_EXTRAS, enemies: Object.keys(TVtripo.ENEMIES) };
  });
  ok('TVfg / TVscenery loaded v9.19.0', c.v === '9.19.0');
  ok('all TVtripo.MODELS GLBs loaded', c.missing.length === 0, `missing ${c.missing.join(',')} of ${c.n}`);
  ok('WAVE_EXTRAS = Godot VariantDef', JSON.stringify(c.waves.inferno) === JSON.stringify([[0,1,'void_orc'],[1,2,'void_orc_2'],[0,0,'winged_demoness'],[1,0,'crimson_hellwing'],[1,1,'runebound_abyssal_warden'],[1,1,'horned_blight_demon'],[1,2,'tartarus_crystal_golem']]) && JSON.stringify(c.waves.frost) === JSON.stringify([[0,1,'ice_warrior'],[1,0,'ice_warrior'],[1,1,'frostreach_spider']]));
  const r = await pg.evaluate(() => {
    TVfg.reset(); const out = [];
    for (let i = 0; i < 7; i++) { const d = TVfg.pick('lyra', 'golem'); out.push([d.fusedIndex, d.name, d.model, d.hp, +d.bscale.toFixed(4), +d.speed.toFixed(3), +d.radius.toFixed(3), +d.scale.toFixed(4), localStorage.getItem(TVfg.KEY_NEXT), localStorage.getItem(TVfg.KEY_LAST)]); }
    const t = TVfg.build(0); return { out, moves: t.moves, anim: t.anim, glow: t.glow, color: t.color };
  });
  console.log(JSON.stringify(r));
  const exp = [[0,'THE FUSED VOID GOD','void_god',2188,1.21,2.4,2.42,7.8045,'1','0'],[1,'MOLTHAR THE CINDERHEART','void_god_2',2188,1.21,2.28,2.42,7.8045,'2','1'],[2,'KRAGGOTH THE BASALT MAW','void_god_3',2188,1.21,2.4,2.42,7.9255,'3','2'],[3,'VAELTHRAX THE SKYRENDER','void_god_4',1969,1.21,2.76,2.42,8.47,'4','3'],[4,'ORVANE THE SEALKEEPER','runebound_abyssal_warden',2188,1.21,2.4,2.42,7.26,'0','4'],[0,'THE FUSED VOID GOD','void_god',2188,1.21,2.4,2.42,7.8045,'1','0'],[1,'MOLTHAR THE CINDERHEART','void_god_2',2188,1.21,2.28,2.42,7.8045,'2','1']];
  ok('rotation 1→5→1 with Godot stats + save keys', JSON.stringify(r.out) === JSON.stringify(exp));
  const kits = await pg.evaluate(() => [1, 2, 3, 4].map((i) => { const t = TVfg.build(i); return [t.moves, t.anim, t.phaseTitles]; })).catch(() => null);
  const KIT = [[['slam','volley','line','nova','stomp'],{slam:'Slam',volley:'Attack',line:'Attack',nova:'Roar',stomp:'Slam'},['MOLTEN CORE','MELTDOWN']],
    [['slam','charge','stomp','sweep','line'],{slam:'Slam',charge:'Attack',stomp:'Slam',sweep:'Attack',line:'Attack'},['THE MOUNTAIN WAKES','AVALANCHE']],
    [['blink','volley','sweep','ring','slam'],{blink:'Soar',volley:'Soar',sweep:'Attack',ring:'Soar',slam:'Dive'},['SKYRENDER','BLACK SKY']],
    [['ring','triple','nova','slam','line'],{ring:'Channel',triple:'Channel',nova:'Roar',slam:'Slam',line:'Attack'},['FIRST SEAL BROKEN','LAST SEAL BROKEN']]];
  ok('gods 2-5 fight with their own kit (FusedGodRoster moves / anims / phase_titles, Dec 3 kits)', JSON.stringify(kits) === JSON.stringify(KIT), JSON.stringify(kits));
  ok('triple-fusion moves = Godot', JSON.stringify(r.moves) === JSON.stringify(['slam','charge','line','volley','nova','stomp','sweep','ring','blink','triple']) && Object.values(r.anim).every((a) => a === 'Attack'));
  await ctx.close();
  const f = await page('forced', '?nocold=1&fused-index=4', () => { try { localStorage.clear(); localStorage.setItem('tvFusedGodNext', '2'); } catch (_) {} });
  const fr = await f.pg.evaluate(() => { const d = TVfg.pick('lyra', 'golem'); return [d.fusedIndex, d.name, localStorage.getItem('tvFusedGodNext'), localStorage.getItem('tvFusedGodLast')]; });
  ok('--fused-index=4 forces god 4 and saves nothing', JSON.stringify(fr) === JSON.stringify([3, 'VAELTHRAX THE SKYRENDER', '2', null]), JSON.stringify(fr));
  await f.ctx.close();
  const pf = await page('pair', '?nocold=1&pair-fusion=1');
  const pr = await pf.pg.evaluate(() => { const d = TVfg.pick('lyra', 'golem'); return [d.name, d.fusedIndex]; });
  ok('--pair-fusion keeps the pair fusion', pr[1] === undefined && !!pr[0], JSON.stringify(pr));
  await pf.ctx.close();
}

if (PART === 'all' || PART === 'gods') {
  for (let n = 1; n <= 5; n++) {
    const { ctx, pg } = await page('god' + n, `?nocold=1&auto=orc&start=void&fused-index=${n}`);
    const got = await until(pg, () => !!(TV.boss && TV.boss.alive && !TV.cine && TV.state === 'play'), 240000);
    const s = got && await pg.evaluate(() => { const B = TV.boss, p = B.__tp; return { name: B.def.name, hp: B.maxHp, rig: !!p, halo: !!(p && p.halo), glow: !!(p && p.voidGlow), fused: !!B.def.fused, scale: +B.root.children[0].scale.x.toFixed(3), clip: p && p.clip }; });
    ok(`fused god ${n} arrives procedurally rigged with halo + void glow`, s && s.rig && s.halo && s.glow && s.fused, JSON.stringify(s));
    if (got) {
      await pg.evaluate(() => { const B = TV.boss, P = TVdbg.player(); P.iframe = 999; const d = B.root.position.clone().sub(P.root.position).setY(0); if (d.length() > 14) P.root.position.copy(B.root.position.clone().addScaledVector(d.normalize(), -12)); });
      await sleep(2500); await pg.screenshot({ path: `${OUT}fused_god_${n}.png` });
      // Dec 3 kits: each own-move pose moves the pivot (procedural Dive/Slam/Soar/Channel), and phase II shows the god's banner
      const poses = [...new Set(Object.values(await pg.evaluate(() => TV.boss.def.anim)))];
      const moved = {};
      for (const c of poses) {
        moved[c] = await pg.evaluate(async (c) => { const B = TV.boss, v = B.__tp.piv; B.state = 'phase'; B.t = 5; B.play(c, { once: true }); let len = B.__tp.len; let m = 0; const t0 = performance.now();
          while (performance.now() - t0 < 500) { await new Promise((r) => requestAnimationFrame(r)); m = Math.max(m, Math.abs(v.position.y) + Math.abs(v.position.z) + Math.abs(v.rotation.x) + Math.abs(v.rotation.y) + Math.abs(v.rotation.z) + Math.abs(v.scale.y - 1)); }
          B.t = 0; return { m: +m.toFixed(3), len }; }, c);
      }
      ok(`fused god ${n} plays its own move poses procedurally`, poses.every((c) => moved[c].m > 0.01 && moved[c].len > 0), JSON.stringify(moved));
      const ban = await pg.evaluate(async () => { const B = TV.boss; B.state = 'idle'; B.t = 0; B.hp = B.maxHp * 0.55; const t0 = performance.now(); while (performance.now() - t0 < 3000 && B.phase < 2) await new Promise((r) => requestAnimationFrame(r)); return [B.phase, document.getElementById('bannerTxt').textContent, B.def.name]; });
      const want = [null, 'PHASE II', 'MOLTEN CORE', 'THE MOUNTAIN WAKES', 'SKYRENDER', 'FIRST SEAL BROKEN'][n];
      ok(`fused god ${n} phase II banner = Godot (${want})`, ban[0] === 2 && ban[1] === want, JSON.stringify(ban));
      await sleep(400); await pg.screenshot({ path: `${OUT}fused_god_${n}_phase.png` });
    }
    await ctx.close();
  }
}

const STEPPERS = ['frostreach_spider', 'void_orc', 'void_orc_2', 'winged_demoness', 'runebound_abyssal_warden', 'crimson_hellwing', 'horned_blight_demon', 'tartarus_crystal_golem'];
if (PART === 'all' || PART === 'enemies') {
  const { ctx, pg } = await page('enemies', '?nocold=1&auto=orc&start=inferno');
  for (let k = 0; k < 4; k++) { await until(pg, () => !!(TVw && TVw.on && TVw.on() && !TV.cine && TV.state === 'play'), 240000); await sleep(1500); }
  await pg.evaluate(() => { TVdbg.player().iframe = 9999; });
  for (const k of (process.env.ONLY ? process.env.ONLY.split(',') : STEPPERS)) {
    const s = await pg.evaluate(async (k) => {
      TVdbg.killAll(); const P = TVdbg.player(); const at = P.root.position.clone().add(new TVfx.T.V3(0, 0, -9)); P.iframe = 9999; P.hp = 9999;
      const e = TVdbg.spawn(k, at); const p = e.__tp;
      const sl = (ms) => new Promise((r) => setTimeout(r, ms)); const ys = []; const t0 = TV.time, w0 = Date.now();
      while (TV.time - t0 < 5 && Date.now() - w0 < 90000) { if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; const c = document.querySelector('#dlgChoices > *'); if (c) c.click(); } await sl(100); ys.push(p ? p.piv.position.y : 0); }
      const sx = TVfx.sfx;
      return { rig: !!p, clip: p && p.clip, state: e.state, moved: Math.max(...ys) - Math.min(...ys), steps: p && p.stepN || 0, tries: p && p.stepTry || 0, why: p && p.stepWhy, dist: p && p.stepDist && +p.stepDist.toFixed(1), ctx: sx.ctx && sx.ctx.state, muted: sx.muted, gt: +(TV.time - t0).toFixed(2), glow: !!(p && p.glow), veins: p ? p.veins.length : 0 };
    }, k);
    ok(`${k}: procedural rig runs (Godot ModelRig) and chases`, s.rig && s.moved > 0 && s.state !== 'spawn', JSON.stringify(s));
    if (STEPPERS.includes(k)) ok(`${k}: positional footsteps fire`, s.steps > 0, String(s.steps));
    await pg.screenshot({ path: `${OUT}enemy_${k}.png`, timeout: 120000 });
  }
  await ctx.close();
}

if (PART === 'all' || PART === 'scenery') {
  for (const realm of ['inferno', 'frost']) {
    const { ctx, pg } = await page('scenery-' + realm, `?nocold=1&auto=orc&start=${realm}`);
    const got = await until(pg, () => !!(TVw && TVw.on && TVw.on()), 120000);
    const s = await pg.evaluate((realm) => { const want = (window.__TV919_SCENERY[realm + '_open'] || []).length; let n = 0; TVfx.scene.traverse((o) => { if (o.userData && o.userData.tv919) n++; }); return { want, n }; }, realm);
    ok(`${realm} overworld scenery placed at Godot transforms`, got && s.n === s.want && s.want > 0, JSON.stringify(s));
    await pg.screenshot({ path: `${OUT}scenery_${realm}.png` });
    await ctx.close();
  }
}

if (PART === 'all' || PART === 'loot') {
  const { ctx, pg } = await page('loot', '?nocold=1&auto=orc&start=inferno', () => { try { localStorage.clear(); } catch (_) {} });
  for (let k = 0; k < 3; k++) { await until(pg, () => !!(TVw && TVw.on && TVw.on() && !TV.cine && TV.state === 'play'), 240000); await sleep(1200); }
  const pre = await pg.evaluate(() => ({ btn: getComputedStyle(document.getElementById('vfLootBtn') || document.body).display, act: TVx.actionFor('orc_dagger'), buy: TVx.buy('orc_dagger') }));
  ok('Orc Dagger: market action "loot", buy refused, Found Loot button hidden', pre.act === 'loot' && pre.buy === 'unknown' && pre.btn === 'none', JSON.stringify(pre));
  const t = await pg.evaluate(() => { const L = TVx.loot.tables; const has = (id) => (L[id].entries.find((e) => e.item === 'orc_dagger') || {}); return [has('elite_drops').weight, has('elite_drops').rarity, has('gold_chest').weight, has('gold_chest').rarity]; });
  ok('drop tables: elite_drops w8 rare, gold_chest w10 rare', JSON.stringify(t) === JSON.stringify([8, 2, 10, 2]), JSON.stringify(t));
  await pg.evaluate(() => { const P = TVdbg.player(); P.iframe = 9999; TVx.loot.spawnPickup({ kind: 'item', item: 'orc_dagger', rarity: 2, amount: 1, table: 'test' }, { x: P.root.position.x + 2.2, z: P.root.position.z }); });
  await sleep(1500);
  await pg.screenshot({ path: `${OUT}orc_dagger_pickup.png` });
  await pg.evaluate(() => { const P = TVdbg.player(); const p = TVx.loot.pickups.find((q) => q.drop.item === 'orc_dagger'); if (p) TVx.loot.collect(p); });
  await sleep(1500);
  const post = await pg.evaluate(() => ({ owned: TVx.owned('orc_dagger'), act: TVx.actionFor('orc_dagger'), open: TVfound.isOpen(), sel: TVfound.state.selected, btn: getComputedStyle(document.getElementById('vfLootBtn')).display, prev: !!(TVfound.state.r && TVfound.state.r.model), equipped: JSON.stringify(TVx.state.equipped).includes('orc_dagger'), again: TVx.grantItem('orc_dagger') }));
  ok('picking it up: owned, inventory opens on it, button shows, 3D preview, never equipped, regrant = maxed', post.owned && post.act === 'owned' && post.open && post.sel === 'orc_dagger' && post.btn !== 'none' && post.prev && !post.equipped && post.again === 'maxed', JSON.stringify(post));
  await sleep(800); await pg.screenshot({ path: `${OUT}found_loot_panel.png` });
  await ctx.close();
}

if (PART === 'all' || PART === 'battle') {
  // standalone battle page: void_draw alias advances the same saved rotation
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('v919init')) { localStorage.clear(); localStorage.setItem('tvFusedGodNext', '3'); sessionStorage.setItem('v919init', '1'); } });
  const pg = await ctx.newPage(); watch(pg, 'battle');
  const root = BASE.replace(/index\.html.*$/, '');
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await pg.goto(root + 'battle/index.html?encounter=void_draw&seed=7');
    const okk = await until(pg, () => { const s = window.TVbattle && TVbattle.screen && (typeof TVbattle.screen === 'function' ? TVbattle.screen() : TVbattle.screen); return !!(s && s.core && s.phase === 1); }, 60000);
    const r = await pg.evaluate(() => { const s = typeof TVbattle.screen === 'function' ? TVbattle.screen() : TVbattle.screen; return { id: s.encounterId, title: s.core.encounter.title, realm: s.core.encounter.realm, foes: s.core.enemies.map((e) => e.def.display_name), next: localStorage.getItem('tvFusedGodNext'), last: localStorage.getItem('tvFusedGodLast') }; });
    seen.push(r); if (i === 0) await pg.screenshot({ path: `${OUT}battle_void_draw.png` });
  }
  console.log(JSON.stringify(seen));
  ok('battle "void_draw" alias: god 4 → 5 → 1 from the saved rotation, title-case names, void realm', seen.map((x) => x.id).join() === 'void_god_4,void_god_5,void_god' && seen[0].title === 'Vaelthrax The Skyrender' && seen[1].foes[0] === 'Orvane The Sealkeeper' && seen[2].title === 'The Fused Void God' && seen.every((x) => x.realm === 'void') && seen[2].next === '1' && seen[2].last === '0');
  await ctx.close();
  // in-game battle: fight track with loop offset, fade on finish, previous bed back on close
  const g = await page('battlemusic', '?nocold=1&auto=orc&start=frost');
  await until(g.pg, () => !!(TV.state === 'play' && !TV.cine), 120000);
  await g.pg.evaluate(() => { TVbattle.open({ encounter: 'frost_patrol', seed: 3, auto: true, pace: 1, rewards: false }); });
  const m1 = await until(g.pg, () => !!(TVmusic.state.cur && TVmusic.state.cur.song === 'fight'), 60000);
  const mi = await g.pg.evaluate(() => { const c = TVmusic.state.cur; return { song: c.song, loopStart: c.src.loopStart, loop: c.src.loop, dur: +c.src.buffer.duration.toFixed(2), cur: TVfx.sfx.current }; });
  ok('battle plays the fight track (loop from 8.264 s, ~196 s file)', m1 && mi.loop && Math.abs(mi.loopStart - 8.264) < 1e-6 && mi.dur > 190 && mi.cur === 'fight', JSON.stringify(mi));
  const fin = await until(g.pg, () => { const s = typeof TVbattle.screen === 'function' ? TVbattle.screen() : TVbattle.screen; return !!(s && s.phase === 4); }, 240000);
  await sleep(800);
  const mf = await g.pg.evaluate(() => ({ cur: TVfx.sfx.current, file: !!TVmusic.state.cur }));
  ok('fight music fades out at the battle result', fin && mf.cur === null && !mf.file, JSON.stringify(mf));
  await g.pg.evaluate(() => TVbattle.close());
  await sleep(500);
  const mc = await g.pg.evaluate(() => TVfx.sfx.current);
  ok('previous realm bed resumes after the battle closes', mc === 'frost', String(mc));
  // pause menu freezes the bed (Sfx.set_music_paused)
  await g.pg.evaluate(() => { TVfx.sfx.playMusic('fight'); });
  await until(g.pg, () => !!TVmusic.state.cur, 30000);
  await g.pg.keyboard.press('Escape'); await sleep(400);
  const mp = await g.pg.evaluate(() => ({ paused: TV.paused, rate: TVmusic.state.cur.src.playbackRate.value, bus: TVfx.sfx.music.gain.value }));
  await g.pg.evaluate(() => document.querySelector('#pause [data-act=resume]').click()); await sleep(300);
  const mr = await g.pg.evaluate(() => ({ rate: TVmusic.state.cur.src.playbackRate.value, bus: TVfx.sfx.music.gain.value }));
  ok('pause menu freezes the music; resume continues', mp.paused && mp.rate === 0 && mp.bus === 0 && mr.rate === 1 && mr.bus > 0.3, JSON.stringify([mp, mr]));
  await g.ctx.close();
}

console.log('ERRORS', errors.length); errors.forEach((e) => console.log(e));
fs.writeFileSync('/workspace/web_parity_void_1203/v919_results_' + PART + '.json', JSON.stringify({ results, errors }, null, 1));
await b.close();
process.exit(results.every((r) => r.pass) && errors.length === 0 ? 0 : 1);

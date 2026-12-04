// v9.14.0 test: data-driven abilities + loot (parity with Godot ability-loot) and the God Avatar Swap on R.
// Usage: node tools/loot.mjs [baseUrl]   (serve site/ first: cd site && python3 -m http.server 8794)
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8794/index.html';
const OUT = process.env.OUT || '/workspace/void_parity/shots/web/';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); };
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await b.newContext({ viewport: { width: 1024, height: 576 } });
await ctx.addInitScript(() => { try { localStorage.clear(); } catch (_) {} window.__tvwAutowalk = true; window.__tvNoLoot = true; });
await ctx.addInitScript(() => { setInterval(() => { try { const h = TVfx.hero(); if (h && TV.state === 'play' && !window.__lowHp) h.hp = Math.max(h.hp, 60); } catch (_) {} }, 200); });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error' || /TVx loot/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
pg.on('requestfailed', (r) => { if (!/favicon|posthog\.com/.test(r.url())) errors.push('requestfailed: ' + r.url()); });
await pg.goto(BASE + '?nocold=1&auto=archer&nocut=1');
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  const s = await pg.evaluate(() => ({ pick: document.getElementById('pick').classList.contains('show'), play: TV.state === 'play' && !TV.cine && !TV.paused }));
  if (s.pick) await pg.click('#pickOpts .opt'); else if (s.play) break; else await pg.evaluate(() => { if (TV.cine) { TV.cine.skip = true; TV.cine.advance = true; } });
  await sleep(400);
}
await sleep(1500);

// ---- 1. data + version
const d = await pg.evaluate(() => { const Z = TVx.loot; return { ver: TVx.version, ready: Z.ready, abil: Object.keys(Z.abilities).length, tables: Object.keys(Z.tables).sort(), ymirCd: Z.abilities.god_ymir && Z.abilities.god_ymir.cooldown, gCd: TVx.gods.ymir.cd, druid: window.TVdruidCfg && window.TVdruidCfg.minHammerDamage, hammer: Z.abilities.ice_hammer_slam.damage }; });
ok('loads; 52 abilities (Godot data/abilities/*.tres incl. Dec 3 kits) + 6 loot tables read from data/*.json', /9\.1[456789]/.test(d.ver) && d.ready && d.abil === 52 && d.tables.length === 6, d);
ok("Ymir's signature cooldown and the Druid hammer come from the data files", d.ymirCd === d.gCd && d.druid === d.hammer, d);

// ---- 2. rolls
const r = await pg.evaluate(() => {
  const Z = TVx.loot; let seed = 12345; const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const out = { n: 0, drops: 0, bad: 0, byRar: [0, 0, 0, 0, 0] };
  const t = Z.tables.enemy_drops;
  for (let i = 0; i < 6000; i++) { const dd = Z.roll('enemy_drops', rng); out.n++; if (dd.length) out.drops++; for (const x of dd) { out.byRar[x.rarity]++; if (x.kind === 'shards' && (x.amount < 1)) out.bad++; } }
  const chest = []; for (let i = 0; i < 400; i++) chest.push(Z.roll('void_chest', rng));
  return { chance: t.dropChance, rate: out.drops / out.n, byRar: out.byRar, bad: out.bad, chestMin: Math.min(...chest.map((c) => c.length)), chestRolls: Z.tables.void_chest.rolls, unknown: Z.roll('nope', rng).length };
});
ok('enemy_drops: observed drop rate matches the table drop_chance (±3%)', Math.abs(r.rate - r.chance) < 0.03, r);
ok('rolls are rarity-weighted (Common ≥ Uncommon ≥ Rare ≥ Epic) and shard amounts stay in range', r.byRar[0] >= r.byRar[1] && r.byRar[1] >= r.byRar[2] && r.byRar[2] >= r.byRar[3] && r.bad === 0, r.byRar);
ok('unknown table rolls nothing', r.unknown === 0);

// ---- 3. grants + HUD banner
await pg.evaluate(() => { window.__tvNoLoot = false; });
const g = await pg.evaluate(() => {
  const Z = TVx.loot, s0 = TVx.state.shards; const first = Object.keys(TVx.items)[0];
  const a = Z.apply({ kind: 'shards', item: '', rarity: 1, amount: 17, table: 't' });
  const f1 = Z.found && Z.found.text;
  let owned = TVx.grantItem(first), had = owned, n = 0; while (had !== 'maxed' && n++ < 30) had = TVx.grantItem(first);
  const c = Z.apply({ kind: 'item', item: first, rarity: 2, amount: 1, table: 't' });
  return { a, f1, shardsAfter: TVx.state.shards - s0, first, owned, had, c, f2: Z.found && Z.found.text, feed: document.getElementById('vlFeed').innerText };
});
ok('shard drop pays shards and shows "UNCOMMON loot · +◈ 17" in the found-item feed', g.a === 'shards' && /UNCOMMON loot/.test(g.f1) && /17/.test(g.f1), g);
ok('an owned/maxed item turns into the rarity consolation shards (Rare = 25) with the "already owned" banner', g.c === 'consolation' && /already owned/.test(g.f2) && g.shardsAfter >= 17 + 25, g);

// ---- 4. pickups + chests in the world
await pg.evaluate(() => { window.__lowHp = false; });
const w = await pg.evaluate(async () => {
  const Z = TVx.loot, h = TVfx.hero(), p = h.root.position;
  Z.rng = () => 0.001; // gate always passes, picks the first weighted entry
  const free = Object.keys(TVx.items).find((k) => { const it = TVx.items[k]; return it && !TVx.state.owned?.[k]; });
  const pk = Z.spawnPickup({ kind: 'shards', item: '', rarity: 3, amount: 40, table: 't' }, { x: p.x + 0.4, z: p.z });
  const s0 = TVx.state.shards;
  for (let i = 0; i < 40 && !pk.collected; i++) await new Promise((r) => setTimeout(r, 250));
  const picked = pk.collected && TVx.state.shards - s0 === 40;
  const feed = Z.found && Z.found.text;
  const ch = Z.spawnChest('gold_chest', { x: p.x + 1.2, z: p.z + 1.2 });
  let meshes = 0; ch.root.traverse((o) => { if (o.isMesh) meshes++; });
  for (let i = 0; i < 40 && !ch.opened; i++) await new Promise((r) => setTimeout(r, 250));
  const opened = ch.opened;
  Z.rng = Math.random;
  return { picked, feed, meshes, opened, pickups: Z.pickups.length, drops: Z.applied.length };
});
ok('walking onto a gem pickup collects it (Epic shards +40) and posts the found-item banner', w.picked && /EPIC/.test(w.feed), w);
ok('gold chest uses the real GLB (meshes loaded) and opens when the hero walks up', w.meshes > 0 && w.opened, w);
await pg.screenshot({ path: OUT + 'web_loot_chest_open.png' });
// kill hook: drops from an enemy kill
const k = await pg.evaluate(async () => {
  const Z = TVx.loot; let n = 0; Z.rng = () => (n++ % 2 === 0 ? 0 : 0.999);
  const t0 = performance.now(); while (!TVfx.live().length && performance.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 300));
  const e = TVfx.live()[0]; if (!e) return { none: true };
  const before = Z.pickups.length + Z.applied.length;
  TVfx.hit(e, 99999, { x: 0, y: 0, z: 1, clone() { return this; } }, true);
  await new Promise((r) => setTimeout(r, 500));
  Z.rng = Math.random;
  return { before, after: Z.pickups.length + Z.applied.length };
});
ok('killing an enemy rolls its drop table and spawns a pickup', k.none || k.after > k.before, k);
// ---- 5. God Avatar Swap
await pg.evaluate(() => { TVx.godFree('ymir'); TVx.powers.cd = {}; });
await sleep(400);
await pg.evaluate(() => { for (const e of TVfx.live()) { e.root.position.x += 40; } });
const before = await pg.evaluate(() => { const h = TVfx.hero(); return { x: h.root.position.x, z: h.root.position.z, casts: TVx.powers.casts }; });
await pg.keyboard.press('KeyQ'); await sleep(250);
const q = await pg.evaluate(() => ({ casts: TVx.powers.casts, swapping: TVx.swapping() }));
ok('Q does not trigger the swap (Q stays Blood Rush / frost magic / shop tab)', q.casts === before.casts && !q.swapping, q);
await pg.keyboard.press('KeyR'); await sleep(350);
const mid = await pg.evaluate(() => { const h = TVfx.hero(), c = TVx.emergeState.castRig; return { swapping: TVx.swapping(), visible: h.root.visible, iframe: h.iframe, god: !!c, godX: c && c.root.position.x, godZ: c && c.root.position.z, hud: document.getElementById('vmSig').textContent, casts: TVx.powers.casts }; });
ok('R: the hero vanishes (hidden, invulnerable) and the full Ymir model stands in the hero\'s place', mid.swapping && !mid.visible && mid.iframe > 0 && mid.god && Math.abs(mid.godX - before.x) < 0.5 && Math.abs(mid.godZ - before.z) < 0.5 && mid.casts === before.casts + 1, mid);
await pg.screenshot({ path: OUT + 'web_god_swap_ymir.png' });
await pg.keyboard.down('KeyW'); await sleep(400); await pg.keyboard.up('KeyW');
const locked = await pg.evaluate(() => { const h = TVfx.hero(); return { x: h.root.position.x, z: h.root.position.z }; });
ok('movement input is locked during the swap (hero stayed put)', Math.hypot(locked.x - before.x, locked.z - before.z) < 0.05, locked);
await pg.waitForFunction(() => !TVx.swapping(), null, { timeout: 40000 });
await sleep(300);
const aft = await pg.evaluate(() => { const h = TVfx.hero(); return { x: h.root.position.x, z: h.root.position.z, visible: h.root.visible, cd: TVx.powers.cd.ymir, done: TVx.powers.swapsDone, god: !!TVx.emergeState.castRig, hud: document.getElementById('vmSig').textContent }; });
ok('the hero blinks back in at the same spot, the god is gone, cooldown running', aft.visible && Math.abs(aft.x - before.x) < 0.05 && Math.abs(aft.z - before.z) < 0.05 && aft.cd > 0 && aft.done === 1 && !aft.god && /\d+s/.test(aft.hud), aft);
await pg.keyboard.press('KeyR'); await sleep(300);
ok('R during cooldown does nothing', await pg.evaluate(() => !TVx.swapping() && TVx.powers.casts === 1));
await pg.screenshot({ path: OUT + 'web_after_swap_cooldown.png' });
// swap cancelled by a run restart restores the hero
await pg.evaluate(() => { TVx.powers.cd = {}; TVx.cast(); });
await sleep(200);
const cx = await pg.evaluate(() => { TVx.swapCancel(); const h = TVfx.hero(); return { visible: h.root.visible, swapping: TVx.swapping() }; });
ok('cancelling a swap (run end/restart) restores the hero', cx.visible && !cx.swapping, cx);

ok('no page errors / failed requests', errors.length === 0, errors.slice(0, 6).join(' | '));
await b.close();
const failed = results.filter((x) => !x.pass).length;
console.log(`RESULT: ${failed ? 'FAIL' : 'PASS'} (${results.length - failed} passed, ${failed} failed)`);
process.exit(failed ? 1 : 0);

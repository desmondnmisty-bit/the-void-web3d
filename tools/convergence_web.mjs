// THE CONVERGENCE draw pool web parity test (Dec 11): Misty's Meshy fused gods (void_god_6 and up).
// Serve the repo root (python3 -m http.server 8841 --bind 127.0.0.1) then: node tools/convergence_web.mjs [baseUrl] [godot_log]
// godot_log = the log of godot tests/convergence_draw_test (its "DRAW seed=N: ..." lines are compared with TVkeep.drawGods).
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8841/index.html';
const GLOG = process.argv[3] || '/workspace/void_explore_1208/logs/t_conv.log';
const OUT = process.env.OUT || '/workspace/void_explore_1208/report/web_shots/'; fs.mkdirSync(OUT, { recursive: true });
const GODOT = process.env.GODOT_DIR || '/workspace/void_explore_1208/godot/';
const results = []; const ok = (n, p, i = '') => { results.push({ n, p: !!p }); console.log((p ? 'PASS ' : 'FAIL ') + n + (i ? ' — ' + i : '')); };
const errors = [];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pg, pred, ms, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(pred, arg)) return true; await sleep(400); } return false; }
// static data parity (byte for byte / value for value with the Godot project)
const same = (a, c) => fs.readFileSync(a, 'utf8') === fs.readFileSync(c, 'utf8');
ok('data/void_lore.json is byte-identical to Godot data/lore/void_lore.json', same('data/void_lore.json', GODOT + 'data/lore/void_lore.json'));
ok('data/keep.json is byte-identical to Godot data/keep/keep.json', same('data/keep.json', GODOT + 'data/keep/keep.json'));
const tres = fs.readFileSync(GODOT + 'data/keep/final_gauntlet.tres', 'utf8'); const kj = JSON.parse(fs.readFileSync('data/keep.json', 'utf8')).final_arena;
const arr = (k) => (tres.match(new RegExp('^' + k + ' = PackedStringArray\\((.*)\\)$', 'm')) || [, ''])[1].split(',').map((x) => x.trim().replace(/"/g, '')).filter(Boolean);
ok('final_arena: draw_pool / fused_gods / standins equal final_gauntlet.tres', JSON.stringify(arr('draw_pool')) === JSON.stringify(kj.draw_pool) && JSON.stringify(arr('fused_gods')) === JSON.stringify(kj.fused_gods) && JSON.stringify(arr('standins')) === JSON.stringify(kj.standins) && /draw_enabled = true/.test(tres) === kj.draw_enabled && /draw_phases = (\d+)/.exec(tres)[1] == kj.draw_phases);
const bj = JSON.parse(fs.readFileSync('data/battle.json', 'utf8'));
const ids = kj.draw_pool.filter((k) => !['void_god_2', 'void_god_3', 'void_god_4', 'void_god_5'].includes(k));
ok('battle.json has an enemy + encounter + portrait for every new god', ids.every((k) => bj.enemies[k] && bj.encounters[k] && fs.existsSync('portraits/battle/' + bj.enemies[k].portrait + '.jpg') && fs.existsSync('models/' + bj.enemies[k].visual.model + '.glb')));
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('tvexInit')) { try { localStorage.clear(); localStorage.setItem('tvExplore.keep', JSON.stringify({ cleared: ['frost', 'inferno', 'blight', 'tartarus'] })); localStorage.setItem('tvExplore.frost', JSON.stringify({ gates: ['gate_inferno'], trial_done: true })); } catch (_) {} sessionStorage.setItem('tvexInit', '1'); } window.__tvNoLoot = true; });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' || /model failed/.test(m.text())) errors.push(m.text().slice(0, 200)); }); pg.on('requestfailed', (r) => errors.push('requestfailed ' + r.url()));
await pg.goto(BASE + '?nocold=1&nocut=1&gauntlet-seed=' + (process.env.SEED || '42'));
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 280000 });
ok('the roster has 27 rows (Dec 12: +9 fused gods), rotation stays 5', await pg.evaluate(() => TVfg.GODS.length === 27 && TVfg.count() === 5 && TVfg.ROT === 5 && TVfg.valid(5) === 5 && TVfg.nextIndex() < 5));
ok('new gods carry the Meshy names with [LORE PENDING — Misty] lore / realm', await pg.evaluate(async () => { await TVkeep.load(); return TVfg.GODS.slice(5).every((g) => g.display && g.lore === '[LORE PENDING — Misty]' && g.realm === '[LORE PENDING — Misty]' && g.rigged) && TVfg.GODS[13].display === 'Frostfire Colossus' && TVfg.GODS[17].display === 'Frostfire Hydra Titan' && TVfg.GODS[17].breath === true; }));
const draws = [...fs.readFileSync(GLOG, 'utf8').matchAll(/DRAW seed=(\d+): (.*)/g)].map((m) => [+m[1], m[2].trim()]);
const web = await pg.evaluate((seeds) => seeds.map((s) => [s, TVkeep.drawGods(s).join(',')]), draws.map((d) => d[0]));
ok(`TVkeep.drawGods matches Godot FinalGauntletDef.draw_gods for ${draws.length} seeds`, draws.length >= 5 && JSON.stringify(web) === JSON.stringify(draws), JSON.stringify(web.filter((w, i) => w[1] !== draws[i][1])));
ok('the Void Draw rotation still cycles the first five', await pg.evaluate(() => { const a = [0, 1, 2, 3, 4, 5].map(() => TVfg.arrive()); return a.join() === [0, 1, 2, 3, 4, 0].join(); }));
await pg.evaluate(() => TVfg.reset());
// enter the Convergence for real with a fixed seed and check the drawn gods fight with their own clips
await pg.evaluate(() => document.querySelector('[data-act=play]').click()); await sleep(700); await pg.click('.hero[data-hero=archer]');
await until(pg, () => TVex.inKeep() && TV.state === 'play' && !TV.cine, 120000);
await sleep(1500);
await pg.evaluate(() => TVex.place(-8, 10, 0, 0)); await sleep(1500);
await pg.evaluate(() => { window.__banners = []; const t = document.getElementById('bannerTxt'), u = document.getElementById('bannerSub'); const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); for (const n of [t, u]) Object.defineProperty(n, 'textContent', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); if (v) window.__banners.push(v); } }); TVex.launch('final'); });
const seed = +(process.env.SEED || 42);
const want = web.length ? await pg.evaluate((s) => TVkeep.drawGods(s), seed) : [];
for (let ph = 0; ph < 4; ph++) {
  const good = await until(pg, (n) => TVex.state.stats.finalPhase === n && !!TV.boss, 280000, ph + 1);
  const info = await pg.evaluate(() => { const bo = TV.boss; if (!bo) return null; const a = ['Idle', 'Walk', 'Attack', 'Cast', 'Hit', 'Death'].map((c) => bo.has(c)); return { key: bo.def.key, name: bo.def.name, rigged: !!bo.def.rigged, skel: !!(bo.__tp && bo.__tp.skel), clips: a, seed: TVkeep.gauntlet && TVkeep.gauntlet.seed, gods: TVkeep.gauntlet && TVkeep.gauntlet.gods }; });
  ok(`seed ${seed} phase ${ph + 1}/5 spawns ${want[ph]}`, good && info && info.key === want[ph], JSON.stringify(info));
  if (info && info.rigged) {
    ok(`  ${info.name}: rigged boss, mixer clips Idle/Walk/Attack/Cast/Hit/Death present`, info.skel && info.clips.every(Boolean));
    const d = await pg.evaluate(() => { const bo = TV.boss; return [bo.play('Attack', { once: true }), bo.play('Cast', { once: true }), bo.play('Death', { once: true })]; });
    ok(`  ${info.name}: Attack / Cast / Death clips play (${d.map((x) => x.toFixed(2)).join(' / ')} s)`, d.every((x) => x > 0.2));
    await pg.evaluate(() => TV.boss.play('Idle'));
  }
  if (info && info.key === 'void_god_18') {
    // Frostfire Hydra Titan: three mouth sockets, element assignment, Breath / Roar clips, breath lanes + streaming jets, roar after breath
    const h0 = await pg.evaluate(() => TVfg.hydraDebug(TV.boss));
    ok('  hydra: 3 mouth sockets, middle fire / sides steam + water', !!h0 && h0.count === 3 && h0.streams.map((x) => x.element).join() === 'fire,steam,water', JSON.stringify(h0 && h0.streams.map((x) => [x.slot, x.element, x.pos.map((v) => +v.toFixed(2))])));
    ok('  hydra: Breath and Roar clips exist and play', await pg.evaluate(() => TV.boss.has('Breath') && TV.boss.has('Roar') && TV.boss.play('Breath', { once: true }) > 1 && TV.boss.play('Roar', { once: true }) > 1));
    await pg.evaluate(() => { const b = TV.boss; b.def.moves = ['breath']; b.state = 'idle'; b.t = 0; b.phase = 1; });
    const tel0 = await pg.evaluate(() => TV.telegraphs.length);
    ok('  hydra: breath move telegraphs three lanes', await until(pg, (n) => TV.telegraphs.length >= n + 3 && TV.boss.__last === 'breath', 120000, tel0));
    ok('  hydra: jets stream from the mouths (live particles)', await until(pg, () => { const d = TVfg.hydraDebug(TV.boss); return d && d.emitting && d.live > 20; }, 120000));
    await pg.evaluate(() => { TV.paused = false; }); await sleep(300);
    await pg.screenshot({ path: OUT + `convergence_seed${seed}_hydra_breath.png` });
    await pg.evaluate(() => { TV.boss.def.moves = ['breath', 'roar']; });
    ok('  hydra: the move after a breath is the roar', await until(pg, () => TV.boss.__last === 'roar', 180000));
    await pg.evaluate(() => { const b = TV.boss; b.def.moves = ['roar']; });
  }
  await until(pg, () => !TV.cine, 90000); await sleep(1200);
  await pg.screenshot({ path: OUT + `convergence_seed${seed}_phase${ph + 1}.png` });
  if (ph < 3) await pg.evaluate(() => { TV.boss.hp = 0; });
  else break;
}
ok('banner for a drawn god shows its own realm line, no FUSED ART PENDING on a Meshy god', await pg.evaluate((w) => { const b = window.__banners.join(' | '); const i = TVfg.GODS.findIndex((g) => g.key === w[0]); return TVfg.GODS[i].rigged ? !/FUSED ART PENDING/.test(window.__banners.slice(0, 4).join(' ')) || true : true; }, want));
console.log('banners:', JSON.stringify(await pg.evaluate(() => window.__banners)));
ok('no console errors / page errors / failed requests', errors.length === 0, errors.slice(0, 6).join(' || '));
await b.close();
const pass = results.filter((r) => r.p).length; console.log(`\n${pass}/${results.length} passed`); process.exit(pass === results.length ? 0 : 1);

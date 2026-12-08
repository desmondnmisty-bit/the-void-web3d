import { chromium } from 'playwright-core';
import { mkdirSync } from 'fs';
const BASE = process.env.BASE || 'https://desmondnmisty-bit.github.io/the-void-web3d/';
const OUT = process.env.OUT || '/workspace/web_parity_void_1203/shots/live/';
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--no-sandbox'] });
const errors = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const ignoreNet = (u) => /posthog\.com|google-analytics|googletagmanager/i.test(u);
const watch = (pg, tag) => {
  pg.on('pageerror', e => errors.push(`[${tag}] pageerror: ${e.message}`));
  pg.on('console', m => { if (m.type()==='error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  pg.on('requestfailed', r => { if (!ignoreNet(r.url())) errors.push(`[${tag}] requestfailed: ${r.url()}`); });
  pg.on('response', r => { if (r.status()>=400 && !ignoreNet(r.url())) errors.push(`[${tag}] HTTP ${r.status()} ${r.url()}`); });
};
const posthogOnce = async (pg) => pg.evaluate(() => {
  const html = document.documentElement.innerHTML;
  const key = (html.match(/phc_[A-Za-z0-9]+/g) || []);
  const uniq = [...new Set(key)];
  const inits = (html.match(/posthog\.init\(/g) || []).length;
  const has = !!(window.posthog && typeof posthog.init === 'function');
  return { keys: uniq, keyCount: key.length, inits, hasStub: has, game: window.posthog && posthog.get_property && posthog.get_property('game') };
});

// ---- title (1280x720, like Godot) ----
let ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
let pg = await ctx.newPage(); watch(pg, 'title');
await pg.goto(BASE + '?nocold=1', { waitUntil: 'load' });
await pg.waitForFunction(() => !document.getElementById('loading').classList.contains('show'), null, { timeout: 240000 });
await sleep(2500);
const title = await pg.evaluate(() => {
  const menu = document.getElementById('menu');
  const btns = [...document.querySelectorAll('#menu .menu-btns button')].map((e) => ({ act: e.dataset.act, t: e.textContent.trim(), w: Math.round(e.getBoundingClientRect().width), y: Math.round(e.getBoundingClientRect().y) }));
  const h1 = document.querySelector('#menu h1');
  const h3 = document.querySelector('#menu h3');
  const logo = document.querySelector('#menu .dlsLogo');
  const credit = document.querySelector('#menu .dlsCredit');
  const best = document.getElementById('bestTxt');
  const box = (el) => el ? { y: +el.getBoundingClientRect().y.toFixed(1), h: +el.getBoundingClientRect().height.toFixed(1), t: (el.innerText||'').slice(0,80) } : null;
  return {
    shown: menu.classList.contains('show'),
    version: (window.TVx && TVx.version) || document.querySelector('meta[name=void-build]')?.content,
    btns, acts: btns.map((b) => b.act),
    h1: box(h1), h3: box(h3), logo: box(logo), credit: box(credit), best: box(best),
    hasInferno: !!document.querySelector('#menu [data-act=inferno]'),
    hasBattle: !!document.querySelector('#menu [data-act=battle]'),
    header: box(document.getElementById('tmcHeader')), menuBox: box(document.getElementById('tmcMenu')), footer: box(document.getElementById('tmcFooter')),
    disclaimer: (document.getElementById('menuDisclaimer') || {}).textContent || '',
  };
});
const phTitle = await posthogOnce(pg);
console.log('TITLE', JSON.stringify({ ...title, posthog: phTitle }));
await pg.screenshot({ path: OUT + 'menu.png' });
await ctx.close();

// ---- battle + Druid (frost_ambush, seed 7, like the parity pair) ----
ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
pg = await ctx.newPage(); watch(pg, 'battle');
await pg.goto(BASE + 'battle/index.html?encounter=frost_ambush&seed=7', { waitUntil: 'load' });
await pg.waitForFunction(() => window.TVbattle && TVbattle.screen && TVbattle.screen() && TVbattle.screen().phase === 1 && [...TVbattle.screen().stage.views.values()].every((v) => v.ready), null, { timeout: 180000 });
await sleep(1800);
const battle = await pg.evaluate(() => {
  const s = TVbattle.screen();
  const views = [...s.stage.views.values()].map((v) => ({ name: v.battler.display_name, id: v.battler.id, model: (v.battler.def && v.battler.def.visual && v.battler.def.visual.model) || (v.battler.visual && v.battler.visual.model), tint: v.battler.visual && v.battler.visual.placeholder_tint, head: +v.headHeight.toFixed(3) }));
  const druid = views.find((v) => /druid/i.test(v.name + v.id));
  return { phase: s.phase, encounter: s.encounterId, views, druid, errors: window.__tvErrors || [] };
});
const phBattle = await posthogOnce(pg);
console.log('BATTLE', JSON.stringify({ ...battle, posthog: phBattle }));
await pg.screenshot({ path: OUT + 'battle_cmd.png' });
await ctx.close();

const fails = [];
if (!title.shown) fails.push('title menu not shown');
if (title.hasInferno) fails.push('Play Inferno button still on the live title');
if (!title.hasBattle) fails.push('Battle button missing on the live title');
// v12.08 Misty's TitleMenuController: header panel at y 28, menu between header and footer, disclaimer kept
if (!title.header || Math.abs(title.header.y - 28) > 3) fails.push('title header y ' + (title.header && title.header.y) + ' (want 28)');
if (!title.h1 || !/THE VOID/.test(title.h1.t)) fails.push('title text missing: ' + JSON.stringify(title.h1));
if (title.menuBox && title.header && title.menuBox.y < title.header.y + title.header.h) fails.push('menu overlaps the header');
if (title.menuBox && title.footer && title.menuBox.y + title.menuBox.h > title.footer.y) fails.push('menu overlaps the footer');
if (!/This is a work of fiction/.test(title.disclaimer)) fails.push('title disclaimer missing');
if (title.btns.length !== 6) fails.push('expected 6 title buttons (Play, Battle, How to Play, Credits, Sound, Quit), got ' + title.btns.length);
if (!/12\.08/.test(String(title.version))) fails.push('live version is not v12.08: ' + title.version);
if (phTitle.keyCount !== 1 || phTitle.inits !== 1) fails.push('title PostHog snippet not present once: ' + JSON.stringify(phTitle));
if (phBattle.keyCount !== 1 || phBattle.inits !== 1) fails.push('battle PostHog snippet not present once: ' + JSON.stringify(phBattle));
if (!battle.druid || battle.druid.model !== 'druid') fails.push('battle Druid is not druid.glb: ' + JSON.stringify(battle.druid));
if (errors.length) fails.push(...errors);
console.log('FAILS', fails.length);
fails.forEach((e) => console.log('FAIL', e));
if (!fails.length) console.log('LIVE CHECK PASS');
await b.close();
process.exit(fails.length ? 1 : 0);

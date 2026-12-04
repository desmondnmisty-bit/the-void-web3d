import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://127.0.0.1:8919/';
const OUT = process.env.OUT || '/workspace/web_parity_void_1203/shots/web_hero_select.png';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; pg.on('console', (m) => m.type() === 'error' && errs.push(m.text())); pg.on('pageerror', (e) => errs.push(String(e)));
await pg.goto(URL + '?nocold=1'); await pg.waitForFunction(() => window.TVfx && !document.getElementById('loading').classList.contains('show'), null, { timeout: 120000 });
await pg.evaluate(() => { document.querySelector('[data-act=play]').click(); });
await sleep(4000);
const r = await pg.evaluate(() => {
  const P = window.TVheroPreview && TVheroPreview.state;
  return { ok: !!P, cards: P ? P.cards.map((c) => ({ hero: c.hero, h: +c.height.toFixed(2), art: c.art.clientHeight, imgHidden: getComputedStyle(c.card.querySelector('img') || document.body).display === 'none', daggers: !!(c.rig.varga), anim: c.rig.cur ? c.rig.cur.getClip().name : null })) : [],
    heroes: [...document.querySelectorAll('#heroSelect .hero[data-hero]')].map((e) => e.dataset.hero) };
});
await pg.screenshot({ path: OUT });
console.log(JSON.stringify(r)); console.log('errors', errs.length, errs.slice(0, 5).join(' | '));
const pass = r.ok && r.cards.length === r.heroes.length && r.cards.every((c) => c.art === 270 && c.imgHidden && c.anim) && (r.cards.find((c) => c.hero === 'orc') || {}).daggers && !errs.length;
console.log(pass ? 'PASS' : 'FAIL'); await b.close(); process.exit(pass ? 0 : 1);

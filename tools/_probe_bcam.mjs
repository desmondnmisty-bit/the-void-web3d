import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto(`http://127.0.0.1:8919/battle/index.html?encounter=${process.argv[2] || 'frost_ambush'}&seed=7`);
await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
await pg.waitForTimeout(+(process.argv[3]||1800));
console.log(await pg.evaluate(() => { const st = TVbattle.screen().stage, c = st.cam; const o = [`WIDE ${st.camera.widePos.toArray().map((x) => x.toFixed(3))}`, `CAM ${c.position.toArray().map((x) => x.toFixed(3))} fov ${c.fov.toFixed(2)} aspect ${st.aspect.toFixed(3)}`];
  for (const v of st.views.values()) o.push(`VIEW ${v.battler.display_name} home ${v.home.toArray().map((x) => x.toFixed(2))} head ${v.headHeight.toFixed(3)}`); return o.join('\n'); }));
await b.close();

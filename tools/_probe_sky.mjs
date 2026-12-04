import { chromium } from 'playwright-core';
const cands = JSON.parse(process.argv[3]), boxes = JSON.parse(process.argv[4]);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto(`http://127.0.0.1:8919/battle/index.html?encounter=${process.argv[2]}&seed=11`);
await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
await pg.waitForTimeout(3000);
await pg.evaluate(() => { TVbattle.screen().stage.scene.traverse((o) => { if (o.isMesh && o.material && o.material.uniforms && o.material.uniforms.skyFog) window.__S = o.material; }); window.__A = __S.uniforms.acc.value.clone(); });
for (const c of cands) {
  await pg.evaluate((c) => { __S.uniforms.skyFog.value = c.f ?? 0.35; __S.uniforms.acc.value.copy(__A).multiplyScalar(c.a ?? 1); }, c);
  await pg.waitForTimeout(800);
  const buf = await pg.screenshot();
  const res = await pg.evaluate(async ([b64, boxes]) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const o = {};
    for (const [k, [x0, y0, x1, y1]] of Object.entries(boxes)) { const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } const n = d.length / 4; o[k] = s.map((v) => Math.round(v / n)); } return o; }, [buf.toString('base64'), boxes]);
  console.log(JSON.stringify(c), JSON.stringify(res));
}
await b.close();

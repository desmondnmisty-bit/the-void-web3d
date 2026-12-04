import { chromium } from 'playwright-core';
const enc = process.argv[2], seed = process.argv[4] || 7, cands = JSON.parse(process.argv[3]), boxes = JSON.parse(process.argv[5]);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto(`http://127.0.0.1:8919/battle/index.html?encounter=${enc}&seed=${seed}`);
await pg.waitForFunction(() => { const s = window.TVbattle && TVbattle.screen(); return s && s.phase === 1 && [...s.stage.views.values()].every((v) => v.ready); }, null, { timeout: 90000 });
await pg.evaluate(() => { const st = TVbattle.screen().stage; window.__L = []; st.scene.traverse((o) => { if (o.isLight) __L.push([o, o.intensity]); if (o.isMesh && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.radiusTop === 20) window.__F = o.material; }); window.__F0 = __F.emissiveIntensity; window.__E0 = st.renderer.toneMappingExposure; });
for (const c of cands) {
  await pg.evaluate((c) => { const st = TVbattle.screen().stage; for (const [o, i0] of __L) { const k = o.isAmbientLight ? (c.amb ?? 1) : o.isDirectionalLight ? (o.castShadow ? (c.sun ?? 1) : (c.rim ?? 1)) : (c.pt ?? 1); o.intensity = i0 * k; }
    __F.emissiveIntensity = __F0 * (c.fe ?? 1); if (c.em) __F.emissive.setHex(parseInt(c.em, 16)); if (c.fc) __F.color.setHex(parseInt(c.fc, 16)); st.renderer.toneMappingExposure = __E0 * (c.exp ?? 1); if (c.env != null) st.scene.environmentIntensity = c.env; if (c.bloom != null) st.bloom.strength = c.bloom; if (c.thr != null) st.bloom.threshold = c.thr; if (c.bf) st.bloom.compositeMaterial.uniforms.bloomFactors.value = c.bf; if (c.sw != null) st.bloom.highPassUniforms.smoothWidth.value = c.sw; }, c);
  await pg.waitForTimeout(1200);
  const buf = await pg.screenshot();
  const res = await pg.evaluate(async ([b64, boxes]) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const o = {};
    for (const [k, [x0, y0, x1, y1]] of Object.entries(boxes)) { const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } const n = d.length / 4; o[k] = s.map((v) => Math.round(v / n)); } return o; }, [buf.toString('base64'), boxes]);
  console.log(JSON.stringify(c), JSON.stringify(res));
}
await b.close();

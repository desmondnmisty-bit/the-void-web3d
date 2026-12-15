/* The Void v12.15 - cobblestone ground per realm (procedural, tileable, no image files).
   void    = black stones, faint violet gaps
   inferno = black stones, glowing orange / red gaps (emissive map)
   frost   = white stones, electric-blue gaps (emissive map)
   TVground.cobble(kind, repeatX, repeatZ) -> { map, emissive, color, emissiveColor }  (three.js textures, cached per kind + repeat) */
(function () {
  'use strict';
  const PAL = {
    void: { stone: [[16, 15, 22], [36, 32, 48]], gap: '#030305', glow: null, color: 0xffffff, emissive: 0x000000, ei: 0 },
    inferno: { stone: [[16, 12, 12], [34, 22, 20]], gap: '#050202', glow: ['#e01a02', '#ff7a12'], color: 0xffffff, emissive: 0xffffff, ei: 0.7 },
    frost: { stone: [[150, 178, 212], [214, 232, 248]], gap: '#0070ff', glow: ['#0070ff', '#30c0ff'], color: 0xffffff, emissive: 0xffffff, ei: 1.5 },
  };
  const cache = {};
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function paint(kind) {
    const P = PAL[kind], N = 512, cols = 8, rows = 8, cw = N / cols, ch = N / rows, rand = rng(kind === 'void' ? 7 : kind === 'inferno' ? 11 : 13);
    const a = document.createElement('canvas'), e = document.createElement('canvas'); a.width = a.height = e.width = e.height = N;
    const ga = a.getContext('2d'), ge = e.getContext('2d');
    ga.fillStyle = P.gap; ga.fillRect(0, 0, N, N);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, N, N);
    // gap glow first (under the stones), so only the cracks light up
    if (P.glow) { ge.fillStyle = P.glow[0]; ge.fillRect(0, 0, N, N); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const off = (r % 2) * cw * 0.5, w = cw * (0.78 + rand() * 0.16), h = ch * (0.74 + rand() * 0.16);
      const x = c * cw + off + (cw - w) / 2 + (rand() - 0.5) * cw * 0.06, y = r * ch + (ch - h) / 2 + (rand() - 0.5) * ch * 0.06, rad = Math.min(w, h) * (0.22 + rand() * 0.18);
      const t = rand(), s0 = P.stone[0], s1 = P.stone[1], col = `rgb(${Math.round(s0[0] + (s1[0] - s0[0]) * t)},${Math.round(s0[1] + (s1[1] - s0[1]) * t)},${Math.round(s0[2] + (s1[2] - s0[2]) * t)})`;
      for (const dx of [-N, 0, N]) {
        if (x + dx > N || x + dx + w < 0) continue;
        rrect(ga, x + dx, y, w, h, rad); ga.fillStyle = col; ga.fill();
        // soft top-left light, bottom-right shade so each stone reads as a cobble
        const gr = ga.createLinearGradient(x + dx, y, x + dx + w, y + h); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
        rrect(ga, x + dx, y, w, h, rad); ga.fillStyle = gr; ga.fill();
        if (P.glow) { rrect(ge, x + dx, y, w, h, rad); ge.fillStyle = '#000'; ge.fill(); } // stones do not glow
      }
      // a few hot specks inside the cracks of inferno / frost
    }
    if (P.glow) {
      ge.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 220; i++) { ge.fillStyle = P.glow[1]; ge.globalAlpha = 0.25 + rand() * 0.3; ge.fillRect(rand() * N, rand() * N, 2, 2); }
      ge.globalAlpha = 1; ge.globalCompositeOperation = 'source-over';
    }
    return { a, e };
  }
  function make(kind, rx, rz) {
    const key = kind + '|' + rx + '|' + rz;
    if (cache[key]) return cache[key];
    const t3 = window.TV3; if (!t3 || !PAL[kind]) return null;
    const P = PAL[kind];
    if (!cache['c|' + kind]) cache['c|' + kind] = paint(kind);
    const cv = cache['c|' + kind];
    const mk = (canvas, srgb) => { const t = new t3.Ha(canvas); if (srgb) t.colorSpace = t3.Qt; t.wrapS = t.wrapT = 1000; t.repeat.set(rx, rz || rx); t.anisotropy = 8; t.needsUpdate = true; return t; };
    return (cache[key] = { map: mk(cv.a, true), emissive: P.glow ? mk(cv.e, true) : null, color: P.color, emissiveColor: P.emissive, emissiveIntensity: P.ei });
  }
  window.TVground = { cobble: make, version: '12.15.0' };
})();

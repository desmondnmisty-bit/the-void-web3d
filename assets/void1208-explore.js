// Dark Logic Studios — The Void web v12.08 (Dec 8, 2026): THE KEEP hub + the Frostreach exploration layer, 3D.
// Exact port of Godot void-explore-1208: KeepWorld / KeepPanel / KeepMap / KeepMarket (scripts/world/keep, scripts/ui,
// scripts/core/keep_market.gd), ExploreWorld / ExploreTrial / ExplorePuzzle / ExploreSprint / ExploreHud
// (scripts/world/explore, scripts/ui/explore_hud.gd), the RunDirector KEEP flow (_keep / _expedition / _final_arena)
// and the close_action_camera.gd Exploration mode. Same data files (data/keep.json, data/frostreach_explore.json,
// byte-identical to Godot) and the same save sets (window.TVkeep, localStorage tvExplore.<realm>).
// Bundle hooks: webtools/patch_explore_1208.py (window.TVex). Inside void913-world.js the scatter skips S.excl.
// No story, dialogue or lore text lives here: names come from the data; unwritten text is "[LORE PENDING — Misty]".
(() => {
  'use strict';
  const Q = new URLSearchParams(location.search);
  const FX = () => window.TVfx, T3 = () => window.TV3, TV = () => window.TV, W = () => window.TVw, K = () => window.TVkeep, X = () => window.TVx;
  const TAU = Math.PI * 2, PENDING = '[LORE PENDING — Misty]';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const toward = (a, b, d) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);
  const $ = (id) => document.getElementById(id);
  const hexs = (c) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c);
  const sfx = (k) => { try { FX().sfx.play(k); } catch (_) {} };
  const touch = () => document.body.classList.contains('touch');

  // ================================================================== tuning (Godot @export defaults)
  // close_action_camera.gd: Exploration Mode + Combat Detection groups.
  const CAMX = { enabled: true, distance: 11.0, side: 0.18, pitch: -0.42, height: 1.6, fov: 56.0, enter: 16.0, exit: 22.0, exitDelay: 1.5, blend: 2.2 };
  // explore_sprint.gd
  const SPRINT = { mul: 1.25, autoAfter: 1.0 };
  // explore_hud.gd
  const HUDC = { compassW: 520, compassH: 30, compassTop: 44, halfFov: 1.4, toastTime: 3.2, loreTime: 7.5, maxToasts: 4 };
  const ICE = 0x9edbff, PELE = 0xff6b1a; // Godot ExploreWorld.ICE (0.62,0.86,1) / PELE_ORANGE (1,0.42,0.1)
  const STYLE_COLORS = { ice: 0x5ed1ff, fire: 0xff5914, blight: 0x8cd94d, abyss: 0x9e61ff, final: 0xff2e8f };
  const STYLE_PROPS = { ice: 'f_ice_rock', fire: 'f_lava_rock', blight: 'f_charred_tree', abyss: 'f_obsidian_spike', final: 'wall_spike' };
  const LOC_LABEL = { gate: 'Realm gate', arena1: 'Arena I', arena2: 'Arena II', crate1: 'God essence crate', crate2: 'Second crate', shrine: 'God-Merge shrine', lair: 'Realm boss' };
  const GOD_NAME = { ymir: 'Ymir', ullr: 'Ullr', pele: 'Pele', sekhmet: 'Sekhmet' };
  const GOD_GLOW = { ymir: 0x9fdcff, ullr: 0xbfeaff, pele: 0xff5a14, sekhmet: 0xffc040 };
  // Keep realm look (Godot RealmDef "keep", stone dusk; Dec 8 fix: neutral stone ambient, torch rim — no pink cast).
  // Dec 8 parity fix 4: Godot's Forward/Compatibility lights are unscaled (no 1/pi) and its keep adds torch OmniLights, so the same RealmDef numbers read ~1.7x brighter and warmer there;
  // sunI / hemiI / tint / exp are calibrated so the courtyard flagstones measure the same warm tan as the Godot shots (mean RGB at shots 01/04 within ~5%).
  const KEEP_REALM = { name: 'THE KEEP', sub: '', bgTop: 0x2b1d3a, bgBot: 0x07050c, fog: 0x18151c, fogD: 0.006, hemiS: 0x9c968c, hemiG: 0x24201c, hemiI: 1.7,
    sun: 0xffd2a0, sunI: 3.9, rim: 0xffb070, accent: 0xffd56a, ground: 0x6a665f, rough: 0.9, metal: 0.05, ptc: 'ember', music: 'menu', tint: [1.13, 0.95, 0.82], exp: 0.95 };

  // Dec 8 parity fix 4: Frostreach light calibrated against the Godot shots (same reason as KEEP_REALM: Godot's lights are unscaled); measured on shot 10's snow disc.
  // Round 4 (a): calibrated on shots 10 / 12 / 13 against Godot (mean + near-white %): less hemisphere light, Godot sun energy x pi (1.05 x pi = 3.3 -> 4.4 measured best with a lower ambient),
  // Godot's environment map strength (0.35 - > calibrated 0.2), Godot's sun direction (-52 / -35 deg), no grade vignette (Godot has none), selective bloom (threshold 0.98) so only the bright path / snow bloom like Godot's glow.
  const FROST_LOOK = { sunI: 4.4, hemiI: 0.7, tint: [1.1, 1.0, 1.0], exp: 0.88, con: 1.75 /* round 6e HUD snow: Godot frost adjustment contrast 1.12 in sRGB plus glow; web snow peaked at 227 (0% near-white). 1.75 + Godot's frost vignette 0.28 -> HUD near-white 29.5% (Godot 29.1%) */, sat: 1.0, vig: 0, env: 0.2, bloom: 0.4, bloomT: 1.4, /* round 6d shot 12: Godot glow hdr threshold 1.15; web 0.97 bloomed the snowy pine right of the hero into a white glare blob (blob region 165/185/200 vs Godot 99/131/153). 1.4 -> 107/131/146. */ sunO: [-11, 24.5, 15.7] };

  // ilive state
  const S = {
    hub: null, // the api handed over by the bundle (patch K4)
    keep: null, // THE KEEP while it is built
    ex: null, // Frostreach exploration layer while built
    cam: { blend: 1, mode: 'combat', exitT: 0, scanT: 0, swaps: 0 },
    sprint: { on: false, moveT: 0, mods: null },
    keys: {},
    toasts: [], lore: { speaker: '', text: '', left: 0 },
    exit: null, // pending explore-exit resolver
    stats: { keepBuilds: 0, exploreBuilds: 0, sold: 0, healed: 0, launches: [] },
  };

  // ================================================================== small three helpers
  const V3 = (x, y, z) => new (T3().W)(x, y, z);
  const std = (o) => new (T3().lo)(Object.assign({ roughness: 0.85 }, o));
  function glow(hex, energy, alpha = 1) {
    const c = new (T3().J)(hex).multiplyScalar(Math.min(3.2, 0.55 + energy * 0.55));
    return new (T3().Ii)({ color: c, transparent: alpha < 1, opacity: alpha, depthWrite: alpha >= 1, side: alpha < 1 ? 2 : 0, toneMapped: false });
  }
  function mesh(geo, m, x, y, z, parent) { const o = new (T3().X)(geo, m); o.position.set(x, y, z); o.castShadow = false; o.receiveShadow = false; if (parent) parent.add(o); return o; }
  const box = (w, h, d) => new (T3().Ka)(w, h, d);
  const cyl = (rt, rb, h, seg = 16) => new (T3().Ya)(rt, rb, h, seg);
  function light(hex, energy, range, x, y, z, parent) { const L = new (FX().T.PL)(hex, energy * 2.2, range, 1.6); L.position.set(x, y, z); parent.add(L); return L; }
  // Soft additive glow card standing in for Godot's small OmniLights (keeps the web's forward light count low on phones).
  let glowTex = null;
  function glowCard(hex, size, x, y, z, parent, alpha = 0.85) {
    const t3 = T3();
    if (!glowTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); glowTex = new t3.Ha(c); }
    const m = new t3.Ii({ map: glowTex, color: new t3.J(hex), transparent: true, opacity: alpha, depthWrite: false, blending: 2, toneMapped: false });
    const o = mesh(new t3.eo(size, size), m, x, y, z, parent); billboard(o); o.renderOrder = 5; return o;
  }
  function billboard(o) { o.onBeforeRender = (r, s, cam) => { o.quaternion.copy(cam.quaternion); if (o.parent) { const q = o.parent.getWorldQuaternion(new (cam.quaternion.constructor)()); o.quaternion.premultiply(q.invert()); } }; }
  // Godot Label3D (billboard, outline): a canvas-text card, ~0.02 m per font pixel like pixel_size 0.02.
  function label(text, hex, px, x, y, z, parent, maxD = 70) {
    const t3 = T3(), lines = String(text).split('\n'), fs = 64, pad = 14;
    const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = `700 ${fs}px Georgia, serif`;
    const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + pad * 2, h = lines.length * (fs + 8) + pad * 2;
    c.width = w; c.height = h; g.font = `700 ${fs}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => { const yy = pad + (fs + 8) * (i + 0.5); g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(l, w / 2, yy); g.fillStyle = hexs(hex); g.fillText(l, w / 2, yy); });
    const tex = new t3.Ha(c); tex.colorSpace = t3.Qt;
    const k = px * 0.02 / fs; // world metres per canvas pixel
    const o = mesh(new t3.eo(w * k, h * k), new t3.Ii({ map: tex, transparent: true, depthWrite: false, toneMapped: false }), x, y, z, parent);
    billboard(o); o.renderOrder = 6; o.userData.label = text;
    const bb = o.onBeforeRender, wp = V3(0, 0, 0); // Label3D.visibility_range_end
    o.onBeforeRender = (r, sc, cam, ...a) => { bb(r, sc, cam, ...a); o.material.opacity = o.getWorldPosition(wp).distanceTo(cam.position) > maxD ? 0 : 1; };
    return o;
  }
  // Arena.instance_model + model_aabb scaling: fit to `height`, centred in x/z, base on y 0.
  function model(key, height) {
    const t3 = T3(), g = t3.re && t3.re[key]; if (!g) return null;
    const m = t3.clone(g.scene); m.updateMatrixWorld(true);
    const bx = new t3.Box3().setFromObject(m), sc = height / Math.max(1e-3, bx.max.y - bx.min.y);
    m.scale.setScalar(sc);
    m.traverse((o) => { if (!o.isMesh) return; o.castShadow = false; o.receiveShadow = false; o.material = Array.isArray(o.material) ? o.material.map((q) => q.clone()) : o.material.clone(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((q) => { q.transparent = false; q.opacity = 1; q.depthWrite = true; q.fog = true; if (q.emissiveIntensity !== undefined) q.emissiveIntensity = Math.min(q.emissiveIntensity, 0.5); }); });
    const wrap = new t3.or(); m.position.set(-(bx.min.x + bx.max.x) / 2 * sc, -bx.min.y * sc, -(bx.min.z + bx.max.z) / 2 * sc); wrap.add(m); return wrap;
  }
  function idol(god, height) { const t3 = T3(); if (!t3.idol) return null; const k = t3.idolMap[god]; if (!k) return null; const keep = t3.idolH; t3.idolH = height; try { return t3.idol(k); } finally { t3.idolH = keep; } }
  function tintAll(root, hex, emiss, amt, alpha) {
    const J = T3().J;
    root.traverse((o) => { if (!o.isMesh) return; for (const q of Array.isArray(o.material) ? o.material : [o.material]) { if (q.color) q.color.multiply(new J(hex)); if (q.emissive) { q.emissive.set(emiss); q.emissiveIntensity = amt; } if (alpha < 1) { q.transparent = true; q.opacity = alpha; } } });
  }
  // Flagstone courtyard texture: the exact twin of KeepWorld._flagstones() (jittered-grid Voronoi stones, one flat
  // shade per stone, dark mortar joints; Park-Miller RNG seed 1208, 256 px, 6 stones per side, joint 3 px).
  const FLAG = { size: 256, cells: 6, joint: 3.0 };
  let stoneTex = null;
  function flagstones() {
    if (stoneTex) return stoneTex;
    const t3 = T3(), n = FLAG.size, cells = FLAG.cells, c = n / cells; let sd = 1208;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, pts = [];
    for (let gy = 0; gy < cells; gy++) for (let gx = 0; gx < cells; gx++) { const jx = rnd(), jy = rnd(), v = rnd(); pts.push((gx + 0.15 + 0.7 * jx) * c, (gy + 0.15 + 0.7 * jy) * c, 0.55 + 0.45 * v); }
    const cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), img = g.createImageData(n, n);
    const pm = (a, m) => ((a % m) + m) % m;
    for (let y = 0; y < n; y++) {
      const cy = Math.floor(y / c);
      for (let x = 0; x < n; x++) {
        const cx = Math.floor(x / c); let d1 = 1e9, d2 = 1e9, shade = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const gx2 = cx + ox, gy2 = cy + oy, wx = pm(gx2, cells), wy = pm(gy2, cells), k = (wy * cells + wx) * 3;
          const px = pts[k] + (gx2 - wx) * c, py = pts[k + 1] + (gy2 - wy) * c, d = (x - px) * (x - px) + (y - py) * (y - py);
          if (d < d1) { d2 = d1; d1 = d; shade = pts[k + 2]; } else if (d < d2) d2 = d;
        }
        const joint = clamp((Math.sqrt(d2) - Math.sqrt(d1)) / FLAG.joint, 0, 1), l = 0.22 + (0.36 + 0.26 * shade - 0.22) * joint;
        const i = (y * n + x) * 4; img.data[i] = Math.floor(l * 255); img.data[i + 1] = Math.floor(l * 0.97 * 255); img.data[i + 2] = Math.floor(l * 0.94 * 255); img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    stoneTex = new t3.Ha(cv); stoneTex.colorSpace = t3.Qt; stoneTex.wrapS = stoneTex.wrapT = 1000; stoneTex.anisotropy = 4; return stoneTex;
  }

  // ================================================================== HUD: prompt, toasts, compass, lore card, trial timer, maps
  let hudCv = null, hudG = null;
  function hudCanvas() {
    if (hudCv) return hudG;
    hudCv = document.createElement('canvas'); hudCv.id = 'tvexHud';
    hudCv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:12';
    document.body.appendChild(hudCv); hudG = hudCv.getContext('2d'); return hudG;
  }
  function toast(text, hex) { S.toasts.push({ text, color: hexs(hex), left: HUDC.toastTime }); while (S.toasts.length > HUDC.maxToasts) S.toasts.shift(); }
  function showLore(speaker, text) { S.lore = { speaker, text, left: HUDC.loreTime }; }
  const serif = () => (getComputedStyle(document.documentElement).getPropertyValue('--tvSerif') || 'Georgia, serif');
  function viewYaw() { const x = X(); return x && x.cam ? x.cam.sYaw : 0; }
  function markDir(g, r, yaw, dx, dz, glyph, color, cardinal) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
    const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
    if (Math.abs(ang) > HUDC.halfFov) return;
    const x = r.x + r.w * (0.5 + ang / HUDC.halfFov * 0.5);
    g.font = `${cardinal ? 15 : 17}px ${serif()}`; g.fillStyle = color; g.fillText(glyph, x - 6, r.y + 21);
  }
  function drawHud(dt) {
    const g = hudCanvas(), dpr = Math.min(2, window.devicePixelRatio || 1), vw = innerWidth, vh = innerHeight;
    if (hudCv.width !== Math.round(vw * dpr) || hudCv.height !== Math.round(vh * dpr)) { hudCv.width = Math.round(vw * dpr); hudCv.height = Math.round(vh * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, vw, vh);
    // toast / lore timers run on wall-clock time: headless swiftshader clamps the frame dt to 0.05 s (game time crawls), which left toasts on screen for minutes
    const wnow = performance.now() / 1000, wdt = S.hudW ? Math.min(Math.max(wnow - S.hudW, 0), 2) : 0; S.hudW = wnow;
    for (const t of S.toasts) t.left -= Math.max(dt, wdt); S.toasts = S.toasts.filter((t) => t.left > 0);
    S.lore.left = Math.max(0, S.lore.left - Math.max(dt, wdt));
    const L = TV(), src = S.keep && S.keep.on ? S.keep : S.ex && S.ex.built ? S.ex : null;
    if (!src || !L || L.state !== 'play' || L.cine || !roaming()) return;
    if ($('hud') && $('hud').classList.contains('hidden')) return;
    // round 6d: Godot mounts the Frostreach ExploreHud inside the top-right minimap box (overworld_map.gd _mount_explore_hud ->
    // OverworldMap.get_parent() = _map_box), so its top-centre compass strip is drawn off-screen; only THE KEEP (keep_map.gd mounts it
    // on ui.hud) shows the compass. Draw the strip in THE KEEP only, so the empty dark bar at the top centre of the frost shots goes away.
    const showCompass = !!(S.keep && S.keep.on);
    const w = Math.min(HUDC.compassW, vw - 40), x0 = (vw - w) / 2, r = { x: x0, y: HUDC.compassTop, w, h: HUDC.compassH };
    if (showCompass) {
    g.fillStyle = 'rgba(11,12,16,.72)'; g.fillRect(r.x, r.y, r.w, r.h); g.strokeStyle = 'rgba(94,209,255,.5)'; g.lineWidth = 1; g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    const yaw = viewYaw();
    for (const c of [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]) markDir(g, r, yaw, c[1], c[2], c[0], 'rgb(217,230,255)', true);
    const hp = src.heroMap();
    if (hp) for (const m of src.markers()) {
      const k = m.kind; if (k === 'cache' || (k === 'camp' && Math.hypot(m.x - hp.x, m.z - hp.z) > 60)) continue;
      let glyph = { landmark: '◆', gate: '▣', totem: '✦', trial: '✹', camp: '☠', elite: '☠', station: '●', board: '▤', puzzle: '❖' }[k] || '•';
      if (k === 'landmark' && !m.known) glyph = '?';
      const dx = m.x - hp.x, dz = m.z - hp.z, d = Math.hypot(dx, dz); if (d < 3) continue;
      markDir(g, r, yaw, dx / d, dz / d, glyph, hexs(m.color), false);
    }
    if (src === S.ex && hp) for (const fe of S.ex.futureExits) { const dx = fe.x - hp.x, dz = fe.z - hp.z, d = Math.hypot(dx, dz) || 1; markDir(g, r, yaw, dx / d, dz / d, '▣', 'rgb(153,153,166)', false); }
    }
    // toasts, newest at the bottom, under the compass (S.shotMode hides toasts + lore card for parity screenshots)
    let y = HUDC.compassTop + HUDC.compassH + 30; g.font = `20px ${serif()}`;
    for (const t of (S.shotMode ? [] : S.toasts)) {
      const a = clamp(t.left / 0.4, 0, 1), tw = g.measureText(t.text).width;
      g.fillStyle = `rgba(11,12,16,${0.7 * a})`; g.fillRect((vw - tw) / 2 - 12, y - 20, tw + 24, 28);
      g.globalAlpha = a; g.fillStyle = t.color; g.fillText(t.text, (vw - tw) / 2, y); g.globalAlpha = 1; y += 32;
    }
    if (src === S.ex && S.ex.trial && S.ex.trial.state === 'PUZZLE' && S.ex.trial.puzzle.running) {
      g.font = `22px ${serif()}`; g.fillStyle = 'rgb(255,140,64)'; g.fillText(Math.ceil(S.ex.trial.puzzle.timeLeft) + ' s', x0 + w + 12, HUDC.compassTop + 22);
    }
    if (S.lore.left > 0 && !S.shotMode) {
      const a = clamp(S.lore.left / 0.5, 0, 1), cw = Math.min(640, vw - 80), bx = (vw - cw) / 2, by = vh - 230;
      g.fillStyle = `rgba(11,12,16,${0.82 * a})`; g.fillRect(bx, by, cw, 120); g.strokeStyle = `rgba(94,209,255,${0.6 * a})`; g.lineWidth = 1.5; g.strokeRect(bx, by, cw, 120);
      g.globalAlpha = a;
      if (S.lore.speaker) { g.font = `15px ${serif()}`; g.fillStyle = 'rgb(255,77,153)'; g.fillText(S.lore.speaker.toUpperCase(), bx + 16, by + 26); }
      g.font = `17px ${serif()}`; g.fillStyle = 'rgb(235,240,255)';
      const words = S.lore.text.split(' '); let line = '', ly = by + 52;
      for (const wd of words) { const tl = line ? line + ' ' + wd : wd; if (g.measureText(tl).width > cw - 32 && line) { g.fillText(line, bx + 16, ly); line = wd; ly += 21; if (ly > by + 112) break; } else line = tl; }
      if (line && ly <= by + 112) g.fillText(line, bx + 16, ly);
      g.globalAlpha = 1;
    }
  }

  // ================================================================== camera: Exploration mode (close_action_camera.gd)
  function roaming() {
    const L = TV(), h = FX() && FX().hero(); if (!L || !h || L.state !== 'play') return false;
    if (S.keep && S.keep.on) return true;
    const w = W(); return !!(w && w.state && w.state.on && w.state.target && !L.boss);
  }
  function enemyWithin(r) {
    const L = TV(), h = FX().hero(); if (!h) return false; const p = h.root.position;
    for (const e of L.enemies) if (e.alive && Math.hypot(e.root.position.x - p.x, e.root.position.z - p.z) < r) return true;
    return false;
  }
  function updateMode(dt) {
    const C = S.cam, L = TV(), boss = !!(L.boss && L.boss.alive);
    if (!CAMX.enabled || !roaming() || L.cine) { C.blend = toward(C.blend, 1, CAMX.blend * dt); setMode('combat'); return; }
    C.scanT -= dt;
    if (C.scanT <= 0) {
      C.scanT = 0.1;
      // exitT counts wall-clock seconds: headless swiftshader (~0.6 fps) clamps the frame dt to 0.05 s, so game time crawls.
      const now = performance.now() / 1000;
      if (C.mode === 'combat') { if (enemyWithin(CAMX.exit) || boss || !C.calmSince) { C.exitT = 0; C.calmSince = now; } else { C.exitT = now - C.calmSince; if (C.exitT >= CAMX.exitDelay) setMode('explore'); } }
      else if (enemyWithin(CAMX.enter) || boss) { C.exitT = 0; setMode('combat'); }
    }
    C.blend = toward(C.blend, C.mode === 'combat' ? 1 : 0, CAMX.blend * dt);
  }
  function setMode(m) { if (S.cam.mode === m) return; S.cam.mode = m; S.cam.swaps++; try { window.TVaudio && TVaudio.setActiveCamera && TVaudio.setActiveCamera(FX().scene && T3().f); } catch (_) {} }
  function forceMode(m) { S.cam.blend = m === 'combat' ? 1 : 0; setMode(m); }
  function installCam() {
    const x = X(); if (!x || !x.camFollow || x.__tvexCam) return !!(x && x.__tvexCam);
    const orig = x.camFollow; x.__tvexCam = true;
    x.camFollow = function (dt, B, V, L) {
      updateMode(dt);
      const C = x.cam, CAM = x.camCfg, b = S.cam.blend;
      if (!C || !CAM || b >= 0.9999) return orig.call(this, dt, B, V, L);
      const sv = { d: C.dist, p: C.pitch, s: CAM.sideAngle, h: CAM.shoulder[1], f: CAM.fov };
      C.dist = lerp(CAMX.distance, sv.d, b); C.pitch = lerp(CAMX.pitch, sv.p, b); CAM.sideAngle = lerp(CAMX.side, sv.s, b);
      CAM.shoulder[1] = lerp(CAMX.height, sv.h, b); CAM.fov = lerp(CAMX.fov, sv.f, b);
      try { return orig.call(this, dt, B, V, L); } finally { C.dist = sv.d; C.pitch = sv.p; CAM.sideAngle = sv.s; CAM.shoulder[1] = sv.h; CAM.fov = sv.f; }
    };
    return true;
  }
  function snapCam(yawFace) {
    const x = X(); if (x && x.camReset) x.camReset(); if (x && x.cam && yawFace !== undefined) { x.cam.yaw = x.cam.sYaw = yawFace; }
  }

  // ================================================================== sprint (explore_sprint.gd)
  addEventListener('keydown', (e) => { S.keys[e.code] = true; }, true);
  addEventListener('keyup', (e) => { S.keys[e.code] = false; }, true);
  addEventListener('blur', () => { S.keys = {}; });
  function padBtn(i) { try { const p = navigator.getGamepads && [...navigator.getGamepads()].find((q) => q && q.connected); return !!(p && p.buttons[i] && p.buttons[i].pressed); } catch (_) { return false; } }
  function sprintTick(dt) {
    const L = TV(), h = FX() && FX().hero(), sp = S.sprint; if (!L || !L.mods) return;
    if (sp.mods !== L.mods) { sp.mods = L.mods; sp.on = false; }
    const k = S.keys, R = T3().R && T3().R();
    const moving = !!(k.KeyW || k.KeyA || k.KeyS || k.KeyD || (R && R.mv && (R.mv.x || R.mv.z)));
    const held = !!(k.ControlLeft || k.ControlRight || padBtn(10));
    sp.moveT = moving ? sp.moveT + dt : 0;
    const want = !!(h && h.alive && !L.paused && !L.cine && roaming() && S.cam.mode === 'explore' && moving && (held || sp.moveT >= SPRINT.autoAfter));
    if (want !== sp.on) { sp.on = want; L.mods.speed = (L.mods.speed || 1) * (want ? SPRINT.mul : 1 / SPRINT.mul); }
  }

  // ================================================================== save helpers
  const exSave = (realm) => K().openSave(realm);
  const gameSave = () => (FX() && FX().save) || {};
  const permSigs = () => { try { return JSON.parse(localStorage.getItem('tvPermSigs') || '[]'); } catch (_) { return []; } };
  const runSigs = () => (X() && X().powers ? X().powers.owned : []);

  // ================================================================== KEEP market (keep_market.gd)
  const WEAPON_LEVEL_COSTS = [40, 80, 130, 190, 260], STARTER = { archer: 'energy_bow', orc: 'dual_daggers' };
  const Market = {
    cfg: () => (K().data && K().data.sell) || { rate: 0.5, min: 5, kinds: ['GEAR', 'WEAPON', 'RELIC'], relic_value: 40 },
    owned(id) { const x = X(); return !!(x && x.owned(id)); },
    equipped(id) {
      const x = X(), d = x.items[id], st = x.state; if (!d || d.kind === 'upgrade' || d.kind === 'relic') return false;
      if (d.kind === 'weapon') { const w = st.equipped['weapon_' + d.slot]; return (w && Market.owned(w) ? w : STARTER[d.slot]) === id; }
      const g = st.equipped[d.slot]; return !!g && Market.owned(g) && g === id;
    },
    canSell(id) {
      const x = X(), d = x && x.items[id]; if (!d || !Market.owned(id)) return false;
      if (!Market.cfg().kinds.includes(String(d.kind).toUpperCase())) return false;
      if (STARTER[d.slot] === id || Market.equipped(id)) return false;
      return id in x.state.levels;
    },
    value(id) {
      const x = X(), d = x.items[id], c = Market.cfg(); if (!d) return 0;
      if (d.kind === 'relic') return c.relic_value | 0;
      let paid = d.costs && d.costs.length ? d.costs[0] : 0;
      if (d.kind === 'weapon') for (let i = 0; i < (x.state.levels[id] | 0); i++) paid += WEAPON_LEVEL_COSTS[Math.min(i, WEAPON_LEVEL_COSTS.length - 1)];
      return Math.max(c.min | 0, Math.round(paid * c.rate));
    },
    sellable() { const x = X(); return x ? Object.keys(x.items).filter((id) => Market.canSell(id)) : []; },
    sell(id) {
      if (!Market.canSell(id)) return 0;
      const x = X(), v = Market.value(id); delete x.state.levels[id]; x.state.shards += v;
      try { localStorage.setItem('tvVoidMarket', JSON.stringify(x.state)); } catch (_) {}
      const el = $('vmShards'); if (el) el.textContent = `◆ ${x.state.shards}`;
      try { x.applyShop && x.applyShop(); } catch (_) {}
      S.stats.sold++; return v;
    },
  };

  // ================================================================== KEEP panel (keep_panel.gd): MISSIONS board + SELLING
  let panel = null;
  function ensurePanel() {
    if (panel) return panel;
    const css = document.createElement('style');
    css.textContent = `#tvexPanel{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(4,4,8,.78);font-family:var(--tvSerif,Georgia),serif}
#tvexPanel.show{display:flex}#tvexPanel .col{display:flex;flex-direction:column;align-items:center;gap:10px;max-width:92vw}
#tvexPanel h2{margin:0;font-size:44px;letter-spacing:.06em;font-weight:400;paint-order:stroke fill;-webkit-text-stroke:10px rgba(255,0,128,.55)}/* UiKit.title: font_shadow pink @ .55 with a solid 18 px shadow outline (not a blur) */
body.tvexPanelOn #hud,body.tvexPanelOn #vmHud,body.tvexPanelOn #tvexHud,body.tvexPanelOn #tvexKeepMap,body.tvexPanelOn #tvexMapOv,body.tvexPanelOn #bossbar,body.tvexPanelOn #banner,body.tvexPanelOn #vhStatus,body.tvexPanelOn #vhRight,body.tvexPanelOn #tvwMap,body.tvexPanelOn #tvwObj{visibility:hidden}/* Godot hides the HUD behind KeepPanel */#tvexPanel .list{width:min(760px,90vw);height:min(420px,58vh);overflow:auto;display:flex;flex-direction:column;gap:6px;text-align:left}
#tvexPanel .row{color:#d8dcea;font-size:20px}#tvexPanel .row.done{color:#8cffa6}#tvexPanel .sub{color:#aab0c2;font-size:15px;padding-left:2.2em}
#tvexPanel .gh{color:#ffd98c;font-size:18px;margin-top:6px}#tvexPanel .sell{display:flex;gap:12px;align-items:center;font-size:18px}#tvexPanel .sell span{flex:1 1 auto}#tvexPanel .sell button{min-width:220px;height:48px}
#tvexPanel button{font:inherit;font-size:20px;text-transform:uppercase;min-width:280px;height:48px;padding:10px 28px;background:rgba(10,10,13,.88);color:#f4f4f8;border:1px solid rgba(192,192,200,.35);border-radius:2px;cursor:pointer}#tvexPanel button:focus{outline:2px solid #ff4da6;outline-offset:-2px}
#tvexPanel button:hover{background:rgba(46,0,23,.95);border-color:#ff0080;color:#fff}#tvexPanel .foot{color:#aab0c2;font-size:15px}`;
    document.head.appendChild(css);
    panel = document.createElement('div'); panel.id = 'tvexPanel';
    panel.innerHTML = '<div class="col"><h2></h2><div class="list"></div><div class="foot"></div><button type="button" data-k="back">Back</button></div>';
    document.body.appendChild(panel);
    panel.querySelector('[data-k=back]').addEventListener('click', () => closePanel());
    addEventListener('keydown', (e) => { if (panel.classList.contains('show') && (e.code === 'Escape' || e.code === 'KeyP')) { e.preventDefault(); e.stopImmediatePropagation(); closePanel(); } }, true);
    return panel;
  }
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function openPanel(mode) {
    const p = ensurePanel(), L = TV(); p.dataset.mode = mode; p.classList.add('show'); L.paused = true; L.__tvexPanel = true; document.body.classList.add('tvexPanelOn');
    renderPanel(); setTimeout(() => { const b = p.querySelector('[data-k=back]'); b && b.focus(); }, 0);
  }
  function renderPanel() {
    const p = panel, mode = p.dataset.mode, h = p.querySelector('h2'), list = p.querySelector('.list'), foot = p.querySelector('.foot');
    if (mode === 'BOARD') {
      const pr = K().progress(), next = pr.nextStep();
      h.textContent = 'MISSIONS'; h.style.color = '#ffd98c';
      let html = '';
      for (const row of pr.board()) html += `<div class="row ${row.done ? 'done' : ''}">${row.done ? '✔' : '◇'}&nbsp;&nbsp;${esc(row.title)}</div><div class="sub">${esc(row.text + (row.detail ? '  ·  ' + row.detail : ''))}</div>`;
      html += '<div class="gh">GATES</div>';
      for (const g of pr.gates()) html += `<div class="sub">${esc(g.name)} — ${esc(pr.gateText(g.id))}</div>`;
      if (window.TVpuz) html += TVpuz.boardHtml(esc);
      list.innerHTML = html; foot.textContent = next ? `Next: ${next}` : 'Every mission is done.';
    } else {
      h.textContent = 'SELLING'; h.style.color = '#80e0ff';
      const x = X(), ids = Market.sellable();
      foot.textContent = `◆ ${x ? x.state.shards : 0} Void Shards · Equipped items and starter weapons cannot be sold.`;
      if (!ids.length) { list.innerHTML = '<div class="row" style="text-align:center">Nothing to sell yet. Gear, weapons and relics you own (and are not wearing) show up here.</div>'; return; }
      list.innerHTML = ids.map((id) => { const d = x.items[id]; return `<div class="sell"><span style="color:${d.col || '#fff'}">${esc(d.ic || '')}&nbsp;&nbsp;${esc(d.name)}</span><button type="button" data-sell="${id}">Sell · ◆ ${Market.value(id)}</button></div>`; }).join('');
      list.querySelectorAll('[data-sell]').forEach((b) => b.addEventListener('click', () => panelSell(b.dataset.sell)));
    }
  }
  function panelSell(id) { const got = Market.sell(id); sfx(got > 0 ? 'pickup' : 'hurt'); if (panel.classList.contains('show') && panel.dataset.mode === 'SELL') renderPanel(); return got; }
  function closePanel() { if (!panel || !panel.classList.contains('show')) return; panel.classList.remove('show'); document.body.classList.remove('tvexPanelOn'); const L = TV(); if (L.__tvexPanel) { L.__tvexPanel = false; L.paused = false; } sfx('click'); }
  const panelOpen = () => !!(panel && panel.classList.contains('show'));

  // ================================================================== KEEP world (keep_world.gd)
  function keepCollide(p, t) { // map space == world space for THE KEEP (no floating origin)
    const k = S.keep; let hit = false; const x0 = p.x, z0 = p.z;
    const lim = k.half - k.wallT / 2 - t; p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim);
    for (const c of k.circles) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + t; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; hit = true; } }
    return hit || p.x !== x0 || p.z !== z0;
  }
  function buildKeep(P) {
    const t3 = T3(), D = K().data, k = S.keep = {
      on: true, data: D, P, half: D.size[0] / 2, wallT: (D.walls && D.walls.thickness) || 2.5, circles: [], portals: {}, beams: {}, labels: {}, t: 0, choice: '', prompt: '', act: null,
      save: exSave('keep'), heroMap() { const h = FX().hero(); return h ? { x: h.root.position.x, z: h.root.position.z } : null; },
      markers: () => keepMarkers(),
    };
    S.stats.keepBuilds++;
    const root = new t3.or(); root.name = 'TheKeep'; P.add(root); k.root = root;
    const stone = std({ color: 0x575451, roughness: 0.9 }), trim = std({ color: 0x6b6661, roughness: 0.7 });
    const half = k.half, hx = half, hz = D.size[1] / 2;
    // courtyard: grey flagstones (Dec 8 fix), paths to each gate, plaza ring round the final arena seal
    const ft = flagstones().clone(); ft.needsUpdate = true; ft.repeat.set(14, 14);
    const floor = mesh(new t3.eo(hx * 2 + 8, hz * 2 + 8), std({ map: ft, color: 0x9e9c99, roughness: 0.95 }), 0, 0.02, 0, root); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'Courtyard';
    const pathM = std({ color: 0x807a73, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1 });
    for (const g of D.gates) { const len = Math.hypot(g.x, g.z); if (len < 1) continue; const s = mesh(new t3.eo(5, len), pathM, g.x / 2, 0.04, g.z / 2, root); s.rotation.set(-Math.PI / 2, 0, 0); s.rotation.order = 'YXZ'; s.rotation.y = Math.atan2(g.x, g.z); }
    const plaza = mesh(cyl(9, 9, 0.1, 48), pathM, 0, 0.05, 0, root); plaza.receiveShadow = true;
    // walls (four sides, a gap at each gate) + merlons
    const wh = D.walls.height, th = D.walls.thickness, gap = D.walls.gap, mer = [];
    for (let side = 0; side < 4; side++) {
      const horiz = side % 2 === 0, sg = side < 2 ? -1 : 1, span = horiz ? hx : hz, segLen = span - gap / 2;
      for (const dir of [-1, 1]) {
        const mid = dir * (gap / 2 + segLen / 2);
        if (horiz) mesh(box(segLen, wh, th), stone, mid, wh / 2, sg * hz, root); else mesh(box(th, wh, segLen), stone, sg * hx, wh / 2, mid, root);
        const n = Math.floor(segLen / 2.4);
        for (let q = 0; q < n; q += 2) { const o = dir * (gap / 2 + 1.2 + q * 2.4); mer.push(horiz ? [o, wh + 0.6, sg * hz, 0] : [sg * hx, wh + 0.6, o, 1]); }
      }
    }
    const im = new t3.IM(box(1.3, 1.2, th + 0.2), trim, mer.length), dm = new t3.O3();
    mer.forEach((m, i) => { dm.position.set(m[0], m[1], m[2]); dm.rotation.set(0, m[3] ? Math.PI / 2 : 0, 0); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); });
    im.instanceMatrix.needsUpdate = true; root.add(im);
    // towers
    const roof = std({ color: 0x383d4d, roughness: 0.8 });
    for (const tw of D.towers) { mesh(cyl(5.0, 5.4, 16), stone, tw.x, 8, tw.z, root); mesh(new t3.Xa(6, 6, 16), roof, tw.x, 19, tw.z, root); glowCard(0xffb366, 5, tw.x, 17, tw.z, root, 0.6); k.circles.push({ x: tw.x, z: tw.z, r: 5.4 }); }
    // gates
    for (const g of D.gates) {
      const st = g.style || 'ice', col = STYLE_COLORS[st] || 0xffffff, gr = new t3.or(); gr.position.set(g.x, 0, g.z); gr.rotation.y = g.yaw || 0; root.add(gr);
      const loc = (lx, lz) => { const c = Math.cos(g.yaw || 0), s = Math.sin(g.yaw || 0); return { x: g.x + lx * c + lz * s, z: g.z - lx * s + lz * c }; };
      if (st === 'final') {
        mesh(cyl(6.0, 6.6, 0.8), trim, 0, 0.4, 0, gr); k.circles.push({ x: g.x, z: g.z, r: 6.6 });
        mesh(new t3.ro(3.3, 0.3, 12, 48), glow(col, 2.4), 0, 4.6, 0, gr);
      } else {
        mesh(box(2.2, 11, 3.2), trim, -4.6, 5.5, 0, gr); mesh(box(2.2, 11, 3.2), trim, 4.6, 5.5, 0, gr);
        mesh(box(11.4, 2.0, 3.4), trim, 0, 11.6, 0, gr); mesh(box(9.0, 0.5, 3.0), glow(col, 1.8), 0, 10.4, 0, gr);
        for (const sx of [-4.6, 4.6]) for (const sz of [-0.8, 0.8]) { const p = loc(sx, sz); k.circles.push({ x: p.x, z: p.z, r: 1.15 }); }
        for (const sx of [-6.6, 6.6]) { const pm = model(STYLE_PROPS[st] || 'f_rune_stone', 3.4); if (pm) { pm.position.set(sx, 0, -2.4); gr.add(pm); } }
      }
      const pq = mesh(new t3.eo(st === 'final' ? 6 : 7, st === 'final' ? 6 : 9), glow(col, 1.2, 0.55), 0, 4.6, 0.2, gr); k.portals[g.id] = pq;
      const beam = mesh(cyl(0.9, 0.9, 48, 10), glow(col, 1.6, 0.22), 0, 48 / 2 + 12, -1, gr); k.beams[g.id] = beam;
      light(col, 2.6, 18, 0, 6, -2, gr);
      k.labels[g.id] = { g, gr, y: st === 'final' ? 9.0 : 14.2, col, mesh: null, text: '' };
    }
    // stations
    for (const s of D.stations) {
      const col = parseInt(String(s.color || '#ffffff').slice(1), 16), sr = new t3.or(); sr.position.set(s.x, 0, s.z); root.add(sr);
      mesh(cyl(3.0, 3.3, 0.5), trim, 0, 0.25, 0, sr); k.circles.push({ x: s.x, z: s.z, r: 3.3 });
      const m = model(s.model || 'f_rune_stone', s.kind !== 'heal' ? 2.6 : 4.0); if (m) { m.position.y = 0.5; sr.add(m); }
      const halo = mesh(new t3.ro(2.825, 0.125, 8, 48), glow(col, 2.0), 0, 0.55, 0, sr); halo.rotation.x = -Math.PI / 2;
      halo.material.color.multiplyScalar(0.5); // Godot's ring is a flat mint torus (unshaded, ACES + glow threshold 1.15); the web's overshooting colour (x1.65) bloomed into a white halo
      if (s.kind === 'heal') light(col, 1.8, 10, 0, 3.0, 0, sr); // Godot keep_world._build_stations: OmniLight (col, 1.8, range 10) at y 3, no billboard glow card (the card was the green glow behind the healing monolith, shot 05 +12.3 %)
      else glowCard(col, 4.5, 0, 3.0, 0, sr, 0.5);
      label(s.name, col, 48, 0, 5.2, 0, sr);
    }
    // MISSIONS board
    const b = D.board; if (b) {
      const br = new t3.or(); br.position.set(b.x, 0, b.z); br.rotation.y = b.yaw || 0; root.add(br);
      mesh(box(0.4, 3.2, 0.4), trim, -1.7, 1.6, 0, br); mesh(box(0.4, 3.2, 0.4), trim, 1.7, 1.6, 0, br);
      mesh(box(3.8, 2.2, 0.2), std({ color: 0x5c4029 }), 0, 2.4, 0, br);
      glowCard(0xffd999, 3.5, 0, 3.6, 1.2, br, 0.5);
      label(b.name || 'MISSIONS', 0xffd98c, 48, 0, 4.3, 0, br);
      k.circles.push({ x: b.x - 1.7, z: b.z, r: 0.3 }, { x: b.x + 1.7, z: b.z, r: 0.3 });
    }
    refreshGates();
  }
  function refreshGates() {
    const k = S.keep; if (!k) return; const pr = K().progress(), J = T3().J;
    k.progress = pr;
    for (const g of k.data.gates) {
      const st = pr.gateState(g.id), col = STYLE_COLORS[g.style] || 0xffffff, on = st === 'open';
      const pc = st !== 'locked' ? new J(col) : new J(col).multiplyScalar(0.25);
      const pm = k.portals[g.id]; if (pm) { pm.material.color.copy(pc).multiplyScalar(on ? 1.3 : 0.55); pm.material.opacity = on ? 0.6 : 0.35; }
      const bm = k.beams[g.id]; if (bm) bm.visible = on;
      const lb = k.labels[g.id], text = g.name + (on ? '' : st === 'coming_soon' ? '\nCOMING SOON' : '\nLOCKED');
      if (lb && lb.text !== text) {
        if (lb.mesh) { lb.gr.remove(lb.mesh); lb.mesh.geometry.dispose(); lb.mesh.material.map.dispose(); lb.mesh.material.dispose(); }
        const c = on ? new J(col) : new J(col).lerp(new J(0.6, 0.6, 0.65), 0.6);
        lb.mesh = label(text, '#' + c.getHexString(), 52, 0, lb.y, 0, lb.gr); lb.text = text;
      }
    }
  }
  function keepMarkers() {
    const k = S.keep, pr = k.progress || K().progress(), out = [], J = T3().J;
    for (const g of k.data.gates) { const st = pr.gateState(g.id), c = STYLE_COLORS[g.style] || 0xffffff; out.push({ kind: 'gate', id: g.id, x: g.x, z: g.z, color: st === 'open' ? c : new J(c).multiplyScalar(0.5).getHex(), known: true, open: st === 'open', label: g.name }); }
    for (const s of k.data.stations) out.push({ kind: 'station', id: s.id, x: s.x, z: s.z, color: s.color, known: true, label: s.name });
    if (k.data.board) out.push({ kind: 'board', id: 'board', x: k.data.board.x, z: k.data.board.z, color: 0xffd98c, known: true, label: 'MISSIONS' });
    return out;
  }
  function keepTick(dt) {
    const k = S.keep; if (!k || !k.on) return;
    k.t += dt; const s = 1 + 0.12 * Math.sin(k.t * 1.5); for (const id in k.beams) k.beams[id].scale.set(s, 1, s);
    const h = FX().hero(), L = TV(); k.act = null; k.prompt = '';
    if (!h || !h.alive || L.cine || L.paused || L.state !== 'play') return;
    const tun = k.data.tuning || {}, ir = tun.interact_radius || 3.2, grd = tun.gate_radius || 4.5, hp = k.heroMap();
    let best = null, bd = Infinity, text = '';
    for (const s of k.data.stations) { const d = Math.hypot(hp.x - s.x, hp.z - s.z); if (d < ir && d < bd) { bd = d; best = { kind: 'station', id: s.id }; text = s.name; } }
    const b = k.data.board; if (b) { const d = Math.hypot(hp.x - b.x, hp.z - b.z); if (d < ir && d < bd) { bd = d; best = { kind: 'board', id: 'board' }; text = 'Read the MISSIONS board'; } }
    for (const g of k.data.gates) { const d = Math.hypot(hp.x - g.x, hp.z - g.z) - (g.style === 'final' ? 5 : 0); if (d < grd && d < bd) { bd = d; best = { kind: 'gate', id: g.id }; text = k.progress.gateText(g.id); } }
    if (!best) return;
    const locked = best.kind === 'gate' && k.progress.gateState(best.id) !== 'open';
    k.act = best; k.prompt = locked ? text : (touch() ? 'USE · ' : '[E / Y] ') + text;
  }
  function keepUse(kind, id) {
    const k = S.keep; if (!k) return;
    if (kind === 'station') {
      const s = k.data.stations.find((q) => q.id === id); if (!s) return;
      sfx('click'); k.save.add('stations', id);
      if (s.kind === 'heal') healHero();
      stationUsed(s.kind, s);
    } else if (kind === 'board') { sfx('click'); openPanel('BOARD'); }
    else if (kind === 'gate') {
      const pr = K().progress(), st = pr.gateState(id), g = pr.gate(id);
      if (st !== 'open') { sfx('hurt'); toast(pr.gateText(id), 0xcccfd9); return; }
      sfx('click'); k.choice = g.launch || g.realm;
    }
  }
  function healHero() {
    const f = FX(), h = f.hero(), tun = S.keep.data.tuning || {}; if (!h) return;
    h.hp = Math.min(f.maxHp(), h.hp + f.maxHp() * (tun.heal_amount ?? 1)); S.stats.healed++;
    try { f.burst.emit(h.root.position.clone().setY(1), 0x6bffb3, 60, 6, 0.6, 2); } catch (_) {}
    sfx('magic'); toast('Healed', 0x6bffb3);
  }
  function stationUsed(kind, s) {
    if (kind === 'upgrade' || kind === 'purchase') {
      const x = X(); if (!x || !x.open()) return;
      const tab = s.shop_tab ?? (kind === 'upgrade' ? 0 : 1), b = document.querySelector(`[data-tab="${tab}"]`); if (b) b.click();
    } else if (kind === 'sell') openPanel('SELL');
  }
  function teardownKeep() { if (!S.keep) return; S.keep.on = false; closePanel(); dropKeepMap(); S.keep = null; }

  // ---- KEEP minimap (keep_map.gd)
  let kmap = null;
  function keepMap() {
    const k = S.keep; if (!k) return;
    if (!kmap) { kmap = document.createElement('canvas'); kmap.id = 'tvexKeepMap'; kmap.style.cssText = 'position:fixed;z-index:13;pointer-events:none;top:calc(214px * var(--gs,1) + env(safe-area-inset-top,0px));right:calc(24px * var(--gs,1) + env(safe-area-inset-right,0px))'; document.body.appendChild(kmap); }
    const L = TV(), on = L.state === 'play' && !L.cine && !$('hud').classList.contains('hidden'); kmap.style.display = on ? 'block' : 'none'; if (!on) return;
    const sc = 2.2, pad = 8, hx = k.half, hz = k.data.size[1] / 2, Wd = hx * 2 * sc + pad * 2, Hd = hz * 2 * sc + pad * 2 + 22;
    const gs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gs')) || 1, kk = gs * (window.devicePixelRatio || 1);
    if (kmap.width !== Math.round(Wd * kk)) { kmap.width = Math.round(Wd * kk); kmap.height = Math.round(Hd * kk); kmap.style.width = Wd * gs + 'px'; kmap.style.height = Hd * gs + 'px'; }
    const g = kmap.getContext('2d'); g.setTransform(kk, 0, 0, kk, 0, 0); g.clearRect(0, 0, Wd, Hd);
    const P = (x, z) => [(x + hx) * sc + pad, (z + hz) * sc + pad + 22];
    g.fillStyle = 'rgba(11,12,16,.78)'; g.fillRect(0, 0, Wd, Hd);
    g.font = `15px ${serif()}`; g.fillStyle = 'rgb(255,217,140)'; g.fillText('THE KEEP', pad, 17);
    const tl = P(-hx, -hz); g.fillStyle = 'rgba(87,84,81,.9)'; g.fillRect(tl[0], tl[1], hx * 2 * sc, hz * 2 * sc); g.strokeStyle = 'rgb(140,135,128)'; g.lineWidth = 3; g.strokeRect(tl[0], tl[1], hx * 2 * sc, hz * 2 * sc);
    for (const m of keepMarkers()) {
      const c = P(m.x, m.z); g.fillStyle = g.strokeStyle = hexs(typeof m.color === 'number' ? m.color : m.color);
      if (m.kind === 'gate') { if (m.open) g.fillRect(c[0] - 6, c[1] - 6, 12, 12); else { g.lineWidth = 2; g.strokeRect(c[0] - 6, c[1] - 6, 12, 12); } }
      else if (m.kind === 'station') { g.beginPath(); g.arc(c[0], c[1], 5, 0, TAU); g.fill(); }
      else g.fillRect(c[0] - 4, c[1] - 3, 8, 6);
    }
    const h = FX().hero(); if (h) { const c = P(h.root.position.x, h.root.position.z), y = h.root.rotation.y, f = [Math.sin(y), Math.cos(y)], r = [f[1], -f[0]]; g.fillStyle = 'rgb(255,77,153)'; g.beginPath(); g.moveTo(c[0] + f[0] * 8, c[1] + f[1] * 8); g.lineTo(c[0] - f[0] * 5 + r[0] * 5, c[1] - f[1] * 5 + r[1] * 5); g.lineTo(c[0] - f[0] * 5 - r[0] * 5, c[1] - f[1] * 5 - r[1] * 5); g.closePath(); g.fill(); }
  }
  function dropKeepMap() { if (kmap) kmap.style.display = 'none'; }

  // ================================================================== Frostreach exploration (explore_world.gd)
  class Puzzle { // explore_puzzle.gd
    constructor(n, ordered, order, limit) { this.count = n; this.ordered = ordered; this.order = order.slice(); this.timeLimit = limit; this.done = false; this.on = {}; this.reset(); }
    emit(k, a) { const f = this.on[k]; if (f) f(a); }
    reset() { this.lit = new Array(this.count).fill(false); this.next = 0; this.running = false; this.timeLeft = this.timeLimit; this.emit('changed', this.lit); }
    light(i) {
      if (this.done || i < 0 || i >= this.count || this.lit[i]) return '';
      if (this.ordered && this.order.length === this.count && this.order[this.next] !== i) { this.reset(); this.emit('failed', 'wrong'); return 'wrong'; }
      this.lit[i] = true; this.next++;
      if (this.timeLimit > 0 && !this.running) { this.running = true; this.timeLeft = this.timeLimit; }
      this.emit('changed', this.lit);
      if (this.lit.every(Boolean)) { this.done = true; this.running = false; this.emit('solved'); return 'solved'; }
      return 'lit';
    }
    tick(dt) { if (!this.running || this.done) return; this.timeLeft -= dt; if (this.timeLeft <= 0) { this.reset(); this.emit('failed', 'timeout'); } }
    litCount() { return this.lit.filter(Boolean).length; }
  }
  class Trial { // explore_trial.gd
    constructor(t, order) {
      const pz = t.puzzle || {}, c = t.combat || {}, r = t.reward || {}; this.on = {}; this.state = 'IDLE'; this.wave = -1;
      this.puzzle = new Puzzle((pz.braziers || []).length, pz.ordered !== false, order, pz.time_limit ?? 30);
      this.hpMul = c.hp_mul ?? 1; this.waves = (c.waves || []).map((w) => w.slice()); this.crateGod = r.crate_god || 'pele'; this.crateModel = r.crate_model || 'lavacrate';
      this.puzzle.on.failed = (why) => { if (this.state === 'PUZZLE' || this.state === 'IDLE') { this.set('IDLE'); this.emit('failed', why); } };
      this.puzzle.on.solved = () => { this.set('COMBAT'); this.wave = 0; if (!this.waves.length) { this.set('REWARD'); this.emit('completed'); return; } this.emit('wave', this.wave); };
      this.puzzle.on.changed = (l) => { if (this.state === 'IDLE' && l.some(Boolean)) this.set('PUZZLE'); this.emit('changed', l); };
    }
    emit(k, a) { const f = this.on[k]; if (f) f(a); }
    set(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }
    restoreDone() { this.puzzle.done = true; this.puzzle.lit = this.puzzle.lit.map(() => true); this.set('REWARD'); }
    crateAvailable() { return this.state === 'REWARD'; }
    light(i) { if (this.state !== 'IDLE' && this.state !== 'PUZZLE') return ''; return this.puzzle.light(i); }
    tick(dt) { this.puzzle.tick(dt); }
    waveCleared() { if (this.state !== 'COMBAT') return; if (this.wave + 1 < this.waves.length) { this.wave++; this.emit('wave', this.wave); } else { this.set('REWARD'); this.emit('completed'); } }
    fail(why) { if (this.state === 'PUZZLE' || this.state === 'COMBAT') { this.wave = -1; this.puzzle.done = false; this.puzzle.reset(); this.set('IDLE'); this.emit('failed', why); } }
    markCrateOpened() { if (this.state === 'REWARD') this.set('DONE'); }
  }
  const roman = (s) => { const v = { I: 1, V: 5, X: 10 }; let t = 0, p = 0; for (let i = s.length - 1; i >= 0; i--) { const x = v[s[i]] || 0; if (x < p) t -= x; else { t += x; p = x; } } return t; };
  const runeOrder = (runes) => runes.map((_, i) => i).sort((a, b) => roman(runes[a]) - roman(runes[b]));
  function ringSegments(cx, cz, radius, yaw, half, count = 18) { // ExploreLayout.ring_segments
    const out = [], seg = TAU * radius / count + 0.6;
    for (let i = 0; i < count; i++) { const a = i / count * TAU; let d = a - yaw; d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI; if (Math.abs(d) < half + Math.PI / count) continue; out.push({ x: cx + Math.cos(a) * radius, z: cz + Math.sin(a) * radius, yaw: -a + Math.PI / 2, len: seg }); }
    return out;
  }
  function exclusionCircles(D) { // ExploreLayout.exclusion_circles
    const out = [], P = (x, z, r) => out.push({ x, z, r });
    for (const d of D.landmarks || []) P(d.x, d.z, Math.max(d.collide || 0, 2) + 4);
    for (const d of D.pockets || []) P(d.x, d.z, d.radius + 4);
    for (const d of D.god_lairs || []) P(d.x, d.z - 13, 10); // lair fight rig: hero 10 m south of the altar, lens behind it (no scatter trees on the arm)
    for (const d of D.camps || []) P(d.x, d.z, d.radius + 3);
    for (const k of ['totems', 'caches', 'lore']) for (const d of D[k] || []) P(d.x, d.z, 3);
    for (const d of D.gates || []) P(d.x, d.z, (d.width || 4) / 2 + 3);
    for (const p of D.puzzles || []) { if (p.vault) P(p.vault.x, p.vault.z, 4); for (const b of p.braziers || []) P(b.x, b.z, 2.5); }
    if (D.trial) P(D.trial.x, D.trial.z, D.trial.radius + 5);
    for (const v of (D.elite && D.elite.path) || []) P(v[0], v[1], 3);
    return out;
  }
  function addCircle(x, z, r) { const s = W().state, c = { x, z, r }; s.circles.push(c); const gx0 = Math.floor((x - r) / 8), gx1 = Math.floor((x + r) / 8), gz0 = Math.floor((z - r) / 8), gz1 = Math.floor((z + r) / 8); for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) { const kk = gx + ',' + gz; let a = s.grid.get(kk); if (!a) s.grid.set(kk, (a = [])); a.push(c); } }

  function buildExplore(P) {
    const t3 = T3(), D = K().explore, w = W().state; if (!D) return;
    const tun = D.tuning || {};
    const ex = S.ex = {
      built: true, data: D, P, nodes: {}, gates: {}, braziers: {}, campLive: {}, pocketCircles: {}, ringBoxes: [], campsCleared: {}, totemsUsed: {}, elite: null, eliteAggro: false, eliteSeg: 0, elitePos: null, eliteDefeated: false,
      trialEnemies: [], vaults: {}, dyn: [], crate: null, steam: [], escort: [], choices: {}, prompt: '', act: null, wasRoam: false, respawnPending: false, t: 0,
      streamR: tun.stream_radius ?? 42, despawnR: tun.despawn_radius ?? 55, discoverR: tun.discover_radius ?? 16, interactR: tun.interact_radius ?? 2.6, gateHintR: 6, respawnDelay: tun.checkpoint_respawn_delay ?? 1.6, leash: tun.trial_leash_radius ?? 26, clearingMargin: 10,
      save: exSave('frost'), runIndex: gameSave().runs | 0, keepMode: !!(S.hub && S.hub.inExpedition), futureExits: [],
      checkpoint: { x: w.lay.locs.gate.x, z: w.lay.locs.gate.z - 4 },
      heroMap: () => W().dbg.heroMap(), markers: () => exMarkers(),
    };
    S.stats.exploreBuilds++;
    const root = new t3.or(); root.name = 'Explore'; P.add(root); ex.root = root;
    const iceM = std({ color: 0x8cccff, transparent: true, opacity: 0.72, emissive: 0x338ce6, emissiveIntensity: 0.9, roughness: 0.15 });
    const stoneM = std({ color: 0x2f5f8c, roughness: 0.35, emissive: 0x08284a, emissiveIntensity: 0.4 });
    ex.iceM = iceM; ex.stoneM = stoneM;
    const node = (id, x, z) => { const r = new t3.or(); r.name = id; r.position.set(x, 0, z); root.add(r); ex.nodes[id] = r; return r; };
    // landmarks (tall, lit)
    for (const d of D.landmarks || []) {
      const lp = lmPos(d), h = d.height || 10, col = parseInt(String(d.light || '#7fd8ff').slice(1), 16), key = d.model || '';
      const r = node(d.id, lp.x, lp.z);
      if (key.endsWith('_idol')) { const m = idol(key.replace('_idol', ''), h); if (m) { if (d.style === 'glacier_throne') m.position.y = 3.0; r.add(m); } }
      else if (key) { const m = model(key, h); if (m) { m.rotation.y = d.yaw || 0; r.add(m); if (key === 'ice_monster') tintAll(m, 0xc4e2ff, 0x4d99ff, 0.5, 1); } }
      landmarkStyle(d.style || '', h, col, r, lp);
      if ((d.collide || 0) > 0) addCircle(lp.x, lp.z, d.collide);
      if (key || d.existing || d.style) light(col, 3.0, h * 1.4, 0, h * 0.85, 0, r);
      if (d.beam) mesh(cyl(0.35, 0.9, 60, 10), glow(col, 2.2, 0.22), 0, 30, 0, r);
    }
    // spur paths
    const pathM = std({ color: 0xc7d6e6, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const pts of D.spur_paths || []) for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) + 3.4;
      const m = mesh(new t3.eo(3.4, len), pathM, (a[0] + b[0]) / 2, 0.03, (a[1] + b[1]) / 2, root); m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, Math.atan2(b[0] - a[0], b[1] - a[1]), 0); m.receiveShadow = true;
    }
    // totems (Misty's god totems)
    for (const d of D.totems || []) { const r = node(d.id, d.x, d.z), m = idol(d.god, 1.6); if (m) r.add(m); addCircle(d.x, d.z, 0.5); }
    // caches
    for (const d of D.caches || []) {
      const r = node(d.id, d.x, d.z), m = model(d.model || 'ice_chest', 1.1); if (m) r.add(m);
      r.userData.glow = glowCard(0xffd973, 2.4, 0, 1.2, 0, r, 0.7); addCircle(d.x, d.z, 0.7); refreshCache(d.id);
    }
    if (window.TVpuz) try { TVpuz.build(ex, { node, model, glowCard, addCircle }); } catch (err) { console.warn('[TVpuz] build failed', err); } // v12.15 side missions
    // lore stones
    for (const d of D.lore || []) { const r = node(d.id, d.x, d.z), m = model('f_rune_stone', 1.8); if (m) r.add(m); glowCard(0x73d9ff, 2.6, 0, 1.6, 0, r, 0.6); addCircle(d.x, d.z, 0.6); }
    // puzzles (brazier vault)
    ex.vaultPuzzles = {};
    for (const d of D.puzzles || []) {
      const holder = node(d.id, 0, 0), runes = (d.braziers || []).map((b) => b.rune || '');
      (d.braziers || []).forEach((b, i) => brazier(holder, b.x, b.z, b.rune || '', `${d.id}_${i}`));
      const pz = new Puzzle(runes.length, !!d.ordered, runeOrder(runes), d.time_limit || 0); ex.vaultPuzzles[d.id] = pz;
      if (d.vault) {
        const sz = d.vault.size || [4, 3.2, 4], v = new t3.or(); v.position.set(d.vault.x, 0, d.vault.z); holder.add(v);
        mesh(box(sz[0], sz[1], sz[2]), iceM, 0, sz[1] / 2, 0, v);
        const dyn = { kind: 'box', x: d.vault.x, z: d.vault.z, hw: (sz[0] + 0.4) / 2, hd: (sz[2] + 0.4) / 2, yaw: 0, on: true }; ex.dyn.push(dyn); ex.vaults[d.id] = { node: v, dyn };
      }
      if (ex.save.has('puzzles', d.id)) { for (let i = 0; i < runes.length; i++) { pz.light(i); setBrazier(`${d.id}_${i}`, true); } openVault(d.id, false); }
      const pid = d.id; pz.on.changed = (lit) => lit.forEach((on, i) => setBrazier(`${pid}_${i}`, on)); pz.on.solved = () => { ex.save.add('puzzles', pid); openVault(pid, true); sfx('victory'); toast('The vault opens', 0xffd973); if (d.solved_text) toast(d.solved_text, ICE); };
    }
    // pockets + gates
    for (const d of D.pockets || []) { const r = node(d.id, d.x, d.z); const c0 = W().state.circles.length; ringWalls(d.x, d.z, d.radius, d.opening_yaw, d.opening_half, r, 5.0); ex.pocketCircles[d.id] = W().state.circles.slice(c0).concat(ex.ringBoxes.splice(0)); }
    for (const d of D.gates || []) {
      const r = node(d.id, d.x, d.z); r.rotation.y = d.yaw || 0; const wdt = d.width || 4, exit = d.kind === 'realm_exit', h = exit ? 9 : 5;
      const molten = d.style === 'molten' || d.style === 'magma_vent';
      const ice = mesh(box(wdt, h, 0.8), molten ? glow(0xff7320, 0.3, 0.85) : iceM.clone(), 0, h / 2, 0, r);
      const dyn = { kind: 'box', x: d.x, z: d.z, hw: (wdt + 0.6) / 2, hd: 0.7, yaw: d.yaw || 0, on: true }; ex.dyn.push(dyn);
      if (exit) {
        for (const sd of [-1, 1]) { mesh(cyl(0.8, 1.3, 12, 6), stoneM, sd * (wdt / 2 + 1.2), 6, 0, r); const c = Math.cos(d.yaw || 0), s = Math.sin(d.yaw || 0), lx = sd * (wdt / 2 + 1.2); addCircle(d.x + lx * c, d.z - lx * s, 1.3); }
        light(PELE, 2.6, 16, 0, 10, 1.5, r);
        label(String(d.name || '').toUpperCase(), 0xffbf8c, 56, 0, 13.5, 0, r, 120);
      }
      ex.gates[d.id] = { node: r, ice, dyn, d };
      const need = (d.requires || {}).realm_cleared; if (need && K().progress().isCleared(need)) ex.save.add('gates', d.id);
      if (ex.save.has('gates', d.id)) openGateFx(d.id, false);
    }
    // camps
    for (const d of D.camps || []) {
      const r = node(d.id, d.x, d.z), rad = d.radius || 6;
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.4, m = model('f_rune_stone', 1.4); if (m) { m.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad); m.rotation.y = a; r.add(m); } }
      mesh(new t3.Qa(0.5, 1), glow(0x66ccff, 2.5), 0, 0.6, 0, r); glowCard(0x66ccff, 5, 0, 1.4, 0, r, 0.55);
    }
    // the hidden Pele trial
    const t = D.trial;
    if (t) {
      const r = node(t.id, t.x, t.z); ringWalls(t.x, t.z, t.radius, t.opening_yaw, t.opening_half, r, 4.0);
      const tell = t.tell || {}; ex.tell = light(parseInt(String(tell.light || '#ff6a1a').slice(1), 16), tell.energy ?? 1.4, tell.range ?? 14, 0, 2.2, 0, r); ex.tellBase = ex.tell.intensity; ex.tellPulse = tell.pulse ?? 1.2;
      mesh(new t3.Qa(0.3, 1), glow(PELE, 2.5, 0.8), 0, 0.4, 0, r);
      const pz = t.puzzle || {}, br = pz.brazier_radius ?? 6;
      ex.trialPts = (pz.braziers || []).map((b) => ({ x: t.x + Math.cos(b.a) * br, z: t.z + Math.sin(b.a) * br }));
      ex.trialPts.forEach((p, i) => brazier(r, p.x - t.x, p.z - t.z, pz.braziers[i].rune || '', `trial_${i}`, t.x, t.z));
      const trial = ex.trial = new Trial(t, runeOrder((pz.braziers || []).map((b) => b.rune || '')));
      trial.on.changed = (lit) => lit.forEach((on, i) => setBrazier(`trial_${i}`, on));
      trial.on.failed = (why) => { clearTrialEnemies(); sfx('hurt'); toast((t.fail_text || PENDING) + (why ? `  (${why})` : ''), 0xff8066); };
      trial.on.wave = (i) => trialWave(i);
      trial.on.completed = () => { ex.save.trial_done = true; ex.save.save(); spawnCrate(true); };
      if (ex.save.trial_done) { trial.restoreDone(); ex.trialPts.forEach((_, i) => setBrazier(`trial_${i}`, true)); if (crateShouldExist()) spawnCrate(false); else trial.markCrateOpened(); }
    }
    // in-realm Void god lairs (Kryos-Vane in the west pocket): altar + name; the fight hook is the next step
    for (const d of D.god_lairs || []) {
      const r = node(d.id, d.x, d.z), ring = mesh(new t3.ro(2.4, 0.2, 8, 48), glow(ICE, 2.0), 0, 0.08, 0, r); ring.rotation.x = -Math.PI / 2;
      mesh(cyl(0.9, 1.3, 1.2), stoneM, 0, 0.6, 0, r); addCircle(d.x, d.z, 1.3); r.userData.nameLabel = label(d.name || '', ICE, 44, 0, 3.2, 0, r, 40);
    }
    for (const fe of D.future_exits || []) if (fe.realm === 'frost') ex.futureExits.push(fe);
    // checkpoint from the save
    const cp = (D.landmarks || []).find((l) => l.id === ex.save.checkpoint); if (cp && cp.checkpoint) ex.checkpoint = { x: cp.checkpoint[0], z: cp.checkpoint[1] };
  }
  // ExploreWorld.landmark_pos: own x/z, or an OverworldLayout place ("at_place": The Frostfire Caldera sits on the lair)
  function lmPos(d) { const l = d.at_place && W().state.lay.locs[d.at_place]; return l ? { x: l.x, z: l.z } : { x: d.x, z: d.z }; }
  // ExploreWorld._landmark_style: Misty's sightlines, procedural dressing (same shapes / sizes / colours as Godot)
  function landmarkStyle(style, h, col, root, lp) {
    const t3 = T3();
    if (style === 'black_ice_spire') {
      const ice = std({ color: 0x0a0d14, metalness: 0.3, roughness: 0.12, emissive: 0x051f29, emissiveIntensity: 1 }), vein = glow(col, 2.6);
      const sh = [[0, 0, 3.0, h], [2.4, 0.8, 1.5, h * 0.55], [-2.1, 1.2, 1.3, h * 0.45], [0.6, -2.3, 1.2, h * 0.38], [-1.2, -1.8, 0.9, h * 0.3]];
      sh.forEach((q, i) => {
        const m = mesh(cyl(0, q[2], q[3], 5), ice, q[0], q[3] / 2, q[1], root); m.rotation.set(0.06 * (i % 3) - 0.06, i * 1.3, 0.05 * (i % 2));
        const v = mesh(cyl(0, q[2] * 0.16, q[3] * 0.92, 4), vein, q[0] + q[2] * 0.62, q[3] * 0.46, q[1], root); v.rotation.copy(m.rotation);
      });
    } else if (style === 'glacier_throne') {
      const gm = std({ color: 0xb8e6ff, transparent: true, opacity: 0.85, emissive: 0x338ce6, emissiveIntensity: 0.9, roughness: 0.15 });
      mesh(box(9, 3, 7), gm, 0, 1.5, 0, root); mesh(box(9, 9, 1.8), gm, 0, 4.5, -3, root); mesh(box(1.6, 5, 6), gm, -4, 3.5, -0.4, root); mesh(box(1.6, 5, 6), gm, 4, 3.5, -0.4, root);
      addCircle(lp.x, lp.z, 4.6);
    } else if (style === 'obsidian_ruins') {
      const om = std({ color: 0x120f17, metalness: 0.4, roughness: 0.18 });
      [[-7.5, 3, 1.4, 4.2], [6.8, -4, 1.1, 3], [-3, -8, 1.8, 2.2], [8.5, 5.5, 1, 5], [-8.5, -3.5, 0.9, 2.6]].forEach((b, i) => { const m = mesh(box(b[2], b[3], b[2] * 0.7), om, b[0], b[3] * 0.35, b[1], root); m.rotation.set(0.18 * (i % 3) - 0.15, i * 0.9, 0.22 * (i % 2) - 0.1); });
    } else if (style === 'caldera') {
      const lava = glow(0xff7320, 2.4);
      for (let i = 0; i < 14; i++) { const a = TAU * i / 14, r = 30 + 3 * Math.sin(i * 2.7); const c = mesh(box(0.5, 0.06, 7 + 3 * Math.cos(i * 1.9)), lava, Math.cos(a) * r, 0.05, Math.sin(a) * r, root); c.rotation.y = -a + 0.5 * Math.sin(i); }
      for (let i = 0; i < 10; i++) { const a = TAU * i / 10 + 0.3; const st = glowCard(0xe6e6f2, 6, Math.cos(a) * 28, 2.5, Math.sin(a) * 28, root, 0.18); st.userData.steam = i; S.ex.steam.push(st); }
    }
  }
  function brazier(parent, x, z, rune, key, ox = 0, oz = 0) {
    const t3 = T3(), ex = S.ex, r = new t3.or(); r.name = key; r.position.set(x, 0, z); parent.add(r);
    mesh(cyl(0.55, 0.7, 1.1, 8), ex.stoneM, 0, 0.55, 0, r);
    const fl = mesh(new t3.Qa(0.42, 1), glow(PELE, 3.0), 0, 1.5, 0, r); fl.scale.set(1, 1.18, 1); fl.visible = false;
    const gc = glowCard(PELE, 3.2, 0, 1.8, 0, r, 0.8); gc.visible = false;
    label(rune, 0xffd999, 48, 0, 2.5, 0, r, 26);
    addCircle(parent.position.x + x, parent.position.z + z, 0.6);
    ex.braziers[key] = { node: r, flame: fl, glow: gc, x: parent.position.x + x + 0 * ox, z: parent.position.z + z + 0 * oz };
  }
  function setBrazier(key, on) { const b = S.ex.braziers[key]; if (!b) return; b.flame.visible = on; b.glow.visible = on; }
  function ringWalls(cx, cz, radius, yaw, half, parent, h) {
    for (const s of ringSegments(cx, cz, radius, yaw, half)) {
      const m = mesh(box(s.len, h, 1.2), S.ex.stoneM, s.x - parent.position.x, h / 2 - 0.2, s.z - parent.position.z, parent); m.rotation.y = s.yaw;
      // Godot BoxShape3D (len x h x 1.4): one oriented box per segment (round 6 item 3: the old row of r 0.75 circles bulged past the box
      // corners, pushing the hero further out at shot 11 and blocking the lens at the -1.75 clear-view swing that Godot takes).
      // top = collider top in world y: box centre y = h/2 - 0.2, so top = h - 0.2 (Godot _ring_walls)
      const bx = { kind: 'box', x: s.x, z: s.z, hw: s.len / 2, hd: 0.7, yaw: s.yaw, on: true, ring: true, top: h - 0.2 }; S.ex.dyn.push(bx); if (S.ex.ringBoxes) S.ex.ringBoxes.push(bx);
    }
  }
  function refreshCache(id) { const r = S.ex.nodes[id]; if (!r) return; const opened = S.ex.save.has('caches', id); if (r.userData.glow) r.userData.glow.visible = !opened; r.scale.set(1, opened ? 0.55 : 1, 1); }
  function openVault(id, animate) {
    const v = S.ex.vaults[id]; if (!v) return; v.dyn.on = false;
    if (!animate) { v.node.visible = false; return; }
    const t0 = performance.now(); (function step() { const k = Math.min(1, (performance.now() - t0) / 900); v.node.scale.set(1, Math.max(0.02, 1 - k), 1); if (k < 1) requestAnimationFrame(step); else v.node.visible = false; })();
  }
  function openGateFx(id, animate) {
    const g = S.ex.gates[id]; if (!g) return; g.dyn.on = false;
    if (!animate) { g.ice.visible = false; return; }
    const m = g.ice.material, t0 = performance.now(), o0 = m.opacity; (function step() { const k = Math.min(1, (performance.now() - t0) / 1000); m.opacity = o0 * (1 - k); if (k < 1) requestAnimationFrame(step); else g.ice.visible = false; })();
  }
  // gate seals / vault: oriented boxes pushed out of in map space (Godot StaticBody3D boxes)
  function dynCollide(p, t) {
    let hit = false;
    for (const b of S.ex.dyn) {
      if (!b.on) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p.x - b.x, dz = p.z - b.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c, ex = b.hw + t, ez = b.hd + t;
      if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) continue;
      let nx = lx, nz = lz; if (ex - Math.abs(lx) < ez - Math.abs(lz)) nx = Math.sign(lx || 1) * ex; else nz = Math.sign(lz || 1) * ez;
      p.x = b.x + nx * c + nz * s; p.z = b.z - nx * s + nz * c; hit = true;
    }
    return hit;
  }

  // ---- enemies (dormant until aggro: kept out of TV.enemies so arenas and the AI never see them)
  function spawnEnemy(key, mx, mz, hpMul, active) {
    const P = S.ex.P, d = window.TVdbg; if (!d || !d.spawn) return null;
    let e = null; try { e = d.spawn(key, V3(mx + P.position.x, 0, mz + P.position.z)); } catch (err) { console.warn('[TVex] spawn failed', key, err); return null; }
    if (!e) return null;
    e.hp *= hpMul; e.maxHp *= hpMul; e.__tvex = true;
    if (!active) { const L = TV(), i = L.enemies.indexOf(e); if (i >= 0) L.enemies.splice(i, 1); e.__dormant = true; }
    return e;
  }
  function wake(e) { if (!e || !e.__dormant) return; e.__dormant = false; const L = TV(); if (!L.enemies.includes(e)) L.enemies.push(e); }
  function despawn(list) { const f = FX(), L = TV(); for (const e of list) { if (!e) continue; const i = L.enemies.indexOf(e); if (i >= 0) L.enemies.splice(i, 1); try { f.scene.remove(e.root); } catch (_) {} e.alive = false; e.__gone = true; } }
  const alive = (e) => !!(e && !e.__gone && e.alive);
  const emap = (e) => ({ x: e.root.position.x - S.ex.P.position.x, z: e.root.position.z - S.ex.P.position.z });
  function nearClearing(hp) { const L = W().state.lay; for (const id of ['arena1', 'arena2']) { const l = L.locs[id]; if (l && Math.hypot(hp.x - l.x, hp.z - l.z) < l.r + S.ex.clearingMargin) return true; } return false; }
  function tickCamps(hp, roam) {
    const ex = S.ex;
    for (const d of ex.data.camps || []) {
      if (ex.campsCleared[d.id]) continue; const dist = Math.hypot(hp.x - d.x, hp.z - d.z); let live = ex.campLive[d.id];
      if (!live) {
        if (roam && dist < ex.streamR) {
          const list = []; const keys = d.enemies || [];
          keys.forEach((k, i) => { const a = i / keys.length * TAU, e = spawnEnemy(k, d.x + Math.cos(a) * 2.6, d.z + Math.sin(a) * 2.6, d.hp_mul ?? 1, false); if (e) { e.root.rotation.y = a + Math.PI; list.push(e); } });
          ex.campLive[d.id] = { enemies: list, aggro: false };
        }
        continue;
      }
      if (!roam || (!live.aggro && dist > ex.despawnR)) { despawn(live.enemies); delete ex.campLive[d.id]; continue; }
      if (!live.aggro) {
        const hurt = live.enemies.some((e) => alive(e) && e.hp < e.maxHp);
        if (dist < (d.aggro ?? 14) || hurt) { live.enemies.forEach((e) => alive(e) && wake(e)); live.aggro = true; }
        else for (const e of live.enemies) if (alive(e)) { e.mixer && e.mixer.update(1 / 60); e.__tp && window.TVtripo && TVtripo.tick(e, 1 / 60); }
      }
      if (!live.enemies.some(alive)) { ex.campsCleared[d.id] = true; delete ex.campLive[d.id]; toast('Camp cleared', 0xb3ffcc); sfx('victory'); }
    }
  }
  function tickElite(hp, roam, dt) {
    const ex = S.ex, d = ex.data.elite; if (!d || ex.eliteDefeated) return; const path = d.path || []; if (path.length < 2) return;
    if (!ex.elite) {
      if (!ex.elitePos) ex.elitePos = { x: path[0][0], z: path[0][1] };
      if (roam && Math.hypot(hp.x - ex.elitePos.x, hp.z - ex.elitePos.z) < ex.streamR) {
        ex.elite = spawnEnemy(d.enemy, ex.elitePos.x, ex.elitePos.z, d.hp_mul ?? 2, false); ex.eliteAggro = false;
        ex.escort = (d.escort || []).map((k, i) => { const o = escortOff(i); return spawnEnemy(k, ex.elitePos.x + o.x, ex.elitePos.z + o.z, 1, false); }).filter(Boolean);
      }
      return;
    }
    if (!alive(ex.elite)) { if (!ex.elite.__gone) { ex.eliteDefeated = true; toast('Elite defeated', 0xb3ffcc); eliteDrops(d.drops || {}, emap(ex.elite)); } ex.elite = null; return; }
    const ep = emap(ex.elite);
    if (!roam || (!ex.eliteAggro && Math.hypot(hp.x - ep.x, hp.z - ep.z) > ex.despawnR)) { despawn([ex.elite, ...ex.escort]); ex.elite = null; ex.escort = []; return; }
    if (ex.eliteAggro) return;
    const hurt = ex.elite.hp < ex.elite.maxHp || ex.escort.some((e) => alive(e) && e.hp < e.maxHp);
    if (Math.hypot(hp.x - ep.x, hp.z - ep.z) < (d.aggro ?? 12) || hurt) { wake(ex.elite); ex.escort.forEach((e) => alive(e) && wake(e)); ex.eliteAggro = true; return; }
    const goal = path[(ex.eliteSeg + 1) % path.length], tx = goal[0] - ep.x, tz = goal[1] - ep.z, l = Math.hypot(tx, tz), step = (d.speed ?? 2.4) * dt;
    let nx = ep.x, nz = ep.z; if (l <= step) { ex.eliteSeg = (ex.eliteSeg + 1) % path.length; nx = goal[0]; nz = goal[1]; } else { nx += tx / l * step; nz += tz / l * step; ex.elite.root.rotation.y = Math.atan2(tx, tz); }
    ex.elitePos = { x: nx, z: nz }; ex.elite.root.position.set(nx + ex.P.position.x, 0, nz + ex.P.position.z);
    const ry = ex.elite.root.rotation.y, c = Math.cos(-ry), sn = Math.sin(-ry); // Vector2.rotated(-rotation.y)
    ex.escort.forEach((e, i) => { if (!alive(e)) return; const o = escortOff(i); e.root.position.set(nx + o.x * c - o.z * sn + ex.P.position.x, 0, nz + o.x * sn + o.z * c + ex.P.position.z); e.root.rotation.y = ry; e.mixer && e.mixer.update(dt); e.__tp && window.TVtripo && TVtripo.tick(e, dt); });
    if (ex.elite.has && ex.elite.has('Walk')) { if (ex.elite.__cl !== 'Walk') { ex.elite.play('Walk'); ex.elite.__cl = 'Walk'; } }
    ex.elite.mixer && ex.elite.mixer.update(dt); ex.elite.__tp && window.TVtripo && TVtripo.tick(ex.elite, dt);
  }
  function despawnStreamed() { const ex = S.ex; for (const id in ex.campLive) despawn(ex.campLive[id].enemies); ex.campLive = {}; if (ex.elite) { despawn([ex.elite]); ex.elite = null; } despawn(ex.escort); ex.escort = []; }
  const escortOff = (i) => { const a = Math.PI * 0.5 + (i - 1) * 0.9; return { x: Math.cos(a) * 3.2, z: Math.sin(a) * 3.2 }; };
  // ExploreWorld._elite_drops: high-tier Essence + a Totem Choice (one shard pickup per option; taking one removes the rest)
  function eliteDrops(drops, at) {
    const ex = S.ex, x = X();
    if (drops.shards) { if (x && x.grant) x.grant(drops.shards | 0); toast(`+${drops.shards | 0} shards`, 0xffd973); }
    if (!drops.totem_choice) return;
    const opts = ex.data.totem_choice || [];
    opts.forEach((o, i) => {
      const a = TAU * i / Math.max(opts.length, 1), p = { x: at.x + Math.cos(a) * 2.4, z: at.z + Math.sin(a) * 2.4 }, r = new (T3().or)();
      r.position.set(p.x, 0, p.z); ex.root.add(r); const g = mesh(new (T3().Qa)(0.4, 1), glow(0xffd973, 2.4), 0, 1.0, 0, r); g.scale.set(1, 1.3, 1);
      label(o.label || '', 0xffe699, 40, 0, 1.9, 0, r, 30); ex.choices[o.id] = { node: r, x: p.x, z: p.z, o };
    });
    toast('Totem Choice', 0xffd973);
  }
  function takeChoice(id) {
    const ex = S.ex, c = ex.choices[id]; if (!c) return;
    applyEffect(c.o.effect || {}); addBuff(c.o.label || ''); toast(`Totem Choice · ${c.o.label || ''}`, 0xffd973);
    for (const k in ex.choices) ex.root.remove(ex.choices[k].node); ex.choices = {}; sfx('victory');
  }
  function clearTrialEnemies() { despawn(S.ex.trialEnemies); S.ex.trialEnemies = []; }
  function trialWave(i) {
    const ex = S.ex, t = ex.data.trial, keys = ex.trial.waves[i] || [], n = keys.length;
    toast(`Wave ${i + 1} / ${ex.trial.waves.length}`, PELE);
    keys.forEach((k, j) => { const a = j / Math.max(n, 1) * TAU, e = spawnEnemy(k, t.x + Math.cos(a) * 4.5, t.z + Math.sin(a) * 4.5, ex.trial.hpMul, true); if (e) ex.trialEnemies.push(e); });
  }
  function crateShouldExist() {
    const ex = S.ex, s = ex.save; if (!s.trial_done || s.crate_opened_run === ex.runIndex) return false;
    const god = ex.trial.crateGod; if (permSigs().includes(god) || runSigs().includes(god)) return false; return true;
  }
  function spawnCrate(animate) {
    const ex = S.ex, t = ex.data.trial; if (ex.crate) return;
    const m = model(ex.trial.crateModel, 1.6 * 1.1) || model('lavacrate', 1.76); const r = new (T3().or)(); r.position.set(t.x, 0, t.z); if (m) r.add(m); ex.root.add(r);
    ex.crate = { node: r, used: false, radius: 2.6, label: (X() && X().pryLabel) ? X().pryLabel({ id: ex.trial.crateGod }) : 'Open' };
    glowCard(GOD_GLOW[ex.trial.crateGod] || PELE, 3, 0, 1.2, 0, r, 0.6);
    if (animate) {
      const f = FX(), wp = r.getWorldPosition(V3(0, 0, 0)); r.scale.setScalar(0.05);
      const t0 = performance.now(); (function step() { const k = Math.min(1, (performance.now() - t0) / 800), b = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2); r.scale.setScalar(Math.max(0.05, b)); if (k < 1) requestAnimationFrame(step); })();
      try { f.burst.emit(wp.clone().setY(1), GOD_GLOW[ex.trial.crateGod] || PELE, 90, 9, 0.8, 3); X() && X().flash && X().flash(0.6); f.shake(0.35); } catch (_) {}
      sfx('roar'); reveal(wp);
      toast(`${GOD_NAME[ex.trial.crateGod] || ex.trial.crateGod}'s crate`, GOD_GLOW[ex.trial.crateGod] || PELE);
    }
  }
  // the trial crate appears: a short camera pull onto it (RunDirector._on_explore_reveal: SHOWCASE 1.8 s)
  function reveal(wp) {
    const L = TV(), f = FX(), B = f.cam; if (L.cine) return;
    const h = f.hero(), from = h ? h.root.position.clone() : wp.clone(), t0 = performance.now(); // wall clock: game time may not advance during a cine
    L.cine = { skip: false, advance: false, camFn: () => { const dx = from.x - wp.x, dz = from.z - wp.z, l = Math.hypot(dx, dz) || 1; B.pos.lerp(V3(wp.x + dx / l * 7, 4.2, wp.z + dz / l * 7), 0.08); B.look.lerp(V3(wp.x, 1.2, wp.z), 0.12); B.fov += (46 - B.fov) * 0.06; } };
    const iv = setInterval(() => { if (performance.now() - t0 >= 1800 || L.state !== 'play' || (L.cine && L.cine.skip)) { clearInterval(iv); if (L.cine && L.cine.camFn && !L.cine.lines) L.cine = null; } }, 50);
  }
  function openCrate() {
    const ex = S.ex; if (!crateAvailable()) return;
    ex.crate.used = true; const gid = ex.trial.crateGod, x = X();
    try { x.flash && x.flash(0.25); FX().shake(0.24); } catch (_) {}
    const r = ex.crate.node; let t0 = performance.now();
    (function step() { const k = Math.min(1, (performance.now() - t0) / 700); r.scale.set(1, 1 - 0.5 * k, 1); if (k < 1) requestAnimationFrame(step); })();
    setTimeout(() => { if (x && x.godFree) x.godFree(gid); try { x.crateClaimed && x.crateClaimed(); } catch (_) {} }, 600);
    ex.save.crate_opened_run = ex.runIndex; ex.save.save(); ex.trial.markCrateOpened();
  }
  const crateAvailable = () => { const ex = S.ex; return !!(ex && ex.trial && ex.trial.crateAvailable() && ex.crate && !ex.crate.used); };

  // ---- per frame
  function exploreTick(dt) {
    const ex = S.ex; if (!ex || !ex.built) return;
    const w = W(), L = TV(), h = FX().hero(); if (!w || !w.state.on || w.state.realm !== 'frost' || !h) return;
    ex.t += dt; for (const st of ex.steam) { const k = (ex.t * 0.25 + st.userData.steam * 0.1) % 1; st.position.y = 1 + k * 8; st.material.opacity = 0.2 * Math.sin(k * Math.PI); }
    if (ex.tell) ex.tell.intensity = ex.tellBase * (0.75 + 0.25 * Math.sin(ex.t * TAU / Math.max(0.1, ex.tellPulse)));
    const roam = roaming() && h.alive && !L.cine, hp = ex.heroMap(); ex.act = null; ex.prompt = '';
    // dead in free roam (outside an encounter): back at the last checkpoint (Godot _on_player_died)
    if (!h.alive && w.state.target && !L.onPlayerDeath && !ex.respawnPending) {
      ex.respawnPending = true; if (ex.trial && ex.trial.state === 'COMBAT') ex.trial.fail('fell');
      setTimeout(() => { ex.respawnPending = false; if (S.ex === ex && w.state.target) respawnAtCheckpoint(true); }, ex.respawnDelay * 1000);
    }
    if (!roam || !hp) {
      if (ex.wasRoam && !(L.cine && h.alive)) { despawnStreamed(); if (ex.trial && (ex.trial.state === 'COMBAT' || ex.trial.state === 'PUZZLE')) ex.trial.fail(''); }
      if (!L.cine) ex.wasRoam = false; return;
    }
    ex.wasRoam = true;
    if (ex.trial) ex.trial.tick(dt);
    for (const id in ex.vaultPuzzles) ex.vaultPuzzles[id].tick(dt);
    const streamOk = !nearClearing(hp);
    tickCamps(hp, roam && streamOk); tickElite(hp, roam && streamOk, dt);
    // trial combat
    if (ex.trial && ex.trial.state === 'COMBAT') {
      const t = ex.data.trial;
      if (Math.hypot(hp.x - t.x, hp.z - t.z) > ex.leash) ex.trial.fail('left');
      else if (!ex.trialEnemies.some(alive)) { ex.trialEnemies = []; ex.trial.waveCleared(); }
    }
    // god power cast at a sealed gate (Events.god_swap_finished)
    const x = X(); if (x && x.powers) { const n = x.powers.swapsDone || 0; if (n !== ex.swaps) { const first = ex.swaps === undefined; ex.swaps = n; const last = x.swapLog[x.swapLog.length - 1]; if (!first && last) onGodPower(last.gid, hp); } }
    discovery(hp); interact(hp);
  }
  function respawnAtCheckpoint(full) {
    const ex = S.ex, f = FX(), h = f.hero(); if (!h) return;
    if (ex.trial && (ex.trial.state === 'COMBAT' || ex.trial.state === 'PUZZLE')) ex.trial.fail('');
    for (const id in ex.campLive) if (ex.campLive[id].aggro) { despawn(ex.campLive[id].enemies); delete ex.campLive[id]; }
    if (ex.eliteAggro && ex.elite) { despawn([ex.elite]); ex.elite = null; ex.eliteAggro = false; }
    h.alive = true; if (full) h.hp = f.maxHp(); h.iframe = 1; h.knock && h.knock.set(0, 0, 0);
    h.root.position.set(ex.checkpoint.x + ex.P.position.x, 0, ex.checkpoint.z + ex.P.position.z); try { h.play('Respawn', { once: true }); } catch (_) {}
  }
  function discover(id, name, cp, hp) {
    const ex = S.ex;
    if (cp && cp.length === 2 && ex.save.checkpoint !== id && Math.hypot(hp.x - cp[0], hp.z - cp[1]) < 30) { ex.checkpoint = { x: cp[0], z: cp[1] }; ex.save.checkpoint = id; ex.save.save(); }
    if (ex.save.add('discovered', id)) { toast(`Discovered: ${name}`, 0xa8ecff); sfx('click'); }
  }
  function discovery(hp) {
    const ex = S.ex, D = ex.data, lay = W().state.lay;
    for (const d of D.landmarks || []) {
      const r = Math.max(d.discover_radius ?? ex.discoverR, (d.collide || 0) + 10), p = lmPos(d);
      if (Math.hypot(hp.x - p.x, hp.z - p.z) < r) { const first = !ex.save.has('discovered', d.id); discover(d.id, d.name || '', d.checkpoint, hp); if (first && d.lore) showLore(d.name || '', d.lore); }
    }
    for (const id of D.discover_places || []) { const l = lay.locs[id]; if (l && Math.hypot(hp.x - l.x, hp.z - l.z) < Math.max(l.r, 6) + 6) discover(id, (D.discover_labels || {})[id] || LOC_LABEL[id] || id, [l.x, l.z + (id !== 'lair' ? -4 : 32)], hp); }
    const t = D.trial; if (t && Math.hypot(hp.x - t.x, hp.z - t.z) < t.radius + 2 && ex.save.add('discovered', t.id)) toast(`Discovered: ${t.name || PENDING}`, PELE);
  }
  // ExploreWorld.gate_gods: any of these gods' powers opens the gate (empty = opens another way: realm cleared)
  const gateGods = (d) => { const q = d.requires || {}; return q.gods && q.gods.length ? q.gods : q.god ? [q.god] : []; };
  const gateRequirement = (d) => gateGods(d)[0] || '';
  const gateColor = (d) => (d.style === 'molten' || d.style === 'magma_vent' ? 0xff7320 : ICE);
  function interact(hp) {
    const ex = S.ex, D = ex.data, ir = ex.interactR; let best = null, bd = Infinity, text = '', hint = '';
    const consider = (kind, id, d, t) => { if (d < bd) { bd = d; best = { kind, id }; text = t; } };
    for (const d of D.totems || []) { const dd = Math.hypot(hp.x - d.x, hp.z - d.z); if (!ex.totemsUsed[d.id] && dd < ir) consider('totem', d.id, dd, `Touch ${GOD_NAME[d.god] || d.god}'s totem`); }
    for (const d of D.caches || []) {
      const dd = Math.hypot(hp.x - d.x, hp.z - d.z); if (ex.save.has('caches', d.id) || dd >= ir || dd >= bd) continue;
      if (d.camp && !ex.campsCleared[d.camp]) continue; if (!vaultOpenFor(d.id)) continue; consider('cache', d.id, dd, 'Open');
    }
    for (const d of D.lore || []) { const dd = Math.hypot(hp.x - d.x, hp.z - d.z); if (dd < ir) consider('lore', d.id, dd, 'Read'); }
    if (window.TVpuz) for (const d of TVpuz.list()) { const dd = Math.hypot(hp.x - d.x, hp.z - d.z); if (dd < ir && !TVpuz.isDone(d.id)) consider('puzzle', d.id, dd, TVpuz.prompt(d)); } // v12.15
    for (const id in ex.choices) { const c = ex.choices[id], dd = Math.hypot(hp.x - c.x, hp.z - c.z); if (dd < ir) consider('choice', id, dd, 'Take'); }
    for (const key in ex.braziers) { const b = ex.braziers[key], dd = Math.hypot(hp.x - b.x, hp.z - b.z); if (dd < ir && !b.flame.visible) consider('brazier', key, dd, 'Light'); }
    if (crateAvailable()) { const t = D.trial, dd = Math.hypot(hp.x - t.x, hp.z - t.z); if (dd < ex.crate.radius) consider('crate', 'crate', dd, ex.crate.label || 'Open'); }
    // in-realm Void god lair altars (ExploreWorld): challenge once the pocket gate is open, until the god is beaten
    let lairHint = '';
    for (const d of D.god_lairs || []) {
      const ld = Math.hypot(hp.x - d.x, hp.z - d.z); if (ld > ir + 1.0) continue;
      if (d.requires_gate && !ex.save.has('gates', d.requires_gate)) continue;
      if (ex.save.has('lairs', d.id)) { lairHint = `${d.name || ''} defeated`; continue; }
      consider('lair', d.id, ld, `Challenge ${d.name || ''}`);
    }
    for (const d of D.gates || []) {
      const dd = Math.hypot(hp.x - d.x, hp.z - d.z); if (dd > ex.gateHintR) continue;
      if (ex.save.has('gates', d.id)) { if (d.kind === 'realm_exit') consider('exit', d.id, dd, (ex.keepMode ? d.hint_open_keep : d.hint_open) || d.hint_open || 'Travel'); continue; }
      hint = gateGods(d).some((g) => runSigs().includes(g)) ? (d.hint_ready || '') : (d.hint_locked || PENDING);
    }
    if (!best) { ex.prompt = hint || lairHint; return; }
    ex.act = best; ex.prompt = (touch() ? 'USE · ' : '[E / Y] ') + text;
  }
  // RunState.apply_effect subset used by totems and Totem Choice shards (maxHp + heal, dmgMul, speed)
  function applyEffect(eff) {
    const L = TV(), f = FX(), h = f.hero(); if (!L.mods) return;
    if (eff.maxHp) L.mods.maxHpAdd = (L.mods.maxHpAdd || 0) + eff.maxHp; if (eff.dmgMul) L.mods.dmgMul = (L.mods.dmgMul || 1) * eff.dmgMul; if (eff.speed) L.mods.speed = (L.mods.speed || 1) * eff.speed;
    if (h && eff.heal) h.hp = Math.min(f.maxHp(), h.hp + eff.heal);
  }
  function addBuff(t) { const L = TV(); if (!L.buffs) return; L.buffs.push(t); const b = document.getElementById('buffs'); if (b) b.innerHTML = L.buffs.map((q) => '• ' + q).join('<br>'); }
  function vaultOpenFor(cacheId) { for (const p of S.ex.data.puzzles || []) if (p.reward === cacheId) return S.ex.save.has('puzzles', p.id); return true; }
  function exUse(kind, id) {
    const ex = S.ex, D = ex.data; sfx('click');
    if (kind === 'totem') {
      const d = (D.totems || []).find((q) => q.id === id); if (!d || ex.totemsUsed[id]) return; ex.totemsUsed[id] = true;
      const first = ex.save.add('totems', id), f = FX(), L = TV(), h = f.hero(), eff = d.effect || {};
      applyEffect(eff);
      const r = ex.nodes[id]; if (r) { try { window.TVaudio && TVaudio.totem && TVaudio.totem(d.god); } catch (_) {} try { f.burst.emit(r.getWorldPosition(V3(0, 0, 0)).setY(1), GOD_GLOW[d.god] || 0xffffff, 50, 6, 0.6, 2); } catch (_) {} }
      if (d.buff && L.buffs) { L.buffs.push(d.buff); const b = document.getElementById('buffs'); if (b) b.innerHTML = L.buffs.map((q) => '• ' + q).join('<br>'); }
      toast((first ? `Found ${GOD_NAME[d.god]}'s totem · ${d.buff}` : `${GOD_NAME[d.god]}'s totem · ${d.buff}`), GOD_GLOW[d.god] || 0xffffff);
    } else if (kind === 'cache') {
      const d = (D.caches || []).find((q) => q.id === id); if (!d || !ex.save.add('caches', id)) return;
      const x = X(); if (x && x.grant) x.grant(d.shards | 0);
      const r = ex.nodes[id]; try { FX().burst.emit(r.getWorldPosition(V3(0, 0, 0)).setY(1), 0xffd973, 40, 5, 0.6, 2); } catch (_) {}
      sfx('victory'); refreshCache(id); toast(`+${d.shards | 0} shards`, 0xffd973);
    } else if (kind === 'lore') { const d = (D.lore || []).find((q) => q.id === id); if (!d) return; ex.save.add('lore', id); showLore(d.speaker || '', d.text || PENDING); }
    else if (kind === 'brazier') {
      const i = id.lastIndexOf('_'), base = id.slice(0, i), idx = +id.slice(i + 1);
      if (base === 'trial') { const r = ex.trial.light(idx); if (r === 'lit' && ex.trial.puzzle.litCount() === 1 && ex.trial.puzzle.timeLimit > 0) toast(`${Math.round(ex.trial.puzzle.timeLimit)} s`, PELE); return; }
      const pz = ex.vaultPuzzles[base]; if (pz) pz.light(idx);
    } else if (kind === 'crate') openCrate();
    else if (kind === 'puzzle') { window.TVpuz && TVpuz.open(id); }
    else if (kind === 'choice') takeChoice(id);
    else if (kind === 'lair') godLairFight(id).catch((e) => console.warn('[TVex] lair fight failed', e));
    else if (kind === 'exit') { const d = (D.gates || []).find((q) => q.id === id); if (d && S.exit && TV().state === 'play' && !TV().cine) { const r = S.exit; S.exit = null; r(d.to_realm || ''); } else if (d) toast(d.hint_open || 'Travel', ICE); }
  }
  function onGodPower(gid, hp) {
    const ex = S.ex;
    for (const d of ex.data.gates || []) {
      if (ex.save.has('gates', d.id) || !gateGods(d).includes(gid)) continue;
      if (Math.hypot(hp.x - d.x, hp.z - d.z) <= ((d.requires || {}).cast_radius ?? 10)) openGate(d.id);
    }
  }
  // ExploreWorld.refresh_cleared_gates: realm_cleared gates (the Molten Gate to Inferno) open once that realm is cleared
  function refreshClearedGates() {
    const ex = S.ex; if (!ex) return; const pr = K().progress();
    for (const d of ex.data.gates || []) { const need = (d.requires || {}).realm_cleared; if (need && !ex.save.has('gates', d.id) && pr.isCleared(need)) openGate(d.id); }
  }
  function openGate(id) {
    const ex = S.ex; if (!ex.save.add('gates', id)) return; openGateFx(id, true);
    const g = ex.gates[id], d = g.d; try { FX().burst.emit(g.node.getWorldPosition(V3(0, 0, 0)).setY(2), gateColor(d), 120, 9, 0.8, 3); FX().shake(0.4); } catch (_) {}
    sfx('shatter'); toast(d.name ? `${d.name} opens` : 'The ice gives way', ICE);
  }
  function exMarkers() {
    const ex = S.ex, D = ex.data, out = [], hp = ex.heroMap() || { x: 0, z: 0 };
    for (const d of D.landmarks || []) out.push({ kind: 'landmark', id: d.id, x: lmPos(d).x, z: lmPos(d).z, label: d.name || '', known: ex.save.has('discovered', d.id), color: d.light || '#7fd8ff' });
    for (const d of D.gates || []) out.push({ kind: 'gate', id: d.id, x: d.x, z: d.z, label: d.name || '', known: true, open: ex.save.has('gates', d.id), color: gateColor(d) });
    for (const d of D.totems || []) if (ex.save.has('totems', d.id)) out.push({ kind: 'totem', id: d.id, x: d.x, z: d.z, label: GOD_NAME[d.god], known: true, color: GOD_GLOW[d.god] || 0xffffff });
    for (const d of D.caches || []) if (!ex.save.has('caches', d.id)) out.push({ kind: 'cache', id: d.id, x: d.x, z: d.z, label: '', known: Math.hypot(hp.x - d.x, hp.z - d.z) < 25, color: 0xffd973 });
    for (const d of D.camps || []) if (!ex.campsCleared[d.id]) out.push({ kind: 'camp', id: d.id, x: d.x, z: d.z, label: '', known: true, color: 0xff5966 });
    if (ex.elite && alive(ex.elite)) { const p = emap(ex.elite); out.push({ kind: 'elite', id: 'elite', x: p.x, z: p.z, label: '', known: true, color: 0xff334d }); }
    if (window.TVpuz) out.push(...TVpuz.markers());
    if (D.trial && ex.save.has('discovered', D.trial.id)) out.push({ kind: 'trial', id: D.trial.id, x: D.trial.x, z: D.trial.z, label: '', known: true, color: PELE });
    return out;
  }
  // markers on the TVw minimap (overworld_map.gd draws the exploration markers on the valley map)
  let mapOv = null;
  function mapOverlay() {
    const wrap = $('tvwMap'), src = wrap && wrap.querySelector('canvas'); const ex = S.ex;
    const w = W(), on = !!(ex && ex.built && w && w.state.on && w.state.realm === 'frost' && wrap && wrap.style.display !== 'none' && src);
    if (!mapOv && on) { mapOv = document.createElement('canvas'); mapOv.id = 'tvexMapOv'; mapOv.style.cssText = 'position:absolute;top:0;right:0;pointer-events:none'; wrap.style.position = wrap.style.position || 'fixed'; wrap.appendChild(mapOv); }
    if (!mapOv) return; mapOv.style.display = on ? 'block' : 'none'; if (!on) return;
    if (mapOv.width !== src.width || mapOv.height !== src.height) { mapOv.width = src.width; mapOv.height = src.height; }
    mapOv.style.width = src.style.width; mapOv.style.height = src.style.height; mapOv.style.top = src.offsetTop + 'px'; mapOv.style.left = src.offsetLeft + 'px'; mapOv.style.right = 'auto';
    const g = mapOv.getContext('2d'), b = w.state.lay.bounds, big = wrap.classList.contains('big'), sc = big ? 1.55 : 0.85, pad = 6, k = src.width / ((b.x1 - b.x0) * sc + pad * 2);
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, mapOv.width, mapOv.height);
    const P = (x, z) => [(x - b.x0) * sc + pad, (z - b.z0) * sc + pad + 22];
    for (const m of exMarkers()) {
      if ((m.kind === 'cache' || m.kind === 'landmark') && !m.known && m.kind === 'cache') continue;
      const c = P(m.x, m.z); g.fillStyle = g.strokeStyle = hexs(m.color);
      if (m.kind === 'gate') { g.lineWidth = 1.5; if (m.open) g.fillRect(c[0] - 3.5, c[1] - 3.5, 7, 7); else g.strokeRect(c[0] - 3.5, c[1] - 3.5, 7, 7); }
      else if (m.kind === 'landmark') { g.beginPath(); g.moveTo(c[0], c[1] - 4.5); g.lineTo(c[0] + 4.5, c[1]); g.lineTo(c[0], c[1] + 4.5); g.lineTo(c[0] - 4.5, c[1]); g.closePath(); m.known ? g.fill() : (g.lineWidth = 1.2, g.stroke()); }
      else { g.beginPath(); g.arc(c[0], c[1], m.kind === 'cache' ? 2 : 2.8, 0, TAU); g.fill(); }
    }
    for (const fe of ex.futureExits) { const c = P(fe.x, fe.z); g.strokeStyle = 'rgb(153,153,166)'; g.lineWidth = 1.5; g.strokeRect(c[0] - 3.5, c[1] - 3.5, 7, 7); }
  }

  // ================================================================== bundle hooks (patch_explore_1208.py)
  function curAct() { if (S.keep && S.keep.on) return S.keep.act ? { src: 'keep', a: S.keep.act } : null; if (S.ex && S.ex.built && S.ex.act) return { src: 'ex', a: S.ex.act }; return null; }
  window.TVexCtx = { get S() { return S; }, toast, sfx, X, FX, TV, T3, V3, applyEffect, addBuff, model, glowCard, addCircle, enemyWithin }; // v12.15: shared with void1215-puzzles.js (side missions)
  const TVex = window.TVex = {
    version: '12.12.0',
    hubOn() { if (Q.get('hub') === '0') return false; if (Q.get('hub') === '1') return true; return !(Q.get('start') || Q.get('skipTo') || Q.get('auto')); },
    prompt() { if (panelOpen()) return ''; if (S.keep && S.keep.on) return S.keep.prompt; if (S.ex && S.ex.built && roaming()) return S.ex.prompt; return ''; },
    use() { const c = curAct(); if (!c) return false; if (c.src === 'keep') keepUse(c.a.kind, c.a.id); else exUse(c.a.kind, c.a.id); return true; },
    collides: () => !!(S.keep && S.keep.on),
    collide(e, t) { return keepCollide(e, t); },
    hub: (api) => runHub(api),
    // tests / tools
    state: S, cam: CAMX, sprintCfg: SPRINT, market: Market, forceMode, toast, markers: () => (S.keep && S.keep.on ? keepMarkers() : S.ex ? exMarkers() : []),
    inKeep: () => !!(S.keep && S.keep.on), keep: () => S.keep, explore: () => S.ex,
    lairBusy: () => lairBusy, setLairArena,
    launch(realm) { const k = S.keep; if (!k || !k.on) return false; const pr = K().progress(), g = pr.gate(realm); if (!g || pr.gateState(g.id) !== 'open') return false; k.choice = g.launch || g.realm; return true; },
    keepUse, exUse, openGate: (id) => S.ex && openGate(id), openPanel, closePanel, panelOpen, panelSell, heroTo(x, z) { const h = FX().hero(); if (!h) return; const P = S.ex && S.ex.built && W().state.on ? W().state.P.position : { x: 0, z: 0 }; h.root.position.set(x + P.x, 0, z + P.z); },
    // explore_shots.gd _place_keep / _place_ow: hero at map (x,z) looking at (lx,lz), camera snapped behind
    shotMode(on) { S.shotMode = !!on; },
    armBoxes() { return S.ex && S.ex.built && S.ex.dyn ? S.ex.dyn.filter((b) => b.on) : null; }, // lens-sphere sweep targets for the close camera (gate seals, vaults)
    place(x, z, lx, lz) {
      const h = FX().hero(); if (!h) return; TVex.heroTo(x, z); const dx = lx - x, dz = lz - z;
      h.root.rotation.y = Math.atan2(dx, dz); h.facing = h.root.rotation.y; snapCam(Math.atan2(-dx, -dz));
    },
    // tests: Godot's idle hero in a combat state aims along world -Z (rotation.y = PI) whatever the camera does (tests/probe_clear.gd: rot_y +-3.142 at every shot-13 side and at shot 14)
    setFacing(yaw) { const h = FX().hero(); if (h) { h.root.rotation.y = yaw; h.facing = yaw; } },
    _dbg: () => { const r = {}; try { keepTick(0.016); r.k = S.keep && { act: S.keep.act, prompt: S.keep.prompt }; exploreTick(0.016); r.e = S.ex && { act: S.ex.act, prompt: S.ex.prompt, roam: roaming() }; } catch (e) { r.err = String(e.stack || e); } return r; },
    respawnAtCheckpoint: () => S.ex && respawnAtCheckpoint(true), exitRequested: () => !S.exit,
    // tests: Events.god_swap_finished.emit(gid) at the hero / ex.refresh_cleared_gates()
    godPower: (gid) => { const ex = S.ex; if (ex && ex.built) onGodPower(gid, ex.heroMap()); },
    refreshClearedGates: () => refreshClearedGates(),
  };

  // ================================================================== run flow (RunDirector KEEP / expeditions / final arena)
  async function keepPhase(api) {
    const f = FX(), L = TV(), t3 = T3();
    await api.we(true);
    api.vt(); closePanel();
    if (!api.b.keep) api.b.keep = KEEP_REALM;
    if (api.b.frost && !api.b.frost.__tvexLook) { Object.assign(api.b.frost, FROST_LOOK); api.b.frost.__tvexLook = true; }

    api.I('keep');
    const P = t3.P(); // the realm group: drop the ring-arena pieces (floor disc, rim, pillars, spires) and their colliders
    for (const c of [...P.children]) P.remove(c);
    const F = t3.F && t3.F(); if (F) F.length = 0;
    buildKeep(P);
    const h = f.hero(), sp = S.keep.data.spawn || [0, 30];
    if (h) { h.alive = true; h.hp = Math.max(h.hp, 1); h.root.position.set(sp[0], 0, sp[1]); h.root.rotation.y = Math.PI; h.facing = Math.PI; h.knock && h.knock.set(0, 0, 0); }
    snapCam(0); forceMode('explore');
    L.state = 'play'; $('hud').classList.remove('hidden');
    try { api.sfx.playMusic(KEEP_REALM.music); } catch (_) {}
    await api.we(false);
    api.z('THE KEEP', K().progress().nextStep(), '#ffd56a');
    S.keep.choice = '';
    while (S.keep && S.keep.on && !S.keep.choice) { if (L.abort) return ''; await new Promise((r) => setTimeout(r, 50)); }
    const dest = S.keep ? S.keep.choice : ''; S.stats.launches.push(dest);
    teardownKeep();
    return dest;
  }
  async function expedition(dest, api) {
    if (dest === 'final') return finalArena(api);
    if (dest !== 'frost' && dest !== 'inferno') return 'keep';
    S.hub.inExpedition = true;
    const exitP = new Promise((res) => { S.exit = res; });
    const quitP = new Promise((res) => { S.lairQuit = () => res('quit'); });
    const r = await Promise.race([api.At(dest, null).then(() => 'clear'), exitP.then((to) => 'exit:' + to), quitP]);
    S.exit = null; S.lairQuit = null; S.hub.inExpedition = false;
    if (r === 'quit') { const L = TV(); L.onPlayerDeath = null; try { despawnStreamed(); } catch (_) {} return 'quit'; }
    if (r.startsWith('exit:')) { const L = TV(); L.onPlayerDeath = null; try { despawnStreamed(); } catch (_) {} return 'keep'; }
    K().recordCleared(dest);
    return 'clear';
  }
  async function finalArena(api) {
    const f = FX(), L = TV();
    await api.we(true); api.vt(); api.I('void');
    const h = f.hero(); if (h) { h.alive = true; h.root.position.set(0, 0, 9); h.root.rotation.y = Math.PI; }
    snapCam(0); L.state = 'play'; $('hud').classList.remove('hidden'); try { api.sfx.playMusic('void'); } catch (_) {}
    await api.we(false);
    const fa = (K().data && K().data.final_arena) || {}, realms = (K().data && K().data.realms) || {}, phases = K().finalPhases(), n = phases.length;
    const pend = fa.pending_text || '[PENDING — Misty]';
    let last = '';
    const gseed = K().gauntletSeed(), drawn = K().drawGods(gseed); // Godot RunDirector.gauntlet_seed / gauntlet_gods
    S.stats.gauntletSeed = gseed; S.stats.gauntletGods = drawn.slice(); K().gauntlet = { seed: gseed, gods: drawn.slice() };
    for (let i = 0; i < n; i++) {
      const ph = phases[i], native = ph.god || ph.standin, idx = Math.max(0, (window.TVfg && TVfg.GODS ? TVfg.GODS.findIndex((g) => g.key === drawn[i]) : i));
      const def = window.TVfg ? TVfg.build(idx) : api.$e.colossus;
      if (ph.art) def.model = ph.art; // Misty's new fused art drops in here (data/keep.json final_arena.art_models)
      let rname = (realms[ph.realm] || {}).name || ph.realm;
      if (drawn[i] !== native && window.TVfg) rname = TVfg.GODS[idx].realm_name || rname; // a drawn god is not this phase's own realm god: show its own realm line
      let who = ph.pending ? `${def.name} (stand-in) · ${pend}` : def.name;
      if (!ph.art && !(window.TVfg && TVfg.GODS[idx].rigged)) who += ' · ' + (fa.art_pending_text || '[FUSED ART PENDING — Misty]');
      api.z(`${fa.display_name || ''} · ${i + 1} / ${n}`, `${rname} — ${who}`, '#ff2e8f');
      S.stats.finalPhase = i + 1;
      const r = await api.kt(def, i === 0 ? 'voiddraw' : '');
      if (r !== 'clear') return r;
      last = def.name;
      if (i < n - 1) { const hh = f.hero(); if (hh) hh.hp = f.maxHp(); await new Promise((res) => setTimeout(res, (fa.phase_breather ?? 2.5) * 1000)); }
    }
    K().recordCleared('final');
    api.win(fa.display_name || last);
    return 'win';
  }
  // RunDirector._god_lair_fight (web parity): the in-realm Void god boss (Kryos-Vane, roster god 3) at its lair altar.
  // The floating origin moves to the altar, so the boss rig (hero (0,0,10), boss (0,0,-8), built around the world
  // origin) fights in place inside the pocket; afterwards the hero and the previous origin are restored.
  let lairBusy = false;
  // Lair boss fight: the standard boss rig stands hero (0,0,10) / boss (0,0,-8) around the altar, outside the pocket's
  // 7 m ring wall, so the ring is hidden and its collision circles switched off for the fight (Godot ExploreWorld.set_lair_arena).
  // Every gate the save marks open hides its seal and drops its collider (Godot ExploreWorld.sync_open_gates).
  function syncOpenGates() { const ex = S.ex; if (!ex) return; for (const gid in ex.gates) { const g = ex.gates[gid]; if (ex.save.has('gates', gid) && (g.ice.visible || g.dyn.on)) openGateFx(gid, false); } }
  function setLairArena(id, on) {
    const ex = S.ex; if (!ex) return;
    const d = (ex.data.god_lairs || []).find((q) => q.id === id); if (!d) return;
    // the altar's floating name label sits over the boss spot: hidden for the fight (the boss bar names the god)
    const lr = ex.nodes[id]; if (lr && lr.userData.nameLabel) lr.userData.nameLabel.visible = !on;
    // the fight opens on the full combat rig (Godot snaps the boss camera): no half-blended explore arm swinging into the pocket trees
    if (on) forceMode('combat');
    syncOpenGates();
    for (const pk of ex.data.pockets || []) {
      if (Math.hypot(pk.x - d.x, pk.z - d.z) > 0.5) continue;
      const r = ex.nodes[pk.id]; if (r) r.visible = !on;
      for (const c of ex.pocketCircles[pk.id] || []) { if (c.ring) { c.on = !on; continue; } if (on) { if (c.__r0 === undefined) c.__r0 = c.r; c.r = -1000; } else if (c.__r0 !== undefined) { c.r = c.__r0; delete c.__r0; } }
    }
  }
  // Lair fight direction (Godot RunDirector._god_lair_fight): the ridge (z ~ 40) runs just north of the west pocket
  // (altar z 26); the default rig puts the hero 10 m north (z 36) with the lens behind the hero inside the ridge
  // spires. Mirror the rig along Z: hero 10 m south of the altar (z 16) facing north toward Kryos-Vane, lens south.
  // kt() places the hero at (0,0,10) and the boss at (0,0,-8) before its first await, so a watcher mirrors them.
  let lairRig = false, lairCamSet = false;
  function lairRigTick() {
    if (!lairRig) return;
    const h = FX().hero(), b = TV().boss;
    // Godot keeps the HUD up through the lair fight; the bundle's boss intro hides #hud and never restores it for this fight, so it comes back as soon as the intro cinematic ends
    { const hd = $('hud'), L = TV(); if (hd && !L.cine && L.state === 'play' && hd.classList.contains('hidden')) hd.classList.remove('hidden'); }
    if (h && Math.abs(h.root.position.x) < 0.01 && Math.abs(h.root.position.z - 10) < 0.01) { h.root.position.z = -10; h.root.rotation.y = Math.PI; h.facing = Math.PI; } // round 6 item 4: Godot sets rotation.y 0 right after respawn, but respawn leaves _facing = PI and rotation.y lerps back to PI (probe R6POSE 25 rot_y -3.142: hero faces the lens south of her)
    const x = X(); if (x && x.cam && !lairCamSet) { lairCamSet = true; x.cam.yaw = x.cam.sYaw = Math.PI; } // lens south of the hero (Godot: follow yaw = hero yaw + PI)
    if (b && b.root && Math.abs(b.root.position.x) < 0.01 && Math.abs(b.root.position.z + 8) < 0.01) b.root.position.z = 8;
  }
  async function godLairFight(id) {
    const ex = S.ex, api = S.hub; if (!ex || !ex.built || !api || lairBusy) return;
    const d = (ex.data.god_lairs || []).find((q) => q.id === id); if (!d || ex.save.has('lairs', id)) return;
    if (d.requires_gate && !ex.save.has('gates', d.requires_gate)) return;
    lairBusy = true;
    const w = W(), f = FX(), L = TV();
    const returnMap = ex.heroMap();
    const anchor = { x: -w.state.P.position.x, z: -w.state.P.position.z };
    const idx = Math.max(0, window.TVfg && TVfg.GODS ? TVfg.GODS.findIndex((g) => g.key === d.god) : 0);
    const def = window.TVfg ? TVfg.build(idx) : api.$e.colossus;
    let r = 'abort', rigIv = 0;
    try {
      await api.we(true);
      api.vt(); try { despawnStreamed(); } catch (_) {}
      w.recenter(d.x, d.z);
      setLairArena(id, true);
      lairRig = true; lairCamSet = false;
      rigIv = setInterval(lairRigTick, 16);
      const h = f.hero(); if (h) { h.alive = true; h.hp = Math.max(h.hp, f.maxHp() * 0.6); h.root.position.set(0, 0, -10); h.root.rotation.y = Math.PI; h.facing = Math.PI; } // round 6 item 4: Godot lair hero ends facing the lens (rotation.y PI)
      await api.we(false);
      r = await api.kt(def, '');
    } catch (e) { if (e === api.Q) r = 'quit'; else console.warn('[TVex] lair fight failed', e); }
    if (r === 'clear') { ex.save.add('lairs', id); if (L.beaten && !L.beaten.includes(def.id)) L.beaten.push(def.id); }
    await api.we(true);
    api.vt();
    clearInterval(rigIv);
    lairRig = false;
    w.recenter(anchor.x, anchor.z);
    setLairArena(id, false);
    const h2 = f.hero(); if (h2 && returnMap) { h2.alive = true; h2.root.position.set(returnMap.x + w.state.P.position.x, 0, returnMap.z + w.state.P.position.z); }
    snapCam(0);
    try { api.sfx.playMusic(w.state.realm || 'frost'); } catch (_) {}
    await api.we(false);
    { const hd = $('hud'); if (hd) hd.classList.remove('hidden'); } // the boss death cinematic hides it too
    lairBusy = false;
    if (r === 'quit' && S.lairQuit) { const q = S.lairQuit; S.lairQuit = null; q(); } // ends the expedition back in THE KEEP
  }
  async function runHub(api) {
    S.hub = api; installCam();
    if (K() && K().load) await K().load();
    for (;;) {
      const dest = await keepPhase(api);
      if (!dest) return;
      const hero = (FX().hero() && FX().hero().hero) || 'archer';
      api.reset(hero, true);
      let r;
      try { r = await expedition(dest, api); }
      catch (e) { if (e === api.Q) r = 'quit'; else throw e; }
      if (r === 'win') return;
      const L = TV(); $('gameover') && $('gameover').classList.remove('show'); L.overRes = null; L.onPlayerDeath = null;
      api.reset(hero, false);
    }
  }

  // ================================================================== build hooks into the overworld (void913-world.js)
  function installWorld() {
    const w = W(); if (!w || w.__tvex) return !!(w && w.__tvex);
    w.__tvex = true;
    const ob = w.build, oc = w.collide;
    w.build = function (e, P, F) {
      if (S.ex) { S.ex.built = false; S.ex = null; }
      const D = K() && K().explore; if (D && window.TVwk) TVwk.xfExplore(D); // v12.16 enlarged map
      w.state.excl = e === 'frost' && D ? exclusionCircles(D) : [];
      const r = ob.call(this, e, P, F);
      if (w.state.on && e === 'frost' && D) { try { buildExplore(P); } catch (err) { console.warn('[TVex] exploration build failed', err); S.ex = null; } }
      return r;
    };
    w.collide = function (e, t) {
      const hit = oc.call(this, e, t);
      if (!S.ex || !S.ex.built) return hit;
      const P = w.state.P, p = { x: e.x - P.position.x, z: e.z - P.position.z };
      if (dynCollide(p, t)) { e.x = p.x + P.position.x; e.z = p.z + P.position.z; return true; }
      return hit;
    };
    return true;
  }
  // Round 6e: FROST_LOOK was only written onto the frost realm def inside keepPhase, so a start that skips THE KEEP
  // (?auto=archer / ?start / ?skipTo, e.g. the ui_shots HUD capture) played Frostreach with the base frost def
  // (sun 1.9, hemi 0.45, bloom 0.6 / 0.88). Apply it whenever Frostreach gameplay is active, whatever the entry path.
  // The menu backdrop keeps the base frost def (title look), so the def is restored while the menu is showing.
  let frostBaseDef = null;
  function applyFrostLive(def, on) {
    const G = window.TVgfx;
    G._.intensity = on ? def.sunI : frostBaseDef.sunI;
    G.g.intensity = on ? def.hemiI : frostBaseDef.hemiI;
    G.r.toneMappingExposure = on ? def.exp : frostBaseDef.exp;
    const tint = on ? def.tint : frostBaseDef.tint; G.h.uniforms.tint.value.setRGB(tint[0], tint[1], tint[2]);
    G.h.uniforms.con.value = on && def.con != null ? def.con : 1;
    G.h.uniforms.sat.value = on && def.sat != null ? def.sat : 1;
    G.h.uniforms.vig.value = on && def.vig != null ? def.vig : 1;
    G.m.strength = on && def.bloom != null ? def.bloom : 0.6;
    G.m.threshold = on && def.bloomT != null ? def.bloomT : 0.88;
    if (G.d.environmentIntensity !== undefined) G.d.environmentIntensity = on && def.env != null ? def.env : 0.35;
    window.TVsunO = on && def.sunO ? def.sunO : undefined;
  }
  function frostLookTick() {
    const f = FX(), L = TV(), G = window.TVgfx;
    const def = f.realm && f.realm.frost;
    if (!def || !G) return;
    if (!frostBaseDef) { frostBaseDef = {}; for (const k of Object.keys(FROST_LOOK)) frostBaseDef[k] = def[k]; frostBaseDef.exp = frostBaseDef.exp != null ? frostBaseDef.exp : 0.9; }
    const menu = L.state === 'menu';
    if (!menu && !def.__tvexLook) { Object.assign(def, FROST_LOOK); def.__tvexLook = true; }
    if (menu && def.__tvexLook) {
      for (const k of Object.keys(FROST_LOOK)) { if (frostBaseDef[k] === undefined) delete def[k]; else def[k] = frostBaseDef[k]; }
      def.__tvexLook = false;
    }
    // the realm switch reads the def once; if frost was switched in while the def still had the base values
    // (auto start) or the menu restored them, push the right look onto the live lights / grade
    const frost = L.realmKey === 'frost';
    if (frost && !menu && def.__tvexLook && Math.abs(G._.intensity - frostBaseDef.sunI) < 1e-6) applyFrostLive(def, true);
    if (frost && menu && !def.__tvexLook && Math.abs(G._.intensity - FROST_LOOK.sunI) < 1e-6) applyFrostLive(def, false);
  }

  // ilate boot
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; S.frames = (S.frames || 0) + 1;
    if (!FX() || !T3() || !TV()) return;
    try { frostLookTick(); } catch (err) { if (!S.errLook) { S.errLook = String(err && err.stack || err); console.warn('[TVex] frost look', err); } }
    try { installWorld(); installCam(); keepTick(dt); keepMap(); exploreTick(dt); sprintTick(dt); mapOverlay(); drawHud(dt); } catch (err) { if (!S.err) { S.err = String(err && err.stack || err); console.warn('[TVex]', err); } }
  }
  requestAnimationFrame(frame);
})();

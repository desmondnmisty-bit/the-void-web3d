// Dark Logic Studios — The Void web v12.17.0: 1v1 boss duel cutscenes with finishers / fatalities.
// Plays for every boss and fused god (data/duels.json, built from battle.json by tools/make_duels.py).
// Standalone: own renderer on an overlay canvas, own three.js (vendor/three), game paused while it plays.
//   TVduel.play(id, { onClose })  TVduel.list()  TVduel.skip()      ?duel=<enemy id>   (e.g. ?duel=ice_monster)
// Auto-plays after a boss battle ends in victory (event tvbattle:closed). Finisher: press F / Space / tap, or it fires by itself.
import * as T from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';

const BASE = new URL('../', import.meta.url).href;
const Q = new URLSearchParams(location.search);
const ELEM = {
  frost: { sky: 0x0a1626, fog: 0x0a1626, floor: 0x1d3347, glow: 0x6fd0ff, spark: 0xcff2ff, key: 0x9fd8ff },
  fire: { sky: 0x1c0804, fog: 0x1c0804, floor: 0x2b1108, glow: 0xff6a1c, spark: 0xffd08a, key: 0xff9a5a },
  void: { sky: 0x07030f, fog: 0x07030f, floor: 0x140a24, glow: 0xb070ff, spark: 0xe6c8ff, key: 0xb98cff },
};
const TS = Math.max(1, +Q.get('dspeed') || 1); // test only: ?dspeed=4 plays faster
let DATA = null, loaderP = null, playing = false;
const cache = new Map();
const loadJSON = () => DATA ? Promise.resolve(DATA) : fetch(BASE + 'data/duels.json?v=1217').then((r) => r.json()).then((d) => (DATA = d));
const gltf = (name) => {
  if (!cache.has(name)) cache.set(name, new Promise((res, rej) => { (loaderP || (loaderP = new GLTFLoader())).load(BASE + 'models/' + name + '.glb', res, undefined, rej); }));
  return cache.get(name);
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (u) => u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;
const colorOf = (c, fb) => (Array.isArray(c) ? new T.Color(c[0], c[1], c[2]) : typeof c === 'string' ? new T.Color(c) : new T.Color(fb));

function fit(obj, height) { // scale to a height, stand on y=0, centre on x/z
  const b = new T.Box3().setFromObject(obj), s = height / Math.max(0.001, b.max.y - b.min.y);
  obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
  const b2 = new T.Box3().setFromObject(obj);
  obj.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
  return s;
}
function cloneSkinned(src) { // clone with skeleton intact (small local SkeletonUtils)
  const c = src.clone(true), srcB = [], dstB = [];
  src.traverse((o) => o.isBone && srcB.push(o)); c.traverse((o) => o.isBone && dstB.push(o));
  const map = new Map(srcB.map((b, i) => [b, dstB[i]]));
  const sm = [], dm = []; src.traverse((o) => o.isSkinnedMesh && sm.push(o)); c.traverse((o) => o.isSkinnedMesh && dm.push(o));
  dm.forEach((m, i) => { m.skeleton = sm[i].skeleton.clone(); m.skeleton.bones = sm[i].skeleton.bones.map((b) => map.get(b) || b); m.bind(m.skeleton, sm[i].bindMatrix); });
  return c;
}

async function play(id, opts = {}) {
  if (playing) return false;
  const D = await loadJSON(), d = D.duels[id];
  if (!d) { console.warn('[TVduel] no duel for', id); if (opts.onClose) opts.onClose('missing'); return false; }
  playing = true;
  const L = window.TV, wasPaused = !!(L && L.paused); if (L) L.paused = true;
  const E = ELEM[d.element] || ELEM.void, accent = colorOf(d.color, E.glow);

  // ---- overlay DOM
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;z-index:99990;background:#000;font-family:"Cinzel","Trajan Pro",Georgia,serif;color:#f4ecff;user-select:none;touch-action:manipulation';
  root.innerHTML = '<canvas style="position:absolute;inset:0;width:100%;height:100%"></canvas>' +
    '<div class="bar t" style="position:absolute;left:0;width:100%;top:0;height:0;background:#000"></div><div class="bar b" style="position:absolute;left:0;width:100%;bottom:0;height:0;background:#000"></div>' +
    '<div class="ttl" style="position:absolute;left:0;right:0;top:16%;text-align:center;letter-spacing:.28em;text-shadow:0 0 24px ' + accent.getStyle() + ';opacity:0;font-size:min(7vw,52px)"></div>' +
    '<div class="cap" style="position:absolute;left:0;right:0;bottom:14%;text-align:center;letter-spacing:.2em;opacity:0;font-size:min(4.2vw,24px);text-shadow:0 2px 10px #000"></div>' +
    '<div class="fin" style="position:absolute;left:0;right:0;top:44%;text-align:center;opacity:0;font-size:min(9vw,76px);letter-spacing:.18em;color:#ff3b6b;text-shadow:0 0 30px #ff3b6b,0 0 6px #000;font-weight:700"></div>' +
    '<div class="skip" style="position:absolute;right:16px;bottom:14px;padding:6px 12px;border:1px solid #fff6;border-radius:4px;font-size:13px;letter-spacing:.15em;cursor:pointer;background:#0008;opacity:.8">SKIP ▸</div>' +
    '<div class="fx" style="position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none"></div>';
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s), canvas = $('canvas');
  const ui = { ttl: $('.ttl'), cap: $('.cap'), fin: $('.fin'), fx: $('.fx'), bt: $('.bar.t'), bb: $('.bar.b') };

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1; renderer.shadowMap.enabled = true;
  const sc = new T.Scene(); sc.background = new T.Color(E.sky); sc.fog = new T.FogExp2(E.fog, 0.035);
  const cam = new T.PerspectiveCamera(42, 1, 0.1, 200);
  const size = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  size(); addEventListener('resize', size);
  sc.add(new T.HemisphereLight(0x8aa0c8, 0x180c10, 0.55));
  const key = new T.DirectionalLight(E.key, 2.2); key.position.set(-4, 9, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 }); sc.add(key);
  const rim = new T.PointLight(E.glow, 40, 22, 1.6); rim.position.set(0, 3.2, -5); sc.add(rim);
  const floor = new T.Mesh(new T.CircleGeometry(14, 64), new T.MeshStandardMaterial({ color: E.floor, roughness: 0.85, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
  const ring = new T.Mesh(new T.RingGeometry(6.2, 6.35, 96), new T.MeshBasicMaterial({ color: E.glow, transparent: true, opacity: 0.55, side: T.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; sc.add(ring);

  // ---- actors
  let hero, boss, mixer, clips = {}, cur = null, ok = true;
  const heroRoot = new T.Group(), bossRoot = new T.Group(); sc.add(heroRoot, bossRoot);
  try {
    const [hg, bg] = await Promise.all([gltf(D.hero.model), gltf(d.model)]);
    hero = cloneSkinned(hg.scene); fit(hero, 2.15); heroRoot.add(hero);
    boss = bg.scene.clone(true); fit(boss, d.height); bossRoot.add(boss);
    if (d.tint) { const tc = new T.Color(d.tint); boss.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.lerp(tc, 0.18); if (o.material.emissive) { o.material.emissive.copy(tc); o.material.emissiveIntensity = 0.06; } } }); }
    [heroRoot, bossRoot].forEach((r) => r.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }));
    mixer = new T.AnimationMixer(hero);
    hg.animations.forEach((a) => { clips[a.name.replace(/^.*@/, '')] = mixer.clipAction(a); });
  } catch (e) { console.error('[TVduel] model load failed', e); ok = false; }
  if (!ok) { cleanup('error'); return false; }
  bossRoot.userData.mats = []; boss.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => bossRoot.userData.mats.push(m)); } });
  const play1 = (name, o = {}) => { const a = clips[name]; if (!a) return; if (cur && cur !== a) cur.fadeOut(0.12); a.reset().setLoop(o.loop ? T.LoopRepeat : T.LoopOnce, Infinity); a.clampWhenFinished = true; a.timeScale = o.speed || 1; a.fadeIn(0.1).play(); cur = a; };

  // ---- particles
  const MAXP = 900, pp = new Float32Array(MAXP * 3), pv = new Float32Array(MAXP * 3), pl = new Float32Array(MAXP), pgeo = new T.BufferGeometry();
  pgeo.setAttribute('position', new T.BufferAttribute(pp, 3)); pl.fill(0);
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new T.CanvasTexture(c); })();
  const pmat = new T.PointsMaterial({ map: dot, color: E.spark, size: 0.22, alphaTest: 0.01, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.95 });
  const pts = new T.Points(pgeo, pmat); pts.frustumCulled = false; sc.add(pts); let pn = 0;
  const burst = (x, y, z, n, sp, life = 1, up = 0, inward = false) => {
    for (let i = 0; i < n; i++) {
      const k = pn++ % MAXP, a = Math.random() * 6.283, e = (Math.random() - 0.3) * 2.2, s = sp * (0.35 + Math.random());
      const dx = Math.cos(a) * Math.cos(e), dy = Math.sin(e) + up, dz = Math.sin(a) * Math.cos(e);
      if (inward) { pp[k * 3] = x + dx * sp * 0.9; pp[k * 3 + 1] = y + dy * sp * 0.9; pp[k * 3 + 2] = z + dz * sp * 0.9; pv[k * 3] = -dx * s; pv[k * 3 + 1] = -dy * s; pv[k * 3 + 2] = -dz * s; }
      else { pp[k * 3] = x; pp[k * 3 + 1] = y; pp[k * 3 + 2] = z; pv[k * 3] = dx * s; pv[k * 3 + 1] = dy * s; pv[k * 3 + 2] = dz * s; }
      pl[k] = life * (0.6 + Math.random() * 0.6);
    }
  };
  const stepP = (dt) => { for (let k = 0; k < MAXP; k++) { if (pl[k] <= 0) { pp[k * 3 + 1] = -50; continue; } pl[k] -= dt; pv[k * 3 + 1] -= 2.2 * dt * (d.element === 'fire' ? -0.6 : 1); pp[k * 3] += pv[k * 3] * dt; pp[k * 3 + 1] += pv[k * 3 + 1] * dt; pp[k * 3 + 2] += pv[k * 3 + 2] * dt; } pgeo.attributes.position.needsUpdate = true; };
  const shards = []; // frost shatter pieces
  const shardMat = new T.MeshStandardMaterial({ color: E.glow, emissive: E.glow, emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.3, transparent: true });
  const spawnShards = (n, h) => { for (let i = 0; i < n; i++) { const m = new T.Mesh(new T.TetrahedronGeometry(0.1 + Math.random() * 0.22), shardMat.clone()); m.position.set(bossPos.x + (Math.random() - 0.5) * 1.6, 0.3 + Math.random() * h, bossPos.z + (Math.random() - 0.5) * 1.2); m.userData.v = new T.Vector3((Math.random() - 0.5) * 7, 2 + Math.random() * 6, (Math.random() - 0.5) * 7); m.userData.r = new T.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9); sc.add(m); shards.push(m); } };

  // ---- layout / timeline
  const bossPos = new T.Vector3(3.4, 0, 0), heroPos = new T.Vector3(-3.0, 0, 0);
  heroRoot.position.copy(heroPos); heroRoot.rotation.y = Math.PI / 2; bossRoot.position.copy(bossPos); bossRoot.rotation.y = -Math.PI / 2;
  const moves = d.moves.length ? d.moves : ['Strike']; const mv = (i) => moves[i % moves.length].toUpperCase();
  const hm = D.hero.moves;
  const camTo = { p: new T.Vector3(), l: new T.Vector3() }, shake = { v: 0 };
  const sh = (p, l) => { camTo.p.set(p[0], p[1], p[2]); camTo.l.set(l[0], l[1], l[2]); };
  let T0 = +Q.get('dstart') || 0, finishQ = false, finishAt = -1, done = false, hitstop = 0, slow = 1, deathT = -1, fatalName = d.death;
  const events = []; const at = (t, fn) => events.push({ t, fn, fired: false });
  const cap = (s, t = 1.6) => { ui.cap.textContent = s; ui.cap.style.opacity = 1; ui.cap._until = T0 + t; };
  const hit = (strong, who = 'boss') => {
    hitstop = strong ? 0.09 : 0.05; shake.v = strong ? 0.5 : 0.25;
    const bp = who === 'boss' ? bossPos : heroPos; burst(bp.x, 1.5 + Math.random() * 0.8, bp.z, strong ? 60 : 28, strong ? 7 : 4.5, 0.7);
    ui.fx.style.opacity = strong ? 0.5 : 0.22;
  };
  const kick = (root, dx, dir, u) => { root.userData.kx = dx * dir * Math.sin(u * Math.PI); };
  // pose offsets (procedural – most boss GLBs ship with no clips)
  const pose = { bx: 0, bz: 0, bry: 0, brz: 0, bsy: 1, hx: 0, hy: 0, hry: 0 };
  const tw = (t0, t1, fn) => at(t0, () => { tws.push({ t0, t1, fn }); }); const tws = [];

  // Intro 0–4
  at(0.0, () => { sh([-1.0, 2.0, 11], [0.2, 2.0, 0]); ui.ttl.textContent = d.name.toUpperCase(); ui.ttl.style.opacity = 1; play1('Idle', { loop: true }); });
  at(2.8, () => { ui.ttl.style.opacity = 0; sh([-6.4, 1.6, 4.6], [0.4, 2.2, 0]); play1('Run', { loop: true }); });
  tw(2.6, 3.6, (u) => { pose.hx = ease(u) * 1.7; }); at(3.6, () => play1('Idle', { loop: true }));
  // Exchange 1: hero combo
  at(4.0, () => { sh([1.2, 2.2, 7.5], [0.2, 1.9, 0]); cap(hm.dagger_combo.toUpperCase(), 2.2); play1('Combo1'); });
  tw(4.0, 4.5, (u) => { pose.hx = 1.7 + Math.sin(u * Math.PI) * 1.0; });
  at(4.35, () => hit(false)); at(4.9, () => { play1('Combo2'); }); at(5.2, () => hit(false)); at(5.6, () => { play1('Combo3'); }); at(5.95, () => hit(true));
  tw(5.8, 6.6, (u) => { pose.bx = Math.sin(u * Math.PI) * 0.7; pose.brz = -Math.sin(u * Math.PI) * 0.16; });
  // Exchange 2: boss strike, hero dodge
  at(6.9, () => { sh([4.6, 2.6, 8.5], [0.4, 2.0, 0]); cap(mv(0), 2.0); });
  tw(6.9, 7.6, (u) => { pose.bry = -Math.sin(u * Math.PI) * 0.5; pose.brz = u * 0.18; });
  tw(7.6, 8.1, (u) => { pose.bx = -ease(u) * 3.0; pose.brz = 0.18 - u * 0.5; });
  at(7.7, () => { play1('Dodge'); }); tw(7.6, 8.4, (u) => { pose.hy = Math.sin(u * Math.PI) * 0.9; pose.hx = 2.7 - Math.sin(u * Math.PI) * 1.6; });
  at(8.0, () => { shake.v = 0.35; burst(bossPos.x - 3, 0.2, 0, 50, 5, 0.8, 0.6); }); // missed swing smashes the floor
  tw(8.1, 8.9, (u) => { pose.bx = -3.0 + ease(u) * 3.0; pose.brz = -0.32 + ease(u) * 0.32; });
  // Exchange 3: boss second move lands on the hero, hero counters with Cross Rend
  at(9.3, () => { sh([-2.6, 2.1, 6.6], [-0.4, 1.8, 0]); cap(mv(1), 2.0); });
  tw(9.3, 10.0, (u) => { pose.bx = -Math.sin(u * Math.PI) * 2.0; pose.bry = Math.sin(u * Math.PI * 2) * 0.3; });
  at(9.9, () => { hit(true, 'hero'); play1('Hit'); }); tw(9.9, 10.6, (u) => { pose.hx = 2.7 - 0.5 - Math.sin(u * Math.PI) * 1.4; });
  at(10.8, () => { sh([0.6, 2.4, 7.2], [0.3, 1.8, 0]); cap(hm.cross_rend.toUpperCase(), 2.2); play1('CrossRendCharge'); });
  tw(10.8, 12.1, (u) => { pose.hx = 2.4 - 0.4 * u; });
  at(12.1, () => { play1('CrossRendRelease'); });
  tw(12.1, 12.4, (u) => { pose.hx = 2.0 + u * 1.8; }); at(12.35, () => { hit(true); shake.v = 0.8; });
  tw(12.35, 13.4, (u) => { pose.bx = Math.sin(u * Math.PI) * 1.1; pose.brz = -Math.sin(u * Math.PI) * 0.3; pose.bsy = 1 - Math.sin(u * Math.PI) * 0.06; });
  // Boss staggers & kneels, prompt
  tw(13.4, 14.4, (u) => { pose.bsy = 0.9 - ease(u) * 0.12; pose.brz = -ease(u) * 0.25; });
  at(14.0, () => { sh([-0.6, 1.9, 6.0], [1.6, 1.8, 0]); play1('Idle', { loop: true }); ui.fin.style.fontSize = 'min(6vw,46px)'; ui.fin.style.color = '#ffd35a'; ui.fin.style.textShadow = '0 0 24px #ffb000,0 0 6px #000'; ui.fin.textContent = 'FINISH IT — F / TAP'; ui.fin.style.opacity = 1; finishQ = true; finishAt = Q.get('dfire') ? 0 : T0 + 3.2; });
  // finisher is scheduled when triggered (see fire()).
  const FIN = { Cleave: { clip: 'Combo3', wind: 0.9 }, Rend: { clip: 'CrossRendRelease', wind: 0.7 }, Rush: { clip: 'BloodRush', wind: 0.8 } }[d.finisher] || { clip: 'Combo3', wind: 0.9 };
  let fT = 0; const fev = []; const fat = (dt, fn) => fev.push({ t: dt, fn, fired: false });
  function fire() {
    if (!finishQ) return; finishQ = false; ui.fin.style.opacity = 0; fT = 0; slow = 0.28; T0f = T0;
    ui.cap.style.opacity = 0;
    // slow-mo wind-up, orbiting camera, hero leaps in, hit lands, death effect plays
    fat(0.0, () => { cap(d.finisher === 'Rend' ? hm.cross_rend.toUpperCase() : d.finisher === 'Rush' ? hm.blood_rush.toUpperCase() : hm.dagger_combo.toUpperCase(), 3); play1(FIN.clip, { speed: 0.9 }); });
    fat(0.0, () => sh([0.2, 1.4, 5.0], [0.6, 1.6, 0]));
    fat(FIN.wind, () => { sh([-0.4, 2.3, 4.0], [1.0, 1.7, 0]); });
    fat(FIN.wind + 0.25, () => { hit(true); shake.v = 1.0; slow = 0.12; hitstop = 0.18; ui.fx.style.opacity = 0.9; });
    fat(FIN.wind + 0.5, () => { slow = 0.5; deathT = 0; startDeath(); });
  }
  function startDeath() {
    const by = d.height * 0.5;
    if (d.element === 'frost') { // freeze solid → shatter into shards
      bossRoot.userData.mats.forEach((m) => { if (m.color) m.color.lerp(new T.Color(0xaee6ff), 0.7); if (m.emissive) { m.emissive.set(0x6fd0ff); m.emissiveIntensity = 0.9; } });
      fat2(0.55, () => { spawnShards(70, d.height); burst(bossPos.x, by, bossPos.z, 140, 7, 1.4, 0.5); boss.visible = false; shake.v = 1.0; ui.fx.style.opacity = 0.8; });
    } else if (d.element === 'fire') { // glow white-hot → crumble to ash and drifting embers
      bossRoot.userData.mats.forEach((m) => { if (m.emissive) { m.emissive.set(0xff6a1c); } });
      deathTweens.push({ t0: 0, t1: 1.8, fn: (u) => { bossRoot.userData.mats.forEach((m) => { m.emissiveIntensity = 0.4 + u * 4; if (m.color) m.color.lerp(new T.Color(0x140805), u * 0.08); m.transparent = true; m.opacity = 1 - clamp((u - 0.55) / 0.45); }); pose.bsy = 1 - u * 0.55; if (Math.random() < 0.9) burst(bossPos.x + (Math.random() - 0.5), 0.3 + Math.random() * d.height * (1 - u * 0.5), bossPos.z + (Math.random() - 0.5), 6, 1.6, 1.8, 2.6); } });
      fat2(1.8, () => { boss.visible = false; });
    } else { // void: collapse inward and implode into the core
      bossRoot.userData.mats.forEach((m) => { if (m.emissive) { m.emissive.set(0xb070ff); } });
      deathTweens.push({ t0: 0, t1: 1.5, fn: (u) => { const s = 1 - ease(u) * 0.97; bossRoot.scale.setScalar(Math.max(0.03, s)); bossRoot.userData.mats.forEach((m) => { m.emissiveIntensity = u * 3; }); if (Math.random() < 0.8) burst(bossPos.x, by * (1 - u * 0.4), bossPos.z, 10, d.height * 0.9, 0.8, 0, true); } });
      fat2(1.5, () => { boss.visible = false; burst(bossPos.x, by * 0.5, bossPos.z, 160, 9, 1.4); ui.fx.style.opacity = 1; shake.v = 1.2; });
    }
    at2(0.2, () => { ui.fin.style.fontSize = 'min(9vw,76px)'; ui.fin.style.color = '#ff3b6b'; ui.fin.style.textShadow = '0 0 30px #ff3b6b,0 0 6px #000'; ui.fin.textContent = 'FATALITY'; ui.fin.style.opacity = 1; ui.cap.textContent = fatalName.toUpperCase(); ui.cap.style.opacity = 1; ui.cap._until = 1e9; });
    at2(0.4, () => sh([-1.5, 2.6, 6.8], [2.4, 1.6, 0]));
    at2(2.4, () => { slow = 1; sh([-2.0, 2.2, 6.2], [-0.6, 1.9, 0]); play1('Idle', { loop: true }); });
    at2(4.6, () => { ui.fin.style.opacity = 0; ui.cap.style.opacity = 0; endAt = T0 + 0.6; ui.fx.style.background = '#000'; ui.fx.style.transition = 'opacity .6s'; ui.fx.style.opacity = 1; });
  }
  let T0f = 0, endAt = -1; const fev2 = []; const deathTweens = [];
  const fat2 = (dt, fn) => fev2.push({ t: dt, fn, fired: false }), at2 = fat2;

  // ---- loop
  let last = performance.now(), raf = 0, stopped = false;
  ui.bt.style.transition = ui.bb.style.transition = 'height .8s'; requestAnimationFrame(() => { ui.bt.style.height = ui.bb.style.height = '9%'; });
  sh([-1.0, 2.0, 11], [0.2, 2.0, 0]); cam.position.copy(camTo.p); cam.lookAt(camTo.l); const look = camTo.l.clone();
  ui.fx.style.transition = 'opacity .35s'; ui.fx.style.opacity = 0;
  function frame(now) {
    if (stopped) return; raf = requestAnimationFrame(frame);
    let dt = Math.min(0.05 * TS, (now - last) / 1000 * TS); last = now;
    if (hitstop > 0) { hitstop -= dt; dt = 0; }
    dt *= slow; T0 += dt; if (finishQ === false && fev2.length) { /* finisher clocks */ }
    for (const e of events) if (!e.fired && T0 >= e.t) { e.fired = true; e.fn(); }
    if (fev.length) { fT += dt; for (const e of fev) if (!e.fired && fT >= e.t) { e.fired = true; e.fn(); } }
    if (deathT >= 0) { deathT += dt; for (const e of fev2) if (!e.fired && deathT >= e.t) { e.fired = true; e.fn(); } for (const w of deathTweens) if (deathT >= w.t0 && deathT <= w.t1) w.fn((deathT - w.t0) / (w.t1 - w.t0)); }
    for (const w of tws) if (T0 >= w.t0 && T0 <= w.t1) w.fn((T0 - w.t0) / (w.t1 - w.t0));
    if (finishQ && T0 >= finishAt) fire();
    if (ui.cap._until && T0 > ui.cap._until && ui.cap._until < 1e8) { ui.cap.style.opacity = 0; ui.cap._until = 0; }
    if (ui.fx.style.transition.indexOf('.6s') < 0 || endAt < 0) ui.fx.style.opacity = Math.max(0, +ui.fx.style.opacity - dt * 3.2);
    if (endAt > 0 && T0 >= endAt + 0.7 && !done) { done = true; cleanup('finished'); return; }
    // apply pose
    heroRoot.position.set(heroPos.x + pose.hx, pose.hy, heroPos.z); bossRoot.position.set(bossPos.x + pose.bx, 0, bossPos.z + pose.bz);
    bossRoot.rotation.set(0, -Math.PI / 2 + pose.bry, pose.brz); if (d.element !== 'void' || deathT < 0) bossRoot.scale.set(1, pose.bsy, 1); else bossRoot.scale.y *= 1;
    if (mixer) mixer.update(dt);
    ring.rotation.z += dt * 0.2; rim.intensity = 40 + Math.sin(T0 * 5) * 6;
    stepP(dt);
    for (let i = shards.length - 1; i >= 0; i--) { const s = shards[i], v = s.userData.v; v.y -= 14 * dt; s.position.addScaledVector(v, dt); if (s.position.y < 0.08) { s.position.y = 0.08; v.y *= -0.25; v.x *= 0.6; v.z *= 0.6; } s.rotation.x += s.userData.r.x * dt; s.rotation.y += s.userData.r.y * dt; if (deathT > 2.8) s.material.opacity = Math.max(0, s.material.opacity - dt * 0.8); }
    shake.v *= Math.pow(0.02, dt); const sx = (Math.random() - 0.5) * shake.v * 0.35, sy = (Math.random() - 0.5) * shake.v * 0.35;
    cam.position.lerp(camTo.p, 1 - Math.pow(0.0009, dt)); look.lerp(camTo.l, 1 - Math.pow(0.0009, dt));
    cam.position.x += sx; cam.position.y += sy; cam.lookAt(look);
    renderer.render(sc, cam);
  }
  function cleanup(why) {
    stopped = true; cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('keydown', onKey, true);
    try { renderer.dispose(); } catch (_) {} root.remove(); playing = false; if (L && !wasPaused) L.paused = false;
    window.dispatchEvent(new CustomEvent('tvduel:closed', { detail: { id, result: why } })); if (opts.onClose) try { opts.onClose(why); } catch (_) {}
  }
  const trigger = () => { if (finishQ) { finishAt = 0; } };
  const onKey = (e) => { if (e.code === 'KeyF' || e.code === 'Space' || e.code === 'Enter') { trigger(); e.preventDefault(); e.stopPropagation(); } else if (e.code === 'Escape') { cleanup('skipped'); } };
  addEventListener('keydown', onKey, true); canvas.addEventListener('pointerdown', trigger);
  $('.skip').addEventListener('click', (e) => { e.stopPropagation(); if (!done) { done = true; cleanup('skipped'); } });
  api._skip = () => { if (!done) { done = true; cleanup('skipped'); } };
  raf = requestAnimationFrame(frame);
  return true;
}

const api = {
  version: '12.17.0', play, list: () => loadJSON().then((D) => Object.entries(D.duels).map(([id, v]) => ({ id, name: v.name, element: v.element, finisher: v.finisher, death: v.death }))),
  isPlaying: () => playing, skip: () => api._skip && api._skip(),
};
window.TVduel = api;

// auto: after a boss battle is won
window.addEventListener('tvbattle:closed', async (ev) => {
  const det = ev.detail || {}; if (det.result !== 'victory' || Q.get('noduel') === '1') return;
  const D = await loadJSON(); const id = D.encounters[det.encounter]; if (id) play(id);
});
if (Q.get('duel')) { const go = () => play(Q.get('duel')); if (document.readyState === 'complete') go(); else addEventListener('load', go); }

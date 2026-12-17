// Dark Logic Studios — The Void web v9.19.0: Godot `void-all-merge-1203` parity layer (classic script, loads after void916-variants.js
// and before the bundle so TVtripo.ENEMIES / MODELS are read with these rows in them). Mirrors, value for value:
//   * EnemyDef rows (scripts/data/enemy_def.gd): Frostreach Spider, Void Orc, Void Orc 2, Winged Demoness, Runebound Abyssal Warden,
//     Crimson Hellwing, Horned Blight Demon, Tartarus Crystal Golem; VariantDef.WAVE_EXTRAS (wave slots, same order).
//   * ModelRig procedural motion with per-enemy proc_tuning (attack_lunge_dist, attack_rise, Roar), detached-part shift, accent glow,
//     crystal vein pulse; Enemy positional footsteps (inverse distance, unit 6 m, max 30 m, -6 dB + step_gain_db, +-5% pitch, one voice),
//     step / strike camera shake, swing / strike sounds. Footstep sounds are Godot Sfx._render buffers rendered here with the same code.
//   * SceneryDef (Inferno maw / boulder / tree, Frostreach building / boulder): the exact transforms Godot places (dumped from Godot).
//   * FusedGodRoster + VoidRunVariability rotation: 5 gods, saved in localStorage (mirrors user://void_save.cfg [progress]
//     fused_god_next / fused_god_last), BossDef.triple_fusion / fused_god numbers, Boss procedural body + VoidHalo + VoidGlow + harp pulse,
//     dev flags ?fused-index=N ?triple-fusion ?pair-fusion.
// No story text, no new art. Bundle hooks: tools/patch_v919.py.
(function () {
  'use strict';
  const T = window.TVtripo; if (!T) return;
  const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const ease = (x, c) => (c < 1 ? 1 - Math.pow(1 - x, 1 / c) : Math.pow(x, c));
  const db2lin = (d) => Math.pow(10, d / 20);
  const Q = new URLSearchParams(location.search);
  const FX = () => window.TVfx;
  // Godot OmniLight energy -> three PointLight intensity: the same ratio the bundle's boss aura uses (Godot 1.55 = web 8).
  const LIGHT_K = 8 / 1.55;

  // ---------------------------------------------------------------- EnemyDef rows (Godot enemy_def.gd, void-all-merge-1203)
  // ModelRig defaults (model_rig.gd @export) — proc tuning overrides these per enemy.
  const RIG = { walk_bob: 0.07, walk_rate: 6.5, walk_roll: 0.07, walk_lean: 0.09, idle_breathe: 0.018, attack_lean_back: 0.22, attack_lunge: 0.32,
    attack_lunge_dist: 0, attack_rise: 0.06, hit_jolt: 0.25, death_tip: 1.35, spawn_time: 0.6, death_time: 0.8, open_time: 0.9, roar_time: 1.3,
    roar_rear: 0.2, roar_swell: 0.05, vein_windup_flare: 0.35,
    // Special poses (Dec 3 kits)
    dive_time: 1.1, dive_height: 0.9, dive_reach: 1.2, dive_pitch: 0.55, slam_time: 1.15, slam_rear: 0.34, slam_squash: 0.12, soar_time: 1.2, soar_height: 0.7, soar_sway: 0.12, channel_time: 1.3, channel_lift: 0.25, channel_swell: 0.07 };
  const SPIDER_PARTS = ['tripo_part_0_Clone', 'tripo_part_8_Clone', 'tripo_part_37_Clone', 'tripo_part_39_Clone', 'tripo_part_83_Clone',
    'tripo_part_92_Clone', 'tripo_part_112_Clone', 'tripo_part_118_Clone', 'tripo_part_140_Clone', 'tripo_part_145_Clone',
    'tripo_part_151_Clone', 'tripo_part_156_Clone'];
  const NEW = {
    frostreach_spider: { model: 'frostreach_spider', scale: 2.8, offY: -0.049, hp: 90, speed: 4, dmg: 11, range: 2.4, windup: 0.5, color: 0xa67cff, radius: 0.85, lunge: !0, sfx: 'frostHit',
      parts: SPIDER_PARTS, shift: [0, 0, -0.26],
      tune: { walk_rate: 13, walk_bob: 0.05, walk_roll: 0.045, walk_lean: 0.05, idle_breathe: 0.03, attack_lean_back: 0.4, attack_lunge: 0.55, attack_lunge_dist: 0.8, hit_jolt: 0.3 },
      step: 'skitter', stepI: 0.22 },
    void_orc: { model: 'void_orc', scale: 2.75, hp: 130, speed: 3.1, dmg: 13, range: 2.6, windup: 0.65, color: 0x8fd04a, radius: 0.9, sfx: 'hit_big',
      tune: { walk_rate: 6.5, walk_bob: 0.07, walk_roll: 0.06, walk_lean: 0.06, idle_breathe: 0.025, attack_lean_back: 0.3, attack_lunge: 0.4, attack_lunge_dist: 0.4, hit_jolt: 0.2, death_tip: 1.4 },
      step: 'stomp', stepI: 0.46 },
    void_orc_2: { model: 'void_orc_2', scale: 2.5, hp: 140, speed: 2.9, dmg: 15, range: 2.8, windup: 0.75, color: 0x9bc43a, radius: 0.9, sfx: 'hit_big',
      tune: { walk_rate: 6, walk_bob: 0.07, walk_roll: 0.07, walk_lean: 0.07, idle_breathe: 0.025, attack_lean_back: 0.42, attack_lunge: 0.5, attack_lunge_dist: 0.3, hit_jolt: 0.2, death_tip: 1.4 },
      step: 'stomp', stepI: 0.5 },
    winged_demoness: { model: 'winged_demoness', scale: 2.4, hp: 95, speed: 3.9, dmg: 11, range: 2.4, windup: 0.5, color: 0xe03cff, radius: 0.8, lunge: !0, sfx: 'hit',
      tune: { walk_rate: 8.5, walk_bob: 0.045, walk_roll: 0.05, walk_lean: 0.08, idle_breathe: 0.022, attack_lean_back: 0.32, attack_lunge: 0.45, attack_lunge_dist: 0.6, hit_jolt: 0.26, death_tip: 1.4 },
      step: 'heel_step', stepI: 0.3 },
    runebound_abyssal_warden: { model: 'runebound_abyssal_warden', scale: 2.9, hp: 160, speed: 2.8, dmg: 16, range: 2.9, windup: 0.8, color: 0xff3c8c, radius: 1, sfx: 'hit_big',
      tune: { walk_rate: 5.6, walk_bob: 0.08, walk_roll: 0.06, walk_lean: 0.05, idle_breathe: 0.028, attack_lean_back: 0.42, attack_lunge: 0.5, attack_lunge_dist: 0.35, hit_jolt: 0.16, death_tip: 1.45 },
      step: 'stomp', stepI: 0.55 },
    crimson_hellwing: { model: 'crimson_hellwing', scale: 2.2, hover: 0.45, hp: 75, speed: 3.4, dmg: 9, range: 2.2, windup: 0.55, color: 0xff4626, radius: 0.75, sfx: 'hit',
      ranged: !0, castDmg: 9, castSpeed: 12, castWind: 0.6, castMin: 5, castMax: 12, castCd: [1.5, 2.5], keepAway: 5, keepMax: 11, retreat: 3,
      tune: { walk_rate: 4, walk_bob: 0.06, walk_roll: 0.05, walk_lean: 0.1, idle_breathe: 0.035, attack_lean_back: 0.3, attack_lunge: 0.38, attack_lunge_dist: 0.2, hit_jolt: 0.26, death_tip: 1.35 },
      step: 'wingbeat', stepI: 0.5 },
    horned_blight_demon: { model: 'horned_blight_demon', scale: 2.3, hp: 140, speed: 3.4, dmg: 16, range: 2.2, windup: 0.8, color: 0x6bff3a, radius: 0.7, sfx: 'fireHit',
      tune: { walk_rate: 7.5, walk_bob: 0.045, walk_roll: 0.035, walk_lean: 0.05, idle_breathe: 0.02, attack_lean_back: 0.5, attack_lunge: 0.5, attack_lunge_dist: 0.45, hit_jolt: 0.12, death_tip: 1.45 },
      step: 'armor_step', stepI: 0.42, swing: 'swing', glow: { color: 0x4cff2a, energy: 1.1, range: 3.2, at: [0, 1.45, 0.45] } },
    tartarus_crystal_golem: { model: 'tartarus_crystal_golem', scale: 3.4, hp: 320, speed: 2, dmg: 24, range: 2.8, windup: 1.1, color: 0xa05cff, radius: 1.3, sfx: 'hit_big',
      tune: { walk_rate: 3.4, walk_bob: 0.09, walk_roll: 0.05, walk_lean: 0.04, idle_breathe: 0.012, attack_lean_back: 0.36, attack_lunge: 0.5, attack_lunge_dist: 0.35, attack_rise: 0.5, hit_jolt: 0.1, death_tip: 1.5 },
      step: 'slam', stepI: 0.95, stepGain: -9, stepPitch: 0.8, stepShake: 0.07, strikeSfx: 'slam', strikeShake: 0.34,
      vein: { color: 0xb066ff, energy: [0.08, 0.35], rate: 2.4 } },
  };
  for (const k in NEW) { NEW[k].proc = 1; NEW[k].v919 = 1; }
  Object.assign(T.ENEMIES, NEW);
  // Godot VariantDef.WAVE_EXTRAS (same entries, same order)
  T.WAVE_EXTRAS.frost = [[0, 1, 'ice_warrior'], [1, 0, 'ice_warrior'], [1, 1, 'frostreach_spider']];
  T.WAVE_EXTRAS.inferno = [[0, 1, 'void_orc'], [1, 2, 'void_orc_2'], [0, 0, 'winged_demoness'], [1, 0, 'crimson_hellwing'],
    [1, 1, 'runebound_abyssal_warden'], [1, 1, 'horned_blight_demon'], [1, 2, 'tartarus_crystal_golem']];

  // ---------------------------------------------------------------- SceneryDef
  const SCENERY = ['inferno_maw', 'inferno_boulder', 'inferno_tree', 'frostreach_building', 'frostreach_boulder'];
  const LANDMARKS = { inferno: [['inferno_maw', 6, 0, 124, 0, 4.5]], frost: [['frostreach_building', 14, -69, 124, Math.PI * 0.5, 4.5]] };
  const SCATTER_R = { inferno_boulder: 1.4, inferno_tree: 1.0, frostreach_boulder: 1.4 };
  const FUSED_MODELS = ['void_god', 'void_god_2', 'void_god_3', 'void_god_4', 'orc_dagger', 'rune_scarred_warlord', 'crystalhorn_colossus', 'horned_garden_horror', 'stormfire_empress', 'forest_guardians_scribe', 'voidfang_revenant', 'eclipse_valkyrie', 'abyssal_mire_leviathan', 'frostfire_colossus_1210', 'hydra_fire_golem', 'verdant_void_colossus', 'infernal_crystal_warlord', 'frostfire_hydra_titan', 'crimson_valkyrie', 'frostfallen_valkyrie', 'emberthorn_warden', 'voidwing_archmage', 'infernal_warlord', 'frostbound_warlord', 'voidhorn_warlord', 'verdant_rift_demon', 'doomtusk_warbridge']; // + the Orc Dagger relic (ItemDef.model_path)
  // Dec 12: Misty's own ice / crystal scenery (Godot MistySceneryDef; inferno_tree is in SCENERY)
  const MISTY_SCENERY = ['ice_shards_1212', 'ice_mosaic_1212', 'ice_cluster_1212', 'frostfire_crystals_1212', 'molten_crystal_burst_1212', 'ice_formation'];
  for (const m of [...Object.values(NEW).map((e) => e.model), ...SCENERY, ...FUSED_MODELS, ...MISTY_SCENERY]) if (!T.MODELS.includes(m)) T.MODELS.push(m);

  // ---------------------------------------------------------------- Godot Sfx._render (same code, same constants) for positional streams
  const RATE = 22050;
  function render(seconds, fill) {
    const n = Math.floor(seconds * RATE) + 1, b = new Float32Array(n);
    const rnd = Math.random;
    const wave = (k, ph) => { const p = ((ph % 1) + 1) % 1; return k === 'saw' ? p * 2 - 1 : k === 'square' ? (p < 0.5 ? 1 : -1) : k === 'tri' ? 4 * Math.abs(p - 0.5) - 1 : Math.sin(p * TAU); };
    const osc = (k, f0, f1, dur, vol, delay = 0) => { const s = Math.floor(delay * RATE), m = Math.floor(dur * RATE), fe = Math.max(20, f1); let ph = 0; for (let i = 0; i < m; i++) { const idx = s + i; if (idx >= n) break; const t = i / m; ph += f0 * Math.pow(fe / f0, t) / RATE; b[idx] += wave(k, ph) * vol * Math.pow(0.001, t); } };
    const noise = (dur, vol, mode, cut, delay = 0) => { const s = Math.floor(delay * RATE), m = Math.floor(dur * RATE), a = 1 - Math.exp(-TAU * cut / RATE); let lp = 0, lp2 = 0; for (let i = 0; i < m; i++) { const idx = s + i; if (idx >= n) break; const x = rnd() * 2 - 1; lp += a * (x - lp); let y = lp; if (mode === 'hp') y = x - lp; else if (mode === 'bp') { lp2 += a * ((x - lp) - lp2); y = lp2 * 2; } b[idx] += y * vol * Math.pow(0.001, i / m); } };
    fill(osc, noise);
    for (let i = 0; i < n; i++) b[i] = Math.round(clamp(Math.tanh(b[i] * 1.4), -1, 1) * 32000) / 32768; // Sfx._wav: tanh(x*1.4) -> s16 * 32000
    return b;
  }
  const STREAMS = {
    skitter: () => render(0.26, (o, n) => { for (let i = 0; i < 4; i++) { n(0.022, 0.22, 'bp', 3200 + 450 * i, i * 0.05); o('tri', 1900 - 150 * i, 900, 0.018, 0.08, i * 0.05); } }),
    stomp: () => render(0.34, (o, n) => { o('sine', 110, 38, 0.24, 0.55); n(0.14, 0.32, 'lp', 420); o('tri', 70, 30, 0.16, 0.2, 0.02); }),
    heel_step: () => render(0.18, (o, n) => { n(0.03, 0.2, 'bp', 2400); o('tri', 900, 420, 0.05, 0.12); o('sine', 160, 90, 0.08, 0.18, 0.005); }),
    wingbeat: () => render(0.42, (o, n) => { o('sine', 74, 46, 0.3, 0.42); n(0.34, 0.26, 'lp', 620, 0.02); n(0.16, 0.08, 'bp', 1500, 0.06); }),
    armor_step: () => render(0.3, (o, n) => { o('sine', 110, 45, 0.16, 0.5); n(0.12, 0.2, 'lp', 700); n(0.05, 0.28, 'bp', 2400, 0.01); o('tri', 1500, 900, 0.06, 0.07, 0.012); }),
    slam: () => render(0.75, (o, n) => { o('sine', 90, 25, 0.6, 0.7); n(0.7, 0.6, 'lp', 300); o('square', 60, 30, 0.3, 0.15); }),
    hit_big: () => render(0.3, (o, n) => { o('square', 220, 60, 0.08, 0.18); n(0.09, 0.35, 'lp', 2600); o('sine', 90, 40, 0.12, 0.3); n(0.25, 0.3, 'bp', 900); o('saw', 140, 30, 0.25, 0.15); }),
  };
  const BUF = {}; let bufCtx = null;
  function buffer(name) {
    const s = FX() && FX().sfx; if (!s || !s.ctx || !STREAMS[name]) return null;
    if (bufCtx !== s.ctx) { bufCtx = s.ctx; for (const k in BUF) delete BUF[k]; }
    if (!BUF[name]) { const a = STREAMS[name](); const ab = s.ctx.createBuffer(1, a.length, RATE); ab.getChannelData(0).set(a); BUF[name] = ab; }
    return BUF[name];
  }
  // Godot Sfx defaults: sfx_db -4, pitch jitter +-8%. The bundle's synth sits ~10 dB under a full-scale Godot buffer, so Godot buffers go in
  // at -4 dB plus that offset to keep the same balance against the rest of the web mix.
  const WEB_TRIM_DB = -10;
  function playBuffer(name, db = -4, pitch = 1) {
    const s = FX() && FX().sfx; const b = buffer(name); if (!b || !s || !s.ctx || s.ctx.state !== 'running' || s.muted) return null;
    const src = s.ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = pitch;
    const g = s.ctx.createGain(); g.gain.value = db2lin(db + WEB_TRIM_DB); src.connect(g); g.connect(s.sfx || s.master); src.start(); return src;
  }
  // 'hit_big' (Godot Sfx) is not in the bundle's synth: route it to the Godot buffer.
  let sfxWrapped = false;
  function wrapSfx() {
    const s = FX() && FX().sfx; if (!s || sfxWrapped) return; sfxWrapped = true;
    const orig = s.play.bind(s);
    s.play = function (name, t) { if (name === 'hit_big') { playBuffer('hit_big', -4, 1 + (Math.random() * 0.16 - 0.08)); return; } return orig(name, t); };
  }

  // ---------------------------------------------------------------- procedural rig (Godot ModelRig, CREATURE)
  const PROC = ['Idle', 'Walk', 'Run', 'Move', 'Attack', 'ChillTouch', 'Hit', 'HitReact', 'Death', 'Spawn', 'Open', 'Roar', 'Dive', 'Slam', 'Soar', 'Channel'];
  function setupRig(o, d, tune, windup) {
    const m = o.root.children[0]; if (!m) return null;
    const G = o.root.constructor, holder = new G(), piv = new G();
    o.root.remove(m); piv.add(m); holder.add(piv); o.root.add(holder);
    holder.position.y = (d.offY || 0) + (d.hover || 0);
    if (d.parts) for (const n of d.parts) { const p = m.getObjectByName(n); if (p) { p.position.x += d.shift[0]; p.position.y += d.shift[1]; p.position.z += d.shift[2]; } }
    const R = Object.assign({}, RIG, tune || {});
    const p = { v919: 1, kind: 'creature', m, piv, holder, R, clip: '', t: 0, len: 0, once: !1, clock: Math.random() * TAU, wind: windup || 0.6, veins: [], vE: [0, 0], vRate: 2,
      last: null, stepT: 0, stepSrc: null, lp: o.root.position.clone() };
    o.__tp = p;
    o.has = (n) => PROC.includes(n);
    o.play = function (n, { once = !1 } = {}) {
      const q = this.__tp; if (q.clip === n && !once && !q.once) return q.len;
      q.clip = n; q.t = 0; q.once = once; if (once) q.last = n;
      const r = q.R;
      q.len = n === 'Attack' || n === 'ChillTouch' ? q.wind + 0.45 : n === 'Hit' || n === 'HitReact' ? 0.25 : n === 'Death' ? r.death_time : n === 'Spawn' ? r.spawn_time : n === 'Open' ? r.open_time : n === 'Roar' ? r.roar_time : n === 'Dive' ? r.dive_time : n === 'Slam' ? r.slam_time : n === 'Soar' ? r.soar_time : n === 'Channel' ? r.channel_time : 0;
      return q.len;
    };
    return p;
  }
  function addGlow(o, g) {
    const PL = FX() && FX().T && FX().T.PL; if (!PL) return;
    const l = new PL(g.color, g.energy * LIGHT_K, g.range, 1.5); l.castShadow = false; l.position.set(g.at[0], g.at[1], g.at[2]); o.__tp.holder.add(l); o.__tp.glow = l;
  }
  function enableVeins(o, v) {
    const p = o.__tp, C = FX().T.Color;
    for (const q of o.mats || []) { if (!q.map) continue; q.emissive = new C(v.color); q.emissiveMap = q.map; q.emissiveIntensity = v.energy[0]; q.userData.baseEm = q.emissive.clone(); p.veins.push(q); }
    p.vE = v.energy; p.vRate = v.rate;
  }
  function enable919(o) {
    const d = o.def; if (!d || !o.root || !o.root.children[0]) return;
    if (o.anims && Object.keys(o.anims).length) return;
    const p = setupRig(o, d, d.tune, d.windup); if (!p) return;
    if (d.glow) addGlow(o, d.glow);
    if (d.vein) enableVeins(o, d.vein);
  }
  function rigTick(o, dt) {
    const p = o.__tp, R = p.R; p.clock += dt; p.t += dt;
    if (p.once && p.t >= p.len && p.clip !== 'Death') o.play('Idle');
    let px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, s = 1, sy = 1, snap = !1;
    const k = clamp(p.t / Math.max(p.len, 0.001), 0, 1);
    switch (p.clip) {
      case 'Walk': case 'Run': case 'Move': py = Math.abs(Math.sin(p.clock * R.walk_rate)) * R.walk_bob; rz = Math.sin(p.clock * R.walk_rate) * R.walk_roll; rx = R.walk_lean; break;
      case 'Attack': case 'ChillTouch': {
        const w = clamp(p.t / Math.max(p.wind, 0.01), 0, 1);
        if (p.t < p.wind) { rx = -R.attack_lean_back * ease(w, 0.5); py = w * R.attack_rise; }
        else { const f = clamp((p.t - p.wind) / 0.45, 0, 1); rx = f > 0.25 ? lerp(R.attack_lunge, 0, f) : lerp(-R.attack_lean_back, R.attack_lunge, f / 0.25); pz = R.attack_lunge_dist * (1 - f); }
        snap = !0; break; }
      case 'Roar': { const rear = Math.sin(clamp(k / 0.45, 0, 1) * Math.PI * 0.5), slam = clamp((k - 0.7) / 0.3, 0, 1);
        rx = -R.roar_rear * rear * (1 - slam) + R.attack_lunge * 0.5 * Math.sin(slam * Math.PI); s = 1 + R.roar_swell * rear * (1 - slam); py = rear * 0.05; snap = !0; break; }
      case 'Dive': { const climb = ease(clamp(k / 0.5, 0, 1), 0.5), drop = clamp((k - 0.5) / 0.3, 0, 1), back = clamp((k - 0.8) / 0.2, 0, 1);
        py = R.dive_height * climb * (1 - drop); pz = R.dive_reach * drop * (1 - back); rx = -R.dive_pitch * 0.4 * climb * (1 - drop) + R.dive_pitch * drop * (1 - back); snap = !0; break; }
      case 'Slam': { const up = Math.sin(clamp(k / 0.55, 0, 1) * Math.PI * 0.5), crash = clamp((k - 0.55) / 0.15, 0, 1), rest = clamp((k - 0.7) / 0.3, 0, 1);
        rx = -R.slam_rear * up * (1 - crash) + R.attack_lunge * crash * (1 - rest); py = 0.08 * up * (1 - crash);
        const sq = R.slam_squash * crash * (1 - rest); s = 1 + sq * 0.5; sy = (1 + R.roar_swell * up * (1 - crash) - sq) / s; snap = !0; break; }
      case 'Soar': { const lift = Math.sin(k * Math.PI); py = R.soar_height * ease(lift, 0.6); rz = Math.sin(k * TAU * 2) * R.soar_sway * lift; rx = -0.12 * lift; snap = !0; break; }
      case 'Channel': { const hold = Math.sin(k * Math.PI); py = R.channel_lift * hold; ry = Math.sin(k * TAU) * 0.5; s = 1 + R.channel_swell * hold; snap = !0; break; }
      case 'Hit': case 'HitReact': rx = -R.hit_jolt * (1 - k); snap = !0; break;
      case 'Death': rx = -R.death_tip * ease(k, 0.4); py = -0.1 * k; snap = !0; break;
      case 'Spawn': py = lerp(-0.6, 0, ease(k, 0.3)); s = lerp(0.6, 1, ease(k, 0.3)); snap = !0; break;
      default: sy = 1 + Math.sin(p.clock * 2.2) * R.idle_breathe; rz = Math.sin(p.clock * 1.1) * 0.025;
    }
    // vein pulse (ModelRig._update_veins)
    if (p.veins.length) {
      let e = lerp(p.vE[0], p.vE[1], 0.5 + 0.5 * Math.sin(p.clock * p.vRate));
      if ((p.clip === 'Attack' || p.clip === 'ChillTouch') && p.t < p.wind) e = lerp(e, p.vE[1] * (1 + R.vein_windup_flare), clamp(p.t / Math.max(p.wind, 0.01), 0, 1));
      else if (p.clip === 'Death') e = lerp(e, 0, clamp(p.t / Math.max(p.len, 0.001), 0, 1));
      for (const q of p.veins) q.emissiveIntensity = e;
    }
    const w = snap ? 1 : 1 - Math.exp(-dt * 12), v = p.piv;
    v.position.x += (px - v.position.x) * w; v.position.y += (py - v.position.y) * w; v.position.z += (pz - v.position.z) * w;
    v.rotation.x += (rx - v.rotation.x) * w; v.rotation.y += (ry - v.rotation.y) * w; v.rotation.z += (rz - v.rotation.z) * w;
    v.scale.x += (s - v.scale.x) * w; v.scale.y += (s * sy - v.scale.y) * w; v.scale.z += (s - v.scale.z) * w;
  }

  // ---------------------------------------------------------------- footsteps (Enemy._update_steps + AudioStreamPlayer3D)
  const STEP = { volume_db: -6, unit_size: 6, max_distance: 30, height: 0.5, pitch_spread: 0.05, min_speed: 0.6, shake_range: 14, max_db: 3 };
  function listener() { const f = FX(); const c = f && f.cam; if (!c || !c.pos) return null; const look = c.look || c.pos; return { pos: c.pos, fx: look.x - c.pos.x, fz: look.z - c.pos.z }; }
  function stepTick(o, dt) {
    const p = o.__tp, d = o.def, r = o.root.position;
    const vx = (r.x - p.lp.x) / Math.max(dt, 1e-4), vz = (r.z - p.lp.z) / Math.max(dt, 1e-4); p.lp.copy(r);
    p.stepT -= dt;
    if (!o.alive || Math.hypot(vx, vz) < STEP.min_speed || p.stepT > 0) return;
    if (!d.step && !(d.stepShake > 0)) return;
    p.stepT = d.stepI || 0.28;
    p.stepTry = (p.stepTry || 0) + 1;
    if (d.step) {
      const s = FX() && FX().sfx, b = buffer(d.step), L = listener();
      p.stepWhy = !s ? 'nosfx' : !s.ctx ? 'noctx' : s.ctx.state !== 'running' ? s.ctx.state : s.muted ? 'muted' : !b ? 'nobuf' : !L ? 'nolistener' : 'ok';
      if (s && s.ctx && s.ctx.state === 'running' && !s.muted && b && L) {
        const dx = r.x - L.pos.x, dy = (r.y + (d.hover || 0) + (d.offY || 0) + STEP.height) - L.pos.y, dz = r.z - L.pos.z, dist = Math.hypot(dx, dy, dz);
        p.stepDist = dist;
        if (dist <= STEP.max_distance) {
          const att = Math.min(STEP.max_db, 20 * Math.log10(1 / (dist / STEP.unit_size + 1e-5)));
          if (p.stepSrc) { try { p.stepSrc.stop(); } catch (_) {} }
          const src = s.ctx.createBufferSource(); src.buffer = b;
          src.playbackRate.value = (d.stepPitch || 1) * (1 + (Math.random() * 2 - 1) * STEP.pitch_spread);
          const g = s.ctx.createGain(); g.gain.value = db2lin(STEP.volume_db + (d.stepGain || 0) + att + WEB_TRIM_DB);
          const pan = s.ctx.createStereoPanner(); const fl = Math.hypot(L.fx, L.fz) || 1, rxv = -L.fz / fl, rzv = L.fx / fl, hl = Math.hypot(dx, dz) || 1;
          pan.pan.value = clamp((dx * rxv + dz * rzv) / hl, -1, 1);
          src.connect(g); g.connect(pan); pan.connect(s.sfx || s.master); src.start(); p.stepSrc = src; p.stepN = (p.stepN || 0) + 1;
        }
      }
    }
    if (d.stepShake > 0) { const h = FX().hero(); if (h) { const near = clamp(1 - Math.hypot(r.x - h.root.position.x, r.z - h.root.position.z) / STEP.shake_range, 0, 1); if (near > 0) FX().shake(d.stepShake * near); } }
  }

  T.__rig = setupRig;
  // ---------------------------------------------------------------- TVtripo hooks
  const origEnable = T.enable, origTick = T.tick, origRealm = T.realm;
  T.enable = function (o, kind, windup, tint) { wrapSfx(); if (o && o.def && o.def.v919 && kind === 'creature') return enable919(o); return origEnable(o, kind, windup, tint); };
  T.tick = function (o, dt) { const p = o.__tp; if (p && p.skel) { if (o.isBoss && window.TVfg) TVfg.tick(o, dt); return; } if (p && p.v919) { rigTick(o, dt); if (p.kind === 'creature' && !o.isBoss) stepTick(o, dt); if (o.isBoss && window.TVfg) TVfg.tick(o, dt); return; } return origTick(o, dt); };
  // Enemy._strike extras (bundle hook in the windup -> strike branch, before the elite slam)
  T.strike = function (r) {
    const d = r.def; if (!d || !d.v919) return; const s = FX().sfx;
    if (d.swing) s.play(d.swing);
    if (d.strikeShake > 0) FX().shake(d.strikeShake);
    if (d.strikeSfx && !d.elite) s.play(d.strikeSfx);
  };

  // ---------------------------------------------------------------- scenery placement (exact Godot transforms, see SCENERY_PLACED)
  // Dumped from Godot (Arena.build(realm, open) on void-all-merge-1203): [model, x, y, z, yaw, uniform scale] of each GLB root.
  const PLACED = window.__TV919_SCENERY || {};
  function place(P, key, x, y, z, yaw, sc, cast) {
    const t3 = window.TV3, g = t3 && t3.re && t3.re[key]; if (!g) return null;
    const m = (t3.clone || ((s) => s.clone(true)))(g.scene);
    m.position.set(x, y, z); m.rotation.set(0, yaw, 0); m.scale.setScalar(sc);
    m.userData.tv919 = key;
    m.traverse((q) => { if (q.isMesh) { q.castShadow = !!cast; q.receiveShadow = !0; } });
    P.add(m); return m;
  }
  const RING = Q.get('arena') === '1';
  T.realm = function (e, c) {
    origRealm(e, c);
    // Arena._build_backdrops: classic ring only (the overworld has its own copy below)
    const ringOnly = RING || !(e === 'frost' || e === 'inferno');
    if (!ringOnly) return;
    for (const it of PLACED[e + '_ring'] || []) place(c.P, it[0], it[1], it[2], it[3], it[4], it[5], !1);
  };
  window.TVscenery = {
    version: '9.19.0', models: SCENERY, landmarks: LANDMARKS, placed: PLACED,
    // Overworld._build_new_scenery (void913-world.js calls this after its own build)
    world(e, P, W) {
      const out = [];
      const WKx = window.TVwk; // v12.16 enlarged map: move this realm's fixed placements once
      if (WKx && WKx.K !== 1 && !this.__wk) {
        this.__wk = {};
      }
      if (WKx && WKx.K !== 1 && this.__wk && !this.__wk[e]) {
        this.__wk[e] = 1;
        for (const lm of LANDMARKS[e] || []) { lm[2] = WKx.g1(lm[2]); lm[3] = WKx.g1(lm[3]); }
        if (e === 'inferno') for (const it of PLACED.inferno_open || []) { it[1] = WKx.g1(it[1]); it[3] = WKx.g1(it[3]); }
      }
      for (const it of PLACED[e + '_open'] || []) {
        const m = place(P, it[0], it[1], it[2], it[3], it[4], it[5], !1); if (!m) continue; out.push(m);
        const lm = (LANDMARKS[e] || []).find((l) => l[0] === it[0]);
        if (lm) { if (lm[5] > 0) W.addCircle(lm[2], lm[3], lm[5]); W.occ && W.occ(m); W.far.push({ o: m, x: lm[2], z: lm[3], d: 180 }); }
        else { W.addCircle(it[1], it[3], SCATTER_R[it[0]] || 1); W.far.push({ o: m, x: it[1], z: it[3], d: 120 }); }
      }
      return out;
    },
  };
})();

// ---------------------------------------------------------------- Void Draw fused god rotation (FusedGodRoster + VoidRunVariability)
(function () {
  'use strict';
  const TAU = Math.PI * 2, Q = new URLSearchParams(location.search), FX = () => window.TVfx;
  const hex = (r, g, b) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
  const LIGHT_K = 8 / 1.55;
  // BossDef.TRIPLE_FUSION_NAME / FusedGodRoster.GODS (names are Godot's placeholders, one data place each)
  const TRIPLE_FUSION_NAME = 'THE FUSED VOID GOD';
  const GODS = [
    { key: 'void_god_1', name: '', model: 'void_god', unit: 6.45, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.690196, 0.439216, 1.0), enemy: 'void_god', encounter: 'void_god',
      role: '', lore: '', moves: [], anims: {}, phase_titles: [] },
    { key: 'void_god_2', name: 'MOLTHAR THE CINDERHEART', model: 'void_god_2', unit: 6.45, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(1.0, 0.42, 0.12), enemy: 'void_god_2', encounter: 'void_god_2',
      role: 'Burn attrition', lore: "A lava giant chained in the Void's furnace. The chains melted long ago; it still drags them, and everything it touches burns.",
      moves: ['slam', 'volley', 'line', 'nova', 'stomp'], anims: { slam: 'Slam', volley: 'Attack', line: 'Attack', nova: 'Roar', stomp: 'Slam' }, phase_titles: ['MOLTEN CORE', 'MELTDOWN'] },
    { key: 'void_god_3', name: 'KRAGGOTH THE BASALT MAW', model: 'void_god_3', unit: 6.55, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.35, 0.75, 1.0), enemy: 'void_god_3', encounter: 'void_god_3',
      role: 'Armoured freezer', lore: 'A mountain of black basalt and blue rime that the Void cracked open to make a gate. The gate learned to walk.',
      moves: ['slam', 'charge', 'stomp', 'sweep', 'line'], anims: { slam: 'Slam', charge: 'Attack', stomp: 'Slam', sweep: 'Attack', line: 'Attack' }, phase_titles: ['THE MAW WAKES', 'AVALANCHE'] },
    { key: 'void_god_4', name: 'VAELTHRAX THE SKYRENDER', model: 'void_god_4', unit: 7.0, hp: 0.9, scale: 1.0, speed: 1.15, color: hex(0.55, 0.85, 0.3), enemy: 'void_god_4', encounter: 'void_god_4',
      role: 'Mire ambusher', lore: 'A horned demon that hunts above the ash-clouds. You hear its wings once, right before it lands.',
      moves: ['blink', 'volley', 'sweep', 'ring', 'slam'], anims: { blink: 'Channel', volley: 'Attack', sweep: 'Attack', ring: 'Channel', slam: 'Slam' }, phase_titles: ['BLIGHTSPAWN', 'PESTILENCE'] },
    { key: 'void_god_5', name: 'ORVANE THE SEALKEEPER', model: 'runebound_abyssal_warden', unit: 6.0, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.62, 0.38, 1.0), enemy: 'void_god_5', encounter: 'void_god_5',
      role: 'Void-shackle warden (shield phases)', lore: 'The first Warden, keeper of the seals that hold the Void shut. Break a seal and it only grows stronger.',
      moves: ['ring', 'triple', 'nova', 'slam', 'line'], anims: { ring: 'Channel', triple: 'Channel', nova: 'Roar', slam: 'Slam', line: 'Attack' }, phase_titles: ['FIRST SHACKLE BROKEN', 'LAST SHACKLE BROKEN'] },
    // THE CONVERGENCE draw pool (Godot FusedGodRoster rows 6-17, Misty's Meshy fused gods): rigged GLBs with their own clips. Not in the Void Draw rotation (ROT).
    { key: 'void_god_6', name: "RUNE SCARRED WARLORD", model: 'rune_scarred_warlord', unit: 2.95, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(1.0, 0.45, 0.15), enemy: 'void_god_6', encounter: 'void_god_6',
      role: 'Melee bruiser', lore: '[LORE PENDING — Misty]', moves: ['slam', 'charge', 'stomp', 'sweep', 'line'], anims: { slam: 'Attack', charge: 'Attack', stomp: 'Attack', sweep: 'Attack', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_7', name: "CRYSTALHORN COLOSSUS", model: 'crystalhorn_colossus', unit: 3.4, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(0.35, 0.85, 1.0), enemy: 'void_god_7', encounter: 'void_god_7',
      role: 'Frost slammer', lore: '[LORE PENDING — Misty]', moves: ['slam', 'stomp', 'sweep', 'nova', 'line'], anims: { slam: 'Attack', stomp: 'Attack', sweep: 'Attack', nova: 'Cast', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_8', name: "THE HORNED GARDEN HORROR", model: 'horned_garden_horror', unit: 3.4, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.45, 1.0, 0.35), enemy: 'void_god_8', encounter: 'void_god_8',
      role: 'Venom brute', lore: '[LORE PENDING — Misty]', moves: ['charge', 'slam', 'sweep', 'volley', 'stomp'], anims: { charge: 'Attack', slam: 'Attack', sweep: 'Attack', volley: 'Cast', stomp: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_9', name: "STORMFIRE EMPRESS", model: 'stormfire_empress', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.1, color: hex(1.0, 0.35, 0.75), enemy: 'void_god_9', encounter: 'void_god_9',
      role: 'Storm caster', lore: '[LORE PENDING — Misty]', moves: ['volley', 'ring', 'nova', 'blink', 'line'], anims: { volley: 'Cast', ring: 'Cast', nova: 'Cast', blink: 'Cast', line: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_10', name: "THE FOREST GUARDIAN'S SCRIBE", model: 'forest_guardians_scribe', unit: 3.3, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(0.7, 0.9, 0.3), enemy: 'void_god_10', encounter: 'void_god_10',
      role: 'Slow caster', lore: '[LORE PENDING — Misty]', moves: ['nova', 'ring', 'line', 'slam', 'volley'], anims: { nova: 'Cast', ring: 'Cast', line: 'Cast', slam: 'Attack', volley: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_11', name: "VOIDFANG REVENANT", model: 'voidfang_revenant', unit: 3.6, hp: 1.0, scale: 1.0, speed: 1.2, color: hex(0.7, 0.3, 1.0), enemy: 'void_god_11', encounter: 'void_god_11',
      role: 'Fast pouncer', lore: '[LORE PENDING — Misty]', moves: ['charge', 'blink', 'slam', 'sweep', 'stomp'], anims: { charge: 'Attack', blink: 'Attack', slam: 'Attack', sweep: 'Attack', stomp: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_12', name: "ECLIPSE VALKYRIE", model: 'eclipse_valkyrie', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.15, color: hex(0.55, 0.5, 1.0), enemy: 'void_god_12', encounter: 'void_god_12',
      role: 'Aerial striker', lore: '[LORE PENDING — Misty]', moves: ['blink', 'sweep', 'volley', 'ring', 'slam'], anims: { blink: 'Attack', sweep: 'Attack', volley: 'Cast', ring: 'Cast', slam: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_13', name: "ABYSSAL MIRE LEVIATHAN", model: 'abyssal_mire_leviathan', unit: 3.3, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.2, 0.85, 0.7), enemy: 'void_god_13', encounter: 'void_god_13',
      role: 'Coiling bruiser', lore: '[LORE PENDING — Misty]', moves: ['sweep', 'slam', 'line', 'nova', 'charge'], anims: { sweep: 'Attack', slam: 'Attack', line: 'Cast', nova: 'Cast', charge: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_14', name: "FROSTFIRE COLOSSUS", model: 'frostfire_colossus_1210', unit: 3.5, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(0.6, 0.85, 1.0), enemy: 'void_god_14', encounter: 'void_god_14',
      role: 'Frost and fire bruiser', lore: '[LORE PENDING — Misty]', moves: ['slam', 'stomp', 'line', 'sweep', 'nova'], anims: { slam: 'Attack', stomp: 'Attack', line: 'Cast', sweep: 'Attack', nova: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_15', name: "HYDRA FIRE GOLEM", model: 'hydra_fire_golem', unit: 3.45, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(1.0, 0.4, 0.1), enemy: 'void_god_15', encounter: 'void_god_15',
      role: 'Burn attrition', lore: '[LORE PENDING — Misty]', moves: ['slam', 'volley', 'line', 'nova', 'stomp'], anims: { slam: 'Attack', volley: 'Cast', line: 'Cast', nova: 'Cast', stomp: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_16', name: "VERDANT VOID COLOSSUS", model: 'verdant_void_colossus', unit: 3.4, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(0.4, 1.0, 0.5), enemy: 'void_god_16', encounter: 'void_god_16',
      role: 'Armoured stunner', lore: '[LORE PENDING — Misty]', moves: ['slam', 'charge', 'stomp', 'sweep', 'line'], anims: { slam: 'Attack', charge: 'Attack', stomp: 'Attack', sweep: 'Attack', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_17', name: "INFERNAL CRYSTAL WARLORD", model: 'infernal_crystal_warlord', unit: 4.0, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(1.0, 0.3, 0.25), enemy: 'void_god_17', encounter: 'void_god_17',
      role: 'Crystal bruiser', lore: '[LORE PENDING — Misty]', moves: ['slam', 'charge', 'line', 'sweep', 'stomp'], anims: { slam: 'Attack', charge: 'Attack', line: 'Cast', sweep: 'Attack', stomp: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    // Frostfire Hydra Titan (Misty's 13th fused god, Dec 11): three dragon heads on neck chains with Mouth_Mid / Mouth_L / Mouth_R sockets that breathe (BREATH below).
    { key: 'void_god_18', name: "FROSTFIRE HYDRA TITAN", model: 'frostfire_hydra_titan', unit: 3.5, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.45, 0.75, 1.0), enemy: 'void_god_18', encounter: 'void_god_18',
      role: 'Three-headed breather', lore: '[LORE PENDING — Misty]', moves: ['breath', 'roar', 'slam', 'line', 'stomp'], anims: { breath: 'Breath', roar: 'Roar', slam: 'Attack', line: 'Cast', stomp: 'Attack' }, phase_titles: [], rigged: true, breath: true, intro: 'Roar', phase_anims: ['Roar', 'Roar'] },
    // Dec 12: nine more of Misty's fused gods (Godot FusedGodRoster rows 19-27). Colour / role are placeholders; lore pending.
    { key: 'void_god_19', name: "CRIMSON VALKYRIE", model: 'crimson_valkyrie', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.15, color: hex(0.85, 0.15, 0.2), enemy: 'void_god_19', encounter: 'void_god_19',
      role: 'Aerial striker', lore: '[LORE PENDING — Misty]', moves: ['blink', 'sweep', 'volley', 'ring', 'slam'], anims: { blink: 'Attack', sweep: 'Attack', volley: 'Cast', ring: 'Cast', slam: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_20', name: "FROSTFALLEN VALKYRIE", model: 'frostfallen_valkyrie', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.1, color: hex(0.5, 0.85, 1.0), enemy: 'void_god_20', encounter: 'void_god_20',
      role: 'Frost striker', lore: '[LORE PENDING — Misty]', moves: ['blink', 'sweep', 'nova', 'volley', 'slam'], anims: { blink: 'Attack', sweep: 'Attack', nova: 'Cast', volley: 'Cast', slam: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_21', name: "EMBERTHORN WARDEN", model: 'emberthorn_warden', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(1.0, 0.5, 0.2), enemy: 'void_god_21', encounter: 'void_god_21',
      role: 'Ember warden', lore: '[LORE PENDING — Misty]', moves: ['slam', 'ring', 'line', 'sweep', 'stomp'], anims: { slam: 'Attack', ring: 'Cast', line: 'Cast', sweep: 'Attack', stomp: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_22', name: "VOIDWING ARCHMAGE", model: 'voidwing_archmage', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.05, color: hex(0.65, 0.3, 1.0), enemy: 'void_god_22', encounter: 'void_god_22',
      role: 'Void caster', lore: '[LORE PENDING — Misty]', moves: ['volley', 'ring', 'nova', 'blink', 'line'], anims: { volley: 'Cast', ring: 'Cast', nova: 'Cast', blink: 'Cast', line: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_23', name: "INFERNAL WARLORD", model: 'infernal_warlord', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(1.0, 0.35, 0.15), enemy: 'void_god_23', encounter: 'void_god_23',
      role: 'Melee bruiser', lore: '[LORE PENDING — Misty]', moves: ['slam', 'charge', 'stomp', 'sweep', 'line'], anims: { slam: 'Attack', charge: 'Attack', stomp: 'Attack', sweep: 'Attack', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_24', name: "FROSTBOUND WARLORD", model: 'frostbound_warlord', unit: 3.0, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(0.45, 0.85, 1.0), enemy: 'void_god_24', encounter: 'void_god_24',
      role: 'Frost slammer', lore: '[LORE PENDING — Misty]', moves: ['slam', 'stomp', 'sweep', 'nova', 'line'], anims: { slam: 'Attack', stomp: 'Attack', sweep: 'Attack', nova: 'Cast', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_25', name: "VOIDHORN WARLORD", model: 'voidhorn_warlord', unit: 3.0, hp: 1.0, scale: 1.0, speed: 1.0, color: hex(0.6, 0.25, 0.95), enemy: 'void_god_25', encounter: 'void_god_25',
      role: 'Armoured bruiser', lore: '[LORE PENDING — Misty]', moves: ['slam', 'charge', 'sweep', 'stomp', 'line'], anims: { slam: 'Attack', charge: 'Attack', sweep: 'Attack', stomp: 'Attack', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_26', name: "VERDANT RIFT DEMON", model: 'verdant_rift_demon', unit: 3.4, hp: 1.0, scale: 1.0, speed: 0.95, color: hex(0.45, 0.95, 0.35), enemy: 'void_god_26', encounter: 'void_god_26',
      role: 'Venom brute', lore: '[LORE PENDING — Misty]', moves: ['charge', 'slam', 'sweep', 'volley', 'stomp'], anims: { charge: 'Attack', slam: 'Attack', sweep: 'Attack', volley: 'Cast', stomp: 'Attack' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
    { key: 'void_god_27', name: "DOOMTUSK WARBRIDGE", model: 'doomtusk_warbridge', unit: 3.6, hp: 1.0, scale: 1.0, speed: 0.9, color: hex(0.6, 0.2, 0.2), enemy: 'void_god_27', encounter: 'void_god_27',
      role: 'Siege charger', lore: '[LORE PENDING — Misty]', moves: ['charge', 'stomp', 'slam', 'sweep', 'line'], anims: { charge: 'Attack', stomp: 'Attack', slam: 'Attack', sweep: 'Attack', line: 'Cast' }, phase_titles: [], rigged: true, intro: 'Cast', phase_anims: ['Cast', 'Cast'] },
  ];
  // VoidRunVariability @export: triple_hp_multiplier, triple_scale_multiplier, void_glow_color, rotation_enabled
  const CFG = { triple_hp: 1.5625, triple_scale: 1.21, glow: hex(0.65, 0.16, 1.0), rotation: true };
  // Boss @export (Procedural body + Void glow + Harp glow)
  const BOSS = { walk_rate: 2.6, walk_bob: 0.12, walk_roll: 0.025, walk_lean: 0.05, idle_breathe: 0.012, attack_lean_back: 0.12, attack_lunge: 0.2,
    hit_jolt: 0.05, death_tip: 1.2, death_time: 1.6, roar_rear: 0.14, void_glow_energy: 2.4, void_glow_range: 9.0, harp_pulse_amount: 0.35, harp_pulse_rate: 2.4, windup: 0.7 };
  // Godot BossDef.get_def numbers for the three parents (golem is the body)
  const PARENT = {
    golem: { hp: 1400, scale: 1, speed: 2.4, radius: 2, moves: ['slam', 'charge', 'line', 'volley', 'nova', 'stomp'] },
    lyra: { hp: 1100, moves: ['ring', 'volley', 'blink', 'line', 'triple', 'nova'] },
    colossus: { hp: 1200, radius: 2, moves: ['slam', 'line', 'stomp', 'nova', 'sweep'] },
  };
  // user://void_save.cfg [progress] fused_god_next / fused_god_last
  const KEY_NEXT = 'tvFusedGodNext', KEY_LAST = 'tvFusedGodLast';
  const ROT = 5; // FusedGodRoster.ROTATION_COUNT: the Void Draw rotation is the first five rows; the rest are the Convergence draw pool
  const wrap = (i) => ((i % ROT) + ROT) % ROT;
  const valid = (i) => (i >= 0 && i < GODS.length ? i : wrap(i)); // FusedGodRoster.valid_index
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : parseInt(v, 10); } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, String(v)); } catch (_) {} } };
  const godName = (i) => GODS[valid(i)].name || TRIPLE_FUSION_NAME;
  const fusedIndexFlag = () => { const n = parseInt(Q.get('fused-index') || '0', 10); return n < 1 ? -1 : wrap(n - 1); };
  const R = { current: -1, arrivals: [] };
  function nextIndex() { return wrap(ls.get(KEY_NEXT, 0) | 0); }
  function lastIndex() { return ls.get(KEY_LAST, -1); }
  function arrive(forced = -1) {
    const idx = forced >= 0 ? valid(forced) : nextIndex();
    if (forced < 0) { ls.set(KEY_NEXT, wrap(idx + 1)); ls.set(KEY_LAST, idx); }
    R.current = idx; R.arrivals.push(idx); return idx;
  }
  function triple() {
    const g = PARENT.golem, moves = g.moves.slice();
    for (const src of [PARENT.colossus, PARENT.lyra]) for (const m of src.moves) if (!moves.includes(m)) moves.push(m);
    const anim = {}; for (const m of moves) anim[m] = 'Attack';
    const scale = g.scale * CFG.triple_scale;
    return { id: 'colossus+golem+lyra', key: 'colossus+golem+lyra', name: TRIPLE_FUSION_NAME, model: 'void_god', unit: 6.45, parents: ['golem', 'lyra', 'colossus'],
      hp: Math.round(Math.max(g.hp, PARENT.lyra.hp, PARENT.colossus.hp) * CFG.triple_hp), bscale: scale, radius: Math.max(g.radius, PARENT.colossus.radius) * scale,
      speed: g.speed, moves, anim, phaseTitles: [], walk: 'Walk', intro: 'Roar', death: 'Death', phase: ['Roar', 'Roar'], stunAnim: 'Hit', color: GODS[0].color, glow: CFG.glow,
      realm: 'inferno', speaker: 'golem', windup: BOSS.windup };
  }
  function build(index) {
    const i = valid(index), f = triple(); f.fusedIndex = i;
    if (i > 0) {
      const r = GODS[i];
      Object.assign(f, { key: r.key, id: r.key, name: godName(i), model: r.model, unit: r.unit, parents: [], hp: Math.round(f.hp * r.hp), bscale: f.bscale * r.scale,
        speed: f.speed * r.speed, color: r.color });
      if (r.moves.length) { f.moves = r.moves.slice(); const a = {}; for (const m of f.moves) a[m] = r.anims[m] || 'Attack'; f.anim = a; }
      f.phaseTitles = r.phase_titles.slice();
      f.radius = Math.max(PARENT.golem.radius, PARENT.colossus.radius) * f.bscale;
      if (r.rigged) { f.rigged = true; f.breath = !!r.breath; f.intro = r.intro; f.phase = r.phase_anims.slice(); } // BossDef.fused_god: rigged clips, no procedural motion
    }
    f.scale = f.bscale * f.unit; // Boss.setup_boss: model_scale = boss.scale * boss.model_unit
    return f;
  }
  function pick(a, b) {
    const forced = fusedIndexFlag();
    if (forced >= 0) return build(arrive(forced));
    if (Q.has('triple-fusion')) return build(arrive(0));
    if (CFG.rotation && !Q.has('pair-fusion')) return build(arrive());
    return FX().fuse(a, b);
  }
  // Boss.setup_boss for a fused god: procedural body, VoidHalo, VoidGlow (bundle hook right after nt())
  function boss(r, t) {
    if (!t || t.fusedIndex == null || !window.TVtripo || !TVtripo.__rig) return;
    const p = t.rigged ? { kind: 'boss', skel: 1, clock: 0 } : TVtripo.__rig(r, {}, BOSS, t.windup || BOSS.windup); if (!p) return;
    if (t.rigged) r.__tp = p; // rigged GLB: the bundle's AnimationMixer plays its clips; TVtripo.tick only spins the halo
    p.kind = 'boss';
    const T3 = FX().T, s = Math.max(1, t.bscale);
    const halo = new T3.G(); const ring = new T3.Mesh(new T3.Torus(2.4, 0.08, 8, 64), new T3.Basic({ color: new T3.Color(t.glow).multiplyScalar(2.2) }));
    ring.rotation.x = Math.PI / 2; halo.add(ring); halo.scale.set(s, 0.35 * s, s); halo.position.y = 0.1; r.root.add(halo); p.halo = halo;
    const gl = new T3.PL(t.glow, BOSS.void_glow_energy * LIGHT_K, BOSS.void_glow_range, 1.5); gl.position.set(0, 1.2, 0); r.root.add(gl); p.voidGlow = gl;
    p.triple = (t.parents || []).length >= 3;
    if (t.breath) p.hydra = hydraInit(r, t);
    t.fused = t.fused || { id: 'void-draw-rotation' }; // BossDef.is_fusion(): fusion reward / loot
    r.play('Idle');
  }
  function tick(o, dt) {
    const p = o.__tp; if (!p || p.kind !== 'boss') return;
    p.clock = (p.clock || 0) + dt;
    if (p.hydra) hydraStep(o, p.hydra, dt);
    if (p.halo) p.halo.rotation.y += dt;
    if (p.voidGlow && p.triple) p.voidGlow.intensity = BOSS.void_glow_energy * LIGHT_K * (1 + Math.sin(p.clock * BOSS.harp_pulse_rate) * BOSS.harp_pulse_amount);
  }

  // ---- Frostfire Hydra Titan breath + roar (mirrors Godot Boss "Hydra breath" / "Hydra roar" @exports and BreathFx).
  // Edit BREATH.mid / .left / .right ("fire" | "steam" | "water") to swap which mouth breathes what.
  const BREATH = { mid: 'fire', left: 'steam', right: 'water', windup: 1.0, stream_time: 1.2, fan: 0.42, lane_length: 26.0, lane_width: 2.4,
    fire_damage: 30.0, steam_damage: 20.0, water_damage: 20.0, roar_ring_damage: 14.0, roar_ring_radius: 16.0 };
  // BreathFx @export_group Stream / Colours (particles_per_second is trimmed to what a pooled-mesh sprite can afford on the web)
  const BFX = { pps: 120, lifetime: 1.1, muzzle_speed: 5.5, spread_deg: 9.0, puff_start: 0.22, puff_end: 0.75 };
  const ELEM = {
    fire: { stops: [[0, 1.0, 0.92, 0.55, 1.0], [0.35, 1.0, 0.42, 0.08, 0.85], [1, 0.55, 0.08, 0.02, 0.0]], gravity: 1.2, damping: 0, additive: true },
    steam: { stops: [[0, 0.92, 0.97, 1.0, 0.75], [1, 0.75, 0.82, 0.9, 0.0]], gravity: 2.0, damping: 1.5, additive: false },
    water: { stops: [[0, 0.55, 0.85, 1.0, 0.95], [1, 0.15, 0.4, 0.85, 0.0]], gravity: -6.0, damping: 0, additive: false } };
  const SOCKETS = [['Mouth_Mid', 'MouthTip_Mid', 'mid'], ['Mouth_L', 'MouthTip_L', 'left'], ['Mouth_R', 'MouthTip_R', 'right']];
  const elemOf = (slot) => (ELEM[BREATH[slot]] ? BREATH[slot] : 'fire');
  const dmgOf = (el) => (el === 'steam' ? BREATH.steam_damage : el === 'water' ? BREATH.water_damage : BREATH.fire_damage);
  let QUAD = null;
  function hydraInit(r, t) {
    const streams = [];
    for (const [m, tip, slot] of SOCKETS) {
      const a = r.root.getObjectByName(m), b = r.root.getObjectByName(tip);
      if (a && b) streams.push({ mouth: a, tip: b, slot, pool: [], acc: 0 });
    }
    return { streams, t: null, sc: t.scale, count: streams.length, emitting: false, last: '', live: 0 };
  }
  function mouthPose(S, T3) {
    S.mouth.updateWorldMatrix(true, false); S.tip.updateWorldMatrix(true, false);
    const a = new T3.V3(), b = new T3.V3(); S.mouth.getWorldPosition(a); S.tip.getWorldPosition(b);
    const d = b.clone().sub(a); return { pos: a, dir: d.lengthSq() > 1e-6 ? d.normalize() : new T3.V3(0, 0, 1) };
  }
  function grad(stops, u) {
    for (let i = 1; i < stops.length; i++) if (u <= stops[i][0]) { const a = stops[i - 1], b = stops[i], k = (u - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k, a[4] + (b[4] - a[4]) * k]; }
    const l = stops[stops.length - 1]; return [l[1], l[2], l[3], l[4]];
  }
  function spawn(S, H, T3, el) {
    const P = mouthPose(S, T3), E = ELEM[el]; if (!QUAD) QUAD = new T3.Circle(0.5, 12);
    let q = S.pool.find((x) => !x.alive);
    if (!q) { const mat = new T3.Basic({ map: FX().snowMat.map, transparent: true, depthWrite: false, blending: 1 }); const mesh = new T3.Mesh(QUAD, mat); mesh.frustumCulled = false; mesh.visible = false; FX().scene.add(mesh);
      q = { mesh, mat, vel: new T3.V3(), alive: false, age: 0, life: 1, size: 1, el }; S.pool.push(q); }
    const sc = H.sc, ang = Math.random() * BFX.spread_deg * Math.PI / 180, az = Math.random() * Math.PI * 2;
    const up = Math.abs(P.dir.y) < 0.95 ? new T3.V3(0, 1, 0) : new T3.V3(1, 0, 0), u = new T3.V3().crossVectors(up, P.dir).normalize(), w = new T3.V3().crossVectors(P.dir, u);
    const dir = P.dir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(u, Math.sin(ang) * Math.cos(az)).addScaledVector(w, Math.sin(ang) * Math.sin(az));
    q.vel.copy(dir).multiplyScalar(BFX.muzzle_speed * sc * (0.8 + Math.random() * 0.4));
    const rr = 0.1 * sc, o = new T3.V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * rr);
    q.mesh.position.copy(P.pos).add(o); q.alive = true; q.age = 0; q.el = el; q.life = BFX.lifetime * (0.8 + Math.random() * 0.2);
    q.size = (BFX.puff_start + (BFX.puff_end - BFX.puff_start) * Math.random()) * sc; q.mat.blending = E.additive ? 2 : 1; q.mesh.visible = true;
  }
  function hydraStep(o, H, dt) {
    const T3 = FX().T, cam = window.TV3 && TV3.f, alive = o.alive !== false;
    if (H.t != null) {
      H.t += dt;
      H.emitting = alive && H.t >= Math.max(0, BREATH.windup - 0.35) && H.t < BREATH.windup + BREATH.stream_time;
      if (!alive || H.t >= BREATH.windup + BREATH.stream_time) { H.t = null; H.emitting = false; }
    } else H.emitting = false;
    let live = 0;
    for (const S of H.streams) {
      const el = elemOf(S.slot), E = ELEM[el];
      if (H.emitting) { S.acc += BFX.pps * dt; while (S.acc >= 1) { S.acc -= 1; spawn(S, H, T3, el); } } else S.acc = 0;
      for (const q of S.pool) {
        if (!q.alive) continue;
        q.age += dt; const u = q.age / q.life;
        if (u >= 1) { q.alive = false; q.mesh.visible = false; continue; }
        const e = ELEM[q.el]; q.vel.y += e.gravity * H.sc * dt; if (e.damping) q.vel.multiplyScalar(Math.max(0, 1 - e.damping * dt));
        q.mesh.position.addScaledVector(q.vel, dt);
        const c = grad(e.stops, u), s = q.size * (0.35 + 0.65 * u);
        q.mat.color.setRGB(c[0], c[1], c[2]); q.mat.opacity = c[3]; q.mesh.scale.set(s, s, 1); if (cam) q.mesh.quaternion.copy(cam.quaternion);
        live++;
      }
    }
    H.live = live;
  }
  // Bundle hook (rt() start): the breath telegraphs three lanes, the roar sends a ring. api = { He: line telegraph, Ue: ring telegraph }.
  function onMove(e, n, api) {
    const d = e && e.def; if (!d || !d.breath) return;
    const H = e.__tp && e.__tp.hydra; e.__last = n; if (!H) return;
    const T3 = FX().T, a = e.root.position, hero = FX().hero().root.position, l = hero.clone().sub(a).setY(0).normalize();
    if (n === 'breath') {
      const ang = [0, BREATH.fan, -BREATH.fan], slots = ['mid', 'left', 'right'];
      for (let i = 0; i < 3; i++) api.He(a, l.clone().applyAxisAngle(new T3.V3(0, 1, 0), ang[i]), BREATH.lane_length, BREATH.lane_width, BREATH.windup, dmgOf(elemOf(slots[i])), d.color);
      FX().sfx.play('telegraph'); H.t = 0;
    } else if (n === 'roar') {
      FX().sfx.play('roar'); FX().shake(0.5); api.Ue(a.clone(), BREATH.roar_ring_radius, 10, BREATH.roar_ring_damage, d.color);
    }
  }
  function hydraDebug(o) {
    const H = o && o.__tp && o.__tp.hydra; if (!H) return null; const T3 = FX().T;
    return { count: H.count, emitting: H.emitting, live: H.live, last: o.__last || '',
      streams: H.streams.map((S) => { const P = mouthPose(S, T3); return { slot: S.slot, element: elemOf(S.slot), pos: P.pos.toArray(), dir: P.dir.toArray() }; }) };
  }
  function reset() { try { localStorage.removeItem(KEY_NEXT); localStorage.removeItem(KEY_LAST); } catch (_) {} }
  window.TVfg = { version: '9.19.0', GODS, role: (i) => GODS[valid(i)].role, lore: (i) => GODS[valid(i)].lore, CFG, BOSS, TRIPLE_FUSION_NAME, KEY_NEXT, KEY_LAST, state: R, godName, nextIndex, lastIndex, arrive, build, pick, boss, tick, onMove, hydraDebug, BREATH, BFX, reset, count: () => ROT, total: () => GODS.length, valid, ROT };
})();

// ---------------------------------------------------------------- recorded music (Godot Sfx.FILE_SONGS "fight", fade_out_music, set_music_paused)
(function () {
  'use strict';
  const db2lin = (d) => Math.pow(10, d / 20);
  // Sfx.FILE_SONGS: volume_db is added on top of the music bed level (the bundle's music bus plays the beds at unity).
  const FILE_SONGS = { fight: { urls: ['./audio/Void_MUS_fight_v001.ogg', './audio/Void_MUS_fight_v001.m4a'], loop: true, loop_offset: 8.264, volume_db: -7.0 } };
  const XFADE = 1.2; // Sfx._crossfade_to tween
  const base = (() => { try { return new URL('../', document.currentScript ? document.currentScript.src : location.href); } catch (_) { return new URL('./', location.href); } })();
  const M = { cache: {}, loading: {}, cur: null, paused: false, wanted: '' };
  async function load(song, ctx) {
    if (M.cache[song]) return M.cache[song];
    if (!M.loading[song]) M.loading[song] = (async () => {
      for (const u of FILE_SONGS[song].urls) {
        try { const r = await fetch(new URL(u, base)); if (!r.ok) continue; const ab = await r.arrayBuffer(); const b = await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)); M.cache[song] = b; return b; } catch (_) {}
      }
      console.warn('[TVmusic] missing music file for', song); return null;
    })();
    return M.loading[song];
  }
  function stopFile(s, sec) {
    const c = M.cur; if (!c) return; M.cur = null; const t = s.ctx.currentTime;
    c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0, t + sec);
    try { c.src.stop(t + sec + 0.05); } catch (_) {}
  }
  function install(s) {
    if (s.__tv919music) return; s.__tv919music = 1;
    const orig = s.playMusic.bind(s);
    s.playMusic = function (t) {
      if (!this.ctx || this.current === t) return;
      if (!FILE_SONGS[t]) { if (M.cur) stopFile(this, XFADE); return orig(t); }
      // fade the procedural bed like the bundle does, then start the recorded track
      const ctx = this.ctx, now = ctx.currentTime;
      if (this.current && this.tracks[this.current]) { const e = this.tracks[this.current]; e.out.gain.cancelScheduledValues(now); e.out.gain.setValueAtTime(e.out.gain.value, now); e.out.gain.linearRampToValueAtTime(0, now + XFADE); e.stopAt = now + XFADE + 0.1; }
      if (M.cur) stopFile(this, XFADE);
      this.current = t; M.wanted = t;
      load(t, ctx).then((buf) => {
        if (!buf || M.wanted !== t || this.current !== t) return;
        const d = FILE_SONGS[t], src = ctx.createBufferSource(), g = ctx.createGain(), at = ctx.currentTime;
        src.buffer = buf; src.loop = d.loop; src.loopStart = d.loop_offset; src.loopEnd = buf.duration;
        g.gain.setValueAtTime(db2lin(-40), at); g.gain.linearRampToValueAtTime(db2lin(d.volume_db), at + XFADE);
        src.connect(g); g.connect(this.music); src.playbackRate.value = M.paused ? 0 : 1; src.start(at);
        M.cur = { song: t, src, g };
      });
    };
    // Sfx.fade_out_music: short fade to silence; the next playMusic starts the following bed
    s.fadeOutMusic = function (sec = 0.45) {
      if (!this.ctx) return; const now = this.ctx.currentTime; M.wanted = '';
      for (const k in this.tracks) { const e = this.tracks[k]; e.out.gain.cancelScheduledValues(now); e.out.gain.setValueAtTime(e.out.gain.value, now); e.out.gain.linearRampToValueAtTime(0, now + Math.max(sec, 0.01)); e.stopAt = now + sec + 0.05; }
      if (M.cur) stopFile(this, Math.max(sec, 0.01));
      this.current = null;
    };
  }
  // Sfx.set_music_paused (pause menu): the recorded bed freezes in place; the procedural beds are held silent.
  function paused(on) {
    M.paused = !!on; const s = window.TVfx && TVfx.sfx; if (!s || !s.ctx) return;
    if (M.cur) M.cur.src.playbackRate.setValueAtTime(on ? 0 : 1, s.ctx.currentTime);
    if (s.music) { const t = s.ctx.currentTime; if (on && s.music.gain.value > 0) s.__musicGain = s.music.gain.value; s.music.gain.cancelScheduledValues(t); s.music.gain.setValueAtTime(on ? 0 : (s.__musicGain || 0.42), t); }
  }
  const iv = setInterval(() => { const s = window.TVfx && TVfx.sfx; if (s && s.playMusic) { install(s); clearInterval(iv); } }, 50);
  window.TVmusic = { FILE_SONGS, state: M, paused, preload: () => { const s = window.TVfx && TVfx.sfx; return s && s.ctx ? load('fight', s.ctx) : null; } };
})();

// ---------------------------------------------------------------- Found Loot (Godot FoundLootPanel + Hud.found_loot_button)
(function () {
  'use strict';
  const X = () => window.TVx, FX = () => window.TVfx;
  const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
  // FoundLootPanel @export "Preview"
  const CFG = { preview_size: 280, preview_spin: 0.7, preview_fov: 28, backdrop: '#0a0d12' };
  const DIR_K = 2 / 1.5, AMB_K = 0.6 / 0.35; // Godot light energy -> the web realm lights (void sun 1.5 -> 2, ambient .35 -> .6)
  const F = { open: false, selected: '', clock: 0, btn: null, el: null, r: null };
  function css() {
    const st = document.createElement('style');
    st.textContent = `#vfLootBtn{pointer-events:auto;min-width:160px;min-height:44px;padding:8px 16px;font:700 15px/1 Georgia,serif;letter-spacing:2px;color:#f4f4f8;background:rgba(10,6,18,.78);border:1px solid #3dff6a;box-shadow:0 0 14px rgba(61,255,106,.35);cursor:pointer;touch-action:manipulation;display:none}
#vfLootBtn:hover{background:rgba(13,36,20,.9)}
#vfLoot{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;font-family:Georgia,serif}
#vfLoot.show{display:flex}
#vfLoot .dim{position:absolute;inset:0;background:rgba(0,0,0,.45)}
#vfLoot .card{position:relative;width:820px;height:460px;max-width:96vw;max-height:94vh;box-sizing:border-box;padding:18px 22px;background:rgba(18,20,31,.96);border:2px solid rgba(61,255,107,.7);border-radius:8px;display:flex;gap:22px;color:#c0c0c8}
#vfLoot .left{width:260px;display:flex;flex-direction:column;gap:10px}
#vfLoot h2{margin:0;font-size:26px;letter-spacing:6px;color:#3dff6b;text-align:left}
#vfLoot .hint{font-size:13px}
#vfLoot .list{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
#vfLoot button{min-height:40px;width:240px;font:700 15px var(--tvSerif, Georgia),serif;color:#f4f4f8;background:rgba(10,6,18,.78);border:1px solid #b873ff;cursor:pointer}
#vfLoot button.sel{border-color:#3dff6a}
#vfLoot .right{flex:1;display:flex;flex-direction:column;gap:8px;min-width:0}
#vfLoot .head{display:flex;gap:12px;align-items:center}
#vfLoot .head img{width:72px;height:72px;object-fit:contain}
#vfLoot .nm{font-size:24px;color:#f4f4f8}
#vfLoot .tg{font-size:14px;color:#3dff6b}
#vfLoot .ds{font-size:15px;flex:1}
#vfLoot canvas{align-self:center;width:${CFG.preview_size}px;height:${CFG.preview_size}px}`;
    document.head.appendChild(st);
  }
  function build() {
    if (F.el) return; css();
    const el = document.createElement('div'); el.id = 'vfLoot';
    el.innerHTML = '<div class="dim"></div><div class="card"><div class="left"><h2>FOUND LOOT</h2><div class="hint">Collected relics. They do not replace a hero\'s weapon.</div><div class="list"></div><button type="button" class="close">Close</button></div>' +
      '<div class="right"><div class="head"><img alt=""><div><div class="nm"></div><div class="tg"></div></div></div><div class="ds"></div><canvas></canvas></div></div>';
    document.body.appendChild(el); F.el = el;
    el.querySelector('.dim').addEventListener('pointerdown', close);
    el.querySelector('.close').addEventListener('click', close);
    addEventListener('keydown', (e) => { if (F.open && e.code === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } }, true);
  }
  function hudButton() {
    if (F.btn) return; const box = document.getElementById('vmHud'); if (!box) return;
    if (!F.el) css();
    const b = document.createElement('button'); b.id = 'vfLootBtn'; b.type = 'button'; b.textContent = 'Found Loot';
    b.addEventListener('click', (e) => { e.preventDefault(); open(''); });
    b.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    const shop = document.getElementById('vmShopBtn'); shop && shop.nextSibling ? box.insertBefore(b, shop.nextSibling) : box.appendChild(b);
    F.btn = b; refresh();
  }
  const owned = () => (X() && X().ownedRelics ? X().ownedRelics() : []);
  function refresh() { if (F.btn) F.btn.style.display = owned().length ? 'inline-block' : 'none'; }
  // preview world (FoundLootPanel._build_preview_world)
  function preview() {
    if (F.r) return F.r; const T = FX() && FX().T; if (!T || !T.Renderer) return null;
    const canvas = F.el.querySelector('canvas'), n = CFG.preview_size;
    const ren = new T.Renderer({ canvas, antialias: true }); ren.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); ren.setSize(n, n, false);
    const sc = new T.Scene(); sc.background = new T.Color(CFG.backdrop);
    const amb = new T.HL(new T.Color(0.55, 0.7, 0.55), new T.Color(0.55, 0.7, 0.55), 0.9 * AMB_K); sc.add(amb);
    const dl = (deg, e, c) => { const l = new T.DL(c || 0xffffff, e * DIR_K); const x = deg[0] * Math.PI / 180, y = deg[1] * Math.PI / 180; l.position.set(Math.sin(y) * Math.cos(x), -Math.sin(x), Math.cos(y) * Math.cos(x)).multiplyScalar(10); sc.add(l); return l; };
    dl([-40, 35], 1.4); dl([20, -120], 0.35, new T.Color(0.4, 1.0, 0.55));
    const cam = new T.PCam(CFG.preview_fov, 1, 0.01, 100);
    F.r = { ren, sc, cam, model: null }; return F.r;
  }
  function mount(d) {
    const r = preview(); if (!r) return;
    if (r.model) { r.sc.remove(r.model); r.model = null; }
    const g = window.TV3 && TV3.re && TV3.re[d.model]; if (!g) return;
    const m = (TV3.clone || ((s) => s.clone(true)))(g.scene); m.scale.setScalar(d.scale); r.sc.add(m); r.model = m;
    const T = FX().T, box = new T.Box3().setFromObject(m), c = new T.V3(), sz = new T.V3(); box.getCenter(c); box.getSize(sz);
    const span = Math.max(sz.y, sz.x, sz.z) * 1.25, dist = span * 0.5 / Math.tan(CFG.preview_fov * Math.PI / 360);
    r.cam.position.set(c.x + dist * 0.55, c.y + span * 0.15, c.z + dist); r.cam.lookAt(c); F.clock = 0.4;
  }
  function show(id) {
    F.selected = id; const it = id && X().items[id];
    const q = (s) => F.el.querySelector(s);
    F.el.querySelectorAll('.list button').forEach((b) => b.classList.toggle('sel', b.dataset.id === id));
    if (!it) { q('.nm').textContent = ''; q('.tg').textContent = ''; q('.ds').textContent = ''; q('.head img').removeAttribute('src'); if (F.r && F.r.model) { F.r.sc.remove(F.r.model); F.r.model = null; } return; }
    q('.nm').textContent = it.name;
    q('.tg').textContent = RARITY[it.rarity].toUpperCase() + (it.placeholder ? '  ·  PLACEHOLDER NAME' : ''); q('.tg').style.color = it.col;
    q('.ds').textContent = it.desc; if (it.icon) q('.head img').src = it.icon; else q('.head img').removeAttribute('src');
    mount(it);
  }
  function open(id) {
    build(); const ids = owned(), list = F.el.querySelector('.list'); list.innerHTML = '';
    if (!ids.length) { const e = document.createElement('div'); e.textContent = 'No relics found yet.'; e.style.fontSize = '15px'; list.appendChild(e); }
    for (const k of ids) { const b = document.createElement('button'); b.type = 'button'; b.textContent = X().items[k].name; b.dataset.id = k; b.addEventListener('click', () => show(k)); list.appendChild(b); }
    if (!id || !ids.includes(id)) id = ids[0] || '';
    F.el.classList.add('show'); F.open = true; show(id);
  }
  function close() { if (!F.el) return; F.el.classList.remove('show'); F.open = false; }
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
    if (!F.btn) hudButton();
    if (!F.open || !F.r || !F.r.model) return;
    F.clock += dt; F.r.model.rotation.y = F.clock * CFG.preview_spin; F.r.ren.render(F.r.sc, F.r.cam);
  }
  requestAnimationFrame(frame);
  window.TVfound = { cfg: CFG, state: F, open, close, refresh, isOpen: () => F.open, picked(id) { hudButton(); if (F.btn) F.btn.style.display = 'inline-block'; open(id); } };
})();

// ---- Hero Select live 3D preview (Godot hero_preview.gd + hero_select.gd art block) ----
// 270 px art area on a plain dark backdrop (0.03,0.03,0.05); own scene; idle loop; 3/4 turn
// (yaw 18 deg); camera fov 28, frame margin 1.12 on the model's top; key light (-30,25) 1.1,
// rim (-15,200) PINK_HI 0.8, ambient (0.85,0.88,1.0) 0.55, filmic. Portrait stays as fallback
// when the model is missing. Varga carries his daggers; the Druid gets the 0.35 cyan tint.
(() => {
  const FX = () => window.TVfx;
  const CFG = { height_px: 270, yaw_degrees: 18, camera_fov: 28, frame_margin: 1.12, spin_speed: 0,
    backdrop: [0.03, 0.03, 0.05], amb: [0.85, 0.88, 1.0], amb_e: 0.55, key: [-30, 25], key_e: 1.1,
    rim: [-15, 200], rim_e: 0.8, rim_c: [1.0, 0.302, 0.651], scale: { archer: 1.02, orc: 2.015, druid: 2.015 }, tint: { druid: [0.25, 0.85, 1.0] }, tint_k: 0.35 };
  const DIR_K = 2 / 1.5, AMB_K = 0.6 / 0.35;
  const P = { cards: [], ready: false };
  function build() {
    const f = FX(), T = f && f.T; if (!T || !T.Renderer || !window.TV3 || !TV3.model) return false;
    const cards = document.querySelectorAll('#heroSelect .hero[data-hero]'); if (!cards.length) return false;
    for (const card of cards) {
      if (card.querySelector('.heroPreview')) continue;
      const hero = card.dataset.hero, rig = TV3.model(hero, CFG.scale[hero] || 1);
      if (!rig || !rig.mixer) continue; // model missing -> keep the portrait (Godot fallback)
      const img = card.querySelector('img');
      const art = document.createElement('div'); art.className = 'heroPreview';
      art.style.cssText = `position:relative;width:100%;height:${CFG.height_px}px;overflow:hidden;background:rgb(${CFG.backdrop.map((v) => Math.round(v * 255)).join(',')});pointer-events:none`;
      const canvas = document.createElement('canvas'); canvas.style.cssText = 'display:block;width:100%;height:100%';
      art.appendChild(canvas);
      if (img) { img.style.display = 'none'; img.after(art); } else card.prepend(art);
      const ren = new T.Renderer({ canvas, antialias: true, alpha: true }); ren.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      ren.setClearColor(0x000000, 0); ren.toneMapping = 2 /* Reinhard ~ Godot filmic shoulder */; ren.outputColorSpace = 'srgb';
      const sc = new T.Scene();
      const ac = new T.Color(CFG.amb[0], CFG.amb[1], CFG.amb[2]);
      sc.add(new T.HL(ac, ac, CFG.amb_e * AMB_K));
      const dl = (deg, e, c) => { const l = new T.DL(c || 0xffffff, e * DIR_K); const x = deg[0] * Math.PI / 180, y = deg[1] * Math.PI / 180; l.position.set(Math.sin(y) * Math.cos(x), -Math.sin(x), Math.cos(y) * Math.cos(x)).multiplyScalar(10); sc.add(l); return l; };
      dl(CFG.key, CFG.key_e); dl(CFG.rim, CFG.rim_e, new T.Color(CFG.rim_c[0], CFG.rim_c[1], CFG.rim_c[2]));
      const pivot = new T.G(); sc.add(pivot); pivot.add(rig.root); pivot.rotation.y = CFG.yaw_degrees * Math.PI / 180;
      const tint = CFG.tint[hero];
      if (tint) for (const m of rig.mats) if (m.emissive) { m.emissive.setRGB(tint[0] * CFG.tint_k, tint[1] * CFG.tint_k, tint[2] * CFG.tint_k); m.userData.baseEm = m.emissive.clone(); }
      if (hero === 'orc' && window.TVx && TVx.dressVarga) { rig.hero = 'orc'; try { TVx.dressVarga(rig); } catch (_) {} rig.hero = undefined; }
      rig.play('Idle'); rig.mixer.update(0);
      rig.root.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(rig.root, true); const height = Math.max(box.max.y, 1);
      const cam = new T.PCam(CFG.camera_fov, 1, 0.01, 200);
      const dist = height * 0.5 * CFG.frame_margin / Math.tan(CFG.camera_fov * Math.PI / 360);
      cam.position.set(0, height * 0.5, dist); cam.lookAt(0, height * 0.5, 0);
      P.cards.push({ hero, card, art, ren, sc, cam, rig, pivot, height, dist });
    }
    P.ready = true; return true;
  }
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
    const hs = document.getElementById('heroSelect');
    if (!hs || hs.classList.contains('hidden') || !hs.offsetParent && getComputedStyle(hs).display === 'none') return;
    if (!P.ready || P.cards.length < hs.querySelectorAll('.hero[data-hero]').length) build();
    for (const c of P.cards) {
      const w = c.art.clientWidth, h = c.art.clientHeight; if (!w || !h) continue;
      const cv = c.ren.domElement; if (cv.__w !== w || cv.__h !== h) { c.ren.setSize(w, h, false); c.cam.aspect = w / h; c.cam.updateProjectionMatrix(); cv.__w = w; cv.__h = h; }
      c.rig.mixer.update(dt); if (CFG.spin_speed) c.pivot.rotation.y += CFG.spin_speed * dt;
      c.ren.render(c.sc, c.cam);
    }
  }
  requestAnimationFrame(frame);
  // UiKit.spaced(display_name.to_upper()): "LYRIEL" -> "L Y R I E L" (desktop layout only, like hero919.css)
  const spaceNames = () => { if (!matchMedia('(min-width: 1000px) and (min-height: 640px)').matches) return;
    for (const h of document.querySelectorAll('#heroSelect .hero[data-hero] h3')) { if (h.dataset.spaced) continue; h.dataset.name = h.textContent; h.textContent = h.textContent.toUpperCase().split('').join(' '); h.dataset.spaced = '1'; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', spaceNames); else spaceNames();
  window.TVheroPreview = { cfg: CFG, state: P, build };
})();

// ---- Camera shake (Godot camera_rig.gd: trauma^2 x FastNoiseLite jitter, roll, timed shake) ----
// FastNoiseLite defaults as Godot's resource (OpenSimplex2S, seed 0, FBm 5 octaves, lacunarity 2, gain 0.5) at
// frequency 2.5, sampled at clock*60 on rows 1..4. max_shake_offset 0.55, max_shake_roll 0.035, decay 1.8.
(() => {
  const CFG = { max_shake_offset: 0.55, max_shake_roll: 0.035, trauma_decay: 1.8, frequency: 2.5 };
  const S = { clock: 0, timedMag: 0, timedLeft: 0, timedDur: 0, noise: null };
  function noise() {
    if (S.noise || !window.FastNoiseLite) return S.noise; const N = window.FastNoiseLite, n = new N(0);
    n.SetNoiseType(N.NoiseType.OpenSimplex2S); n.SetFrequency(CFG.frequency); n.SetFractalType(N.FractalType.FBm);
    n.SetFractalOctaves(5); n.SetFractalLacunarity(2); n.SetFractalGain(0.5); n.SetFractalWeightedStrength(0);
    return (S.noise = n);
  }
  function timed(mag, dur) { S.timedMag = mag; S.timedDur = Math.max(dur, 0.001); S.timedLeft = S.timedDur; }
  function apply(cam, B, L, dt) {
    const n = noise(); S.clock += dt;
    const shake = L.trauma * L.trauma; let tm = 0;
    if (S.timedLeft > 0) { tm = S.timedMag * (S.timedLeft / S.timedDur); S.timedLeft = Math.max(0, S.timedLeft - dt); }
    const amp = CFG.max_shake_offset * shake + tm, c = S.clock * 60;
    if (amp > 0 && n) { cam.position.x += n.GetNoise(c, 1) * amp; cam.position.y += n.GetNoise(c, 2) * amp; cam.position.z += n.GetNoise(c, 3) * amp; }
    if (cam.position.distanceToSquared(B.look) > 1e-10) cam.lookAt(B.look);
    const roll = n ? n.GetNoise(c, 4) * (CFG.max_shake_roll * shake + tm * 0.04) : 0;
    if (roll) cam.rotateZ(-roll); // rotate_object_local(Vector3.FORWARD = -Z, roll)
    if (Math.abs(cam.fov - B.fov) > 0.01) { cam.fov = B.fov; cam.updateProjectionMatrix(); }
    L.trauma = Math.max(0, L.trauma - dt * CFG.trauma_decay);
  }
  window.TVshake = { cfg: CFG, state: S, apply, timed };
})();

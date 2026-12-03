// Dark Logic Studios — The Void web v9.17.0: the gods' voices + reveal / signature stings (mirrors Godot scripts/audio/god_voices.gd and
// Sfx.play_sting / duck_music, Godot 328bb26). All synthesized in the browser (no audio files, no words): muffled voice-like syllables.
//   (a) a quiet non-positional BED under the realm music: one murmur per god (own timbre, own pan, low-passed). Trapped gods plead, urgency
//       (rate + level) rising with run time and arena progress; a freed god's voice settles (slower, lower, calmer).
//   (b) the crate's own god muttering from the crate (positional, louder as the hero approaches) and cut dead at the open,
//   (c) the god's reveal sting (also on the signature swap), with the realm music ducked under it.
// The bed ducks under dialogue / cutscenes and briefly under heavy hits (hit-stop) and follows the master mute.
(function () {
  'use strict';
  const FX = () => window.TVfx;
  const RATE = 11025, STING_RATE = 22050;
  // Godot GodDef.TABLE[*].voice / .sting (verbatim)
  const GOD = {
    ymir:    { voice: { f0: 82.0,  syl_rate: 6.5, gap: 0.45, breath: 0.55, rough: 0.0,  vibrato: 0.0,  stutter: 0.7,  pan: -0.55, bright: 0.35 }, sting: { kind: 'ice',  root: 523.25 } },
    ullr:    { voice: { f0: 108.0, syl_rate: 4.2, gap: 0.3,  breath: 0.25, rough: 0.15, vibrato: 0.0,  stutter: 0.0,  pan: -0.2,  bright: 0.5 },  sting: { kind: 'ice',  root: 392.0 } },
    pele:    { voice: { f0: 196.0, syl_rate: 5.0, gap: 0.25, breath: 0.3,  rough: 0.1,  vibrato: 0.6,  stutter: 0.35, pan: 0.2,   bright: 0.55 }, sting: { kind: 'fire', root: 130.81 } },
    sekhmet: { voice: { f0: 168.0, syl_rate: 3.6, gap: 0.35, breath: 0.2,  rough: 0.55, vibrato: 0.15, stutter: 0.0,  pan: 0.55,  bright: 0.4 },  sting: { kind: 'fire', root: 174.61 } },
  };
  const CFG = {
    bed_db: -30.0, urgency_db: 7.0, settled_db: -36.0, dialogue_duck_db: -14.0, combat_duck_db: -5.0, combat_duck_time: 0.35, bed_lowpass_hz: 1500.0, fade_rate: 4.0,
    urgency_base: 0.15, urgency_ramp_seconds: 600.0, urgency_progress_weight: 0.6, urgency_rate: 0.28,
    crate_near_db: -6.0, crate_far_db: -24.0, crate_near: 2.5, crate_far: 16.0, crate_unit_size: 4.0, crate_max_distance: 34.0, crate_cut_time: 0.08,
    loop_seconds: 6.0, sting_db: -1.0, sting_music_duck_db: -14.0, duck_attack: 0.12, duck_hold: 1.6, duck_release: 1.2, sting_seconds: 2.6,
  };
  const VOWELS = [[730, 1090], [270, 2290], [530, 1840], [570, 840], [300, 870], [660, 1720], [440, 1020]];
  const db2lin = (d) => Math.pow(10, d / 20);
  function rng32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ---- murmur synthesis (GodVoices.render_murmur, line for line)
  function renderMurmur(voice, calm, seconds, seed) {
    const r = rng32(seed), rr = (a, b) => a + (b - a) * r();
    const f0 = voice.f0 * (calm ? 0.85 : 1), sylRate = voice.syl_rate * (calm ? 0.55 : 1), gap = voice.gap * (calm ? 0.6 : 1), breath = voice.breath * (calm ? 0.5 : 1);
    const rough = voice.rough * (calm ? 0.4 : 1), vibrato = voice.vibrato, stutter = calm ? 0 : voice.stutter, bright = voice.bright;
    const n = Math.floor(seconds * RATE), buf = new Float32Array(n), plan = [];
    let t = 0.15;
    while (t < seconds - 0.4) {
      if (r() < gap * 0.35) { t += rr(0.2, 0.6); continue; }
      if (r() < stutter * 0.3) { const k = 2 + Math.floor(r() * 2); for (let j = 0; j < k; j++) { plan.push([t, 0.07, Math.floor(r() * VOWELS.length), 1.15, 0.7]); t += 0.1; } }
      const dur = rr(0.6, 1.4) / sylRate;
      plan.push([t, dur, Math.floor(r() * VOWELS.length), rr(0.9, 1.2), rr(0.6, 1.0) * (calm ? 0.7 : 1)]);
      t += dur + rr(0, 0.08);
    }
    let phase = 0, low1 = 0, band1 = 0, low2 = 0, band2 = 0, mlp = 0, fc1 = 500, fc2 = 1500, si = 0;
    const aM = 1 - Math.exp(-2 * Math.PI * (700 + bright * 1500) * (calm ? 0.75 : 1) / RATE);
    for (let i = 0; i < n; i++) {
      const ts = i / RATE;
      while (si < plan.length - 1 && ts > plan[si][0] + plan[si][1]) si++;
      let env = 0, pm = 1, tx = fc1, ty = fc2;
      if (si < plan.length) { const st = plan[si][0], ln = plan[si][1]; if (ts >= st && ts <= st + ln) { const x = (ts - st) / ln; env = Math.sin(x * Math.PI) * plan[si][4]; pm = plan[si][3] * (1 - 0.12 * x); tx = VOWELS[plan[si][2]][0]; ty = VOWELS[plan[si][2]][1]; } }
      fc1 += (tx - fc1) * 0.004; fc2 += (ty - fc2) * 0.004;
      const f = f0 * pm * (1 + vibrato * 0.03 * Math.sin(2 * Math.PI * 5.5 * ts)) * (1 + rr(-0.015, 0.015));
      phase = (phase + f / RATE) % 1;
      let src = (phase * 2 - 1) * (1 - breath);
      src *= 1 - rough * 0.5 * (1 + Math.sin(2 * Math.PI * 31 * ts));
      src += rr(-1, 1) * breath * 1.4;
      const g1 = 2 * Math.sin(Math.PI * fc1 / RATE); low1 += g1 * band1; const high1 = src - low1 - 0.12 * band1; band1 += g1 * high1;
      const g2 = 2 * Math.sin(Math.PI * Math.min(fc2, RATE * 0.22) / RATE); low2 += g2 * band2; const high2 = src - low2 - 0.15 * band2; band2 += g2 * high2;
      const y = (band1 + band2 * 0.6) * env; mlp += aM * (y - mlp); buf[i] = mlp;
    }
    let peak = 0.0001; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(buf[i]));
    const gain = 0.8 / peak; for (let i = 0; i < n; i++) buf[i] *= gain;
    return buf;
  }

  // ---- sting synthesis (Sfx._render_sting + _osc / _swell / _noise / _noise_swell, tanh(x*1.4) like Sfx._wav)
  function renderSting(def, seed) {
    const R = STING_RATE, r = rng32(seed), n = Math.floor(CFG.sting_seconds * R) + 1, b = new Float32Array(n);
    const wave = (k, ph) => { const p = ((ph % 1) + 1) % 1; return k === 'saw' ? p * 2 - 1 : k === 'square' ? (p < 0.5 ? 1 : -1) : k === 'tri' ? 4 * Math.abs(p - 0.5) - 1 : Math.sin(p * 2 * Math.PI); };
    const osc = (k, f0, f1, dur, vol, delay = 0) => { const s = Math.floor(delay * R), m = Math.floor(dur * R), fe = Math.max(20, f1); let ph = 0; for (let i = 0; i < m; i++) { const idx = s + i; if (idx >= n) break; const t = i / m; ph += f0 * Math.pow(fe / f0, t) / R; b[idx] += wave(k, ph) * vol * Math.pow(0.001, t); } };
    const noise = (dur, vol, mode, cut, delay = 0) => { const s = Math.floor(delay * R), m = Math.floor(dur * R), a = 1 - Math.exp(-2 * Math.PI * cut / R); let lp = 0, lp2 = 0; for (let i = 0; i < m; i++) { const idx = s + i; if (idx >= n) break; const x = r() * 2 - 1; lp += a * (x - lp); let y = lp; if (mode === 'hp') y = x - lp; else if (mode === 'bp') { lp2 += a * ((x - lp) - lp2); y = lp2 * 2; } b[idx] += y * vol * Math.pow(0.001, i / m); } };
    const swell = (k, f0, f1, dur, vol, delay) => { const s = Math.floor(delay * R), m = Math.floor(dur * R); let ph = 0; for (let i = 0; i < m; i++) { const idx = s + i; if (idx >= n) break; const t = i / m; ph += f0 * Math.pow(f1 / f0, t) / R; b[idx] += wave(k, ph) * vol * t * t; } };
    const noiseSwell = (dur, vol, cut, delay, high) => { const s = Math.floor(delay * R), m = Math.floor(dur * R), a = 1 - Math.exp(-2 * Math.PI * cut / R); let lp = 0; for (let i = 0; i < m; i++) { const idx = s + i; if (idx >= n) break; const x = r() * 2 - 1; lp += a * (x - lp); const t = i / m; b[idx] += (high ? x - lp : lp) * vol * t * t; } };
    const root = def.root;
    if (def.kind === 'fire') {
      swell('saw', root * 0.5, root, 1.1, 0.16, 0); swell('saw', root * 0.75, root * 1.5, 1.1, 0.08, 0); noiseSwell(1.1, 0.35, 500, 0, false);
      osc('sine', 110, 28, 0.9, 0.7, 1.1); noise(0.7, 0.5, 'lp', 900, 1.1);
      for (const k of [1, 1.5, 2, 3]) osc('saw', root * 2 * k, root * 2 * k * 0.98, 1.4, 0.05, 1.12);
    } else {
      noiseSwell(1.0, 0.14, 7000, 0, true); swell('sine', root * 0.25, root * 0.25, 1.0, 0.12, 0);
      const steps = [1, 1.25, 1.5, 2, 2.5, 3, 4];
      steps.forEach((st, i) => { osc('sine', root * st, root * st, 1.5, 0.09, 0.55 + i * 0.07); osc('tri', root * st * 2, root * st * 2, 0.6, 0.03, 0.57 + i * 0.07); });
      osc('sine', root * 0.5, root * 0.5, 1.8, 0.18, 1.0);
    }
    for (let i = 0; i < n; i++) b[i] = Math.tanh(b[i] * 1.4);
    return b;
  }

  // ---- state
  const V = window.TVvoice = {
    version: '9.17.0', cfg: CFG, gods: GOD, active: false, progress: 0, runTime: 0, ducked: false, combatDuck: 0,
    bed: {}, plea: {}, settled: {}, stings: {}, crate: null, lastSting: '', stingCount: 0, musicDuckDb: 0, ready: false, rendered: 0,
    urgency() { return Math.min(1, Math.max(0, CFG.urgency_base + V.runTime / Math.max(CFG.urgency_ramp_seconds, 1) + V.progress * CFG.urgency_progress_weight)); },
    isSettled(gid) { return !!(V.bed[gid] && V.bed[gid].settled); },
    targetDb(gid) {
      if (!V.active || !V.bed[gid]) return -60;
      let l = V.isSettled(gid) ? CFG.settled_db : CFG.bed_db + CFG.urgency_db * V.urgency();
      if (V.ducked) l += CFG.dialogue_duck_db;
      if (V.combatDuck > 0) l += CFG.combat_duck_db;
      return l;
    },
    crateDbAt(dist) { const k = 1 - Math.min(1, Math.max(0, (dist - CFG.crate_near) / Math.max(CFG.crate_far - CFG.crate_near, 0.01))); return CFG.crate_far_db + (CFG.crate_near_db - CFG.crate_far_db) * k; },
    bump(a) { V.progress = Math.min(1, Math.max(0, V.progress + a)); },
  };
  let ctx = null, S = null;
  function audio() {
    const f = FX(); S = f && f.sfx; if (!S || !S.ctx || !S.master) return false;
    if (ctx === S.ctx && V.ready) return true;
    ctx = S.ctx; V.ready = false; V.bed = {}; V.plea = {}; V.settled = {}; V.stings = {}; V.rendered = 0;
    const mk = (a) => { const ab = ctx.createBuffer(1, a.length, RATE); ab.getChannelData(0).set(a); return ab; };
    for (const gid of Object.keys(GOD)) {
      V.plea[gid] = mk(renderMurmur(GOD[gid].voice, false, CFG.loop_seconds, hash(gid + ':plea')));
      V.settled[gid] = mk(renderMurmur(GOD[gid].voice, true, CFG.loop_seconds, hash(gid + ':settled')));
      const st = renderSting(GOD[gid].sting, hash(gid + ':sting')); const sb = ctx.createBuffer(1, st.length, STING_RATE); sb.getChannelData(0).set(st); V.stings[gid] = sb;
      V.rendered += 3;
      // bed bus: pan + low-pass (Godot GodVoice_<id> bus), then a per-god level gain into the master (so mute works)
      const g = ctx.createGain(); g.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = CFG.bed_lowpass_hz;
      const pan = ctx.createStereoPanner(); pan.pan.value = GOD[gid].voice.pan; g.connect(lp); lp.connect(pan); pan.connect(S.master);
      V.bed[gid] = { gain: g, db: -60, settled: false, src: null, rate: 1 };
    }
    V.ready = true; return true;
  }
  function assign(gid) {
    const b = V.bed[gid]; if (!b) return;
    const buf = b.settled ? V.settled[gid] : V.plea[gid];
    if (b.src) { try { b.src.stop(); } catch (_) {} try { b.src.disconnect(); } catch (_) {} b.src = null; }
    if (!buf || !V.active) return;
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(b.gain);
    s.playbackRate.value = b.settled ? 0.85 : 1 + CFG.urgency_rate * V.urgency();
    s.start(0, Math.random() * CFG.loop_seconds * 0.9); b.src = s;
  }
  V.start = function () {
    if (!audio()) return false;
    V.active = true; V.progress = 0; V.runTime = 0; V.combatDuck = 0;
    for (const gid of Object.keys(V.bed)) { V.bed[gid].settled = false; assign(gid); }
    return true;
  };
  V.stop = function () {
    V.active = false;
    for (const gid of Object.keys(V.bed)) { const b = V.bed[gid]; b.db = -60; b.gain.gain.value = 0; if (b.src) { try { b.src.stop(); } catch (_) {} b.src = null; } }
    cutCrate(true);
  };
  V.freed = function (gid) { if (!V.bed[gid]) return; V.bed[gid].settled = true; assign(gid); };

  // ---- sting + music duck
  V.duckMusic = function (db, hold) {
    if (!S || !S.music) return; const g = S.music.gain, t = ctx.currentTime, base = (V.__musicBase = V.__musicBase || 0.42);
    V.musicDuckDb = db; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(base * db2lin(db), t + CFG.duck_attack);
    g.setValueAtTime(base * db2lin(db), t + CFG.duck_attack + (hold == null || hold < 0 ? CFG.duck_hold : hold));
    g.linearRampToValueAtTime(base, t + CFG.duck_attack + (hold == null || hold < 0 ? CFG.duck_hold : hold) + CFG.duck_release);
    clearTimeout(V.__duckT); V.__duckT = setTimeout(() => { V.musicDuckDb = 0; }, (CFG.duck_attack + CFG.duck_hold + CFG.duck_release) * 1000);
  };
  V.sting = function (gid) {
    V.lastSting = gid; V.stingCount++;
    if (!audio()) return;
    V.duckMusic(CFG.sting_music_duck_db);
    const b = V.stings[gid]; if (!b) return;
    const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = db2lin(CFG.sting_db); s.buffer = b; s.connect(g); g.connect(S.master); s.start();
  };

  // ---- the crate's own muttering (positional, louder as the hero approaches, cut at the open)
  function startCrate(crate, gid) {
    cutCrate(true);
    if (!gid || !GOD[gid] || !audio()) return;
    const src = ctx.createBufferSource(); src.buffer = V.plea[gid]; src.loop = true; src.playbackRate.value = 1 + CFG.urgency_rate * V.urgency();
    const lvl = ctx.createGain(); lvl.gain.value = db2lin(CFG.crate_far_db);
    const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = CFG.crate_unit_size; pn.maxDistance = CFG.crate_max_distance; pn.rolloffFactor = 1;
    src.connect(lvl); lvl.connect(pn); pn.connect(S.master); src.start(0, Math.random() * CFG.loop_seconds * 0.9);
    V.crate = { crate, gid, src, lvl, pn, cut: false, db: CFG.crate_far_db, dist: 99 };
  }
  function cutCrate(hard) {
    const c = V.crate; if (!c) return; V.crate = null;
    const t = ctx.currentTime; c.cut = true; c.db = -60;
    try { c.lvl.gain.cancelScheduledValues(t); c.lvl.gain.setValueAtTime(c.lvl.gain.value, t); c.lvl.gain.linearRampToValueAtTime(0.0001, t + (hard ? 0.01 : CFG.crate_cut_time)); c.src.stop(t + (hard ? 0.02 : CFG.crate_cut_time + 0.02)); } catch (_) {}
    V.lastCut = { gid: c.gid, at: performance.now() };
  }

  // ---- per-frame drive (real time, like Godot's process-always node)
  let last = performance.now(), prevSwaps = 0;
  const _v3 = {};
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const f = FX(); if (!f || !f.L || !window.TVx) return;
    const L = f.L;
    // god swap cast -> the same sting Godot plays when the avatar materialises
    const sl = TVx.swapLog ? TVx.swapLog.length : 0;
    if (sl > prevSwaps) { for (let i = prevSwaps; i < sl; i++) V.sting(TVx.swapLog[i].gid); } prevSwaps = sl;
    if ((L.state === 'menu' || L.state === 'win') && V.active) V.stop();
    if (!V.active) return;
    V.runTime += dt; V.combatDuck -= dt;
    V.ducked = !!L.cine;
    const u = V.urgency();
    for (const gid of Object.keys(V.bed)) {
      const b = V.bed[gid], want = V.targetDb(gid);
      b.db += (want - b.db) * (1 - Math.exp(-dt * CFG.fade_rate));
      b.gain.gain.value = db2lin(b.db);
      if (b.src) b.src.playbackRate.value = b.settled ? 0.85 : 1 + CFG.urgency_rate * u;
    }
    const c = V.crate;
    if (c) {
      const root = c.crate && c.crate.root;
      if (!root || !root.parent || L.state === 'menu') { cutCrate(true); return; }
      const T = f.T; const wp = (_v3.w = _v3.w || new T.V3()); root.getWorldPosition(wp); wp.y += 0.8;
      // Godot's listener is the active camera: the web camera is a {pos, look} pair
      const cam = f.cam; if (cam && cam.pos && cam.look && ctx.listener && ctx.listener.positionX) {
        const lis = ctx.listener, fx = cam.look.x - cam.pos.x, fy = cam.look.y - cam.pos.y, fz = cam.look.z - cam.pos.z, fl = Math.hypot(fx, fy, fz) || 1;
        lis.positionX.value = cam.pos.x; lis.positionY.value = cam.pos.y; lis.positionZ.value = cam.pos.z;
        lis.forwardX.value = fx / fl; lis.forwardY.value = fy / fl; lis.forwardZ.value = fz / fl; lis.upX.value = 0; lis.upY.value = 1; lis.upZ.value = 0;
      }
      c.pn.positionX.value = wp.x; c.pn.positionY.value = wp.y; c.pn.positionZ.value = wp.z;
      const h = f.hero(); const dist = h ? h.root.getWorldPosition(new T.V3()).distanceTo(wp) : 99; c.dist = dist;
      c.db = V.crateDbAt(dist); c.lvl.gain.value = db2lin(c.db); c.src.playbackRate.value = 1 + CFG.urgency_rate * u;
    }
  }
  requestAnimationFrame(frame);

  // ---- hooks into TVx (add-on only; the minified bundle is not touched)
  function hook() {
    const X = window.TVx; if (!X || !window.TVfx) return setTimeout(hook, 30);
    const wrap = (name, fn) => { const o = X[name]; X[name] = function (...a) { try { fn.apply(this, a); } catch (e) { console.warn('[TVvoice]', name, e); } return o.apply(this, a); }; };
    wrap('runStart', () => { V.start(); });
    wrap('crateTheme', (crate, light, g) => { if (V.active) startCrate(crate, g && g.id); });
    wrap('emerge', () => { cutCrate(false); });
    wrap('godFree', (gid) => { V.freed(gid); V.sting(gid); });
    const o = X.tick; X.tick = function (real, scaled) {
      try { if (V.active && scaled < real * 0.5 && real > 0) V.combatDuck = CFG.combat_duck_time; } catch (_) {}
      return o.apply(this, arguments);
    };
    // arena cleared (bundle banner "CLEARED") -> progress +0.12, once per banner
    const bt = document.getElementById('bannerTxt');
    if (bt && window.MutationObserver) new MutationObserver(() => { if (/^CLEARED$/.test(bt.textContent.trim()) && V.active) V.bump(0.12); }).observe(bt, { childList: true, characterData: true, subtree: true });
    X.voice = V;
  }
  hook();
})();

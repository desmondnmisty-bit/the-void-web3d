// The Void web, Dec 11 2026: Misty's sounds.
//  * Fireball (two clips, alternating): every fire projectile launch.
//      overworld/arena: Crimson Hellwing bolts, Enchantress EmberHex volley, Magma Golem LavaSpit volley, fused bosses with those volleys.
//      turn-based battle: Ilvra Scorchwing Ember Dart / Ember Volley / Cinder Rain.
//  * Ice throw + shatter (her clip split at its 0.85-1.5 s gap): throw on launch / cast, shatter on impact.
//      Frost Spirit + Ice Sprite bolts, Lyra volleys, frost fused volleys, Druid Frost Magic bolts, Ullr Heart-Crystal Volley,
//      Ymir Throne of Rime, Druid Ice Hammer Slam; battle: Frost Magic, Frost Touch, Frost Bite, Crystal Nova, Ice Hammer Slam,
//      Heart-Crystal Volley, Throne of Rime.
//  * Sword fight (her 10 s clip sliced into 4 clashes, random pick): orc dagger combo / Cross Rend swings and every enemy melee strike;
//      battle: Dual Dagger Combo, Cross Rend.
//  * Bow shot (TV_SFX_BowShot, sliced to its 4 shots, random pick): player archer arrow shots (tap, charged, echo);
//      battle: Lyriel Energy Shot.
// Additive only: no gameplay, look or existing sound is changed. Respects the game's Sound Off toggle.
(function () {
  'use strict';
  if (window.TVmistySfx1211) return;
  const BASE = new URL('../audio/', document.currentScript ? document.currentScript.src : location.href).href;
  const FILES = {
    fire: ['void_fireball_misty_a_1211.mp3', 'void_fireball_misty_b_1211.mp3'],
    iceThrow: ['void_ice_throw_misty_1211.mp3'],
    iceShatter: ['void_ice_shatter_misty_1211.mp3'],
    bow: ['TV_SFX_BowShot_1.mp3', 'TV_SFX_BowShot_2.mp3', 'TV_SFX_BowShot_3.mp3', 'TV_SFX_BowShot_4.mp3'],
    sword: ['void_sword_clash_misty_1_1211.mp3', 'void_sword_clash_misty_2_1211.mp3', 'void_sword_clash_misty_3_1211.mp3', 'void_sword_clash_misty_4_1211.mp3'],
  };
  const GAIN = { fire: 0.9, iceThrow: 1.0, iceShatter: 1.0, sword: 0.9, bow: 0.9 };
  const FIRE_TRAILS = new Set([0xff4626, 0xff3a5a, 0xff6a1a]); // hellwing bolt, Enchantress ember, Magma Golem lava
  const FUSED_TRAIL = 0xb070ff;
  const FIRE_MOVES = ['Ember Dart', 'Ember Volley', 'Cinder Rain'];
  const ICE_MOVES = ['Frost Magic', 'Frost Touch', 'Frost Bite', 'Crystal Nova', 'Ice Hammer Slam', 'Heart-Crystal Volley', 'Throne of Rime'];
  const SWORD_MOVES = ['Dual Dagger Combo', 'Cross Rend'];
  const S = { log: [], voices: [], bufs: {}, loading: null, seen: new WeakSet(), tracked: [], battleText: '',
              fireNext: Math.random() < 0.5 ? 0 : 1, swordLast: -1, bowLast: -1, druidCasts: null, druidSlams: null, druidBolt: null,
              godCasts: null, swapWas: false, enemyState: new WeakMap() };
  window.TVmistySfx1211 = S; window.TVfireballSfx = S;

  const sfx = () => window.TVfx && window.TVfx.sfx;
  function load() {
    const s = sfx(); if (!s || !s.ctx) return null;
    if (!S.loading) {
      const jobs = [];
      for (const k in FILES) { S.bufs[k] = FILES[k].map(() => null);
        FILES[k].forEach((f, i) => jobs.push(fetch(BASE + f).then(r => r.arrayBuffer()).then(b => s.ctx.decodeAudioData(b)).then(buf => { S.bufs[k][i] = buf; }).catch(e => { S.log.push('load fail ' + f + ' ' + e); }))); }
      S.loading = Promise.all(jobs);
    }
    return S.loading;
  }
  function pick(kind) {
    if (kind === 'fire') { const i = S.fireNext; S.fireNext = 1 - i; return i; }
    const n = FILES[kind].length; if (n === 1) return 0;
    const key = kind === 'bow' ? 'bowLast' : 'swordLast';
    let i = Math.floor(Math.random() * n); if (i === S[key]) i = (i + 1) % n; S[key] = i; return i;
  }
  function play(kind, why) {
    const s = sfx(); if (!s || !s.ctx || !s.master || s.muted) return;
    if (s.ctx.state === 'suspended') { try { s.ctx.resume(); } catch (_) {} }
    const i = pick(kind);
    if (!S.bufs[kind] || !S.bufs[kind][i]) { const p = load(); if (p) p.then(() => { if (S.bufs[kind] && S.bufs[kind][i]) playNow(kind, i, why); }); return; }
    playNow(kind, i, why);
  }
  function playNow(kind, i, why) {
    const s = sfx(); const buf = S.bufs[kind][i]; if (!buf || s.muted) return;
    const src = s.ctx.createBufferSource(); src.buffer = buf;
    const g = s.ctx.createGain(); g.gain.value = GAIN[kind];
    src.connect(g).connect(s.master);
    S.voices = S.voices.filter(v => !v.ended);
    const same = S.voices.filter(v => v.kind === kind);
    const cap = (kind === 'sword' || kind === 'bow') ? 4 : 3;
    if (same.length >= cap) { const old = same[0]; try { old.g.gain.setTargetAtTime(0, s.ctx.currentTime, 0.05); old.src.stop(s.ctx.currentTime + 0.25); } catch (_) {} }
    const v = { src, g, kind, ended: false }; src.onended = () => { v.ended = true; };
    src.start(); S.voices.push(v);
    S.log.push({ t: Math.round(performance.now()), kind, why, clip: i });
    if (S.log.length > 80) S.log.shift();
  }
  S.play = play;

  // wrap the game's sfx.play once it exists: 'swing' = orc dagger / Cross Rend swing, enemy swing
  function hookSfx() {
    const s = sfx(); if (!s || s.__misty1211 || typeof s.play !== 'function') return;
    const orig = s.play;
    s.play = function (name) { const r = orig.apply(this, arguments); try { if (name === 'swing') play('sword', 'swing'); } catch (_) {} return r; };
    s.__misty1211 = true;
  }

  function bossIs(L, realm) {
    const d = L.boss && L.boss.def; if (!d) return false;
    return d.realm === realm || (d.fused && d.fused.realm === realm);
  }
  function classify(p, L) {
    if (!p) return null;
    if (p.owner === 'enemy') {
      if (FIRE_TRAILS.has(p.trail)) return 'fire';
      if (p.trail === FUSED_TRAIL) return bossIs(L, 'inferno') ? 'fire' : 'ice';
      return 'ice'; // frost spirit / ice sprite / Lyra bolts and shards
    }
    if (p.owner === 'player' && p.__mistyIce) return 'ice';
    return null;
  }

  function scanProjectiles() {
    const L = window.TV; if (!L || !Array.isArray(L.projectiles)) return;
    // Ullr's Heart-Crystal Volley: player shots fired while Ullr's signature is active
    const pw = window.TVx && TVx.powers; const ullr = pw && pw.selected === 'ullr' && pw.sigUntil && performance.now() < pw.sigUntil + 400;
    let fire = 0, ice = 0, ullrNew = 0, arrows = 0;
    for (const p of L.projectiles) {
      if (S.seen.has(p)) continue;
      S.seen.add(p);
      if (p.owner === 'player' && ullr) { p.__mistyIce = true; ullrNew++; }
      else if (p.owner === 'player') arrows++;
      const c = classify(p, L);
      if (c === 'fire') fire++;
      else if (c === 'ice') { ice++; S.tracked.push({ p, list: L.projectiles, born: performance.now() }); }
    }
    if (fire) play('fire', 'projectile x' + fire);
    if (ice && !ullrNew) play('iceThrow', 'ice projectile x' + ice);
    if (ullrNew) play('iceThrow', 'ullr volley x' + ullrNew);
    if (arrows) play('bow', 'player arrow x' + arrows);
    // impacts: tracked ice projectile left the list
    let hits = 0; const now = performance.now();
    S.tracked = S.tracked.filter(t => {
      if (t.list.indexOf(t.p) >= 0) return true;
      if (now - t.born > 120) hits++;
      return false;
    });
    if (hits) play('iceShatter', 'ice impact x' + hits);
  }

  function scanDruid() {
    const X = window.TVx; const st = X && X.druidStats; if (!st) return;
    if (S.druidCasts === null) { S.druidCasts = st.casts; S.druidSlams = st.slams; S.druidBolt = st.lastBolt; return; }
    if (st.casts > S.druidCasts) play('iceThrow', 'druid frost magic');
    if (st.slams > S.druidSlams) { play('iceThrow', 'druid ice hammer slam'); setTimeout(() => play('iceShatter', 'druid slam impact'), 180); }
    if (st.lastBolt !== S.druidBolt && st.lastBolt && st.lastBolt.hit) play('iceShatter', 'druid bolt impact');
    S.druidCasts = st.casts; S.druidSlams = st.slams; S.druidBolt = st.lastBolt;
  }

  function scanGods() {
    const X = window.TVx; const pw = X && X.powers; if (!pw) return;
    const sw = pw.swap;
    if (sw && sw.performed && !sw.__mistyDone) {
      sw.__mistyDone = true;
      if (sw.gid === 'ymir') { play('iceThrow', 'ymir throne of rime'); setTimeout(() => play('iceShatter', 'ymir impact'), 150); }
    }
  }

  function hookStrike() {
    const T = window.TVtripo; if (!T || T.__misty1211) return;
    const orig = T.strike;
    T.strike = function (r) { const out = orig ? orig.apply(this, arguments) : undefined; try { play('sword', 'enemy melee strike ' + (r && r.type || '')); } catch (_) {} return out; };
    T.__misty1211 = true;
  }

  function scanBattle() {
    const b = document.querySelector('.bnBanner'); if (!b) return;
    const txt = (b.textContent || '').trim();
    if (txt === S.battleText) return;
    S.battleText = txt;
    const k = txt.indexOf('\u203A'); if (k < 0) return;
    const move = txt.slice(k + 1).trim();
    if (FIRE_MOVES.includes(move)) play('fire', 'battle ' + move);
    else if (move === 'Energy Shot') play('bow', 'battle Energy Shot');
    else if (ICE_MOVES.includes(move)) {
      play('iceThrow', 'battle ' + move);
      const shards = /Volley/.test(move);
      setTimeout(() => play('iceShatter', 'battle ' + move + ' impact'), shards ? 700 : 450);
    } else if (SWORD_MOVES.includes(move)) {
      play('sword', 'battle ' + move);
      if (move === 'Dual Dagger Combo') { setTimeout(() => play('sword', 'battle combo 2'), 260); setTimeout(() => play('sword', 'battle combo 3'), 520); }
      else setTimeout(() => play('sword', 'battle cross rend 2'), 80);
    }
  }

  function tick() {
    try { hookSfx(); if (sfx() && sfx().ctx && !S.loading) load(); scanProjectiles(); scanDruid(); scanGods(); hookStrike(); scanBattle(); } catch (e) { S.err = String(e && e.stack || e); }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

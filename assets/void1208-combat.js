// Dark Logic Studios — The Void web v9.21 add-on: Misty's VoidPlayerController + EnemyDummy3D (Dec 8), ported 1:1
// from Godot void-combat-1208 (scripts/actors/void_player_controller.gd, enemy_dummy_3d.gd, player.gd, enemy.gd).
//  * Movement: 8.5 m/s for the 6.8 m/s hero (others keep their pace ratio), accel 28 / decel 24 (move_toward on X/Z),
//    sprint x1.25 on Shift held / pad L3 (a Shift tap is still a dodge).
//  * Dodge: 18 m/s for 0.22 s, 0.45 s cooldown, exit speed x0.45 (stamina 28 + 0.36 s i-frames kept). Druid dash unchanged.
//  * Tap = her 3-hit combo (trigger_shoot): 25 x 1 / 1.25 / 1.75 (+ totem bonus) x dmgMul, 2.6 m x reachMul, cone dot 0.35,
//    0.75 s window, swing 0.24 / 0.36 s with the impact at 0.14 s left, lunge 5.5 / 10.5 then friction 22,
//    knockback 11 (x1.85 finisher) with linear damping 16, hitstop 0.045 s (x1.4 finisher) at time scale 0.12.
//    Lyriel's tap also fires her shot (25 x 1.5 on hit 3, pierces on hit 3); hold 0.3 s = the old charged arrow.
//    Varga: hold 0.35 s = Cross Rend (unchanged). The Druid: unchanged (hammer charge on hold).
//  * Footsteps: one every 3.2 m of travel (counted; audio waits for VoidAudioManager like Godot).
//  * EnemyDummy3D: three training dummies in front of the Frostreach gate: 120 HP, stagger 0.22, damping 16,
//    pink #FF2D92 / cyan #3AEDFF flash 0.12 s, heavy hop (3.2 m/s at 2.4 g) above 14 impulse, defeat burst + shrink.
// Bundle hooks (tools/patch_combat_1208.py) call window.TVc.*; everything else stays in the bundle.
(() => {
  'use strict';
  const FX = () => window.TVfx, T3 = () => window.TV3, TV = () => window.TV;
  const INP = () => (window.TVdbg && window.TVdbg.inp ? window.TVdbg.inp() : null);
  const P = {
    moveSpeed: 8.5, refHeroSpeed: 6.8, sprintMul: 1.25, accel: 28, decel: 24,
    dodgeSpeed: 18, dodgeDur: 0.22, dodgeCD: 0.45, dodgeExit: 0.45,
    baseDmg: 25, range: 2.6, arcDot: 0.35, comboWindow: 0.75, mults: [1, 1.25, 1.75],
    swing: [0.24, 0.24, 0.36], impactAt: 0.14, lunge: [5.5, 5.5, 10.5], attackFriction: 22, staggerFriction: 18,
    knock: 11, finisherMul: 1.85, hitstop: 0.045, hitstopFinisher: 1.4, hitScale: 0.12,
    archerHold: 0.3, assistArcher: 14, assistMelee: 35, assistRange: 18, step: 3.2, stepMinSpeed: 1.5,
    dummy: { hp: 120, damping: 16, stagger: 0.22, grav: 9.8 * 2.4, hop: 3.2, heavy: 14, flash: 0.12, shrink: 0.3,
      offsets: [[-1.8, -4.0], [0.0, -5.2], [1.8, -4.0]] },
    pink: 0xff2d92, cyan: 0x3aedff,
  };
  const S = { buffer: 0, bonus: 0, steps: 0, dummies: [], defeated: 0, held: false, sprint: false, log: [] };
  const mt = (v, to, d) => (v < to ? Math.min(v + d, to) : Math.max(v - d, to));

  function hero() { const f = FX(); return f ? f.hero() : null; }
  function ensure(t) {
    if (t.cv) return;
    const V3 = FX().T.V3;
    t.cv = new V3(); t.cstate = 'idle'; t.atkT = 0; t.step = 0; t.comboT2 = 0; t.dealt = true; t.dodgeCD = 0; t.stagT = 0; t.stepAcc = 0; t.holdA = 0;
  }
  function aimDir(t) {
    const i = INP(), V3 = FX().T.V3;
    if (i && i.R.ta && (i.R.ta.x || i.R.ta.z)) return new V3(i.R.ta.x, 0, i.R.ta.z).normalize(); // stick / touch aim
    const e = i ? new V3().copy(i.R.ground).sub(t.root.position) : new V3();
    e.y = 0;
    return e.lengthSq() < 0.01 ? new V3(Math.sin(t.facing), 0, Math.cos(t.facing)) : e.normalize();
  }
  function assisted(t, aim, deg) {
    let best = aim, bestA = deg * Math.PI / 180;
    for (const s of FX().live()) {
      if (!s.alive || s.isBoss) continue;
      const to = s.root.position.clone().sub(t.root.position); to.y = 0;
      if (to.length() > P.assistRange) continue;
      const a = Math.abs(Math.atan2(aim.x * to.z - aim.z * to.x, aim.x * to.x + aim.z * to.z));
      if (a < bestA) { bestA = a; best = to.normalize(); }
    }
    return best;
  }
  function hitstop(dur) {
    const L = TV(); if (!L || L.paused) return;
    L.hitStop = Math.max(L.hitStop, dur); L.hitScale = P.hitScale;
    S.log.push({ ev: 'hitstop', dur, scale: P.hitScale });
  }

  // ------------------------------------------------------------------ input
  function press() {
    const t = hero(), L = TV(); if (!t || !L || L.state !== 'play' || L.paused || L.cine || !t.alive) return;
    if (S.held) return; // a held button / mouse (touch HOLD re-calls Me each frame) only shoots once per press
    S.held = true; t.holdA = 0; t.holdT = 0;
    shoot();
  }
  function release() { S.held = false; const t = hero(); if (t) t.holdA = 0; }
  function canAttack(t) { return t.alive && t.dodgeT <= 0 && !(t.cstate === 'attack' && !t.dealt) && t.hero !== 'druid'; }
  function shoot() {
    const t = hero(); if (!t) return; ensure(t);
    if (t.hero === 'druid') { // her HUD SHOOT on The Druid: a quick uncharged slam (Godot Player.trigger_shoot)
      if (!t.charging && t.dodgeT <= 0 && window.TVx && TVx.druidBegin) { TVx.druidBegin(t); TVx.druidSlam && TVx.druidSlam(t, 0); }
      return;
    }
    if (!canAttack(t)) { S.buffer = 0.25; return; } // Godot: a press that can't start yet stays buffered
    S.buffer = 0;
    t.step = (t.step % 3) + 1; t.comboT2 = P.comboWindow; t.dealt = false;
    const k = t.step - 1, fin = t.step === 3;
    t.atkT = P.swing[k]; t.cstate = 'attack'; t.charging = false; t.charge = 0;
    const aim = assisted(t, aimDir(t), t.hero === 'archer' ? P.assistArcher : P.assistMelee);
    t.facing = Math.atan2(aim.x, aim.z); t.root.rotation.y = t.facing;
    t.cv.set(aim.x * P.lunge[k], 0, aim.z * P.lunge[k]);
    t.atkCD = t.atkT; t.lockT = t.atkT; t.aim = aim;
    const sfx = FX().sfx, L = TV(), dm = (L.mods && L.mods.dmgMul) || 1;
    if (t.hero === 'archer') {
      t.play('Release', { once: true, speed: 1.6 }); sfx.play('release', fin ? 2 : 1);
      const dmg = Math.round((P.baseDmg + S.bonus) * (fin ? 1.5 : 1) * dm);
      const pos = t.root.position.clone().setY(1.3).addScaledVector(aim, 0.6);
      FX().arrow(pos, aim, dmg, fin);
      if (L.mods.echo && Math.random() < L.mods.echo) FX().arrow(t.root.position.clone().setY(1.3), aim.clone().applyAxisAngle(new (FX().T.V3)(0, 1, 0), 0.12), dmg * 0.6, false);
    } else {
      t.play('Combo' + t.step, { once: true, speed: 1.5 }); sfx.play('swing');
      slash(t, aim, P.range * ((L.mods && L.mods.reachMul) || 1) * (fin ? 1.15 : 1));
    }
    S.log.push({ ev: 'shoot', step: t.step, hero: t.hero });
  }
  function slash(t, dir, reach) {
    const T = FX().T, a = Math.acos(P.arcDot);
    const m = new T.Mesh(new T.Ring(reach - 0.6, reach, 24, 1, -a, a * 2), new T.Basic({ color: new T.Color(0xff7a3a).multiplyScalar(4), transparent: true, opacity: 0.85, side: 2, blending: 2, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(dir.z, dir.x); m.position.copy(t.root.position).setY(1);
    FX().scene.add(m); TV().telegraphs.push({ mesh: m, fx: true, t: 0, dur: 0.18 });
  }
  function canDodge(t) { ensure(t); return t.hero === 'druid' || t.dodgeCD <= 0; }
  function dodgeStart(t) {
    ensure(t); t.cstate = 'dodge'; t.charging = false; t.charge = 0;
    if (t.hero !== 'druid') { t.dodgeCD = P.dodgeCD; }
    S.log.push({ ev: 'dodge', hero: t.hero });
  }
  function dodgeEnd(t) {
    ensure(t); const v = t.dashV || P.dodgeSpeed;
    t.cv.set(t.dodgeDir.x * v * P.dodgeExit, 0, t.dodgeDir.z * v * P.dodgeExit); t.cstate = 'idle';
  }
  function stagger(t, d) { ensure(t); if (t.cstate === 'dodge' || t.cstate === 'attack') return; t.cstate = 'stagger'; t.stagT = d; }

  // ------------------------------------------------------------------ per-frame (called from the hero update, scaled dt)
  function pre(t, e) {
    ensure(t);
    if (t.dodgeCD > 0) t.dodgeCD = Math.max(0, t.dodgeCD - e);
    if (t.comboT2 > 0) { t.comboT2 -= e; if (t.comboT2 <= 0) t.step = 0; }
    if (t.cstate === 'attack') {
      t.atkT -= e;
      if (!t.dealt && t.atkT <= P.impactAt) { t.dealt = true; impact(t); }
      if (t.atkT <= 0) t.cstate = 'idle';
    } else if (t.cstate === 'stagger') { t.stagT -= e; if (t.stagT <= 0) t.cstate = 'idle'; }
    else if (t.cstate === 'dodge' && t.dodgeT <= 0) t.cstate = 'idle';
    // Lyriel: hold 0.3 s after the tap shot = the old charged arrow (released through Ne -> Fe).
    if (S.buffer > 0) { S.buffer -= e; if (canAttack(t)) shoot(); }
    const i = INP();
    if (t.hero === 'archer' && i && i.R.down && !t.charging && t.dodgeT <= 0) {
      t.holdA += e;
      if (t.holdA > P.archerHold && t.atkCD <= 0) { t.charging = true; t.charge = 0; t.fullFx = false; t.lockT = 0; t.cstate = 'idle'; t.has('Charge') && t.play('Charge', { once: true }); FX().sfx.play('draw'); }
    }
    tickDummies(e);
    tickHops(e);
  }
  function move(t, o, r, e) {
    ensure(t);
    const n = t.root.position;
    if (t.cstate === 'attack' || t.cstate === 'stagger') {
      const f = (t.cstate === 'attack' ? P.attackFriction : P.staggerFriction) * e;
      t.cv.x = mt(t.cv.x, 0, f); t.cv.z = mt(t.cv.z, 0, f);
    } else {
      let sp = r * (P.moveSpeed / P.refHeroSpeed);
      if (sprintHeld()) sp *= P.sprintMul;
      const has = o.lengthSq() > 0.0001, a = (has ? P.accel : P.decel) * e;
      t.cv.x = mt(t.cv.x, o.x * sp, a); t.cv.z = mt(t.cv.z, o.z * sp, a);
      t.cstate = has ? 'move' : 'idle';
    }
    n.x += t.cv.x * e; n.z += t.cv.z * e;
    const hs = Math.hypot(t.cv.x, t.cv.z);
    if (t.cstate === 'move' && hs >= P.stepMinSpeed) { t.stepAcc += hs * e; if (t.stepAcc >= P.step) { t.stepAcc = 0; S.steps++; } }
    else if (t.cstate !== 'move') t.stepAcc = 0;
  }
  function sprintHeld() {
    const i = INP(); if (!i) return false;
    if (i.de.ShiftLeft || i.de.ShiftRight) return true;
    const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
    return !!(gp && gp.buttons[10] && gp.buttons[10].pressed);
  }
  function impact(t) {
    const fwd = t.aim ? t.aim.clone() : new (FX().T.V3)(Math.sin(t.facing), 0, Math.cos(t.facing));
    const fin = t.step === 3, L = TV(), dm = (L.mods && L.mods.dmgMul) || 1;
    const dmg = Math.round((P.baseDmg + S.bonus) * P.mults[t.step - 1] * dm);
    const reach = P.range * ((L.mods && L.mods.reachMul) || 1);
    let any = false;
    const tryHit = (s, isDummy) => {
      const to = (isDummy ? s.root.getWorldPosition(new (FX().T.V3)()) : s.root.position.clone()).sub(t.root.position); to.y = 0;
      const d = to.length();
      if (d > reach || d <= 0.001) return;
      const dir = to.divideScalar(d);
      if (fwd.dot(dir) < P.arcDot) return;
      any = true;
      const imp = dir.clone().multiplyScalar(P.knock * (fin ? P.finisherMul : 1));
      if (isDummy) { s.takeDamage(dmg); s.knock(imp); }
      else { FX().hit(s, dmg, dir.clone(), false); if (s.alive) enemyKnock(s, imp); }
      S.log.push({ ev: 'hit', step: t.step, dmg, dummy: !!isDummy, impulse: imp.length() });
    };
    for (const s of FX().live()) if (s.alive) tryHit(s, false);
    for (const dmy of S.dummies) if (dmy.alive) tryHit(dmy, true);
    if (any) { hitstop(P.hitstop * (fin ? P.hitstopFinisher : 1)); FX().shake(fin ? 0.35 : 0.15); }
  }
  // Godot Enemy.apply_knockback: impulse added, linear damping 16, pink / cyan flash, finisher hop (bosses only flash).
  function enemyKnock(s, imp) {
    const heavy = imp.length() > P.dummy.heavy, col = new (FX().T.Color)(heavy ? P.cyan : P.pink);
    if (!s.isBoss) { s.knock.x += imp.x; s.knock.z += imp.z; s.kLin = true; if (heavy && s.root.position.y < 0.05) s.hopT = 0; }
    s.flash(col, 1.5); setTimeout(() => s.alive && s.flash(col, 1.5), 85); setTimeout(() => s.alive && s.flash(null, 0), P.dummy.flash * 1000);
    s.__flashCol = heavy ? P.cyan : P.pink; s.__flashAt = performance.now();
  }
  function decay(s, e) {
    s.knock.x = mt(s.knock.x, 0, P.dummy.damping * e); s.knock.z = mt(s.knock.z, 0, P.dummy.damping * e);
    if (Math.abs(s.knock.x) + Math.abs(s.knock.z) < 1e-4) s.kLin = false;
  }
  function tickHops(e) {
    const T = 2 * P.dummy.hop / P.dummy.grav;
    for (const s of FX().live()) {
      if (s.hopT === undefined || s.hopT < 0) continue;
      s.hopT += e;
      if (s.hopT >= T) { s.root.position.y = 0; s.hopT = -1; continue; }
      s.root.position.y = P.dummy.hop * s.hopT - 0.5 * P.dummy.grav * s.hopT * s.hopT;
    }
  }

  // ------------------------------------------------------------------ EnemyDummy3D
  class Dummy {
    constructor(parent, x, z) {
      const t3 = T3();
      this.root = new (FX().T.G)(); this.root.position.set(x, 0, z); this.root.name = 'EnemyDummy3D';
      const wood = new t3.lo({ color: new t3.J(0.32, 0.26, 0.24), roughness: 0.85 });
      const cloth = new t3.lo({ color: new t3.J(0.09, 0.09, 0.12), roughness: 0.9 });
      const frost = new t3.lo({ color: new t3.J(0.62, 0.8, 0.9), roughness: 0.4, emissive: new t3.J(0.23, 0.93, 1), emissiveIntensity: 0.25 });
      const part = (geo, mat, y) => { const m = new t3.X(geo, mat); m.position.y = y; m.castShadow = true; this.root.add(m); this.meshes.push(m); this.saved.push(mat); };
      this.meshes = []; this.saved = [];
      part(new t3.Ya(0.45, 0.55, 0.14, 16), wood, 0.07);
      part(new t3.Ya(0.09, 0.12, 1.9, 10), wood, 0.95);
      part(new t3.Ya(0.34, 0.42, 0.95, 14), cloth, 1.2);
      part(new t3.Ka(1.35, 0.12, 0.12), wood, 1.45);
      part(new t3.Qa(0.26, 1), frost, 1.92);
      this.flashMats = { [P.pink]: this.fmat(P.pink), [P.cyan]: this.fmat(P.cyan) }; // two cached flash materials
      this.hp = P.dummy.hp; this.maxHp = P.dummy.hp; this.alive = true; this.radius = 0.45;
      this.vel = { x: 0, y: 0, z: 0 }; this.stagT = 0; this.flashT = 0; this.flashCol = null; this.dying = -1;
      parent.add(this.root);
    }
    fmat(c) { const t3 = T3(); return new t3.lo({ color: new t3.J(c), emissive: new t3.J(c), emissiveIntensity: 1.6 }); }
    takeDamage(n) {
      if (this.hp <= 0) return;
      this.hp = Math.max(0, this.hp - n); this.stagT = P.dummy.stagger;
      dmgNumber(this.root.getWorldPosition(new (FX().T.V3)()), n);
      FX().sfx.play('hit');
      if (this.hp <= 0) this.defeat();
    }
    knock(imp) {
      this.vel.x += imp.x; this.vel.z += imp.z;
      const heavy = Math.hypot(imp.x, imp.y || 0, imp.z) > P.dummy.heavy;
      if (this.root.position.y <= 0.001 && heavy) this.vel.y = Math.max(this.vel.y, P.dummy.hop);
      this.flash(heavy ? P.cyan : P.pink);
    }
    flash(c) { this.flashT = P.dummy.flash; this.flashCol = c; for (const m of this.meshes) m.material = this.flashMats[c]; }
    restore() { this.flashCol = null; this.meshes.forEach((m, i) => { m.material = this.saved[i]; }); }
    defeat() {
      this.alive = false; S.defeated++;
      FX().sfx.play('enemyDie');
      FX().burst.emit(this.root.getWorldPosition(new (FX().T.V3)()).setY(1), P.cyan, 40, 8, 0.6, 2);
      this.dying = 0;
      S.log.push({ ev: 'dummyDefeated', count: S.defeated });
    }
    tick(e) {
      const p = this.root.position, v = this.vel;
      if (p.y > 0.001) v.y -= P.dummy.grav * e; else if (v.y < 0) v.y = 0;
      if (this.stagT > 0) this.stagT = Math.max(0, this.stagT - e);
      v.x = mt(v.x, 0, P.dummy.damping * e); v.z = mt(v.z, 0, P.dummy.damping * e);
      p.x += v.x * e; p.y = Math.max(0, p.y + v.y * e); p.z += v.z * e;
      if (this.flashT > 0) { this.flashT = Math.max(0, this.flashT - e); if (this.flashT <= 0) this.restore(); }
      if (this.dying >= 0) {
        this.dying += e; const k = Math.max(0.01, 1 - this.dying / P.dummy.shrink); this.root.scale.setScalar(k);
        if (this.dying >= P.dummy.shrink) { this.root.parent && this.root.parent.remove(this.root); return false; }
      }
      return true;
    }
  }
  function dmgNumber(pos, n) {
    const layer = document.getElementById('dmgLayer'), cam = T3() && T3().f; if (!layer || !cam) return;
    const a = document.createElement('div'); a.className = 'dn'; a.textContent = Math.round(n); a.style.color = '#ffffff'; layer.appendChild(a);
    const o = pos.clone(); o.y += 2.2; const s = performance.now(), V = new (FX().T.V3)();
    const step = () => { const k = (performance.now() - s) / 800; if (k > 1) { a.remove(); return; } V.copy(o); V.y += k * 1.2; V.project(cam); a.style.left = (V.x * 0.5 + 0.5) * innerWidth + 'px'; a.style.top = (-V.y * 0.5 + 0.5) * innerHeight + 'px'; a.style.opacity = 1 - k * k; requestAnimationFrame(step); };
    step();
  }
  function tickDummies(e) {
    S.dummies = S.dummies.filter((d) => d.tick(e) || d.alive);
    // Lyriel's shots hit dummies too (Godot Projectile._hit_target: integer damage + a 2 m/s push for the flash).
    const L = TV(); if (!L || !L.projectiles) return;
    for (const p of L.projectiles) {
      if (p.owner !== 'player' || p.life <= 0) continue;
      const pp = p.mesh.position;
      for (const d of S.dummies) {
        if (!d.alive || p.hit.has(d)) continue;
        const dp = d.root.getWorldPosition(new (FX().T.V3)());
        if (Math.hypot(dp.x - pp.x, dp.z - pp.z) >= p.r + d.radius) continue;
        p.hit.add(d); d.takeDamage(Math.round(p.dmg));
        const dir = p.vel.clone().setY(0).normalize(); d.knock({ x: dir.x * 2, y: 0, z: dir.z * 2 });
        if (!p.pierce) { p.life = 0; break; }
      }
    }
  }
  function spawnDummies() {
    for (const d of S.dummies) d.root.parent && d.root.parent.remove(d.root);
    S.dummies = [];
    const w = window.TVw; if (!w || !w.state || !w.state.on || w.state.realm !== 'frost' || !w.state.P) return;
    const g = w.state.lay.locs.gate;
    for (const [ox, oz] of P.dummy.offsets) S.dummies.push(new Dummy(w.state.P, g.x + ox, g.z + oz));
  }
  function hookWorld() {
    const w = window.TVw; if (!w || w.__tvcHooked) return !!w;
    const orig = w.toGate;
    w.toGate = function () { const r = orig.apply(this, arguments); try { spawnDummies(); } catch (err) { console.warn('[TVc] dummies', err); } return r; };
    w.__tvcHooked = true; return true;
  }
  if (!hookWorld()) { const iv = setInterval(() => { if (hookWorld()) clearInterval(iv); }, 50); }
  // Shift tap = dodge (Godot InputSetup: dodge on Space and Shift); holding Shift then sprints.
  addEventListener('keydown', (ev) => {
    if (ev.repeat || (ev.code !== 'ShiftLeft' && ev.code !== 'ShiftRight')) return;
    const L = TV(), i = INP(); if (L && i && L.state === 'play' && !L.paused && !L.cine) i.ze();
  });

  window.TVc = {
    version: '9.21.0', P, S,
    press, release, shoot, move, pre, canDodge, dodgeStart, dodgeEnd, stagger, decay,
    dodge: () => { const i = INP(); i && i.ze(); },
    addBonusDamage: (n) => { S.bonus += n; },
    dummies: () => S.dummies, spawnDummies, steps: () => S.steps, log: S.log,
  };
})();

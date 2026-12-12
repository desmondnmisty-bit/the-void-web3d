// Dark Logic Studios — The Void web v9.12.0, part 6 (EGC-11 port).
// Sources: Godot egc11-port (d3d5c19) druid_ice_hammer_controller.gd, void_run_variability.gd,
// close_action_camera.gd; Misty's Unity DruidIceHammerController.cs / VoidRunVariabilityManager.cs /
// VoidFirstClearDruidUnlock.cs / VoidActionCameraController.cs; her auto-follow arm
// (void_godot_push_notes/close_action_camera_autofollow_misty.gd). Story text: only Misty's Druid line, verbatim.
(() => {
  const FX = () => window.TVfx;
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAngle = (a, b, t) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * t; };

  // ------------------------------------------------------------------ run variability + first-clear Druid
  const VKEY = 'tvRunVariability';
  const NO_REPEAT_WINDOW = 2;
  const FROST_ROSTER = ['colossus', 'lyra'];
  const INFERNO_ROSTER = ['golem', 'enchantress'];
  const DRUID_PROMPT = 'FIRST CLEAR REWARD: THE DRUID UNLOCKED!';
  const DRUID_LOCKED_HINT = 'Beat Frostreach then Inferno first to unlock The Druid.';
  const FUSIONS = { 'colossus+golem': 'CALDERA TITAN', 'colossus+enchantress': 'HEXED COLOSSUS', 'golem+lyra': 'STEAMSONG GOLEM', 'enchantress+lyra': 'SIREN COVEN', 'colossus+lyra': 'HARPBOUND COLOSSUS' };
  const loadV = () => { try { return Object.assign({ druid: false, recent: [], lineSeen: false }, JSON.parse(LS(VKEY) || '{}')); } catch (_) { return { druid: false, recent: [], lineSeen: false }; } };
  const saveV = (v) => LS(VKEY, JSON.stringify(v));
  const RUN = { frost: '', inferno: '', frostCleared: false, infernoAfterFrost: false, unlockedThisRun: false };
  const lineupKey = (f, i) => `${f}_${i}`;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // Unity StartNewRunLineup: plain 50/50 roll; if it repeats one of the last two lineups, roll among fresh ones.
  function rollLineup() {
    const v = loadV();
    const recent = Array.isArray(v.recent) ? v.recent : [];
    const every = [], fresh = [];
    for (const f of FROST_ROSTER) for (const i of INFERNO_ROSTER) { every.push([f, i]); if (!recent.includes(lineupKey(f, i))) fresh.push([f, i]); }
    let p = [pick(FROST_ROSTER), pick(INFERNO_ROSTER)];
    if (recent.includes(lineupKey(p[0], p[1]))) p = fresh.length ? pick(fresh) : pick(every);
    RUN.frost = p[0]; RUN.inferno = p[1];
    recent.push(lineupKey(p[0], p[1]));
    while (recent.length > NO_REPEAT_WINDOW) recent.shift();
    v.recent = recent; saveV(v);
    RUN.frostCleared = false; RUN.infernoAfterFrost = false; RUN.unlockedThisRun = false;
    return { frost: RUN.frost, inferno: RUN.inferno };
  }
  function lineupBoss(realm, pool) {
    if (!RUN.frost) rollLineup();
    const k = realm === 'frost' ? RUN.frost : RUN.inferno;
    return pool.includes(k) ? k : pick(pool);
  }
  function fusionInfo(a, b) {
    const f = FX(); const d = f.fuse(a, b); const A = f.bosses[a], Bb = f.bosses[b];
    const stronger = A && Bb ? (A.hp >= Bb.hp ? A : Bb) : null;
    return { name: d.name, hp: d.hp, scale: d.scale, color: d.color, tint: d.tint, moves: d.moves, strongerHp: stronger ? stronger.hp : null, strongerScale: stronger ? stronger.scale : null };
  }
  async function realmCleared(realm, boss, ft) {
    if (realm === 'frost') RUN.frostCleared = true;
    if (realm !== 'inferno' || !RUN.frostCleared) return;
    RUN.infernoAfterFrost = true;
    const v = loadV();
    if (v.druid) return;
    v.druid = true; saveV(v); RUN.unlockedThisRun = true;
    syncDruidCard();
    try { FX().banner(DRUID_PROMPT, '', '#40e6ff'); } catch (_) {}
    if (!v.lineSeen && ft) {
      await new Promise((r) => setTimeout(r, 900));
      await ft('druid_unlock');
      const w = loadV(); w.lineSeen = true; saveV(w);
    }
  }
  function syncDruidCard() {
    const c = document.querySelector('.hero[data-hero=druid]');
    if (!c) return;
    const on = loadV().druid;
    c.classList.toggle('locked', !on);
    c.setAttribute('aria-disabled', on ? 'false' : 'true');
  }
  // Locked card: swallow the click before the game's own onclick.
  document.addEventListener('click', (e) => {
    const c = e.target.closest && e.target.closest('.hero[data-hero=druid]');
    if (c && !loadV().druid) { e.stopPropagation(); e.preventDefault(); c.classList.remove('nope'); void c.offsetWidth; c.classList.add('nope'); }
  }, true);

  // ------------------------------------------------------------------ The Druid's ice hammer
  const DR = {
    moveSpeed: 6.8, dashSpeed: 18, dashDuration: 0.16, dashCooldown: 0.8,
    hammerRadius: 3.8, minHammerDamage: 42, maxHammerDamage: 95, maxChargeTime: 0.9, baseChill: 3.0, hammerCooldown: 0.45,
    magicDamage: 48, magicBoltSpeed: 30, magicRadius: 5.0, magicCooldown: 1.1, boltRange: 22,
    idleRune: [0.18, 0.72, 1.0], poweredRune: [0.55, 0.98, 1.0], idleEmission: 0.6, maxEmission: 4.2,
    dashGlow: 0.45, pulseDecay: 3.5, bodyTintIdle: 0.2, bodyTintPeak: 0.35, tintBuckets: 3,
    tint: [0.25, 0.85, 1.0], hold: [-0.62, 0.95, 0.28], strike: [0, 0.2, 1.4], handle: 1.5, headSize: 0.62,
    busy: 0.45, castBusy: 0.35,
  };
  window.TVdruidCfg = DR; // data-driven overlay (void914-loot.js) retunes this from abilities.json
  const STATS = { slams: 0, casts: 0, dashes: 0, lastAoe: null, lastBolt: null, glow: 0, maxSpeedMul: 1 };
  const bolts = [];

  function findBone(root, name) {
    let found = null;
    root.traverse((o) => { if (!found && o.name === name) found = o; });
    return found;
  }
  function setupDruidHold(h) {
    if (h.__proc) return h.__proc.mot;
    const t3 = window.TV3;
    if (!t3 || !t3.or || !t3.Box3) return h.root;
    const mot = new t3.or();
    mot.name = 'DruidHold';
    const kids = h.root.children.slice();
    for (const c of kids) {
      if (c.isLight || c === h.weaponGlow) continue;
      h.root.remove(c);
      mot.add(c);
    }
    h.root.add(mot);
    const box = new t3.Box3().setFromObject(mot);
    if (isFinite(box.min.y)) mot.position.y -= box.min.y;
    h.__proc = { mot, baseY: mot.position.y };
    return mot;
  }
  function dressDruid(h) {
    const f = FX(), T = f.T;
    if (!h || h.hero !== 'druid' || h.druid) return;
    const hold = setupDruidHold(h);
    const tint = new T.Color().setRGB(DR.tint[0], DR.tint[1], DR.tint[2], 'srgb');
    const bodyMats = [];
    let Std = null;
    h.root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      const cl = ms.map((m) => { const c = m.clone(); if (c.color) c.color.lerp(tint, 0.12); if (c.emissive) { bodyMats.push(c); } if (!Std && c.isMeshStandardMaterial) Std = c.constructor; return c; });
      o.material = Array.isArray(o.material) ? cl : cl[0];
    });
    const Mat = Std || T.Basic;
    // placeholder hammer: handle + rune-blue head. Parent to hand.R so the slam/cast clips carry it.
    const hammer = new T.Mesh(new T.Cyl(0.045, 0.055, DR.handle, 10), new Mat({ color: 0x525c6b, roughness: 0.6 }));
    const headMat = new Mat({ color: 0x4f86b0, emissive: tint.clone(), emissiveIntensity: 0.12, roughness: 0.3, metalness: 0.2 });
    const head = new T.Mesh(new T.Cyl(DR.headSize * 0.36, DR.headSize * 0.36, DR.headSize, 8), headMat);
    head.rotation.z = Math.PI / 2; head.position.y = DR.handle * 0.5;
    hammer.add(head);
    hammer.name = 'IceHammer';
    const hand = findBone(h.root, 'hand.R') || findBone(h.root, 'hand.L');
    let hammerBone = false;
    if (hand) {
      // hand lives under the hero scale (2.015); keep world size by inverting it
      hammer.scale.setScalar(1 / 2.015);
      // bone Y points to the fingers; sit the grip in the palm, handle along the bone
      hammer.position.set(0, 0.02, 0);
      hammer.rotation.set(Math.PI / 2, 0, 0);
      hand.add(hammer);
      hammerBone = true;
    } else {
      hammer.position.set(DR.hold[0], DR.hold[1], DR.hold[2]);
      hammer.rotation.set(-18 * Math.PI / 180, 0, 12 * Math.PI / 180);
      hold.add(hammer);
    }
    // glowing tattoo rune bands (chest, belly, both arms)
    const bands = [];
    for (const b of [[0, 1.42, 0, 0.40], [0, 1.12, 0, 0.36], [0.6, 1.18, 0, 0.13], [-0.6, 1.18, 0, 0.13]]) {
      const m = new T.Mesh(new T.Cyl(b[3] + 0.02, b[3] + 0.02, 0.05, 32, 1, true), new T.Basic({ color: 0xffffff, side: 2, transparent: true, opacity: 0.95, depthWrite: false, blending: 2 }));
      m.position.set(b[0], b[1], b[2]); m.renderOrder = 3; hold.add(m); bands.push(m);
    }
    h.druid = { hammer, head, headMat, bands, bodyMats, pulse: 0, glow: 0, bucket: 0, magicCD: 0, swing: 0, hammerBone };
    h.dashCD = 0; h.druidBusy = 0;
    setBodyTint(h, DR.bodyTintIdle);
    applyGlow(h, 0);
  }
  function setBodyTint(h, k) {
    const f = FX(), T = f.T;
    for (const m of h.druid.bodyMats) { m.emissive.setRGB(DR.tint[0] * k, DR.tint[1] * k, DR.tint[2] * k, 'srgb'); }
  }
  function applyGlow(h, g) {
    const d = h.druid; d.glow = g; STATS.glow = g;
    const r = lerp(DR.idleRune[0], DR.poweredRune[0], g), gg = lerp(DR.idleRune[1], DR.poweredRune[1], g), b = lerp(DR.idleRune[2], DR.poweredRune[2], g);
    const e = lerp(DR.idleEmission, DR.maxEmission, g);
    for (const m of d.bands) m.material.color.setRGB(r * e, gg * e, b * e, 'srgb');
    d.headMat.emissiveIntensity = 0.12 + g * 0.8;
    if (h.weaponGlow) { h.weaponGlow.color.setRGB(r, gg, b, 'srgb'); h.weaponGlow.intensity = 1 + e * 2.2; h.weaponGlow.distance = 3.5 + g * 3; }
  }
  const facingDir = (h) => { const T = FX().T, a = h.root.rotation.y; return new T.V3(Math.sin(a), 0, Math.cos(a)); };
  const strikePoint = (h) => {
    const T = FX().T, a = h.root.rotation.y, p = h.root.position;
    return new T.V3(p.x + Math.sin(a) * DR.strike[2], DR.strike[1], p.z + Math.cos(a) * DR.strike[2]);
  };
  function aoe(center, radius, dmg, chill, heavy) {
    const f = FX(); let hits = 0;
    for (const e of f.live()) {
      const off = e.root.position.clone().sub(center); off.y = 0;
      if (off.length() - (e.radius || 0.5) > radius) continue;
      const dir = off.lengthSq() > 1e-4 ? off.normalize() : facingDir(f.hero());
      f.hit(e, dmg, dir, heavy);
      e.chillT = Math.max(e.chillT || 0, chill); hits++;
    }
    STATS.lastAoe = { x: center.x, z: center.z, radius, dmg, hits, chill, heavy };
    if (hits) f.L.hitStop = Math.max(f.L.hitStop || 0, 0.09);
    return hits;
  }
  function frostRing(center, radius, life, col) {
    const f = FX(), T = f.T;
    const m = new T.Mesh(new T.Ring(radius * 0.82, radius, 48), new T.Basic({ color: new T.Color(col).multiplyScalar(3.5), transparent: true, opacity: 0.85, side: 2, blending: 2, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(center.x, 0.09, center.z); f.scene.add(m);
    f.L.telegraphs.push({ mesh: m, fx: !0, t: 0, dur: life });
  }
  function druidBegin(h) { if (!h.druid) dressDruid(h); h.druid.bucket = 0; try { FX().sfx.play('draw'); } catch (_) {} }
  function druidSlam(h, charge) {
    const f = FX(); if (!h.druid) dressDruid(h);
    const c = clamp(charge, 0, 1), d = h.druid;
    d.pulse = 1; STATS.slams++;
    h.atkCD = DR.hammerCooldown * (f.L.mods.rateMul || 1);
    h.druidBusy = DR.busy; h.lockT = DR.busy; d.swing = 1;
    h.play(h.has && h.has('Attack') ? 'Attack' : (h.has && h.has('CrossRendRelease') ? 'CrossRendRelease' : 'Combo3'), { once: !0, speed: 1.3 });
    const o = strikePoint(h);
    const dmg = lerp(DR.minHammerDamage, DR.maxHammerDamage, c) * (f.L.mods.dmgMul || 1);
    const radius = DR.hammerRadius * lerp(1, 1.3, c);
    aoe(o, radius, dmg, DR.baseChill + c, c >= 1);
    frostRing(o, radius, 0.45, 0x8cebff);
    f.burst.emit(o.clone().setY(0.3), 0x8cfaff, 60 + Math.round(40 * c), 8 + 4 * c, 0.6, 2);
    f.shake(0.3 + 0.3 * c);
    try { f.sfx.play('slam'); } catch (_) {}
    d.bucket = 0; setBodyTint(h, DR.bodyTintPeak);
  }
  function druidMagic() {
    const f = FX(); const h = f && f.hero();
    if (!h || h.hero !== 'druid' || !h.alive || f.L.state !== 'play' || f.L.paused || f.L.cine) return false;
    if (!h.druid) dressDruid(h);
    const d = h.druid;
    if (d.magicCD > 0 || h.dodgeT > 0) return false;
    d.magicCD = DR.magicCooldown; d.pulse = 1; STATS.casts++;
    h.charging = false; h.charge = 0;
    h.druidBusy = DR.castBusy; h.lockT = DR.castBusy;
    h.play(h.has && h.has('Cast') ? 'Cast' : 'Combo3', { once: !0, speed: 1.3 });
    const T = f.T, dir = facingDir(h), o = strikePoint(h).setY(1.2);
    const mesh = new T.Mesh(new T.Cyl(0.16, 0.16, 0.9, 10), new T.Basic({ color: new T.Color(0x8cfaff).multiplyScalar(4), transparent: true, opacity: 0.95, blending: 2, depthWrite: false }));
    mesh.position.copy(o); mesh.rotation.x = Math.PI / 2; mesh.rotation.z = -Math.atan2(dir.x, dir.z) * 0; // aligned below
    mesh.lookAt(o.clone().add(dir)); mesh.rotateX(Math.PI / 2);
    f.scene.add(mesh);
    bolts.push({ mesh, dir, left: DR.boltRange / DR.magicBoltSpeed, dmg: DR.magicDamage * (f.L.mods.dmgMul || 1) });
    f.burst.emit(o.clone(), 0x2eb8ff, 40, 6, 0.5, 2);
    try { f.sfx.play('magic'); } catch (_) {}
    setBodyTint(h, DR.bodyTintPeak);
    return true;
  }
  function boltsTick(dt) {
    const f = FX();
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.mesh.position.addScaledVector(b.dir, DR.magicBoltSpeed * dt); b.left -= dt;
      if (Math.random() < 0.7) f.burst.emit(b.mesh.position.clone(), 0x8cfaff, 1, 1, 0.3, 0.5, 0);
      let hit = null;
      for (const e of f.live()) {
        const off = e.root.position.clone().sub(b.mesh.position); off.y = 0;
        if (off.length() < (e.radius || 0.5) + 0.6) { hit = e; break; }
      }
      if (hit || b.left <= 0) {
        if (hit) {
          f.hit(hit, b.dmg, b.dir.clone(), false);
          hit.chillT = Math.max(hit.chillT || 0, DR.baseChill);
          STATS.lastBolt = { hit: true, dmg: b.dmg, chill: DR.baseChill, boss: !!hit.isBoss };
          f.burst.emit(b.mesh.position.clone(), 0x8cfaff, 30, 7, 0.5, 2);
        } else STATS.lastBolt = { hit: false };
        f.scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose();
        bolts.splice(i, 1);
      }
    }
  }
  function druidDash(h) {
    h.dodgeT = DR.dashDuration; h.dashV = DR.dashSpeed; h.dashCD = DR.dashCooldown;
    h.lockT = DR.dashDuration; h.iframe = Math.max(h.iframe, DR.dashDuration + 0.08); STATS.dashes++;
  }
  function druidTick(h, dt) {
    if (!h.druid) dressDruid(h);
    const d = h.druid;
    h.dashCD = Math.max(0, (h.dashCD || 0) - dt);
    h.druidBusy = Math.max(0, (h.druidBusy || 0) - dt);
    d.magicCD = Math.max(0, d.magicCD - dt);
    d.pulse = Math.max(0, d.pulse - dt * DR.pulseDecay);
    if (h.dodgeT <= 0) h.dashV = 0;
    if (h.dodgeT > 0 && h.dashV) { applyGlow(h, DR.dashGlow); }
    else {
      const c = h.charging ? h.charge : 0;
      applyGlow(h, clamp(c + d.pulse, 0, 1));
      if (h.charging) {
        const bucket = clamp(Math.floor(c * DR.tintBuckets + 1e-4), 0, DR.tintBuckets);
        if (bucket !== d.bucket && bucket > 0) { d.bucket = bucket; setBodyTint(h, lerp(DR.bodyTintIdle, DR.bodyTintPeak, bucket / DR.tintBuckets)); }
      }
    }
    // If the hammer is on a hand bone, the Attack/Cast clips carry it. Otherwise keep the old procedural swing.
    const hm = d.hammer;
    d.swing = Math.max(0, d.swing - dt * 3.2);
    if (!d.hammerBone) {
      const lift = h.charging ? h.charge : 0;
      hm.rotation.x = -18 * Math.PI / 180 - lift * 1.4 + d.swing * 2.2;
    }
  }

  // ------------------------------------------------------------------ side-follow action camera (Godot parity, v9.20, Dec 8 2026)
  // Exact port of Godot close_action_camera.gd (VoidCloseActionCamera) + camera_rig.gd FOLLOW mode.
  // Misty (Dec 8): "back the camera way up and more from the side ... over the shoulder sucks". The arm now pivots on
  // the hero's body centre (0, 1.0, 0), 7.0 m long (zoom 5..11 step 0.5, RMB+wheel), FOV 50 minus 4 x charge,
  // pitch -0.38 rad (RMB / touch drag -1.0..0.0, sensitivity 0.0035), and the lens is swung sideAngle 0.7 rad
  // (~40 deg) off the follow yaw for a 3/4 side view. Auto-follow yaw 2.0 / min 1.2 m/s / teleport 40, follow
  // smoothness 10; boss on the field: arm >= 10 m, pitch <= -0.5, look leans 0.5 toward the boss at
  // height + 1.5 x max(1, scale) + 1. SpringArm3D sphere (0.28) pulls the lens in against world colliders.
  // Movement / aim stay relative to the follow yaw (C.sYaw), not the lens yaw, exactly like Godot's
  // PlayerInput.view_yaw, so auto-follow never spirals.
  const CAM = {
    shoulder: [0, 1.0, 0], distance: 7.0, minDistance: 5.0, maxDistance: 11.0, zoomStep: 0.5, fov: 50,
    mouseSensitivity: 0.0035, autoFollowSpeed: 2.0, autoFollowMinSpeed: 1.2, followSmoothness: 10,
    pitchMin: -1.0, pitchMax: 0.0, pitch0: -0.38, sideAngle: 0.7, teleportSpeed: 40, bossDistance: 10.0, bossPitch: -0.5,
    collisionRadius: 0.28, bossFrameWeight: 0.5, bossLookLift: 1.5, chargeFovDrop: 4.0,
  };
  // Dec 8 parity round (Godot VoidCloseActionCamera "Clear View"): scenery that pulls the arm in under minArm would leave the lens in the hero's face,
  // so the lens swings round the hero (lens-only; the follow / control yaw C.sYaw is untouched) to the nearest angle with a goodArm-long arm.
  const CLR = { enabled: true, minArm: 3.5, goodArm: 5.0, step: 0.35, steps: 5, rate: 5.0, releaseMargin: 0.75, scan: 0.1 };
  const C = {
    clear: 0, clearGoal: 0, clearAt: 0,
    on: true, auto: true,
    yaw: 0, pitch: CAM.pitch0, dist: CAM.distance, sYaw: 0, sPitch: CAM.pitch0, sDist: CAM.distance,
    manual: false, touchManual: false, rmb: false, last: null, pivot: null, look: null, init: false, boss: false, hit: CAM.distance,
  };
  function camReset() { C.clear = C.clearGoal = 0; C.clearAt = 0; C.clearInit = false; C.yaw = C.sYaw = 0; C.pitch = C.sPitch = CAM.pitch0; C.dist = C.sDist = CAM.distance; C.last = null; C.init = false; }
  function orbit(dx, dy) { C.yaw -= dx * CAM.mouseSensitivity; C.pitch = clamp(C.pitch - dy * CAM.mouseSensitivity, CAM.pitchMin, CAM.pitchMax); }
  function zoom(delta) { C.dist = clamp(C.dist + delta, CAM.minDistance, CAM.maxDistance); }
  // SpringArm3D (sphere radius 0.28, world layer only): first contact of the swept sphere with a world collider.
  function armHit(px, py, pz, dx, dy, dz, len) {
    const W = window.TVw, S = W && W.state; if (!S || !S.on || !S.P || !S.circles) return len;
    const ox = px - S.P.position.x, oz = pz - S.P.position.z, hl = Math.hypot(dx, dz); let best = len;
    if (hl < 1e-6) return len;
    for (const c of S.circles) {
      const R = c.r + CAM.collisionRadius, fx = ox - c.x, fz = oz - c.z;
      const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cc = fx * fx + fz * fz - R * R;
      if (Cc <= 0) continue; // pivot already inside (Godot excludes the starting overlap)
      const disc = B * B - 4 * A * Cc; if (disc < 0) continue;
      const t = (-B - Math.sqrt(disc)) / (2 * A); if (t >= 0 && t < best) best = t;
    }
    // Overworld._build_borders: one 12 m high collider slab per side outside the layout bounds (nothing tunnels out), so the lens sphere stops at the border
    const bd = S.lay && S.lay.bounds; if (bd) {
      const r = CAM.collisionRadius;
      for (const [o, d, lim] of [[ox, dx, bd.x1 - r], [-ox, -dx, -bd.x0 - r], [oz, dz, bd.z1 - r], [-oz, -dz, -bd.z0 - r]]) {
        if (d <= 1e-9 || o > lim) continue; // moving away, or the pivot is already past the face
        const t = (lim - o) / d; if (t >= 0 && t < best) best = t;
      }
    }
    const bxs = window.TVex && TVex.armBoxes ? TVex.armBoxes() : null; // exploration gate seals / vaults: Godot StaticBody3D boxes (void1208-explore.js dyn list), swept by the same lens sphere
    if (bxs) for (const bx of bxs) {
      const cs = Math.cos(bx.yaw), sn = Math.sin(bx.yaw), rx = ox - bx.x, rz = oz - bx.z, lx = rx * cs - rz * sn, lz = rx * sn + rz * cs, ldx = dx * cs - dz * sn, ldz = dx * sn + dz * cs;
      if (bx.top !== undefined) {
        // round 6 item 3: finite-height box (pocket / trial ring walls, top 4.8): Godot SpringArm3D sweeps a sphere, so the lens can slip over the
        // top edge / corner. The expanded-AABB slab test counts the square corner and stopped the shot 11 arm at 8.28 m; Godot's cast is 11.00 m.
        // Distance from the lens centre to the box is convex along the arm: ternary-search its minimum, then bisect the first contact.
        const R = CAM.collisionRadius, yb = bx.bottom !== undefined ? bx.bottom : -0.2, yt = bx.top;
        const dist = (t) => {
          const qx0 = lx + ldx * t, qz0 = lz + ldz * t, qy = py + dy * t;
          const qx = Math.max(Math.abs(qx0) - bx.hw, 0), qz = Math.max(Math.abs(qz0) - bx.hd, 0), qyv = Math.max(yb - qy, 0, qy - yt);
          return Math.sqrt(qx * qx + qz * qz + qyv * qyv);
        };
        if (dist(0) <= R) continue; // pivot already inside (Godot excludes the starting overlap)
        let lo = 0, hi = best;
        for (let k = 0; k < 40; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (dist(m1) < dist(m2)) hi = m2; else lo = m1; }
        if (dist((lo + hi) / 2) > R) continue;
        let a = 0, b2 = (lo + hi) / 2;
        for (let k = 0; k < 30; k++) { const m = (a + b2) / 2; if (dist(m) <= R) b2 = m; else a = m; }
        if (b2 < best) best = b2;
        continue;
      }
      const ex = bx.hw + CAM.collisionRadius, ez = bx.hd + CAM.collisionRadius; if (Math.abs(lx) < ex && Math.abs(lz) < ez) continue; // pivot already inside
      let t0 = 0, t1 = best, okb = true;
      for (const [o, d, e] of [[lx, ldx, ex], [lz, ldz, ez]]) {
        if (Math.abs(d) < 1e-9) { if (Math.abs(o) >= e) { okb = false; break; } continue; }
        let ta = (-e - o) / d, tb = (e - o) / d; if (ta > tb) { const tt = ta; ta = tb; tb = tt; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { okb = false; break; }
      }
      if (okb && t0 >= 0 && t0 < best) best = t0;
    }
    if (py + dy * best < CAM.collisionRadius && dy < 0) best = Math.min(best, (py - CAM.collisionRadius) / -dy); // floor
    return Math.max(0, best);
  }
  function armLenAt(yv, pitch, want) { const cp = Math.cos(pitch); return armHit(C.pivot.x, C.pivot.y, C.pivot.z, Math.sin(yv) * cp, -Math.sin(pitch), Math.cos(yv) * cp, want); }
  function pickClear(baseYaw, pitch, want) {
    const baseLen = armLenAt(baseYaw, pitch, want), need = Math.min(want, CLR.minArm) + (Math.abs(C.clearGoal) > 0.001 ? CLR.releaseMargin : 0);
    if (baseLen >= need) return 0;
    const first = Math.abs(C.clearGoal) > 0.001 ? Math.sign(C.clearGoal) : 1; let bestOff = 0, bestLen = baseLen;
    for (let k = 1; k <= CLR.steps; k++) for (const sg of [first, -first]) {
      const off = sg * k * CLR.step, l = armLenAt(baseYaw + off, pitch, want);
      if (l >= Math.min(want, CLR.goodArm)) return off;
      if (l > bestLen) { bestLen = l; bestOff = off; }
    }
    return bestLen >= Math.min(want, CLR.minArm) ? bestOff : 0;
  }
  function camFollow(dt, B, V, L) {
    if (!C.on) return false;
    const T = FX().T, p = V.root.position;
    const manual = C.rmb || C.touchManual;
    C.manual = manual;
    const k = clamp(CAM.followSmoothness * Math.max(dt, 1e-4), 0, 1);
    if (C.last && dt > 0 && !manual && C.auto) {
      const mx = p.x - C.last.x, mz = p.z - C.last.z;
      const sp = Math.hypot(mx, mz) / Math.max(1e-4, dt);
      if (sp >= CAM.autoFollowMinSpeed && sp < CAM.teleportSpeed) C.yaw = lerpAngle(C.yaw, Math.atan2(-mx, -mz), clamp(CAM.autoFollowSpeed * dt, 0, 1));
    }
    if (C.last && dt > 0 && Math.hypot(p.x - C.last.x, p.z - C.last.z) / Math.max(1e-4, dt) >= CAM.teleportSpeed) C.snapClear = true;
    C.last = { x: p.x, z: p.z };
    const boss = L.boss && L.boss.alive ? L.boss : null;
    C.boss = !!boss;
    const wantDist = C.boss ? Math.max(C.dist, CAM.bossDistance) : C.dist; // spring_length is set, not smoothed
    const wantPitch = C.boss ? Math.min(C.pitch, CAM.bossPitch) : C.pitch;
    const ry = V.root.rotation.y, so = [-CAM.shoulder[0], CAM.shoulder[1], CAM.shoulder[2]]; // Godot _local_shoulder(): x mirrored (body centre since Dec 8)
    const piv = new T.V3(p.x + so[0] * Math.cos(ry) + so[2] * Math.sin(ry), p.y + so[1], p.z - so[0] * Math.sin(ry) + so[2] * Math.cos(ry));
    if (!C.init || !C.pivot) { C.pivot = piv.clone(); C.sYaw = C.yaw; C.sPitch = wantPitch; C.init = true; C.look = null; }
    else if (dt > 0) {
      C.pivot.lerp(piv, k);
      C.sYaw = lerpAngle(C.sYaw, C.yaw, k); C.sPitch = lerp(C.sPitch, wantPitch, k);
    }
    C.sDist = wantDist;
    { // clear view (scan on wall-clock time like the explore camera's exit timer: headless frames are slow and the game dt is clamped)
      const now = performance.now() / 1000, snapNow = !C.clearInit || (dt > 0 && C.snapClear);
      if (!CLR.enabled) { C.clear = C.clearGoal = 0; }
      else {
        if (snapNow || now - C.clearAt >= CLR.scan) { C.clearAt = now; C.clearGoal = pickClear(C.sYaw + CAM.sideAngle, wantPitch, wantDist); }
        if (snapNow) C.clear = C.clearGoal; else C.clear += (C.clearGoal - C.clear) * clamp(CLR.rate * Math.max(dt, 0), 0, 1);
      }
      C.clearInit = true; C.snapClear = false;
    }
    const vy = C.sYaw + CAM.sideAngle + C.clear; // lens yaw = follow yaw swung to the side (Godot view_yaw()) + the clear-view swing
    const cp = Math.cos(C.sPitch), dx = Math.sin(vy) * cp, dy = -Math.sin(C.sPitch), dz = Math.cos(vy) * cp;
    C.hit = armHit(C.pivot.x, C.pivot.y, C.pivot.z, dx, dy, dz, C.sDist);
    B.pos.set(C.pivot.x + dx * C.hit, C.pivot.y + dy * C.hit, C.pivot.z + dz * C.hit);
    // look: the arm's focus (instant); in a boss fight lean toward the boss, smoothed by follow_smoothness
    let want = C.pivot.clone();
    if (boss) {
      const bp = boss.root.position, sc = Math.max(1, (boss.root.scale && boss.root.scale.y) || 1);
      want.lerp(new T.V3(bp.x, bp.y + CAM.bossLookLift * sc + 1, bp.z), CAM.bossFrameWeight);
      C.look = C.look ? C.look.lerp(want, clamp(1 - Math.exp(-Math.max(dt, 0) * CAM.followSmoothness), 0, 1)) : want;
    } else C.look = want;
    B.look.copy(C.look); B.lookTarget && B.lookTarget.copy(C.look);
    const charge = V.charging ? clamp(V.charge || 0, 0, 1) : 0;
    B.fov = CAM.fov - CAM.chargeFovDrop * charge;
    return true;
  }
  // screen-relative (x right, z down) -> world, by the camera yaw
  function toWorld(x, z) { if (!C.on) return { x, z }; const c = Math.cos(C.sYaw), s = Math.sin(C.sYaw); return { x: x * c + z * s, z: -x * s + z * c }; }
  function camRel(v) { if (!C.on || (!v.x && !v.z)) return v; const w = toWorld(v.x, v.z); v.x = w.x; v.z = w.z; return v; }
  const camForward = () => (C.on ? { x: -Math.sin(C.sYaw), z: -Math.cos(C.sYaw) } : { x: 0, z: -1 });

  // desktop: right-drag orbits, wheel zooms while RMB is held (close camera only)
  const canvas = () => document.querySelector('canvas');
  addEventListener('mousedown', (e) => { if (e.button === 2 && C.on && e.target === canvas()) C.rmb = true; }, true);
  addEventListener('mouseup', (e) => { if (e.button === 2) C.rmb = false; }, true);
  addEventListener('blur', () => { C.rmb = false; });
  addEventListener('mousemove', (e) => { if (C.rmb && (e.buttons & 2)) orbit(e.movementX || 0, e.movementY || 0); }, true);
  addEventListener('wheel', (e) => {
    const f = FX(); if (!C.on || !C.rmb || !f || f.L.state !== 'play') return; // Misty: wheel zooms while RMB is held
    zoom(Math.sign(e.deltaY) * CAM.zoomStep); e.preventDefault();
  }, { passive: false, capture: true });

  // Druid magic on Q (Godot / Misty's EGC-11 binding; Orc keeps Blood Rush on Q)
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyQ' || e.repeat) return;
    const f = FX(), h = f && f.hero();
    if (h && h.hero === 'druid') { druidMagic(); }
  }, true);

  // ------------------------------------------------------------------ settings (pause + main menu)
  function settingsButtons() { return; // v9.19: Godot's pause/title menus have no camera toggles
    for (const id of ['pause', 'menu']) {
      const box = document.querySelector(`#${id} .menu-btns`);
      if (!box || box.querySelector('.tvCamBtn')) continue;
      const a = document.createElement('button'); a.className = 'tvCamBtn'; a.dataset.set = 'cam';
      const b = document.createElement('button'); b.className = 'tvCamBtn'; b.dataset.set = 'auto';
      a.onclick = () => { setCamera(!C.on); }; b.onclick = () => { setAutoFollow(!C.auto); };
      const anchor = box.querySelector('[data-act=menuquit],[data-act=quit]');
      box.insertBefore(a, anchor); box.insertBefore(b, anchor);
    }
    syncSettings();
  }
  function syncSettings() {
    document.querySelectorAll('.tvCamBtn[data-set=cam]').forEach((x) => { x.textContent = `Camera: ${C.on ? 'Close-up' : 'Classic'}`; });
    document.querySelectorAll('.tvCamBtn[data-set=auto]').forEach((x) => { x.textContent = `Auto-follow: ${C.auto ? 'On' : 'Off'}`; x.disabled = !C.on; });
  }
  function setCamera(on) { C.on = !!on; LS('tvCamClose', C.on ? '1' : '0'); C.init = false; syncSettings(); }
  function setAutoFollow(on) { C.auto = !!on; LS('tvCamAuto', C.auto ? '1' : '0'); syncSettings(); }

  // ------------------------------------------------------------------ hooks
  function tick(real, scaled) {
    const f = FX(); if (!f) return;
    boltsTick(scaled);
    for (const e of f.L.enemies) if (e.chillT > 0) { e.chillT -= scaled; if (e.alive && Math.random() < 0.15) f.burst.emit(e.root.position.clone().setY(1), 0x8cebff, 1, 1, 0.4, 1, 0); }
    if (f.L.boss && f.L.boss.chillT > 0) f.L.boss.chillT -= scaled;
  }
  function boot() {
    const x = window.TVx;
    if (!window.TVfx || !x || !document.body) return setTimeout(boot, 30);
    const baseRun = x.runStart, baseTick = x.tick;
    Object.assign(x, {
      version: 'v9.12.0',
      runStart() { baseRun && baseRun.apply(x, arguments); const h = FX().hero(); if (h && h.hero === 'druid') dressDruid(h); rollLineup(); camReset(); },
      tick(r, s) { baseTick && baseTick.call(x, r, s); tick(r, s); },
      druidBegin, druidSlam, druidTick, druidDash, druidMagic, druidStats: STATS, druidCfg: DR,
      lineupBoss, rollLineup, realmCleared, fusionInfo, run: RUN, fusions: FUSIONS,
      variability: () => loadV(), druidUnlocked: () => !!loadV().druid, noRepeatWindow: NO_REPEAT_WINDOW,
      camFollow, camRel, toWorld, camForward, cam: C, camCfg: CAM, clr: CLR, orbit, zoom, setCamera, setAutoFollow, camReset,
      setTouchOrbit(on) { C.touchManual = !!on; },
    });
    syncDruidCard(); settingsButtons();
    const hint = document.querySelector('.hero[data-hero=druid] .heroLock'); if (hint) hint.textContent = DRUID_LOCKED_HINT;
  }
  boot();
})();

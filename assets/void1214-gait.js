// Dark Logic Studios — The Void web v12.14: hero leg gait (Dec 14). Same numbers and steps as Godot
// scripts/actors/hero_leg_gait.gd (parity).
// Why: the hand-keyed Run clips of Varga, Lyriel and the Druid swing the legs mostly behind the body, keep the feet
// 6–9 cm above the floor and cover about 1–2 m/s of ground, while the heroes move at 7.6–8.5 m/s. The feet skated
// and floated, and running sideways or backwards played the forward stride.
// What: after the animation mixer poses the hero, the legs are re-solved every frame:
//  * a gait phase whose cadence follows the real ground speed (the Run clip is time-locked to it, so the arms stay
//    in step with the legs);
//  * each foot is planted on the floor where the hip will pass over it, holds still while it carries the weight,
//    then swings in an arc to the next predicted spot, in whatever direction the body is travelling;
//  * a two-bone solve (thigh, shin) with the knee bending toward the body's front, the foot pitched heel-to-toe;
//  * the hips drop and bob with the stride and lean into the run.
// The layer fades in with speed (standing keeps the authored Idle) and stays off for attacks, dodges, hits and death.
// Hook: the bundle calls window.TVgait.tick(hero, dt) right after the hero mixer update.
(() => {
 'use strict';
 const P = {
  cadenceBase: 0.8, // gait cycles (two steps) per second at zero speed
  cadencePerMps: 0.18, // + per m/s of ground speed
  cadenceMin: 0.9,
  cadenceMax: 2.6,
  contactLegs: 0.85, // ground-contact travel per footfall, in leg lengths
  dutyMin: 0.18, // share of the cycle each foot is on the ground (sprint .. walk)
  dutyMax: 0.62,
  liftLegs: 0.5, // swing-foot lift at full speed, in leg lengths
  liftMinLegs: 0.1,
  crouchLegs: 0.13, // hip drop at full speed, in leg lengths
  bobLegs: 0.03, // hip bob (low at mid-stance, high in flight), in leg lengths
  fullSpeed: 8.0, // m/s where crouch / lift / lean / foot pitch reach full size
  leanMax: 0.16, // rad, lean into the direction of travel at full speed
  kneeOut: 0.15, // knee pole: body front + this much outward
  reach: 0.985, // never fully lock the knee
  stanceWidth: 0.7, // running foot spacing, share of the standing spacing
  startSpeed: 0.35, // m/s: the leg layer starts to fade in
  blendSpeed: 1.6, // m/s: the leg layer is fully on
  fadeIn: 10, // 1/s
  fadeOut: 14, // 1/s
  velSmooth: 14, // 1/s ground-velocity smoothing
  popDecay: 18, // 1/s decay of a foot jump (phase jump, re-plant)
  teleport: 3.0, // m in one frame = teleport / floating-origin recenter -> re-plant
  toeHeel: 0.12, // rad foot pitch at heel strike (toes up)
  toeOff: -0.35, // rad at toe-off (toes down)
  toeSwing: -0.6, // rad early swing
  sideCadence: 0.6, // cadence x(1 + this) running straight sideways (shorter side steps)
  backCadence: 0.3, // cadence x(1 + this) running straight backwards
  runSpeed: 0.25, // m/s of real ground speed: below it the hero idles (Godot Player.idle_speed_threshold)
  faceAimWhileRunning: false // true = the old twin-stick facing: always face the mouse aim while running
 };
 // Normalised clip time where the LEFT foot is at mid-stance (measured from the GLB clips; Godot uses the same table).
 const CLIP_MID = {
  orc: { Run: 0.10 },
  archer: { Run: 0.19 },
  druid: { Run: 0.10, Walk: 0.09 }
 };
 // Per-hero shaping (multipliers). The Druid's long tabard panels are skinned to the thighs and stretch on a long
 // stride, so his steps are quicker and shorter, with less crouch and lift.
 const HERO = {
  druid: { cadence: 1.35, crouch: 0.5, lift: 0.7 }
 };
 const LOCO = { Run: 1, Walk: 1, Idle: 1, CrossRendCharge: 1, ChargeHold: 1 };
 const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
 const wrap = (x) => x - Math.floor(x + 0.5); // -> [-0.5, 0.5)
 const smoother = (u) => u * u * u * (u * (u * 6 - 15) + 10);
 const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

 function findBones(root) {
  const bones = [];
  root.traverse((o) => { if (o.isBone) bones.push(o); });
  const pick = (re, side) => bones.find((b) => {
   const n = norm(b.name);
   if (!re.test(n) || /toe|twist|roll|end|ik|pole|cape|socket/.test(n)) return false;
   return side === 'L' ? (n.startsWith('left') || /l$/.test(n)) : (n.startsWith('right') || /r$/.test(n));
  });
  const hips = bones.find((b) => /^(hips|pelvis)$/.test(norm(b.name))) || bones.find((b) => /hips|pelvis/.test(norm(b.name)));
  const legs = [];
  for (const side of ['L', 'R']) {
   const thigh = pick(/(thigh|upleg|upperleg)/, side),
    shin = pick(/(shin|calf|lowerleg|^leftleg$|^rightleg$|knee)/, side),
    foot = pick(/(foot|ankle)/, side);
   if (thigh && shin && foot && shin.parent === thigh && foot.parent === shin) legs.push({ side, thigh, shin, foot });
  }
  return hips && legs.length === 2 ? { hips, legs } : null;
 }

 function attach(h) {
  if (h.__gait) return h.__gait;
  const V3 = h.root.position.constructor,
   Q = h.root.quaternion.constructor;
  const g = { off: true, V3, Q };
  h.__gait = g;
  const found = findBones(h.root);
  if (!found) return g;
  Object.assign(g, found);
  // Rest measurements in hero-root space, taken in the bind pose; the clip pose is put back right after.
  let sk = null;
  h.root.traverse((o) => { if (o.isSkinnedMesh && o.skeleton && !sk) sk = o.skeleton; });
  const saved = sk ? sk.bones.map((b) => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]) : null;
  if (sk) sk.pose();
  h.root.updateMatrixWorld(true);
  const inv = h.root.matrixWorld.clone().invert();
  const fwdW = new V3(0, 0, 1).applyQuaternion(h.root.getWorldQuaternion(new Q()));
  const loc = (b) => b.getWorldPosition(new V3()).applyMatrix4(inv);
  const ank = g.legs.map((leg) => loc(leg.foot));
  const midX = (ank[0].x + ank[1].x) / 2;
  g.legs.forEach((leg, i) => {
   const t = loc(leg.thigh), k = loc(leg.shin), a = ank[i];
   leg.len = t.distanceTo(k) + k.distanceTo(a);
   leg.ankleH = a.y;
   leg.lat = new V3(midX + (a.x - midX) * P.stanceWidth, 0, 0); // under-hip foot spot, hero-root space
   leg.out1 = new V3(Math.sign(a.x - midX) || 1, 0, 0); // outward, hero-root space
   leg.toeLocal = fwdW.clone().applyQuaternion(leg.foot.getWorldQuaternion(new Q()).invert()); // toe dir in foot space
   leg.planted = false;
   leg.plant = new V3();
   leg.from = new V3();
   leg.hasFrom = false;
   leg.out = new V3();
   leg.pop = new V3();
   leg.lastTarget = new V3();
   leg.hasLast = false;
  });
  if (sk && saved) sk.bones.forEach((b, i) => { b.position.copy(saved[i][0]); b.quaternion.copy(saved[i][1]); b.scale.copy(saved[i][2]); });
  h.root.updateMatrixWorld(true);
  g.legLen = (g.legs[0].len + g.legs[1].len) / 2;
  g.mid = CLIP_MID[h.hero] || {};
  g.tune = Object.assign({ cadence: 1, crouch: 1, lift: 1 }, HERO[h.hero] || {});
  g.w = 0;
  g.phase = 0;
  g.vel = new V3();
  g.last = h.root.position.clone();
  g.curClip = null;
  g.F = new V3();
  g.rootQ = new Q();
  // three.js' PropertyMixer only writes a track when its value changed since the last frame, so a held key would
  // keep last frame's solved pose and the lean would add up. Remember what the clip gave and what we wrote.
  g.mem = [g.hips].concat(...g.legs.map((l) => [l.thigh, l.shin, l.foot])).map((b) => ({ b, aq: b.quaternion.clone(), ap: b.position.clone(), wq: b.quaternion.clone(), wp: b.position.clone(), on: false }));
  g.off = false;
  g.t = { a: new V3(), b: new V3(), c: new V3(), H: new V3(), goal: new V3(), q1: new Q(), q2: new Q(), q3: new Q() };
  g.k = { T: new V3(), K0: new V3(), A0: new V3(), d: new V3(), pole: new V3(), K: new V3(), A: new V3(), v1: new V3(), v2: new V3(), toe: new V3(), want: new V3(), out: new V3(),
   qT: new Q(), qS: new Q(), qd: new Q(), thighW: new Q(), shinW: new Q(), footW: new Q(), pW: new Q(), loc: new Q() };
  return g;
 }

 function clipName(h) {
  if (!h.cur) return null;
  for (const k in h.anims) if (h.anims[k] === h.cur) return k;
  return null;
 }

 function resetLegs(g) {
  for (const leg of g.legs) { leg.planted = false; leg.hasFrom = false; leg.hasLast = false; leg.pop.set(0, 0, 0); }
 }

 function tick(h, dt) {
  if (!h || !h.root) return;
  const g = h.__gait || attach(h);
  if (g.off) return;
  const t = g.t,
   root = h.root,
   pos = root.position;
  for (const m of g.mem) { // a track the mixer did not rewrite this frame still holds our pose: put the clip value back
   if (m.on && m.b.quaternion.equals(m.wq)) m.b.quaternion.copy(m.aq);
   if (m.on && m.b.position.equals(m.wp)) m.b.position.copy(m.ap);
   m.aq.copy(m.b.quaternion);
   m.ap.copy(m.b.position);
   m.on = false;
  }
  // ---------------------------------------------------------------- real ground velocity (position delta)
  if (dt > 0) {
   const dx = pos.x - g.last.x, dz = pos.z - g.last.z;
   if (Math.hypot(dx, dz) > P.teleport) { g.vel.set(0, 0, 0); resetLegs(g); }
   else {
    const k = 1 - Math.exp(-P.velSmooth * dt);
    g.vel.x += (dx / dt - g.vel.x) * k;
    g.vel.z += (dz / dt - g.vel.z) * k;
   }
   g.last.copy(pos);
  }
  const speed = Math.hypot(g.vel.x, g.vel.z);
  const clip = clipName(h);
  const busy = !h.alive || h.dodgeT > 0 || h.cstate === 'attack' || h.cstate === 'stagger' || h.cstate === 'dodge' || (h.druidBusy > 0 && clip !== 'Walk');
  const want = !busy && clip && LOCO[clip] ? clamp((speed - P.startSpeed) / (P.blendSpeed - P.startSpeed), 0, 1) : 0;
  if (dt > 0) g.w += (want - g.w) * (1 - Math.exp(-(want > g.w ? P.fadeIn : P.fadeOut) * dt));
  if (g.w < 0.002) {
   g.w = 0;
   resetLegs(g);
   g.curClip = clip;
   return;
  }
  const w = g.w,
   L = g.legLen;
  // ---------------------------------------------------------------- body frame
  root.updateMatrixWorld(true);
  const rootQ = root.getWorldQuaternion(g.rootQ);
  const F = g.F.set(0, 0, 1).applyQuaternion(rootQ);
  F.y = 0;
  F.normalize();
  // sideways / backwards steps are shorter and quicker than a forward stride
  const along = speed > 0.05 ? (F.x * g.vel.x + F.z * g.vel.z) / speed : 1;
  const sideways = Math.sqrt(Math.max(0, 1 - along * along));
  const dirMul = 1 + P.sideCadence * sideways + P.backCadence * Math.max(0, -along);
  // ---------------------------------------------------------------- cadence, duty, phase (Run clip time-locked)
  const f = clamp(P.cadenceBase + P.cadencePerMps * speed, P.cadenceMin, P.cadenceMax) * g.tune.cadence * dirMul;
  const duty = clamp(speed > 0.01 ? (P.contactLegs * L * f) / speed : P.dutyMax, P.dutyMin, P.dutyMax);
  const act = h.cur,
   mid = g.mid[clip] || 0;
  if (dt > 0) g.phase += f * dt;
  if ((clip === 'Run' || clip === 'Walk') && act) {
   const dur = act.getClip().duration || 1;
   if (g.curClip !== clip) act.time = ((((g.phase + mid) % 1) + 1) % 1) * dur; // entering Run: carry the stride on
   else g.phase = act.time / dur - mid;
   act.timeScale = f * dur;
  }
  g.phase -= Math.floor(g.phase);
  g.curClip = clip;
  const gy = root.getWorldPosition(t.a).y;
  const sp01 = Math.min(1, speed / P.fullSpeed);
  // ---------------------------------------------------------------- hips: crouch + bob, lean into the run
  const hips = g.hips;
  const drop = w * L * (P.crouchLegs * g.tune.crouch * sp01 + P.bobLegs * Math.min(1, speed / 4) * Math.cos(4 * Math.PI * g.phase));
  const hp = hips.getWorldPosition(t.b);
  hp.y -= drop;
  hips.position.copy(hips.parent.worldToLocal(hp));
  if (speed > 0.05) {
   const ax = t.c.set(g.vel.z, 0, -g.vel.x).normalize(); // up x travel direction
   const ahead = Math.max(0, along); // full lean running forward, less sideways / backwards
   t.q1.setFromAxisAngle(ax, w * P.leanMax * sp01 * (0.35 + 0.65 * ahead)).multiply(hips.getWorldQuaternion(t.q2));
   hips.quaternion.copy(hips.parent.getWorldQuaternion(t.q3).invert().multiply(t.q1));
  }
  hips.updateMatrixWorld(true);
  // ---------------------------------------------------------------- legs
  const jump = 0.35 * L + 3 * speed * Math.max(dt, 1 / 60);
  for (const leg of g.legs) {
   const q = wrap(g.phase + (leg.side === 'L' ? 0 : 0.5));
   const stance = Math.abs(q) < duty / 2;
   const lat = t.a.copy(leg.lat).applyQuaternion(rootQ);
   const H = t.H.set(pos.x + lat.x, gy + leg.ankleH, pos.z + lat.z); // this foot's spot under the hips, now
   const goal = t.goal;
   let pitch;
   if (stance) {
    if (!leg.planted) {
     leg.planted = true;
     const tm = -q / f; // seconds until mid-stance: plant where the hip will be then
     leg.plant.set(H.x + g.vel.x * tm, H.y, H.z + g.vel.z * tm);
    }
    leg.hasFrom = false;
    goal.copy(leg.plant);
    pitch = P.toeHeel + (P.toeOff - P.toeHeel) * clamp((q + duty / 2) / duty, 0, 1);
   } else {
    if (leg.planted) { leg.planted = false; leg.from.copy(leg.plant); leg.hasFrom = true; }
    if (!leg.hasFrom) { leg.foot.getWorldPosition(leg.from); leg.from.y = Math.max(leg.from.y, H.y); leg.hasFrom = true; }
    const sw = q > 0 ? q - duty / 2 : q + 1 - duty / 2;
    const u = clamp(sw / (1 - duty), 0, 1);
    const tm = (q > 0 ? 1 - q : -q) / f; // seconds until this foot's next mid-stance
    const nx = H.x + g.vel.x * tm, nz = H.z + g.vel.z * tm;
    const e = smoother(u);
    const lift = L * Math.max(P.liftMinLegs, P.liftLegs * g.tune.lift * sp01) * Math.sin(Math.PI * Math.pow(u, 0.75)); // peaks early: heel kicks up behind
    goal.set(leg.from.x + (nx - leg.from.x) * e, leg.from.y + (H.y - leg.from.y) * e + lift, leg.from.z + (nz - leg.from.z) * e);
    pitch = u < 0.3 ? P.toeOff + (P.toeSwing - P.toeOff) * (u / 0.3) : P.toeSwing + (P.toeHeel - P.toeSwing) * smoother((u - 0.3) / 0.7);
   }
   // a jump in the goal (phase jump, re-plant) fades out instead of popping
   if (leg.hasLast && leg.lastTarget.distanceTo(goal) > jump) leg.pop.copy(leg.out).sub(goal);
   leg.lastTarget.copy(goal);
   leg.hasLast = true;
   if (dt > 0) leg.pop.multiplyScalar(Math.exp(-P.popDecay * dt));
   leg.out.copy(goal).add(leg.pop);
   solveLeg(g, leg, leg.out, F, rootQ, pitch * sp01, w);
  }
  for (const m of g.mem) { m.wq.copy(m.b.quaternion); m.wp.copy(m.b.position); m.on = true; }
 }

 // Two-bone solve of one leg onto `goal` (world), knee toward the body's front; writes local rotations blended by w.
 function solveLeg(g, leg, goal, F, rootQ, pitch, w) {
  const k = g.k;
  const T = leg.thigh.getWorldPosition(k.T),
   K0 = leg.shin.getWorldPosition(k.K0),
   A0 = leg.foot.getWorldPosition(k.A0);
  const L1 = T.distanceTo(K0), L2 = K0.distanceTo(A0);
  const d = k.d.copy(goal).sub(T);
  let dist = d.length();
  if (dist < 1e-5 || L1 < 1e-5 || L2 < 1e-5) return;
  d.divideScalar(dist);
  dist = clamp(dist, Math.abs(L1 - L2) + 1e-3, (L1 + L2) * P.reach);
  const out = k.out.copy(leg.out1).applyQuaternion(rootQ);
  const pole = k.pole.copy(F).addScaledVector(out, P.kneeOut);
  pole.addScaledVector(d, -pole.dot(d));
  if (pole.lengthSq() < 1e-8) pole.copy(F);
  pole.normalize();
  const cosA = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const K = k.K.copy(T).addScaledVector(d, L1 * cosA).addScaledVector(pole, L1 * sinA);
  const A = k.A.copy(T).addScaledVector(d, dist);
  // thigh: swing its bone direction onto the new knee
  const qT = k.qT.setFromUnitVectors(k.v1.copy(K0).sub(T).normalize(), k.v2.copy(K).sub(T).normalize());
  const thighNew = leg.thigh.getWorldQuaternion(k.thighW).premultiply(qT);
  // shin: once the thigh has moved, swing the shin onto the new ankle
  const qS = k.qS.setFromUnitVectors(k.v1.copy(A0).sub(K0).applyQuaternion(qT).normalize(), k.v2.copy(A).sub(K).normalize());
  const shinNew = leg.shin.getWorldQuaternion(k.shinW).premultiply(qT).premultiply(qS);
  // foot: toes along the body's front, pitched heel-to-toe
  const footNew = leg.foot.getWorldQuaternion(k.footW).premultiply(qT).premultiply(qS);
  const toe = k.toe.copy(leg.toeLocal).applyQuaternion(footNew).normalize();
  const want = k.want.copy(F).multiplyScalar(Math.cos(pitch));
  want.y += Math.sin(pitch);
  want.normalize();
  footNew.premultiply(k.qd.setFromUnitVectors(toe, want));
  // local = parentWorld^-1 * world, blended with the clip pose by the layer weight
  const setLocal = (bone, qW, parentW) => {
   k.loc.copy(parentW).invert().multiply(qW);
   if (w >= 0.999) bone.quaternion.copy(k.loc);
   else bone.quaternion.slerp(k.loc, w);
  };
  setLocal(leg.thigh, thighNew, leg.thigh.parent.getWorldQuaternion(k.pW));
  setLocal(leg.shin, shinNew, thighNew);
  setLocal(leg.foot, footNew, shinNew);
  leg.thigh.updateMatrixWorld(true);
 }

 // Run or Idle from the real ground speed (Godot Player._update_locomotion_anim), so the hero keeps stepping while she
 // slows to a stop and stands still when a wall blocks her. `o` = the move input (fallback before the first frame).
 function moving(h, o) {
  const g = h && h.__gait;
  if (!g || g.off) return !!(o && o.lengthSq());
  return Math.hypot(g.vel.x, g.vel.z) > P.runSpeed || (!!(o && o.lengthSq()) && Math.hypot(g.vel.x, g.vel.z) > 0.05);
 }

 // Facing while moving (Godot Player._locomotion_facing): face where she runs; turn to the aim while charging, during
 // an attack, or when an aim stick (touch / gamepad) is held. Mouse aim no longer spins her into a backwards run;
 // her swings and shots still turn to the cursor.
 function facing(h, o, aimYaw, R) {
  const moveIn = o && o.lengthSq() > 1e-6;
  if (moveIn && !P.faceAimWhileRunning && !h.charging && !(h.lockT > 0) && !(R && R.ta)) return Math.atan2(o.x, o.z);
  return aimYaw;
 }

 function speed(h) {
  const g = h && h.__gait;
  return g && !g.off ? Math.hypot(g.vel.x, g.vel.z) : 0;
 }

 window.TVgait = { P, CLIP_MID, HERO, attach, tick, moving, facing, speed, version: '12.14.0' };
})();

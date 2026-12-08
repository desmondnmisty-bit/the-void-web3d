// Limb motion pass (Dec 8, 2026). Misty: "the characters knees don't bend and the arms and wrists don't move,
// the blades just sit there." Layers secondary limb motion onto every humanoid clip of a GLB, in place:
//   locomotion: knee flex in the swing phase (timed from the clip's own thigh swing), elbow bend + swing,
//               wrist sway (lagging the arm), ankle follow-through;
//   idle / holds: breathing elbows + wrists + soft knees (only on bones the clip leaves still);
//   attacks / casts: wrist cock + snap through the strike, elbow load on still forearms, weight-shift knees.
// Death / hit / dodge / respawn / intro / teleport / frozen clips are left exactly as authored.
// The same code runs on the Godot source GLB and on the web GLB, so both builds get identical clips.
// Idempotent: the asset is stamped extras.limbfx1208 and skipped when seen again.
// Usage: node limbfx.mjs in.glb out.glb [--dry]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [inp, outp, ...flags] = process.argv.slice(2);
const DRY = flags.includes('--dry');
const D2R = Math.PI / 180;
const doc = await io.read(inp);
const root = doc.getRoot();
const ex = root.getExtras() || {};
if (ex.limbfx1208) { console.log('SKIP already done', inp); if (!DRY && outp !== inp) await io.write(outp, doc); process.exit(0); }
const skin = root.listSkins()[0];
if (!skin) { console.log('SKIP no skin', inp); process.exit(0); }
const joints = skin.listJoints();
if (joints.some((j) => /^mixamorig/i.test(j.getName()))) { console.log('SKIP mixamo mocap rig (limbs already fully keyed)', inp); process.exit(0); }
const clean = (n) => n.replace(/^mixamorig:?/i, '');
function sideOf(n) {
  n = clean(n);
  if (/^Left|^L_|^Left_|[._]L$|[._]L[._]/.test(n)) return 'L';
  if (/^Right|^R_|^Right_|[._]R$|[._]R[._]/.test(n)) return 'R';
  return null;
}
function roleOf(n) {
  const c = clean(n);
  if (/twist|socket|weapon|ik|pole|index|middle|ring|pinky|thumb|2[._]/i.test(c)) return null;
  if (/(up|upper)_?leg|thigh/i.test(c)) return 'thigh';
  if (/(Left|Right)_?Leg$|lower_?leg|shin|calf/i.test(c)) return 'shin';
  if (/foot/i.test(c) && !/toe/i.test(c)) return 'foot';
  if (/fore_?arm|lower_?arm/i.test(c)) return 'farm';
  if (/(Left|Right)_?Arm$|upper_?arm/i.test(c) || /^Arm[._][LR]$/i.test(c)) return 'uarm';
  if (/hand/i.test(c)) return 'hand';
  return null;
}
const R = { L: {}, R: {} };
for (const j of joints) { const r = roleOf(j.getName()), s = sideOf(j.getName()); if (r && s && !R[s][r]) R[s][r] = j; }
// world rest transforms
const wm = new Map();
const m4 = (n) => new THREE.Matrix4().fromArray(n.getWorldMatrix());
for (const j of joints) wm.set(j, m4(j));
const wpos = (n) => new THREE.Vector3().setFromMatrixPosition(wm.get(n) || m4(n));
const wrot = (n) => { const q = new THREE.Quaternion(); (wm.get(n) || m4(n)).decompose(new THREE.Vector3(), q, new THREE.Vector3()); return q; };
const UP = new THREE.Vector3(0, 1, 0);
let F = new THREE.Vector3(0, 0, 1);
// Facing: glTF +Z unless the feet point clearly the other way (toe child of the foot).
for (const s of ['L', 'R']) { const f = R[s].foot; const k = f && f.listChildren()[0]; if (f && k) { const d = wpos(k).sub(wpos(f)); d.y = 0; if (d.length() > 1e-4 && Math.abs(d.z) > Math.abs(d.x) && d.z < 0) F = new THREE.Vector3(0, 0, -1); } }
const childOf = { thigh: 'shin', shin: 'foot', uarm: 'farm', farm: 'hand' };
function boneDir(s, role) {
  const b = R[s][role]; const c = childOf[role] && R[s][childOf[role]];
  let d;
  if (c) d = wpos(c).sub(wpos(b));
  else { const k = b.listChildren().find((x) => !/socket|weapon/i.test(x.getName())); d = k ? wpos(k).sub(wpos(b)) : null; }
  if (!d || d.length() < 1e-5) { if (role === 'foot') d = F.clone(); else if (role === 'hand') { const fa = R[s].farm; d = fa ? wpos(b).sub(wpos(fa)) : new THREE.Vector3(0, -1, 0); } else d = new THREE.Vector3(0, -1, 0); }
  return d.normalize();
}
// local hinge axis: positive angle moves the bone's tip toward `move` (world)
function hinge(s, role, move) {
  const b = R[s][role]; if (!b) return null;
  const d = boneDir(s, role); let ax = new THREE.Vector3().crossVectors(d, move);
  if (ax.length() < 0.25) { ax = new THREE.Vector3().crossVectors(UP, F); if (s === 'L') ax.negate(); }
  ax.normalize();
  return ax.applyQuaternion(wrot(b).invert()).normalize();
}
const BACK = F.clone().negate(), DOWN = UP.clone().negate();
const AX = {};
for (const s of ['L', 'R']) AX[s] = {
  thigh: hinge(s, 'thigh', F),   // + = swing forward
  shin: hinge(s, 'shin', BACK),  // + = knee flex
  foot: hinge(s, 'foot', DOWN),  // + = toes down
  uarm: hinge(s, 'uarm', F),     // + = swing forward
  farm: hinge(s, 'farm', F.clone().add(UP.clone().multiplyScalar(0.3)).normalize()), // + = elbow flex
  hand: hinge(s, 'hand', F),     // + = wrist flex
};
const have = (s, r) => !!(R[s][r] && AX[s][r]);
const humanoid = ['L', 'R'].every((s) => have(s, 'thigh') && have(s, 'shin') && have(s, 'uarm') && have(s, 'farm'));
console.log(inp.split('/').pop(), 'facing', F.z > 0 ? '+Z' : '-Z', 'humanoid', humanoid, JSON.stringify(Object.fromEntries(['L', 'R'].map((s) => [s, Object.fromEntries(Object.entries(R[s]).map(([k, v]) => [k, v.getName()]))]))));
if (!humanoid) { console.log('SKIP not a humanoid rig'); if (!DRY && outp !== inp) await io.write(outp, doc); process.exit(0); }

// ---------- sampling helpers
function chanOf(anim, node) { return anim.listChannels().find((c) => c.getTargetNode() === node && c.getTargetPath() === 'rotation'); }
function restQ(node) { const r = node.getRotation(); return new THREE.Quaternion(r[0], r[1], r[2], r[3]); }
function sampler(anim, node) {
  const c = chanOf(anim, node);
  if (!c) { const q = restQ(node); return { f: () => q.clone(), interp: 'NONE' }; }
  const s = c.getSampler(), ti = s.getInput().getArray(), o = s.getOutput(), n = s.getInput().getCount(), it = s.getInterpolation();
  const el = []; const Q = [];
  const cubic = it === 'CUBICSPLINE';
  for (let i = 0; i < n; i++) { o.getElement(cubic ? i * 3 + 1 : i, el); Q.push(new THREE.Quaternion(el[0], el[1], el[2], el[3]).normalize()); }
  return { interp: it, f: (t) => {
    if (t <= ti[0]) return Q[0].clone(); if (t >= ti[n - 1]) return Q[n - 1].clone();
    let i = 1; while (i < n && ti[i] < t) i++;
    if (it === 'STEP') return Q[i - 1].clone();
    const u = (t - ti[i - 1]) / Math.max(1e-9, ti[i] - ti[i - 1]);
    return Q[i - 1].clone().slerp(Q[i], u);
  } };
}
function twist(q, ref, axis) { // signed angle of ref^-1 * q about axis
  const d = ref.clone().invert().multiply(q); if (d.w < 0) { d.x = -d.x; d.y = -d.y; d.z = -d.z; d.w = -d.w; }
  return 2 * Math.atan2(d.x * axis.x + d.y * axis.y + d.z * axis.z, d.w);
}
function range(samp, T) { const q0 = samp.f(T[0]); let mx = 0; for (const t of T) { const q = samp.f(t); mx = Math.max(mx, 2 * Math.acos(Math.min(1, Math.abs(q0.dot(q))))); } return mx / D2R; }
const bump = (t, c, w) => Math.exp(-0.5 * ((t - c) / w) ** 2);

const SKIP = /death|defeat|respawn|dodge|hit|stagger|frozen|teleport|intro|spawn|burrow|erupt|kneel|backflip|phase|open|weakpoint|roll|flip|jump/i;
const LOCO = /run|walk|move|drift|charge_?loop|shieldchargeloop/i;
const IDLE = /idle|stance|hold|crossrendcharge$/i;
const buf = root.listBuffers()[0];
let touched = 0;
for (const anim of root.listAnimations()) {
  const name = anim.getName(); const short = name.split('@').pop();
  if (SKIP.test(short) && !/run|walk/i.test(short)) { console.log('  keep', short); continue; }
  // duration
  let dur = 0; for (const c of anim.listChannels()) dur = Math.max(dur, c.getSampler().getInput().getMax([])[0]);
  if (dur < 0.2) { console.log('  keep (short)', short); continue; }
  const kind = LOCO.test(short) ? 'loco' : IDLE.test(short) ? 'idle' : 'action';
  const N = Math.max(12, Math.round(dur * 30)); const T = []; for (let i = 0; i <= N; i++) T.push(dur * i / N);
  const S = {}, RG = {};
  for (const s of ['L', 'R']) { S[s] = {}; RG[s] = {}; for (const r of ['thigh', 'shin', 'foot', 'uarm', 'farm', 'hand']) if (have(s, r)) { S[s][r] = sampler(anim, R[s][r]); RG[s][r] = range(S[s][r], T); } }
  if (Object.values(S).some((x) => Object.values(x).some((y) => y.interp === 'CUBICSPLINE'))) { console.log('  keep (cubic)', short); continue; }
  const add = { L: {}, R: {} }; // role -> Float64Array of radians per T
  const put = (s, r, fn) => { if (!have(s, r)) return; const a = add[s][r] || (add[s][r] = new Float64Array(T.length)); T.forEach((t, i) => { a[i] += fn(t, i); }); };
  const loop = kind !== 'action';
  if (kind === 'loco') {
    const run = /run/i.test(short) || dur < 0.75;
    for (const s of ['L', 'R']) {
      const o = s === 'L' ? 'R' : 'L';
      // thigh swing signal from the clip itself
      const ref = S[s].thigh.f(0); let sig = T.map((t) => twist(S[s].thigh.f(t), ref, AX[s].thigh));
      let amp = Math.max(...sig) - Math.min(...sig);
      if (amp < 10 * D2R) { // clip leaves the legs still: no gait to follow
        console.log('   ', short, s, 'thigh still; legs untouched');
      } else {
        const v = sig.map((x, i) => { const a = sig[(i + 1) % T.length], b = sig[(i - 1 + T.length) % T.length]; return (i === 0 || i === T.length - 1) ? (sig[1] - sig[T.length - 2]) : (a - b); });
        const vm = Math.max(...v.map(Math.abs)) || 1;
        const kneeAmp = (run ? 50 : 34) * D2R * (RG[s].shin > 60 ? 0.4 : 1);
        const flex = v.map((x) => kneeAmp * Math.pow(Math.max(0, x / vm), 0.85) + (run ? 7 : 4) * D2R);
        // smooth (circular 3-tap) so the curve has no corners
        const sm = flex.map((x, i) => (flex[(i - 1 + T.length) % T.length] + 2 * x + flex[(i + 1) % T.length]) / 4);
        sm[T.length - 1] = sm[0];
        if (RG[s].shin <= 85) { put(s, 'shin', (t, i) => sm[i]); if (RG[s].foot < 10) put(s, 'foot', (t, i) => 0.3 * (sm[i] - (run ? 7 : 4) * D2R)); }
        // arm signal: own upper-arm swing, or the opposite leg's swing when the arm is still
        const uref = S[s].uarm.f(0); let usig = T.map((t) => twist(S[s].uarm.f(t), uref, AX[s].uarm));
        let uamp = Math.max(...usig) - Math.min(...usig);
        if (uamp < 8 * D2R) { const oref = S[o].thigh.f(0); usig = T.map((t) => twist(S[o].thigh.f(t), oref, AX[o].thigh)); uamp = Math.max(...usig) - Math.min(...usig);
          const mid = (Math.max(...usig) + Math.min(...usig)) / 2, k = (run ? 26 : 18) * D2R / Math.max(1e-6, uamp / 2);
          if (RG[s].uarm < 8) put(s, 'uarm', (t, i) => (usig[i] - mid) * k);
        }
        const umid = (Math.max(...usig) + Math.min(...usig)) / 2, un = usig.map((x) => (x - umid) / Math.max(1e-6, uamp / 2));
        const base = (run ? 24 : 14) * D2R * (RG[s].farm > 20 ? 0.5 : 1);
        if (RG[s].farm < 25) put(s, 'farm', (t, i) => base + 14 * D2R * Math.max(0, un[i]) + 4 * D2R * un[i]);
        const lag = Math.round(T.length * 0.1);
        if (RG[s].hand < 8) put(s, 'hand', (t, i) => 14 * D2R * un[(i - lag + (T.length - 1)) % (T.length - 1)]);
      }
    }
  } else if (kind === 'idle') {
    const n = Math.max(1, Math.round(dur / 2.2)), w = 2 * Math.PI * n / dur;
    for (const s of ['L', 'R']) {
      const ph = s === 'L' ? 0 : 0.9;
      if (RG[s].farm < 4) put(s, 'farm', (t) => (6 + 4 * Math.sin(w * t + ph)) * D2R);
      if (RG[s].hand < 4) put(s, 'hand', (t) => 7 * D2R * Math.sin(w * t + ph + 1.2));
      if (RG[s].uarm < 4) put(s, 'uarm', (t) => 2.5 * D2R * Math.sin(w * t + ph + 0.4));
      if (RG[s].shin < 4 && RG[s].thigh < 4) { put(s, 'shin', (t) => (4 + 2 * Math.sin(w * t)) * D2R); put(s, 'thigh', (t) => (2 + 1 * Math.sin(w * t)) * D2R); put(s, 'foot', (t) => -(2 + 1 * Math.sin(w * t)) * D2R); }
    }
  } else {
    // strike = fastest arm motion in the clip
    let ts = 0.45 * dur, best = -1;
    for (let i = 1; i < T.length; i++) { let sp = 0; for (const s of ['L', 'R']) for (const r of ['uarm', 'farm']) { const a = S[s][r].f(T[i - 1]), b = S[s][r].f(T[i]); sp += 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))); } if (sp > best + 1e-6) { best = sp; ts = (T[i - 1] + T[i]) / 2; } }
    if (best < 0.01) ts = 0.45 * dur;
    const wl = Math.max(0.06, 0.16 * dur), env = (t) => Math.min(1, t / (0.12 * dur + 1e-6), (dur - t) / (0.12 * dur + 1e-6)); // fade in/out so cross-fades stay clean
    for (const s of ['L', 'R']) {
      if (RG[s].hand < 8) put(s, 'hand', (t) => env(t) * (-22 * bump(t, ts - wl, wl * 0.8) + 30 * bump(t, ts + 0.3 * wl, wl * 0.6)) * D2R);
      if (RG[s].farm < 6) put(s, 'farm', (t) => env(t) * (28 * bump(t, ts - wl, wl) - 8 * bump(t, ts + 0.3 * wl, wl * 0.6)) * D2R);
      if (RG[s].shin < 6) { put(s, 'shin', (t) => env(t) * 10 * bump(t, ts, 1.6 * wl) * D2R); put(s, 'thigh', (t) => env(t) * 5 * bump(t, ts, 1.6 * wl) * D2R); }
    }
  }
  // write the new channels
  const tAcc = doc.createAccessor(name + '_limbfx_t').setType('SCALAR').setArray(new Float32Array(T)).setBuffer(buf);
  let nb = 0;
  for (const s of ['L', 'R']) for (const [r, arr] of Object.entries(add[s])) {
    const b = R[s][r], ax = AX[s][r], samp = S[s][r];
    const out = new Float32Array(T.length * 4); const dq = new THREE.Quaternion(); let prev = null;
    T.forEach((t, i) => { const q = samp.f(t).multiply(dq.setFromAxisAngle(ax, arr[i])).normalize(); if (prev && prev.dot(q) < 0) { q.x = -q.x; q.y = -q.y; q.z = -q.z; q.w = -q.w; } prev = q; out.set([q.x, q.y, q.z, q.w], i * 4); });
    if (loop && samp.f(0).angleTo(samp.f(dur)) < 2 * D2R) out.set(out.subarray(0, 4), (T.length - 1) * 4); // seamless loop (only when the clip itself loops)
    const oAcc = doc.createAccessor(name + '_' + b.getName() + '_limbfx').setType('VEC4').setArray(out).setBuffer(buf);
    const old = chanOf(anim, b);
    const smp = doc.createAnimationSampler().setInput(tAcc).setOutput(oAcc).setInterpolation('LINEAR');
    anim.addSampler(smp);
    if (old) { const os = old.getSampler(); old.setSampler(smp); if (!anim.listChannels().some((c) => c.getSampler() === os)) { anim.removeSampler(os); const oi = os.getInput(), oo = os.getOutput(); os.dispose(); if (oo && oo.listParents().length <= 1) oo.dispose(); if (oi && oi.listParents().length <= 1) oi.dispose(); } }
    else anim.addChannel(doc.createAnimationChannel().setTargetNode(b).setTargetPath('rotation').setSampler(smp));
    nb++;
  }
  touched++;
  console.log('  ', kind.padEnd(6), short, 'dur', dur.toFixed(2), 'bones', nb, kind === 'action' ? '' : '');
}
root.setExtras({ ...ex, limbfx1208: true });
if (!DRY && touched > 0) { await io.write(outp, doc); console.log('wrote', outp, 'clips', touched); } else console.log('no change', inp);

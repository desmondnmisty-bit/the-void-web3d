// ModelRig port (Godot scripts/actors/model_rig.gd) for three.js: GLB loading + cache, short clip names, crossfade,
// clip borrowing between rigs that share bone names (Meshy "mixamorig_" skeletons), procedural pivot motion for static
// models (and for any clip a rigged model lacks: Hit / Death / Attack), additive hit-flash, tint.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
// 1206: glTF textures default to anisotropy 1 (blurry/blocky at grazing angles); use the GPU max (clamped by three)
function sharpen(gltf) {
  gltf.scene.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) for (const k in m) { const t = m[k]; if (t && t.isTexture) t.anisotropy = 16; } });
}
export function loadGLB(url) {
  if (!cache.has(url)) cache.set(url, new Promise((res, rej) => loader.load(url, (g) => { sharpen(g); res(g); }, undefined, rej)));
  return cache.get(url);
}

const LOOPING = ['Idle', 'Run', 'Walk', 'Move', 'ChargeHold', 'CrossRendCharge', 'GaleDrift', 'PhaseDrift', 'ShieldChargeLoop'];
const HELPER_MESH = /_Col(\d|_|$|\s)|Collider|_LOD[1-9]|Body[._]?00[1-9]/i;
const PROC_CLIPS = ['Idle', 'Walk', 'Run', 'Move', 'Attack', 'ChillTouch', 'Hit', 'HitReact', 'Death', 'Spawn', 'Open', 'Roar', 'Dive', 'Slam', 'Soar', 'Channel'];
// Godot ModelRig @export "Procedural motion" defaults (EnemyDef.proc_tuning overrides per enemy via apply_tuning)
const RIG_DEFAULTS = { walk_bob: 0.07, walk_rate: 6.5, walk_roll: 0.07, walk_lean: 0.09, idle_breathe: 0.018, attack_lean_back: 0.22, attack_lunge: 0.32,
  attack_lunge_dist: 0, attack_rise: 0.06, hit_jolt: 0.25, death_tip: 1.35, spawn_time: 0.6, death_time: 0.8, open_time: 0.9, roar_time: 1.3, roar_rear: 0.2, roar_swell: 0.05, vein_windup_flare: 0.35,
  // Dec 3 kits (ModelRig 'Special poses')
  dive_time: 1.1, dive_height: 0.9, dive_reach: 1.2, dive_pitch: 0.55, slam_time: 1.15, slam_rear: 0.34, slam_squash: 0.12, soar_time: 1.2, soar_height: 0.7, soar_sway: 0.12, channel_time: 1.3, channel_lift: 0.25, channel_swell: 0.07 };
const LIGHT_K = 8 / 1.55; // Godot OmniLight energy -> three PointLight (same ratio as the realm boss aura)
const vec = (v, n) => (v && (v.Vector3 || v.Vector2)) || (Array.isArray(v) ? v : new Array(n).fill(0));
const col = (c) => (Array.isArray(c) ? new THREE.Color(c[0], c[1], c[2]) : new THREE.Color(c || '#ffffff'));
const MAX_EMISSION = 0.8;
const ease = (x, c) => { // Godot ease(x, curve), positive curves
  x = Math.min(1, Math.max(0, x));
  return c < 1 ? 1 - Math.pow(1 - x, 1 / c) : Math.pow(x, c);
};

export function shortAnimName(full) {
  if (full.includes('@')) return full.split('@').pop();
  const cut = full.indexOf('_');
  if (cut > 0 && full[0] === full[0].toUpperCase() && full[0] !== full[0].toLowerCase()) return full.slice(cut + 1);
  return full;
}

export class Rig {
  constructor() {
    this.root = new THREE.Group();
    this.model = null; this.pivot = null; this.mixer = null;
    this.names = new Map();            // short / raw name -> AnimationClip
    this.meshes = [];
    this.flashU = { value: new THREE.Vector4(1, 1, 1, 0) };
    this._flashDur = 0.1; this._flashA = 0;
    this.motion = false; this.hybrid = false;
    this.procAttackTime = 0.6; this._pc = ''; this._pt = 0; this._pl = 0; this._po = false; this._clock = Math.random() * Math.PI * 2;
    this.current = ''; this.action = null; this.lastOnce = '';
    this.deathTime = 0.8; this.spawnTime = 0.6; this.R = { ...RIG_DEFAULTS };
    this.veins = []; this.veinE = [0, 0]; this.veinRate = 2;
    this.skinBones = null;
  }

  async setup(url, scale) {
    const gltf = await loadGLB(url);
    const inst = SkeletonUtils.clone(gltf.scene);
    inst.scale.setScalar(scale);
    this.model = inst;
    this.pivot = new THREE.Group(); this.pivot.add(inst); this.root.add(this.pivot);
    inst.traverse((o) => {
      if (!o.isMesh) return;
      const label = o.name + ' ' + (o.parent ? o.parent.name : '');
      if (HELPER_MESH.test(label)) { o.visible = false; return; }
      o.castShadow = true; o.receiveShadow = false;
      if (o.isSkinnedMesh) o.frustumCulled = false;
      const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => this._prepMaterial(m.clone()));
      o.material = Array.isArray(o.material) ? mats : mats[0];
      this.meshes.push(o);
    });
    if (gltf.animations.length) {
      this.mixer = new THREE.AnimationMixer(inst);
      const seen = new Map();
      for (const raw of gltf.animations) {
        const n = seen.get(raw.name) || 0; seen.set(raw.name, n + 1);
        const clip = n ? raw.clone() : raw; if (n) clip.name = raw.name + (n + 1); // duplicate clip names (ice_sprite) -> name, name2
        this._register(clip);
      }
      if (!this.names.has('Walk') && this.names.has('Run')) this.names.set('Walk', this.names.get('Run'));
      if (!this.names.has('Spawn') && this.names.has('Respawn')) this.names.set('Spawn', this.names.get('Respawn'));
      this.mixer.addEventListener('finished', (e) => this._onFinished(e));
    }
    return this;
  }

  _prepMaterial(m) {
    if (m.emissive && m.emissiveIntensity > MAX_EMISSION) m.emissiveIntensity = MAX_EMISSION; // Rig._tame_emission
    const u = this.flashU;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFlash = u;
      sh.fragmentShader = 'uniform vec4 uFlash;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += uFlash.rgb * uFlash.a;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'tvflash';
    return m;
  }

  _register(clip) {
    const raw = clip.name, short = shortAnimName(raw);
    for (const k of [raw, short]) if (k && !this.names.has(k)) this.names.set(k, clip);
    this.names.set(raw, clip);
    if (LOOPING.includes(short) || LOOPING.includes(raw)) clip.userData = { loop: true };
  }

  /** Copies clips from a donor GLB that shares this skeleton's bone names. Only the Hips translation is kept, rescaled to
   *  this body's height ratio; rotations are used as-is. Clips the model already has are never replaced. */
  async borrowClips(donorUrl, wanted) {
    if (!this.mixer) return 0;
    const donor = await loadGLB(donorUrl);
    const hipsOf = (root) => { let h = null; root.traverse((o) => { if (o.name === 'mixamorig_Hips') h = o; }); return h; };
    const own = hipsOf(this.model), dh = hipsOf(donor.scene);
    // rest translation of the hips (local, unscaled): ratio of the two skeletons' hip heights
    const ratio = own && dh ? own.position.y / Math.max(dh.position.y, 0.001) : 1;
    let added = 0;
    for (const name of wanted) {
      const src = donor.animations.find((a) => a.name === name);
      if (!src || this.names.has(name)) continue;
      const clip = src.clone();
      clip.tracks = clip.tracks.filter((t) => {
        if (!t.name.endsWith('.position')) return true;
        if (!t.name.startsWith('mixamorig_Hips.')) return false;
        const v = t.values; for (let i = 0; i < v.length; i++) v[i] *= ratio;
        return true;
      });
      this._register(clip); added++;
    }
    return added;
  }

  tintEmission(color, amount) { // Godot ModelRig.tint_emission (hero placeholder bodies)
    const c = new THREE.Color(color[0], color[1], color[2]);
    for (const mesh of this.meshes) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!m.emissive) continue;
      m.emissive.lerp(c, amount); m.emissiveIntensity = Math.min(Math.max(m.emissiveIntensity, 0.6), MAX_EMISSION);
    }
  }
  tintAlbedo(tint, amount) { // BattleActorView._apply_look
    const mult = new THREE.Color(1, 1, 1).lerp(new THREE.Color(tint[0], tint[1], tint[2]), amount);
    for (const mesh of this.meshes) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m.color) m.color.multiply(mult);
      if (m.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0) m.emissive.lerp(new THREE.Color(tint[0], tint[1], tint[2]), amount);
    }
  }
  alias(short, clipName) { const c = this.names.get(clipName); if (c) { this.names.set(short, c); c.userData = { loop: true }; } }

  /** Godot ModelRig.apply_tuning */
  applyTuning(t) { for (const k in t || {}) if (k in RIG_DEFAULTS) this.R[k] = +t[k]; this.deathTime = this.R.death_time; this.spawnTime = this.R.spawn_time; }
  /** Godot ModelRig.shift_parts */
  shiftParts(names, shift) {
    if (!this.model) return 0; let moved = 0; const v = vec(shift, 3);
    for (const n of names || []) { const o = this.model.getObjectByName(n); if (o) { o.position.x += v[0]; o.position.y += v[1]; o.position.z += v[2]; moved++; } }
    return moved;
  }
  /** Godot ModelRig.apply_enemy_def (BattleActorView.setup calls it for every enemy body) */
  applyEnemyDef(v) {
    if (v.detached_parts && v.detached_parts.length) this.shiftParts(v.detached_parts, v.detached_shift);
    this.applyTuning(v.proc_tuning);
    if (v.glow_energy > 0) this.addGlow(v.glow_color, v.glow_energy, v.glow_range || 4, v.glow_offset);
    const ve = vec(v.vein_energy, 2); if (ve[1] > 0) this.enableVeinPulse(v.vein_color, ve, v.vein_rate || 2);
  }
  addGlow(color, energy, range, at) {
    const l = new THREE.PointLight(col(color), energy * LIGHT_K, range, 1.5); l.castShadow = false; const p = vec(at, 3); l.position.set(p[0], p[1], p[2]); l.name = 'AccentGlow';
    this.root.add(l); this.glow = l; return l;
  }
  enableVeinPulse(color, energy, rate) {
    this.veins = []; this.veinE = energy; this.veinRate = rate; const c = col(color);
    for (const mesh of this.meshes) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!m.map) continue; m.emissive = c.clone(); m.emissiveMap = m.map; m.emissiveIntensity = energy[0]; m.needsUpdate = true; this.veins.push(m);
    }
    return this.veins.length;
  }
  _updateVeins() {
    if (!this.veins.length) return;
    const R = this.R, E = this.veinE; let e = E[0] + (E[1] - E[0]) * (0.5 + 0.5 * Math.sin(this._clock * this.veinRate));
    if ((this._pc === 'Attack' || this._pc === 'ChillTouch') && this._pt < this.procAttackTime) e = e + (E[1] * (1 + R.vein_windup_flare) - e) * Math.min(1, Math.max(0, this._pt / Math.max(this.procAttackTime, 0.01)));
    else if (this._pc === 'Death') e = e * (1 - Math.min(1, Math.max(0, this._pt / Math.max(this._pl, 0.001))));
    for (const m of this.veins) m.emissiveIntensity = e;
  }

  /** Procedural motion for clip-less models; keepClips = rigged models fall back to it for clips they lack. */
  enableProcedural(keepClips = false) {
    this.hybrid = keepClips && !!this.mixer; this.motion = true;
  }
  hasAnim(short) {
    if (!this.mixer && this.motion) return PROC_CLIPS.includes(short);
    if (this.hybrid && PROC_CLIPS.includes(short)) return true;
    return this.names.has(short);
  }

  _procPlay(short, once) {
    if (this._pc === short && !once && !this._po) return this._pl;
    this._pc = short; this._pt = 0; this._po = once;
    if (!this.hybrid) this.current = short;
    if (once) this.lastOnce = short;
    switch (short) {
      case 'Attack': case 'ChillTouch': this._pl = this.procAttackTime + 0.45; break;
      case 'Hit': case 'HitReact': this._pl = 0.25; break;
      case 'Death': this._pl = this.deathTime; break;
      case 'Spawn': this._pl = this.spawnTime; break;
      case 'Open': this._pl = this.R.open_time; break;
      case 'Roar': this._pl = this.R.roar_time; break;
      case 'Dive': this._pl = this.R.dive_time; break;
      case 'Slam': this._pl = this.R.slam_time; break;
      case 'Soar': this._pl = this.R.soar_time; break;
      case 'Channel': this._pl = this.R.channel_time; break;
      default: this._pl = 0;
    }
    return this._pl;
  }

  /** Plays an animation by short name; returns its length in seconds (0 if missing). */
  play(short, once = false, blend = 0.15, speed = 1, start = 0) {
    if (!this.mixer && this.motion && PROC_CLIPS.includes(short)) return this._procPlay(short, once);
    if (this.hybrid && !this.names.has(short) && PROC_CLIPS.includes(short)) {
      if (short === 'Death' && this.action) this.action.paused = true;
      return this._procPlay(short, once);
    }
    if (!this.mixer || !this.names.has(short)) return 0;
    const clip = this.names.get(short);
    const length = Math.max(clip.duration - start, 0) / Math.max(speed, 0.01);
    if (this.hybrid && this.motion && this._pc !== 'Idle') this._procPlay('Idle', false);
    if (this.current === short && !once && this.action && this.action.isRunning()) { this.action.timeScale = speed; return length; }
    const next = this.mixer.clipAction(clip);
    const isLoop = !!(clip.userData && clip.userData.loop) && !once;
    next.reset(); next.enabled = true; next.paused = false;
    next.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); next.clampWhenFinished = true;
    next.timeScale = speed; next.setEffectiveWeight(1);
    if (start > 0) next.time = start;
    if (this.action && this.action !== next) { next.play(); this.action.crossFadeTo(next, blend, false); } else next.play();
    this.action = next; this.current = short; this._onceName = once ? short : '';
    return length;
  }
  _onFinished(e) { // one-shot clip ended: ease back to Idle unless the body is down
    if (this.dead || e.action !== this.action || !this._onceName) return;
    this._onceName = ''; if (this.names.has('Idle')) this.play('Idle', false, 0.2);
  }

  flash(color, strength, duration = 0.12) {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color[0], color[1], color[2]);
    this._flashA = this._flashS = Math.min(1, Math.max(0, strength)); this._flashDur = Math.max(duration, 0.01);
    this.flashU.value.set(c.r, c.g, c.b, this._flashA * 0.8);
  }

  update(dt) {
    if (this.mixer) this.mixer.update(dt);
    if (this._flashA > 0) {
      this._flashA = Math.max(0, this._flashA - dt * this._flashS / this._flashDur);
      this.flashU.value.w = this._flashA * 0.8;
    }
    if (!this.motion) return;
    this._clock += dt; this._pt += dt;
    if (this._po && this._pt >= this._pl && this._pc !== 'Death') this._procPlay('Idle', false);
    let px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, snap = false;
    const k = Math.min(1, Math.max(0, this._pt / Math.max(this._pl, 0.001)));
    const R = this.R;
    switch (this._pc) { // Godot ModelRig._process (CREATURE)
      case 'Walk': case 'Run': case 'Move': py = Math.abs(Math.sin(this._clock * R.walk_rate)) * R.walk_bob; rz = Math.sin(this._clock * R.walk_rate) * R.walk_roll; rx = R.walk_lean; break;
      case 'Attack': case 'ChillTouch': {
        const wind = Math.min(1, Math.max(0, this._pt / Math.max(this.procAttackTime, 0.01)));
        if (this._pt < this.procAttackTime) { rx = -R.attack_lean_back * ease(wind, 0.5); py = wind * R.attack_rise; }
        else { const f = Math.min(1, Math.max(0, (this._pt - this.procAttackTime) / 0.45)); rx = f > 0.25 ? R.attack_lunge * (1 - f) : -R.attack_lean_back + (R.attack_lunge + R.attack_lean_back) * (f / 0.25); pz = R.attack_lunge_dist * (1 - f); }
        snap = true; break;
      }
      case 'Roar': {
        const rear = Math.sin(Math.min(1, Math.max(0, k / 0.45)) * Math.PI * 0.5), slam = Math.min(1, Math.max(0, (k - 0.7) / 0.3));
        rx = -R.roar_rear * rear * (1 - slam) + R.attack_lunge * 0.5 * Math.sin(slam * Math.PI); sx = sy = sz = 1 + R.roar_swell * rear * (1 - slam); py = rear * 0.05; snap = true; break;
      }
      case 'Dive': {
        const climb = ease(Math.min(1, Math.max(0, k / 0.5)), 0.5), drop = Math.min(1, Math.max(0, (k - 0.5) / 0.3)), back = Math.min(1, Math.max(0, (k - 0.8) / 0.2));
        py = R.dive_height * climb * (1 - drop); pz = R.dive_reach * drop * (1 - back);
        rx = -R.dive_pitch * 0.4 * climb * (1 - drop) + R.dive_pitch * drop * (1 - back); snap = true; break;
      }
      case 'Slam': {
        const up = Math.sin(Math.min(1, Math.max(0, k / 0.55)) * Math.PI * 0.5), crash = Math.min(1, Math.max(0, (k - 0.55) / 0.15)), rest = Math.min(1, Math.max(0, (k - 0.7) / 0.3));
        rx = -R.slam_rear * up * (1 - crash) + R.attack_lunge * crash * (1 - rest); py = 0.08 * up * (1 - crash);
        const squash = R.slam_squash * crash * (1 - rest);
        sx = 1 + squash * 0.5; sy = 1 + R.roar_swell * up * (1 - crash) - squash; sz = 1 + squash * 0.5; snap = true; break;
      }
      case 'Soar': {
        const lift = Math.sin(k * Math.PI);
        py = R.soar_height * ease(lift, 0.6); rz = Math.sin(k * Math.PI * 4) * R.soar_sway * lift; rx = -0.12 * lift; snap = true; break;
      }
      case 'Channel': {
        const hold = Math.sin(k * Math.PI);
        py = R.channel_lift * hold; ry = Math.sin(k * Math.PI * 2) * 0.5; sx = sy = sz = 1 + R.channel_swell * hold; snap = true; break;
      }
      case 'Hit': case 'HitReact': rx = -R.hit_jolt * (1 - k); snap = true; break;
      case 'Death': rx = -R.death_tip * ease(k, 0.4); py = -0.1 * k; snap = true; break;
      case 'Spawn': { const e = ease(k, 0.3); py = -0.6 + 0.6 * e; sx = sy = sz = 0.6 + 0.4 * e; snap = true; break; }
      default: sy = 1 + Math.sin(this._clock * 2.2) * R.idle_breathe; rz = Math.sin(this._clock * 1.1) * 0.025;
    }
    this._updateVeins();
    const w = snap ? 1 : 1 - Math.exp(-dt * 12);
    const p = this.pivot;
    p.position.x += (px - p.position.x) * w; p.position.y += (py - p.position.y) * w; p.position.z += (pz - p.position.z) * w;
    p.rotation.x += (rx - p.rotation.x) * w; p.rotation.y += (ry - p.rotation.y) * w; p.rotation.z += (rz - p.rotation.z) * w;
    p.scale.x += (sx - p.scale.x) * w; p.scale.y += (sy - p.scale.y) * w; p.scale.z += (sz - p.scale.z) * w;
  }

  dispose() { if (this.mixer) this.mixer.stopAllAction(); this.root.removeFromParent(); }
}

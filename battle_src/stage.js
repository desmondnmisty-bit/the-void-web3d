// The 3D side of a battle (Godot BattleStage + BattleCamera + BattleActorView): realm backdrop, party on the left and
// enemies on the right facing each other, target / active rings, particle bursts, the glide-and-shake camera.
// It only shows what the screen tells it; it never touches battle rules.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Rig, loadGLB } from './rig.js';

const BASE = new URL('../', import.meta.url);
const BATTLE_ONLY = new Set(['frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen', 'ice_sprite', 'ice_warrior', 'frostfire_titan_clips']);
export const modelUrl = (name) => new URL(BATTLE_ONLY.has(name) ? `models/battle/${name}.glb` : `models/${name}.glb`, BASE).href;
export const artUrl = (p) => new URL(p, BASE).href;
const C = (a) => new THREE.Color(a[0], a[1], a[2]);
const lerpExp = (rate, dt) => 1 - Math.exp(-dt * rate);

// ------------------------------------------------------------------ camera
export class BattleCamera {
  constructor(cam) {
    this.cam = cam;
    Object.assign(this, { wideFov: 36, fitMargin: 1.0, fitMinDistance: 6, fitPad: 0.55, victoryMargin: 0.8, victorySide: 1.2, positionSpeed: 3.2, lookSpeed: 5, fovSpeed: 3, swayAmount: 0.05, swayRate: 0.55, shakeMagnitude: 0.45, shakeDecay: 2.6 });
    this.widePos = new THREE.Vector3(0, 4.6, 11.8); this.wideLook = new THREE.Vector3(0, 0.7, 0.3);
    this.baseDir = this.widePos.clone().sub(this.wideLook).normalize();
    this.goalPos = this.widePos.clone(); this.goalLook = this.wideLook.clone(); this.goalFov = this.wideFov;
    this.pos = this.widePos.clone(); this.look = this.wideLook.clone(); this.trauma = 0; this.clock = 0;
    cam.fov = this.wideFov; this._apply();
  }
  _fit(points, aspect, margin) {
    const lo = points[0].clone(), hi = points[0].clone();
    for (const p of points) { lo.min(p); hi.max(p); }
    const look = lo.clone().add(hi).multiplyScalar(0.5), back = this.baseDir;
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right).normalize();
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.wideFov) * 0.5), tanH = tanV * Math.max(0.2, aspect);
    let dist = this.fitMinDistance;
    for (const p of points) {
      const rel = p.clone().sub(look), depth = rel.dot(back);
      dist = Math.max(dist, depth + Math.abs(rel.dot(right)) / (tanH * margin));
      dist = Math.max(dist, depth + Math.abs(rel.dot(up)) / (tanV * margin));
    }
    return [look, look.clone().add(back.clone().multiplyScalar(dist))];
  }
  fitPoints(points, aspect) { if (!points.length) return; const [l, p] = this._fit(points, aspect, this.fitMargin); this.wideLook.copy(l); this.widePos.copy(p); }
  snap() { this.pos.copy(this.goalPos); this.look.copy(this.goalLook); this.cam.fov = this.goalFov; this._apply(); }
  wide() { this.goalPos.copy(this.widePos); this.goalLook.copy(this.wideLook); this.goalFov = this.wideFov; }
  focus(point, pull = 0.35, pushIn = 2, lookBias = 0.6) {
    const toward = point.clone().sub(this.wideLook);
    this.goalPos.copy(this.widePos).add(new THREE.Vector3(toward.x * pull, toward.y * pull * 0.4, 0));
    const dir = this.wideLook.clone().sub(this.goalPos).normalize();
    this.goalPos.add(dir.multiplyScalar(pushIn));
    this.goalLook.copy(this.wideLook).lerp(point.clone().add(new THREE.Vector3(0, 0.9, 0)), lookBias);
    this.goalFov = this.wideFov - 3;
  }
  victoryFit(points, aspect) {
    if (!points.length) return; const [l, p] = this._fit(points, aspect, this.victoryMargin);
    this.goalLook.copy(l).add(new THREE.Vector3(0, 0.2, 0)); this.goalPos.copy(p).add(new THREE.Vector3(this.victorySide, 0, 0)); this.goalFov = this.wideFov;
  }
  defeat() { this.goalPos.copy(this.widePos).add(new THREE.Vector3(0, 2.2, 3)); this.goalLook.copy(this.wideLook).add(new THREE.Vector3(0, 0.2, 0)); this.goalFov = this.wideFov + 4; }
  addTrauma(a) { this.trauma = Math.min(1, Math.max(0, this.trauma + a)); }
  update(dt) {
    this.clock += dt;
    this.pos.lerp(this.goalPos, lerpExp(this.positionSpeed, dt)); this.look.lerp(this.goalLook, lerpExp(this.lookSpeed, dt));
    this.cam.fov += (this.goalFov - this.cam.fov) * lerpExp(this.fovSpeed, dt);
    this.trauma = Math.max(0, this.trauma - this.shakeDecay * dt);
    this._apply();
  }
  _apply() {
    const t = this.clock, sw = this.swayAmount, power = this.trauma * this.trauma * this.shakeMagnitude;
    const sway = new THREE.Vector3(Math.sin(t * this.swayRate * Math.PI * 2) * sw, Math.sin(t * this.swayRate * 1.7 * Math.PI * 2) * 0.5 * sw, 0);
    const shake = new THREE.Vector3(Math.sin(t * 73), Math.sin(t * 91 + 1.3), Math.sin(t * 57 + 2.1)).multiplyScalar(power);
    this.cam.position.copy(this.pos).add(sway).add(shake);
    this.cam.lookAt(this.look.clone().add(shake.clone().multiplyScalar(0.3)));
    this.cam.updateProjectionMatrix();
  }
}

// ------------------------------------------------------------------ one body on the stage
export class ActorView {
  constructor(battler, home, facingRight) {
    this.battler = battler; this.home = home.clone(); this.goal = home.clone(); this.kick = new THREE.Vector3();
    this.accent = C(battler.def.accent); this.defeated = false; this.headHeight = 2; this.ready = false;
    this.group = new THREE.Group(); this.group.position.copy(home);
    this.facing = new THREE.Vector3(facingRight ? 1 : -1, 0, 0);
    this.group.rotation.y = facingRight ? Math.PI / 2 : -Math.PI / 2;
    this.followSpeed = 9; this.kickDistance = 0.55; this.kickDecay = 9; this.floatAmp = 0.12; this.floatRate = 2.2;
    this.clock = Math.random() * Math.PI * 2; this.hover = 0; this.baseY = 0; this.rig = null;
    this.attackFallback = battler.def.default_attack_anim; this.moveAnims = battler.def.move_anims || {}; this.deathAnim = 'Death';
    this.attackSpeed = 1; this.clipStart = {}; this.ranged = !!battler.def.ranged; this.vis = battler.def.visual || {};
  }
  async load() {
    const b = this.battler, d = b.def, v = this.vis, rig = new Rig();
    try {
      await rig.setup(modelUrl(v.model), (v.model_scale || 1) * (d.model_scale_mult || 1));
      if (b.is_enemy) {
        rig.applyEnemyDef(v); // BattleActorView.setup -> ModelRig.apply_enemy_def
        if (v.clip_donor) await rig.borrowClips(modelUrl('frostfire_titan_clips'), v.clip_donor_clips || []);
        if (v.hybrid && rig.mixer) { rig.procAttackTime = v.windup || 0.6; rig.enableProcedural(true); }
        else if (v.procedural || !rig.mixer) { rig.procAttackTime = v.windup || 0.6; rig.enableProcedural(false); }
        else { rig.procAttackTime = v.windup || 0.6; rig.enableProcedural(true); } // rigged but missing Hit / Death / Attack clips (ice sprite)
        this.attackSpeed = v.attack_speed || 1; this.clipStart = v.clip_start || {};
        for (const [short, clip] of Object.entries(v.anim_alias || {})) rig.alias(short, clip === 'walk_relaxed2' ? 'walk_relaxed2' : clip);
        rig.root.position.y = (v.model_offset_y || 0) + (v.hover || 0); this.baseY = rig.root.position.y; this.hover = v.hover || 0;
        this.deathAnim = v.death_anim || 'Death';
        if (this.attackFallback === 'Attack') this.attackFallback = v.attack_anim || 'Attack';
      } else if (v.placeholder_tint) rig.tintEmission(v.placeholder_tint, 0.35);
      if (d.model_tint && d.model_tint.length && d.model_tint_amount > 0 && (d.model_tint[0] || d.model_tint[1] || d.model_tint[2])) rig.tintAlbedo(d.model_tint, d.model_tint_amount);
    } catch (err) { console.warn('[battle] model failed', v.model, err); this.group.userData.failed = true; return this; }
    this.rig = rig; this.group.add(rig.root);
    if (rig.hasAnim('Idle')) rig.play('Idle', false, 0.2);
    rig.update(0);
    this.headHeight = this._measure(); this.ready = true;
    return this;
  }
  /** Height of the body above its feet. Skinned bodies are measured from their bones (the meshes' bind-pose boxes are far taller than the
   *  posed body on these GLBs); static bodies use their mesh box. */
  _measure() {
    this.group.updateWorldMatrix(true, true);
    const bones = new THREE.Box3(), v = new THREE.Vector3(); let n = 0;
    this.rig.model.traverse((o) => { if (o.isBone) { o.getWorldPosition(v); bones.expandByPoint(v); n++; } });
    let top;
    if (n > 4) top = (bones.max.y - this.group.position.y) * 1.14;
    else { const box = new THREE.Box3().expandByObject(this.rig.model, true); top = box.max.y - this.group.position.y; }
    return top <= 0.1 || top > 14 ? 2 : top;
  }
  headPoint() { return new THREE.Vector3(this.group.position.x, this.group.position.y + this.headHeight + 0.35, this.group.position.z); }
  numberPoint() { return this.group.position.clone().add(new THREE.Vector3(0, Math.min(this.headHeight, 3) * 0.7, 0)); }
  chestPoint() { return this.group.position.clone().add(new THREE.Vector3(0, this.headHeight * 0.55, 0)); }
  stepTo(p) { this.goal.copy(p); } goHome() { this.goal.copy(this.home); }
  atGoal() { return this.group.position.distanceTo(this.goal) < 0.08; }
  playMove(move) {
    if (!this.rig) return 0;
    let clip = this.attackFallback;
    if (move && move.ability) { const m = this.moveAnims[move.ability.id]; if (m) clip = m; }
    let len = 0;
    if (this.rig.hasAnim(clip)) len = this.rig.play(clip, true, 0.08, this.attackSpeed, this.clipStart[clip] || 0);
    else if (this.rig.hasAnim('Attack')) len = this.rig.play('Attack', true, 0.08, this.attackSpeed);
    this.flash(this.accent, 0.35, 0.3);
    return len;
  }
  flash(color, strength, duration) { if (this.rig) this.rig.flash(color, strength, duration); }
  // Phase shift (Godot BattleActorView.play_phase): the BattlerDef phase clip (procedural Roar on static models), then a long pulse.
  playPhase() {
    const d = this.battler && this.battler.def, clip = d && d.phase_anim ? d.phase_anim : 'Roar';
    if (this.rig) { if (this.rig.hasAnim(clip)) this.rig.play(clip, true, 0.08); else if (this.rig.hasAnim('Roar')) this.rig.play('Roar', true, 0.08); }
    this.flash(this.accent, 0.9, 0.8);
  }
  reactHit(heavy) {
    this.flash(new THREE.Color(1, 1, 1), heavy ? 1 : 0.85, 0.16);
    if (this.rig && !this.defeated) { const clip = this.rig.hasAnim('HitReact') ? 'HitReact' : 'Hit'; if (this.rig.hasAnim(clip)) this.rig.play(clip, true, 0.04); }
    this.kick.copy(this.facing).multiplyScalar(-this.kickDistance * (heavy ? 1.6 : 1));
  }
  flashStatus(color) { this.flash(color, 0.6, 0.45); }
  die() {
    if (this.defeated) return; this.defeated = true;
    if (this.rig) { this.rig.dead = true; const clip = this.rig.hasAnim(this.deathAnim) ? this.deathAnim : 'Death'; if (this.rig.hasAnim(clip)) this.rig.play(clip, true, 0.05); }
    this.flash(this.accent, 0.6, 0.5); this.goal.copy(this.home);
  }
  revive() {
    this.defeated = false; if (this.rig) { this.rig.dead = false; if (this.rig.hasAnim('Respawn')) this.rig.play('Respawn', true, 0.05); else if (this.rig.hasAnim('Spawn')) this.rig.play('Spawn', true, 0.05); }
    this.flash(new THREE.Color(1, 0.85, 0.4), 0.8, 0.5);
  }
  update(dt) {
    this.clock += dt;
    this.kick.lerp(new THREE.Vector3(), lerpExp(this.kickDecay, dt));
    const target = this.goal.clone().add(this.kick);
    this.group.position.lerp(target, lerpExp(this.followSpeed, dt));
    if (this.rig) {
      if (this.hover > 0 && !this.defeated) this.rig.root.position.y = this.baseY + Math.sin(this.clock * this.floatRate) * this.floatAmp;
      this.rig.update(dt);
    }
  }
}

// ------------------------------------------------------------------ stage
function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const REALMS = {
  frost: { bg: 0x0a1d3d, fog: 0x0d2b57, fogD: 0.016, hemi: [0xaed4ff, 0x1c3566, 1.05], sun: [0xdbeaff, 2.4], floor: 'art/floor_ice.jpg', outer: 'art/floor_ice_outer.jpg', rim: 0xdff3ff, pillar: 0x1d63e0, pillarEm: 0x0a2f8a, tree: 'f_pine_a', snow: 0xffffff, accent: 0x6fc8ff },
  // v9.19: the Void Draw realm (Godot BattleEncounter.realm "void" -> Arena.build("void"); palette = the bundle's void RealmDef)
  void: { bg: 0x2a0d55, fog: 0x12062a, fogD: 0.016, hemi: [0xb48cff, 0x0a0518, 0.95], sun: [0xd2b8ff, 2.0], floor: '', outer: '', ground: 0x1c1430, rim: 0x9a5cff, pillar: 0x140a26, pillarEm: 0x4a1a9a, tree: 'f_obsidian_spike', snow: 0xb48cff, accent: 0x9a5cff },
  inferno: { bg: 0x2a0904, fog: 0x3d0f05, fogD: 0.017, hemi: [0xffb080, 0x4a1208, 1.0], sun: [0xffc9a0, 2.2], floor: 'art/floor_lava.jpg', outer: 'art/floor_lava.jpg', rim: 0xff8a30, pillar: 0x2b1411, pillarEm: 0x6a1a05, tree: 'f_charred_tree', snow: 0xffa040, accent: 0xff7a2a },
};

export class Stage {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement; this.canvas.className = 'bnCanvas'; host.appendChild(this.canvas);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 400); this.camera = new BattleCamera(this.cam);
    this.actors = new THREE.Group(); this.scene.add(this.actors);
    this.arenaGroup = new THREE.Group(); this.scene.add(this.arenaGroup);
    this.views = new Map(); this.partyViews = []; this.enemyViews = []; this.realm = '';
    this.partyX = -2.7; this.enemyX = 3.2; this.rowSpacing = 2.3; this.diagonal = 1.15; this.stepInGap = 2.3; this.ringRadius = 1.05;
    this.clock = 0; this.aspect = 16 / 9; this.w = 1; this.h = 1;
    this.markers = []; this._mkMarkers();
    this.fx = this._mkFx(); this.ambient = null;
    this.timeScale = 1;
  }
  _mkMarkers() {
    const mk = (arrow) => {
      const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xff3380, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(this.ringRadius - 0.035, 0.035, 8, 40), mat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.06; g.add(ring); g.userData.ring = ring;
      if (arrow) { const a = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 14), mat); a.rotation.z = Math.PI; g.add(a); g.userData.arrow = a; }
      g.userData.mat = mat; g.visible = false; this.scene.add(g); return g;
    };
    for (let i = 0; i < 5; i++) this.markers.push(mk(true));
    this.activeRing = mk(false);
  }
  _mkFx() {
    const N = 900, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: dotTexture(), toneMapped: false });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; this.scene.add(pts);
    return { N, geo, pts, vel: new Float32Array(N * 3), life: new Float32Array(N), max: new Float32Array(N), base: new Float32Array(N * 3), next: 0 };
  }
  burst(point, color, amount, speed) {
    const f = this.fx, c = color instanceof THREE.Color ? color : new THREE.Color(color[0], color[1], color[2]);
    for (let i = 0; i < amount; i++) {
      const k = f.next = (f.next + 1) % f.N, a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 - 0.2, s = speed * (0.35 + Math.random() * 0.65);
      f.geo.attributes.position.setXYZ(k, point.x, point.y, point.z);
      f.vel[k * 3] = Math.cos(a) * Math.cos(e) * s; f.vel[k * 3 + 1] = Math.sin(e) * s + speed * 0.25; f.vel[k * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
      f.base[k * 3] = c.r * 1.6; f.base[k * 3 + 1] = c.g * 1.6; f.base[k * 3 + 2] = c.b * 1.6; f.life[k] = f.max[k] = 0.45 + Math.random() * 0.4;
    }
  }
  _updateFx(dt) {
    const f = this.fx, P = f.geo.attributes.position, Cc = f.geo.attributes.color;
    for (let k = 0; k < f.N; k++) {
      if (f.life[k] <= 0) { Cc.setXYZ(k, 0, 0, 0); continue; }
      f.life[k] -= dt; const t = Math.max(0, f.life[k] / f.max[k]);
      f.vel[k * 3 + 1] -= 9 * dt; f.vel[k * 3] *= 1 - dt * 1.2; f.vel[k * 3 + 2] *= 1 - dt * 1.2;
      P.setXYZ(k, P.getX(k) + f.vel[k * 3] * dt, Math.max(0.02, P.getY(k) + f.vel[k * 3 + 1] * dt), P.getZ(k) + f.vel[k * 3 + 2] * dt);
      Cc.setXYZ(k, f.base[k * 3] * t, f.base[k * 3 + 1] * t, f.base[k * 3 + 2] * t);
    }
    P.needsUpdate = true; Cc.needsUpdate = true;
  }

  // ---- backdrop
  async buildArena(realm) {
    if (this.realm === realm) return; this.realm = realm;
    const R = REALMS[realm] || REALMS.frost;
    while (this.arenaGroup.children.length) { const o = this.arenaGroup.children.pop(); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
    this.scene.background = new THREE.Color(R.bg); this.scene.fog = new THREE.FogExp2(R.fog, R.fogD);
    const g = this.arenaGroup, tl = new THREE.TextureLoader();
    const tex = (p, rep) => { if (!p) return null; const t = tl.load(artUrl(p)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const outer = new THREE.Mesh(new THREE.CircleGeometry(95, 48), new THREE.MeshStandardMaterial({ map: tex(R.outer, 14), roughness: realm === 'void' ? 0.35 : 0.85, metalness: realm === 'void' ? 0.4 : 0.05, color: realm === 'void' ? R.ground : realm === 'frost' ? 0x8fa8d6 : 0xaa6a50 })); outer.rotation.x = -Math.PI / 2; outer.position.y = -0.04; outer.receiveShadow = true; g.add(outer);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(21, 64), new THREE.MeshStandardMaterial({ map: tex(R.floor, 5), color: realm === 'void' ? R.ground : 0xffffff, roughness: realm === 'frost' || realm === 'void' ? 0.35 : 0.6, metalness: realm === 'frost' ? 0.25 : realm === 'void' ? 0.4 : 0.1, emissive: realm === 'inferno' ? 0x7a2208 : realm === 'void' ? 0x2a0d55 : 0x0a2a5a, emissiveMap: realm === 'inferno' ? tex(R.floor, 5) : null, emissiveIntensity: realm === 'inferno' ? 0.55 : 0.25 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(21, 0.16, 8, 96), new THREE.MeshBasicMaterial({ color: R.rim, toneMapped: false })); rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; g.add(rim);
    const pm = new THREE.MeshStandardMaterial({ color: R.pillar, emissive: R.pillarEm, emissiveIntensity: 0.9, roughness: 0.5, metalness: realm === 'frost' ? 0.2 : 0.1 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2, r = 17 + (i % 2) * 2.5, h = 9 + (i % 3) * 1.6;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.7, h, 7), pm); p.position.set(Math.cos(a) * r, h / 2 - 0.2, Math.sin(a) * r);
      p.rotation.z = Math.cos(a) * 0.12; p.rotation.x = -Math.sin(a) * 0.12; g.add(p);
    }
    const hemi = new THREE.HemisphereLight(R.hemi[0], R.hemi[1], R.hemi[2]); g.add(hemi);
    const sun = new THREE.DirectionalLight(R.sun[0], R.sun[1]); sun.position.set(-6, 14, 9); sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536); const sc = sun.shadow.camera; sc.left = -12; sc.right = 12; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 40; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    g.add(sun); g.add(sun.target);
    const rimL = new THREE.PointLight(R.accent, realm === 'frost' ? 60 : 120, 28, 1.6); rimL.position.set(0, 4, -8); g.add(rimL);
    const rimL2 = new THREE.PointLight(R.accent, realm === 'frost' ? 30 : 70, 24, 1.6); rimL2.position.set(0, 3, 9); g.add(rimL2);
    // drifting snow / embers
    const N = 260, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 36; pos[i * 3 + 1] = Math.random() * 12; pos[i * 3 + 2] = (Math.random() - 0.5) * 30; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ambient = new THREE.Points(geo, new THREE.PointsMaterial({ size: realm === 'frost' ? 0.14 : 0.1, color: R.snow, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, map: dotTexture(), toneMapped: false })); this.ambient.userData.up = realm === 'inferno'; this.ambient.frustumCulled = false; g.add(this.ambient);
    // existing forest props (non-blocking)
    loadGLB(new URL(`models/${R.tree}.glb`, BASE).href).then((gltf) => {
      if (this.realm !== realm) return;
      const box = new THREE.Box3().setFromObject(gltf.scene), hgt = Math.max(0.1, box.max.y - box.min.y);
      for (let i = 0; i < 9; i++) {
        const t = SkeletonUtils.clone(gltf.scene), a = (i / 9) * Math.PI * 2 + 0.55, r = 23 + (i * 7 % 5), s = (5.5 + (i % 3)) / hgt;
        t.scale.setScalar(s); t.position.set(Math.cos(a) * r, -box.min.y * s, Math.sin(a) * r); t.rotation.y = i * 1.7; t.traverse((o) => { if (o.isMesh) { o.castShadow = false; } }); g.add(t);
      }
    }).catch(() => {});
  }

  // ---- bodies
  setSize(w, h) {
    this.w = Math.max(2, w); this.h = Math.max(2, h); this.aspect = this.w / this.h;
    this.renderer.setSize(this.w, this.h, false); this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.h + 'px';
    this.cam.aspect = this.aspect; this.cam.updateProjectionMatrix();
    if (this.views.size) this.fitCamera(false);
  }
  _spawnSide(list, enemy) {
    const n = list.length, out = [];
    list.forEach((b, i) => {
      const row = i - (n - 1) * 0.5, baseX = enemy ? this.enemyX : this.partyX, x = baseX + Math.sign(baseX) * this.diagonal * row;
      const v = new ActorView(b, new THREE.Vector3(x, 0, row * this.rowSpacing), !enemy); this.actors.add(v.group); this.views.set(b.uid, v); out.push(v);
    });
    return out;
  }
  /** Builds the backdrop and a body for every battler. Resolves when every model is loaded. */
  build(core) {
    this.clear();
    const back = this.buildArena(core.encounter.realm);
    this.partyViews = this._spawnSide(core.party, false); this.enemyViews = this._spawnSide(core.enemies, true);
    this.fitCamera(true);
    const all = [...this.views.values()];
    const loads = all.map((v) => v.load().then(() => { if (this.views.get(v.battler.uid) === v) this.fitCamera(false); }));
    return Promise.all([back, ...loads]);
  }
  clear() {
    for (const v of this.views.values()) { if (v.rig) v.rig.dispose(); this.actors.remove(v.group); }
    this.views.clear(); this.partyViews = []; this.enemyViews = []; this.hideTargets(); this.hideActive();
  }
  viewFor(b) { return b ? this.views.get(b.uid) || null : null; }
  _framePoints(filter) {
    const pts = [], pad = this.camera.fitPad;
    for (const v of this.views.values()) {
      if (filter && !filter(v)) continue;
      for (const dx of [-pad, pad]) { pts.push(v.home.clone().add(new THREE.Vector3(dx, 0, 0))); pts.push(v.home.clone().add(new THREE.Vector3(dx, v.headHeight + 0.5, 0))); }
    }
    return pts;
  }
  fitCamera(snap) { this.camera.fitPoints(this._framePoints(), this.aspect); this.camera.wide(); if (snap) this.camera.snap(); }
  victoryShot() { this.camera.victoryFit(this._framePoints((v) => !v.defeated && !v.battler.is_enemy), this.aspect); }
  approach(actor, target) {
    const av = this.viewFor(actor), tv = this.viewFor(target); if (!av || !tv || av.ranged) return;
    const dir = tv.home.clone().sub(av.home); dir.y = 0; if (dir.length() < 0.1) return;
    av.stepTo(tv.home.clone().sub(dir.normalize().multiplyScalar(this.stepInGap)));
  }
  returnAllHome() { for (const v of this.views.values()) v.goHome(); }
  allHome() { for (const v of this.views.values()) if (!v.atGoal()) return false; return true; }
  showActive(b) {
    const v = this.viewFor(b); if (!v) return; const r = this.activeRing; r.visible = true; r.position.set(v.home.x, 0, v.home.z);
    r.userData.mat.color.set(b.is_enemy ? 0xff7359 : 0xcceeff);
  }
  hideActive() { this.activeRing.visible = false; }
  showTargets(list, color) {
    this.hideTargets(); let i = 0;
    for (const b of list) {
      if (i >= this.markers.length) break; const v = this.viewFor(b); if (!v) continue; const m = this.markers[i++];
      m.visible = true; m.position.set(v.home.x, 0, v.home.z); m.userData.head = v.headHeight + 0.4; m.userData.mat.color.set(color);
    }
  }
  hideTargets() { for (const m of this.markers) m.visible = false; }
  /** Screen position (px, relative to the canvas) of a world point; null when behind the camera. */
  project(p) {
    const v = p.clone().project(this.cam); if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h };
  }
  update(dt) {
    this.clock += dt;
    for (const v of this.views.values()) v.update(dt);
    this.camera.update(dt);
    for (const m of this.markers) if (m.visible) { m.userData.ring.rotation.z += dt * 1.4; if (m.userData.arrow) m.userData.arrow.position.y = (m.userData.head || 2.4) + Math.sin(this.clock * 5) * 0.18; }
    if (this.activeRing.visible) this.activeRing.userData.ring.rotation.z += dt * 0.7;
    if (this.ambient) { const p = this.ambient.geometry.attributes.position, up = this.ambient.userData.up;
      for (let i = 0; i < p.count; i++) { let y = p.getY(i) + (up ? 0.9 : -0.8) * dt, x = p.getX(i) + Math.sin(this.clock * 0.7 + i) * 0.3 * dt; if (y < 0) y = 12; if (y > 12) y = 0; p.setXYZ(i, x, y, p.getZ(i)); } p.needsUpdate = true; }
    this._updateFx(dt);
  }
  render() { this.renderer.render(this.scene, this.cam); }
  dispose() { this.clear(); this.renderer.dispose(); this.canvas.remove(); }
}

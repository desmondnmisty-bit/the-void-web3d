// The 3D side of a battle (Godot BattleStage + BattleCamera + BattleActorView): realm backdrop, party on the left and
// enemies on the right facing each other, target / active rings, particle bursts, the glide-and-shake camera.
// It only shows what the screen tells it; it never touches battle rules.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Rig, loadGLB } from './rig.js';
import { Rng } from './core.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Godot 4 exponential fog: amount = 1 - exp(-density * distance) (three's FogExp2 squares the product)
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth )', '1.0 - exp( - fogDensity * vFogDepth )');
// Godot tonemap.glsl tonemap_aces (exposure bias 1.8, normalised by the white point; Arena sets tonemap_white 6)
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
float godotAcesW( float w ) { const float A = 0.0245786; const float B = 0.000090537; const float C = 0.983729; const float D = 0.432951; const float E = 0.238081; return ( w * ( w + A ) - B ) / ( w * ( C * w + D ) + E ); }
vec3 CustomToneMapping( vec3 color ) {
	const float bias = 1.8; const float A = 0.0245786; const float B = 0.000090537; const float C = 0.983729; const float D = 0.432951; const float E = 0.238081;
	color *= toneMappingExposure;
	vec3 c = bias * vec3( dot( color, vec3( 0.59719, 0.35458, 0.04823 ) ), dot( color, vec3( 0.07600, 0.90834, 0.01566 ) ), dot( color, vec3( 0.02840, 0.13383, 0.83777 ) ) );
	vec3 t = ( c * ( c + A ) - B ) / ( c * ( C * c + D ) + E );
	t = vec3( dot( t, vec3( 1.60475, -0.53108, -0.07367 ) ), dot( t, vec3( -0.10208, 1.10813, -0.00605 ) ), dot( t, vec3( -0.00327, -0.07276, 1.07602 ) ) );
	return clamp( t / godotAcesW( 6.0 * bias ), 0.0, 1.0 );
}`);
// Godot Environment adjustment (tonemap.glsl apply_bcs after the sRGB conversion): contrast then saturation, 1.08 / 1.08
const BCS = { uniforms: { tDiffuse: { value: null }, contrast: { value: 1.08 }, saturation: { value: 1.08 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float contrast; uniform float saturation; varying vec2 vUv; void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = mix(vec3(0.5), t.rgb, contrast); c = mix(vec3(dot(vec3(1.0), c) * 0.33333), c, saturation); gl_FragColor = vec4(c, t.a); }' };

const BASE = new URL('../', import.meta.url);
const BATTLE_ONLY = new Set(['frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen', 'ice_sprite', 'ice_warrior', 'frostfire_titan_clips']);
export const modelUrl = (name) => new URL(BATTLE_ONLY.has(name) ? `models/battle/${name}.glb?v=1208` : `models/${name}.glb?v=1208`, BASE).href; // ?v=1206: smoothed characters bust the cache
export const artUrl = (p) => new URL(p, BASE).href;
const C = (a) => new THREE.Color(a[0], a[1], a[2]);
const lerpExp = (rate, dt) => 1 - Math.exp(-dt * rate);

// ------------------------------------------------------------------ camera
export class BattleCamera {
  constructor(cam) {
    this.cam = cam;
    Object.assign(this, { wideFov: 36, fitMargin: 0.88, fitMinDistance: 6, fitPad: 0.6, /* battle_camera.gd fit_margin / fit_pad */ victoryMargin: 0.8, victorySide: 1.2, positionSpeed: 3.2, lookSpeed: 5, fovSpeed: 3, swayAmount: 0.05, swayRate: 0.55, shakeMagnitude: 0.45, shakeDecay: 2.6 });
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
  /** BattleActorView._measure_height: Arena.model_aabb(rig) (every mesh's rest AABB in rig space, merged) top + rig.position.y. */
  _measure() {
    const root = this.rig.root; root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert(), box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4(); let first = true;
    root.traverse((o) => { if (!o.isMesh || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)); if (first) { box.copy(b); first = false; } else box.union(b); });
    const top = first ? 0 : box.max.y + root.position.y;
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

// Godot RealmDef.get_def + Arena data (scenery_def.gd BACKDROPS/ARENA_SCATTER, variant_def.gd PROPS). Light colours are the
// RealmDef ones; hemi/sun intensities use the real-time web arena's three.js calibration.
const GARENA = {
  frost: { amb: 0x9fd3ff, sunE: 1.05, skyTop: 0x1a3d66, skyBot: 0x040a14, fog: 0x10243c, fogD: 0.010, hemi: [0x9fd3ff, 0x1c3566, 1.05], sun: 0xd4eaff, sunI: 1.8, rim: 0x5fb8ff, accent: 0x5fd0ff, exposure: 0.9, weather: 0xdff4ff, weatherK: 1.3,
    backdrops: [['ice_canyon', 16, 31.5, 2.4], ['ice_cliff', 14, 33, 4.4], ['ice_palace', 20, 36, 0.4], ['waterfall_cliff', 16, 34, 1.4], ['ice_formation', 12, 34, 3.4], ['frostreach_building', 17, 34, 5.4]],
    scatter: [['f_rune_stone', 3.5, 6, [0.9, 2.9, 4.9, 6.0], 11], ['f_ice_rock', 2.5, 8, [1.9, 3.9, 5.5, 0.9], 23], ['f_pine_a', 7, 8, [0.9, 1.9, 2.9, 3.9, 4.9, 5.5, 6.0], 37], ['f_pine_b', 6, 8, [6.0, 5.5, 4.9, 3.9, 2.9, 1.9, 0.9], 41], ['frostreach_boulder', 2.8, 5, [0.2, 1.7, 3.1, 4.7, 5.9], 97]] },
  inferno: { amb: 0xffa070, sunE: 1.6, skyTop: 0x4a1406, skyBot: 0x0a0201, fog: 0x2a0c04, fogD: 0.012, hemi: [0xffa070, 0x4a1208, 1.0], sun: 0xffb27a, sunI: 2.2, rim: 0xff4a10, accent: 0xff5a14, exposure: 1.05, weather: 0xff7a2a, weatherK: 1.8,
    backdrops: [['fire_cliff', 14, 33, 2.2], ['lava_palace', 20, 36, 5.6], ['lava_lake', 8, 34, 3.1], ['emberclock_cathedral', 18, 32, 4.0], ['dancing_flames', 3.0, 22.5, 0.3, false], ['dancing_flames', 3.4, 23.0, 1.9, false], ['dancing_flames', 2.8, 22.0, 3.5, false], ['dancing_flames', 3.2, 23.5, 5.2, false], ['wall_spike', 3, 23, 1.1, false], ['emberclaw_prop', 3, 24.5, 5.8, false], ['inferno_maw', 7, 33, 0.85]],
    scatter: [['f_lava_rock', 3, 10, [0.2, 1.5, 4.6, 5.0, 6.1], 53], ['f_charred_tree', 6, 8, [6.1, 5.0, 4.6, 1.7, 0.2], 67], ['f_obsidian_spike', 3.5, 8, [0.9, 2.6, 3.5, 5.5], 71], ['inferno_boulder', 3, 5, [0.5, 1.3, 2.9, 4.2, 5.6], 83], ['inferno_tree', 6, 5, [0.1, 2.0, 3.8, 4.9, 5.9], 89]] },
  void: { amb: 0xb48cff, sunE: 1.5, skyTop: 0x2a0d55, skyBot: 0x030108, fog: 0x12062a, fogD: 0.012, hemi: [0xb48cff, 0x0a0518, 0.6], sun: 0xd2b8ff, sunI: 2.0, rim: 0x9a5cff, accent: 0x9a5cff, exposure: 1.0, weather: 0xa066ff, weatherK: 1.5,
    backdrops: [['treehouse', 17, 36, 4.25, true], ['void_chest', 1.5, 17.6, 4.712, false]], scatter: [] },
};

export class Stage {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.CustomToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.canvas = this.renderer.domElement; this.canvas.className = 'bnCanvas'; host.appendChild(this.canvas);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 400); this.camera = new BattleCamera(this.cam);
    // Arena._build_environment post: glow (intensity 0.45, strength 1, bloom 0.08, HDR threshold 1.15, additive) -> ACES -> sRGB -> BCS
    this.composer = new EffectComposer(this.renderer);
    // 1206: the composer's render targets were single-sample (no AA at all, jagged outlines); 4x MSAA on both ping-pong targets (2x on touch screens)
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = matchMedia('(pointer: coarse)').matches ? 2 : 4;
    this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 1.6); // arena.gd glow_intensity 0.45 / glow_hdr_threshold 1.15, threshold scaled with the web light energies (K_AMB / K_DIR) and measured on the Frost Spirit halo; Godot's smooth glow_hdr_scale + glow_bloom 0.08 formula overshot every realm (tested) this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass()); this.composer.addPass(new ShaderPass(BCS));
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
  // v9.19: the battle backdrop is Godot's own Arena (BattleStage.build -> Arena.build(realm)): RealmDef sky/fog/lights,
  // floor r20 + rim torus, 8 pillars on ring 14.5 (PCG seed 1914) with spinning gems and flickering omni lights on the
  // even ones, her Soft backdrops + seeded scatter, SceneryDef / VariantDef props, Void shards (seed 2026) and weather.
  // Materials use the same three.js calibration as the real-time arena (art-p3.js / the bundle) so both web views
  // read like the Godot render.
  async buildArena(realm) {
    if (this.realm === realm) return; this.realm = realm;
    const D = GARENA[realm] || GARENA.frost, key = GARENA[realm] ? realm : 'frost';
    while (this.arenaGroup.children.length) { const o = this.arenaGroup.children.pop(); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
    const g = this.arenaGroup, tl = new THREE.TextureLoader();
    const tex = (p, rep) => { if (!p) return null; const t = tl.load(artUrl(p)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };
    this.crystals = []; this.flicker = []; this.shards = [];
    // environment: sky_gradient.gdshader, fog, ambient + sun + rim (Arena._build_environment)
    this.renderer.toneMappingExposure = D.exposure;
    this.scene.background = null; this.scene.fog = new THREE.FogExp2(D.fog, D.fogD);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(D.skyTop) }, bot: { value: new THREE.Color(D.skyBot) }, acc: { value: new THREE.Color(D.accent) }, fogC: { value: new THREE.Color(D.fog) }, skyFog: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; uniform vec3 acc; varying vec3 vD; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n' +
        'uniform vec3 fogC; uniform float skyFog; void main(){ vec3 d = normalize(vD); float y = d.y * .5 + .5; vec3 c = mix(bot, top, smoothstep(.35, .9, y)); c += acc * .006 * exp(-abs(d.y) * 9.); float s = step(.997, h(floor(d.xz / max(d.y, .05) * 120.))) * smoothstep(.55, .9, y); c += vec3(s * .6); gl_FragColor = vec4(mix(c, fogC, skyFog), 1.); }' }));
    // accent haze: sky_gradient.gdshader has accent * 0.12, but Godot's Compatibility output shows ~1/20 of it (measured on the Void battle,
    // godot_probe/sky_probe.gd: accent on vs black = +7 B at the band top), so the web uses the rendered strength.
    sky.renderOrder = -10; g.add(sky);
    // reflected light = the sky (Godot's default reflection source is the background); diffuse ambient stays the colour light.
    // The env map is the un-fogged sky; the sky itself then takes fog_sky_affect 0.35.
    { const es = new THREE.Scene(); es.add(sky.clone()); if (this.envRT) this.envRT.dispose(); this.envRT = this.pmrem.fromScene(es, 0, 0.1, 400); this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = 1; }
    sky.material.uniforms.skyFog.value = 0.35;
    // Godot light units: a light of energy E lights albedo by E x N.L (Godot scales energy by PI and its Lambert divides
    // by PI); three's Lambert divides by PI with no scale, so intensity = E x PI. Ambient: colour x 0.35 (AMBIENT_SOURCE_COLOR).
    // One global Godot(Compatibility) -> three scale on top, measured once on the Frost battle against battle_shots
    // battle_01 and reused unchanged for Void and Inferno: ambient x2.5, directional x1.6.
    const K_AMB = 2.5, K_DIR = 1.6;
    g.add(new THREE.AmbientLight(D.amb, 0.35 * Math.PI * K_AMB));
    const sun = new THREE.DirectionalLight(D.sun, D.sunE * Math.PI * K_DIR), dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(-52 * Math.PI / 180, -35 * Math.PI / 180, 0, 'YXZ'));
    sun.position.copy(dir.clone().multiplyScalar(-20)); sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536); const sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 60; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    g.add(sun); g.add(sun.target);
    const rimL = new THREE.DirectionalLight(D.rim, 0.5 * Math.PI * K_DIR), rdir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(-20 * Math.PI / 180, 150 * Math.PI / 180, 0, 'YXZ'));
    rimL.position.copy(rdir.clone().multiplyScalar(-20)); g.add(rimL); g.add(rimL.target);
    // floor (Arena._build_floor)
    // Arena._build_floor albedo / roughness as-is (Frost uses no emission at all). Emission recalibrated with the new
    // lights + glow + ACES + BCS: Void floor (63,21,157) vs Godot god1_09 (66,9,172); Inferno (250,175,86) vs Godot 41 (237,171,108)
    const fm = key === 'void' ? new THREE.MeshStandardMaterial({ color: 0x22183a, emissive: 0x2a0d55, emissiveIntensity: 2, roughness: 1, metalness: 0 })
      : key === 'inferno' ? (() => { const t = tex('art/floor_lava.jpg', 5); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffeab0, emissiveIntensity: 7, roughness: 0.85, metalness: 0 }); })()
      : new THREE.MeshStandardMaterial({ map: tex('art/floor_ice.jpg', 5), color: 0x50728f, roughness: 0.8, metalness: 0 }); // Godot 55657c, recalibrated to battle_01 under the measured bloom (same method as the Void / Inferno floors)
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 0.2, 96), fm); floor.position.y = -0.1; floor.receiveShadow = true; g.add(floor);
    if (key !== 'void') {
      const ot = tex(key === 'inferno' ? 'art/floor_lava.jpg' : 'art/floor_ice_outer.jpg', 10);
      const outer = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ map: ot, roughness: 0.9, color: key === 'inferno' ? 0x8a6a5a : 0xb8c8d8 }));
      outer.rotation.x = -Math.PI / 2; outer.position.y = -0.12; outer.receiveShadow = true; g.add(outer);
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(20, 0.35, 12, 96), new THREE.MeshStandardMaterial({ color: key === 'frost' ? 0xcfe7ff : 0x3a2a26, emissive: D.accent, emissiveIntensity: 1.2, roughness: 0.4 }));
    rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1, 0.6); g.add(rim);
    // pillars (Arena._build_pillars, RandomNumberGenerator seed 1914)
    const stone = key === 'frost' ? new THREE.MeshStandardMaterial({ color: 0x2f5f8c, roughness: 0.2, metalness: 0.1, emissive: 0x08284a, emissiveIntensity: 0.4 }) /* Arena._build_pillars as-is */
      : key === 'inferno' ? new THREE.MeshStandardMaterial({ color: 0x2a1c18, roughness: 0.9 }) : new THREE.MeshStandardMaterial({ color: 0x1a1040, roughness: 0.3, metalness: 0.6 });
    const gemM = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: D.accent, emissiveIntensity: key === 'void' ? 0.8 : 1.6 });
    const rng = new Rng(1914);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + Math.PI / 8, x = Math.cos(a) * 14.5, z = Math.sin(a) * 14.5, h = rng.range(4.5, 7.5);
      const p = new THREE.Mesh(key === 'frost' ? new THREE.CylinderGeometry(0.4, 1.0, h, 6) : new THREE.CylinderGeometry(0.9, 1.1, h, 8), stone);
      p.position.set(x, h / 2, z); p.castShadow = true; p.receiveShadow = true; g.add(p);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 3), gemM); gem.position.set(x, h + 0.6, z); g.add(gem); this.crystals.push(gem);
      if (i % 2 === 0) { const l = new THREE.PointLight(D.accent, 10, 14, 1.8); l.position.set(x, h + 0.6, z); g.add(l); this.flicker.push(l); }
    }
    // backdrops (Arena._build_backdrops)
    const model = (k) => loadGLB(new URL(`models/${k}.glb?v=1208`, BASE).href).then((gl) => (this.realm === realm ? gl : null)).catch(() => null);
    const prep = (m) => m.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    const backdrop = async (k, height, radius, angle, pushOut = true) => {
      const gl = await model(k); if (!gl) return; const m = SkeletonUtils.clone(gl.scene), box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
      const s = height / Math.max(size.y, 0.001); const r = pushOut ? Math.max(radius, 30 + Math.max(size.x, size.z) * s * 0.5) : radius;
      m.scale.setScalar(s); m.position.set(Math.cos(angle) * r, -box.min.y * s, Math.sin(angle) * r); m.rotation.y = -angle - Math.PI * 0.5; prep(m); g.add(m);
    };
    const scatter = async (k, height, count, angles, seed) => {
      const gl = await model(k); if (!gl) return; const box = new THREE.Box3().setFromObject(gl.scene), size = box.getSize(new THREE.Vector3()), sz = Math.max(size.y, 0.001), halfW = Math.max(size.x, size.z) * 0.5 / sz, r2 = new Rng(seed);
      for (let i = 0; i < count; i++) {
        const m = SkeletonUtils.clone(gl.scene), jit = 0.85 + r2.randf() * 0.3, s = height / sz * jit, a = angles[i % angles.length] + (r2.randf() - 0.5) * 0.45, r = Math.max(30 + r2.randf() * 6, 30 + halfW * height * jit);
        m.scale.setScalar(s); m.position.set(Math.cos(a) * r, -box.min.y * s, Math.sin(a) * r); m.rotation.y = r2.randf() * Math.PI * 2; prep(m); g.add(m);
      }
    };
    const jobs = [];
    for (const b of D.backdrops) jobs.push(backdrop(...b));
    for (const c of D.scatter) jobs.push(scatter(...c));
    if (key === 'void') {
      const sm = new THREE.MeshStandardMaterial({ color: 0x1a0a30, roughness: 0.7, emissive: 0x3a1080, emissiveIntensity: 0.4 }), r3 = new Rng(2026);
      for (let i = 0; i < 26; i++) {
        const a = r3.randf() * Math.PI * 2, r = r3.range(36, 90), size = r3.range(2, 6), m = new THREE.Mesh(new THREE.SphereGeometry(size, 5, 2), sm);
        const y = r3.range(5, 30); m.position.set(Math.cos(a) * r, y, Math.sin(a) * r); m.rotation.set(r3.randf() * Math.PI * 2, r3.randf() * Math.PI * 2, 0); g.add(m); this.shards.push({ m, spin: r3.range(0.1, 0.4) });
      }
    }
    // weather (Arena._build_weather): 700 soft quads in a 60 x 7 x 60 box
    const N = 700, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
    const vmin = key === 'void' ? 0.1 : key === 'inferno' ? 0.5 : 0.6, vmax = key === 'void' ? 0.4 : key === 'inferno' ? 1.5 : 1.4;
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 7; pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
      const sp = vmin + Math.random() * (vmax - vmin), d = key === 'void' ? new THREE.Vector3().randomDirection() : key === 'inferno' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0.2, -1, 0).normalize();
      vel[i * 3] = d.x * sp; vel[i * 3 + 1] = d.y * sp; vel[i * 3 + 2] = d.z * sp;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const wc = new THREE.Color(D.weather).multiplyScalar(D.weatherK);
    this.ambient = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.14, color: wc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: dotTexture(), toneMapped: false }));
    this.ambient.userData = { vel, grav: key === 'void' ? 0 : key === 'inferno' ? 0.6 : -0.6 }; this.ambient.frustumCulled = false; g.add(this.ambient);
    await Promise.all(jobs);
  }


  // ---- bodies
  setSize(w, h) {
    this.w = Math.max(2, w); this.h = Math.max(2, h); this.aspect = this.w / this.h;
    this.renderer.setSize(this.w, this.h, false); this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(this.w, this.h); this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.h + 'px';
    this.cam.aspect = this.aspect; this.cam.updateProjectionMatrix();
    if (this.views.size) this.fitCamera(!!(this.introSnap && this.introSnap())); // battle_screen._layout: fit_camera(aspect, phase == INTRO)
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
    const loads = all.map((v) => v.load().then(() => { if (this.views.get(v.battler.uid) === v) this.fitCamera(!!(this.introSnap && this.introSnap())); /* Godot bodies load in setup, so its INTRO snap already has real heights */ }));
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
    if (this.crystals) for (const c of this.crystals) c.rotation.y += dt * 0.8;
    if (this.shards) for (const sh of this.shards) { sh.m.rotation.y += dt * sh.spin; sh.m.rotation.x += dt * sh.spin * 0.5; }
    if (this.flicker) this.flicker.forEach((l, i) => { l.intensity = 10 * (0.8 + 0.2 * Math.sin(this.clock * 5 + i) * Math.sin(this.clock * 2.3 + i * 2)); });
    if (this.ambient) { const p = this.ambient.geometry.attributes.position, u = this.ambient.userData, v = u.vel;
      for (let i = 0; i < p.count; i++) { v[i * 3 + 1] += u.grav * dt; let x = p.getX(i) + v[i * 3] * dt, y = p.getY(i) + v[i * 3 + 1] * dt, z = p.getZ(i) + v[i * 3 + 2] * dt;
        if (y < 0 || y > 7 || Math.abs(x) > 30 || Math.abs(z) > 30) { x = (Math.random() - 0.5) * 60; y = u.grav > 0 ? 0 : u.grav < 0 ? 7 : Math.random() * 7; z = (Math.random() - 0.5) * 60; v[i * 3 + 1] = Math.sign(v[i * 3 + 1] || 1) * Math.abs(v[i * 3 + 1]) * 0.3; }
        p.setXYZ(i, x, y, z); } p.needsUpdate = true; }
    this._updateFx(dt);
  }
  render() { this.composer.render(); }
  dispose() { this.clear(); this.renderer.dispose(); this.canvas.remove(); }
}

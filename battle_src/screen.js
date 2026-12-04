// The turn-based battle screen (Godot BattleScreen + BattleLauncher). It owns a BattleCore, tells the Stage and the Hud what
// to show, plays each action's events back with timing, hit-stop, camera shake and audio cues, and pays out the loot.
// Keys: 1-5 commands, arrows + Enter to target, Esc back, A auto-battle, D difficulty, R reset, Q leave.
import * as THREE from 'three';
import { Catalog, BattleCore, Action, KIND, EV, RESULT, STATUS, rollRewards, roundi } from './core.js';
import { Stage } from './stage.js';
import { Hud, COL } from './hud.js';

const PHASE = { INTRO: 0, COMMAND: 1, TARGET: 2, PLAYING: 3, RESULT: 4 };
const BASE = new URL('../', import.meta.url);
const hex = (c) => new THREE.Color(c[0], c[1], c[2]);
const FEEL = { hitStopScale: 0.05, hitStopLight: 0.045, hitStopHeavy: 0.11, shakeLight: 0.22, shakeHeavy: 0.5, heavyShare: 0.25 };
const NUMC = { damage: '#ffebd9', party: '#ff5966', crit: '#ffcc40', heal: '#73ff8c', burn: '#ff8c26', mp: '#73b3ff', silver: COL.silver, ice: COL.ice };
const SFXMAP = { click: 'click', hover: 'hover', start: 'draw', swing: 'swing', hit: 'hit', hit_big: 'slam', crit: 'crit', dodge: 'dodge', death: 'death', enemy_die: 'enemyDie', pickup: 'pickup', equip: 'magic', upgrade: 'banner', victory: 'victory', deny: 'hurt', shatter: 'shatter', frost_hit: 'frostHit', fire_hit: 'fireHit', release: 'release', roar: 'roar', slam: 'slam', shoot: 'shoot', magic: 'magic', harp: 'harp', phase: 'phase', swell: '' }; // swell: Godot Sfx has no 'swell' stream, so it is silent there too
// Dec 3 kits (Godot battle_screen.gd): status colours and the signature-move / phase-shift cue sizes.
const KIT = { stun: [1, 0.86, 0.35], seal: [1, 0.3, 0.62], armor: [0.7, 0.78, 0.9], special_burst: 46, special_burst_speed: 8, special_shake: 0.6, special_hit_stop: 0.09, special_flash: 0.9, special_windup: 0.62, phase_burst: 90, phase_shake: 0.85, phase_hit_stop: 0.14, phase_hold: 1.0 };
const cssOf = (rgb) => '#' + new THREE.Color(rgb[0], rgb[1], rgb[2]).getHexString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Godot FusedGodRoster.BATTLE_ALIAS + BattleLauncher: "void_draw" opens this arrival's rotation god and advances the saved
// rotation (VoidRunVariability.arrive_void_draw; same localStorage keys as the realm Void Draw, mirroring user://void_save.cfg).
const BATTLE_ALIAS = 'void_draw';
const ROTATION_ENCOUNTERS = ['void_god', 'void_god_2', 'void_god_3', 'void_god_4', 'void_god_5'];
function resolveAlias(id) {
  if (id !== BATTLE_ALIAS) return id;
  if (window.TVfg) return ROTATION_ENCOUNTERS[window.TVfg.arrive(forcedFusedIndex())];
  const n = ROTATION_ENCOUNTERS.length, w = (i) => ((i % n) + n) % n, forced = forcedFusedIndex();
  let idx = forced;
  if (forced < 0) { let next = 0; try { next = parseInt(localStorage.getItem('tvFusedGodNext') || '0', 10) || 0; } catch (_) {} idx = w(next); try { localStorage.setItem('tvFusedGodNext', String(w(idx + 1))); localStorage.setItem('tvFusedGodLast', String(idx)); } catch (_) {} }
  return ROTATION_ENCOUNTERS[w(idx)];
}
function forcedFusedIndex() { const v = parseInt(new URLSearchParams(location.search).get('fused-index') || '0', 10); return v < 1 ? -1 : v - 1; }
let dataPromise = null;
function loadData() {
  if (!dataPromise) dataPromise = Promise.all([fetch(new URL('data/battle.json', BASE)).then((r) => r.json()), fetch(new URL('data/loot.json', BASE)).then((r) => r.json())]).then(([battle, loot]) => ({ catalog: new Catalog(battle), loot: loot.tables }));
  return dataPromise;
}

export class BattleScreen {
  constructor() {
    this.hud = new Hud({
      onCommand: (k) => this.chooseCommand(k), onMove: (m) => this.chooseMove(m), onItem: (i) => this.chooseItem(i), onTarget: (b) => this.targetClicked(b), onHover: (b) => this.targetHovered(b),
      onDifficulty: () => this.cycleDifficulty(), onAuto: () => this.toggleAuto(), onReset: () => this.restart(), onLeave: () => this.leave(), onContinue: () => this.onContinue(), onRetry: () => this.restart(),
      onSfx: (s) => this.sfx(s),
    });
    this.stage = new Stage(this.hud.stageEl); this.stage.introSnap = () => this.phase === PHASE.INTRO;
    this.hud.projector = (p) => this.stage.project(p);
    this.hud.onLayout = (r) => { if (r.w > 8 && r.h > 8) this.stage.setSize(r.w, r.h); };
    this.phase = PHASE.INTRO; this.core = null; this.open = false; this.gen = 0; this.pace = 1; this.timeScale = 1; this.stopLeft = 0; this.auto = false;
    Object.assign(this, { introTime: 0.5, actionWindup: 0.38, hitGap: 0.3, enemyThink: 0.45, resultDelay: 1.1, maxReturnWait: 0.8 });
    this.pendingKind = KIND.ATTACK; this.pendingMove = null; this.pendingItem = null; this.targetList = []; this.targetIdx = 0; this.targetAll = false;
    this.restarts = 0; this.firstMenuMs = -1; this.readyMs = 0; this.bootMs = 0; this.events = []; this.opts = {}; this.prevSong = ''; this.last = 0;
    this._keys = (e) => this.onKey(e); this._raf = (t) => this.frame(t);
    this.stage.canvas.addEventListener('pointerdown', (e) => this.canvasPick(e));
  }

  // ---------------------------------------------------------------- lifecycle
  async prepare(opts) {
    this.opts = opts; this.pace = opts.pace || 1; this.auto = !!opts.auto; this.difficultyId = opts.difficulty || ''; this.battleSeed = opts.seed || (Math.floor(Math.random() * 1000003) + 1);
    this.applyRewards = opts.rewards !== false; this.bootMs = performance.now();
    const d = await loadData(); this.catalog = d.catalog; this.lootTables = d.loot;
  }
  async openBattle(opts = {}) {
    if (this.open && !this.pickerMode) return;
    const wasPicker = this.pickerMode; this.pickerMode = false; this.open = true;
    await this.prepare(opts);
    this.encounterId = resolveAlias(opts.encounter || 'frost_patrol');
    if (!this.catalog.encounter(this.encounterId)) { this.open = false; throw new Error('unknown encounter ' + this.encounterId); }
    this.hud.open(); if (!wasPicker) window.addEventListener('keydown', this._keys, true);
    this.musicOn(); this.last = performance.now(); this.rafId = requestAnimationFrame(this._raf);
    return this.begin();
  }
  /** Encounter picker (title-menu button). onPick starts the chosen fight with the same options. */
  async openPicker(opts = {}) {
    if (this.open) return; this.open = true; this.pickerMode = true; await this.prepare(opts);
    const order = ['frost_patrol', 'frost_ambush', 'inferno_pack', 'inferno_ashwing', 'inferno_rune_gaol', 'frost_colossus', 'frost_titan', 'inferno_harpwarden', 'abyss_queen', ...ROTATION_ENCOUNTERS], ids = this.catalog.encounterIds().sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
    const list = ids.map((id) => { const e = this.catalog.encounter(id); const names = [...new Set(e.enemyDefs.map((d) => d.display_name))].join(', ');
      return { id, title: e.title, sub: `${e.realm === 'inferno' ? 'Inferno' : e.realm === 'void' ? 'Void' : 'Frost'} · ${e.enemyDefs.length} foe${e.enemyDefs.length > 1 ? 's' : ''} · ${names}` }; });
    this.hud.open(); window.addEventListener('keydown', this._keys, true);
    this.hud.showPicker(list, (id) => { const o = { ...this.opts, encounter: id }; this.openBattle(o); }, () => { this.pickerMode = false; this.close(RESULT.NONE); });
  }
  close(result = RESULT.NONE) {
    if (!this.open) return; this.open = false; this.pickerMode = false; this.gen++; cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this._keys, true);
    this.stage.clear(); this.hud.clearNumbers(); this.hud.hideResult(); this.hud.close(); this.musicOff(); this.timeScale = 1;
    const cb = this.opts.onClose; this.opts = {}; if (cb) cb(result, this.rewards);
    window.dispatchEvent(new CustomEvent('tvbattle:closed', { detail: { result, encounter: this.encounterId } }));
  }
  leave() { const r = this.core && this.phase !== undefined && !this.pickerMode ? this.core.result : RESULT.NONE; this.close(r); }
  onContinue() { const result = this.core.result, r = this.rewards; window.dispatchEvent(new CustomEvent('tvbattle:finished', { detail: { id: this.encounterId, result, shards: r ? r.shards : 0, drops: r ? r.drops : [] } })); this.close(result); }

  // ---------------------------------------------------------------- audio (existing synth in the game bundle; silent standalone)
  fx() { return window.TVfx && window.TVfx.sfx; }
  sfx(name) { if (!name) return; const s = this.fx(); if (!s || !s.ctx || s.muted) return; try { const m = name in SFXMAP ? SFXMAP[name] : (name.startsWith('sting') ? 'harp' : 'hit'); if (!m) return; s.play(m); } catch (_) {} }
  musicOn() { const s = this.fx(); if (!s) return; try { if (!s.ctx) s.init(); if (s.ctx && s.ctx.state === 'suspended') s.ctx.resume(); this.prevSong = s.current || ''; s.playMusic(this.battleSong()); } catch (_) {} }
  /** Godot BattleScreen._battle_song: the encounter's song, else BattleRules.music_song (the fight track). */
  battleSong() { const e = this.catalog.encounter(this.encounterId); return (e && e.music_song) || this.catalog.rules.music_song || 'fight'; }
  musicOff() { const s = this.fx(); if (!s || !s.ctx) return; try { if (this.prevSong) s.playMusic(this.prevSong); } catch (_) {} }
  cue(name, intensity) { window.dispatchEvent(new CustomEvent('tvbattle:cue', { detail: { cue: name, intensity } })); } // audio / haptics hook point

  // ---------------------------------------------------------------- frame loop
  frame(now) {
    if (!this.open) return; this.rafId = requestAnimationFrame(this._raf);
    const real = Math.min(0.05, Math.max(0, (now - this.last) / 1000)); this.last = now;
    if (this.stopLeft > 0) { this.stopLeft -= real; if (this.stopLeft <= 0) { this.stopLeft = 0; this.timeScale = 1; } }
    const dt = real * this.timeScale;
    const ff = Math.max(1, this.pace); // numbers keep their on-screen time when the pace is sped up
    this.stage.update(dt); this.hud.update(dt * ff, real * ff); this.stage.render();
  }
  hitStop(d) { if (d <= 0) return; this.stopLeft = Math.max(this.stopLeft, d); this.timeScale = FEEL.hitStopScale; }
  async wait(sec) { if (sec <= 0) return; await sleep(sec / Math.max(this.pace, 0.01) * 1000); }

  // ---------------------------------------------------------------- begin / restart
  async begin() {
    this.gen++; const gen = this.gen;
    const enc = this.catalog.encounter(this.encounterId);
    this.core = new BattleCore(this.catalog); this.core.setup(enc, this.battleSeed, this.difficultyId);
    this.rewards = null; this.hud.hideResult(); this.hud.clearNumbers(); this.stopLeft = 0; this.timeScale = 1;
    this.hud.showLoading(); this.hud.setup(this.core);
    this.stage.build(this.core).then(() => { if (gen === this.gen) this.hud.hideLoading(); });
    this.phase = PHASE.INTRO; this.hud.setInfo(this.core.difficulty.display_name, this.auto);
    this.sfx('start'); this.cue('start', 1);
    this.hud.say(enc.title, COL.pinkHi); this.readyMs = performance.now() - this.bootMs;
    window.dispatchEvent(new CustomEvent('tvbattle:started', { detail: { id: enc.id } }));
    await this.wait(this.introTime); if (gen !== this.gen) return;
    await this.play(this.core.start(), gen);
  }
  restart() { this.restarts++; this.cleanupTargets(); this.stopLeft = 0; this.timeScale = 1; this.begin(); }
  cycleDifficulty() {
    const ids = this.catalog.difficultyIds(), cur = this.core ? this.core.difficulty.id : (this.difficultyId || this.catalog.rules.difficulty_id);
    this.difficultyId = ids[(ids.indexOf(cur) + 1 + ids.length) % ids.length]; this.restart();
  }
  toggleAuto() {
    this.auto = !this.auto; this.hud.setInfo(this.core.difficulty.display_name, this.auto);
    if (this.auto && this.phase === PHASE.COMMAND) { const gen = this.gen; this.play(this.core.autoAct(), gen); }
  }
  isBusy() { return this.phase === PHASE.PLAYING || this.phase === PHASE.INTRO; }

  // ---------------------------------------------------------------- playback
  async play(events, gen) {
    this.phase = PHASE.PLAYING; this.hud.hideCommands(); this.hud.setHint('');
    for (const e of events) { await this.handle(e, gen); if (gen !== this.gen) return; }
    const st = this.stage; st.returnAllHome(); st.camera.wide();
    let waited = 0; const t0 = performance.now();
    while (!st.allHome() && waited < this.maxReturnWait) { await new Promise((r) => requestAnimationFrame(r)); waited = (performance.now() - t0) / 1000 * Math.max(this.pace, 0.01); if (gen !== this.gen) return; }
    this.syncAll();
    if (this.core.isOver()) { await this.finish(gen); return; }
    this.hud.refreshTurnBar();
    const actor = this.core.currentActor(); if (!actor) return;
    if (actor.is_enemy || this.auto) { await this.wait(this.enemyThink); if (gen !== this.gen) return; await this.play(this.core.autoAct(), gen); }
    else this.promptPlayer();
  }
  syncAll() {
    for (const b of this.core.allBattlers()) { this.hud.updateBars(b, b.hp, b.mp); const v = this.stage.viewFor(b); if (v && !b.alive() && !v.defeated) v.die(); }
    this.hud.refreshStatusAll();
  }
  async handle(e, gen) {
    const st = this.stage, hud = this.hud, view = (b) => st.viewFor(b);
    switch (e.kind) {
      case EV.TURN_START: {
        st.showActive(e.actor); hud.setActive(e.actor); hud.refreshStatusAll();
        window.dispatchEvent(new CustomEvent('tvbattle:turn', { detail: { name: e.actor.display_name, enemy: e.actor.is_enemy } }));
        const av = view(e.actor); if (av) st.camera.focus(av.chestPoint(), 0.12, 0.3, 0.15); await this.wait(0.12); break;
      }
      case EV.ACTION: await this.onAction(e); break;
      case EV.HIT: await this.onHit(e); break;
      case EV.EVADE: { const tv = view(e.target); if (tv) hud.words(tv.numberPoint(), 'MISS', NUMC.silver); this.sfx('dodge'); await this.wait(0.2); break; }
      case EV.HEAL: { const hv = view(e.target); if (hv) { hud.number(hv.numberPoint(), e.amount, NUMC.heal, false); st.burst(hv.chestPoint(), hex([0.45, 1, 0.55]), 14, 3); } hud.updateBars(e.target, e.hp_after, e.mp_after); this.sfx('pickup'); this.cue('heal', 0.5); await this.wait(0.25); break; }
      case EV.MP: { hud.updateBars(e.target, e.target && e.target.alive() ? e.target.hp : 0, e.mp_after); if (e.amount > 0) { const mv = view(e.target); if (mv) hud.number(mv.numberPoint(), e.amount, NUMC.mp, false); } await this.wait(0.05); break; }
      case EV.STATUS: await this.onStatus(e); break;
      case EV.DOT: { const dv = view(e.target); if (dv) { hud.number(dv.numberPoint(), e.amount, NUMC.burn, false); dv.flashStatus(hex([1, 0.55, 0.15])); st.burst(dv.chestPoint(), hex([1, 0.55, 0.15]), 10, 3); } hud.updateBars(e.target, e.hp_after, e.mp_after); this.sfx('fire_hit'); await this.wait(0.3); break; }
      case EV.DEFEND: { const gv = view(e.actor); hud.say(`${e.actor.display_name} guards`, COL.ice); if (gv) gv.flashStatus(hex([0.62, 0.91, 1])); this.sfx('equip'); hud.updateBars(e.actor, e.actor.hp, e.mp_after); await this.wait(0.4); break; }
      case EV.ITEM: { hud.say(`${e.actor.display_name} uses ${e.text} on ${e.target.display_name}`, COL.silverHi); this.sfx(e.item ? e.item.sfx : 'pickup'); await this.wait(0.4); break; }
      case EV.SKIP: {
        if (e.success) { const stun = e.status === STATUS.STUN, rgb = stun ? KIT.stun : [0.62, 0.91, 1]; hud.say(`${e.actor.display_name} is ${e.text}!`, stun ? cssOf(KIT.stun) : COL.ice); const sv = view(e.actor); if (sv) sv.flashStatus(hex(rgb)); this.sfx(stun ? 'slam' : 'shatter'); await this.wait(0.5); } else this.sfx('deny'); break;
      }
      case EV.RUN: { if (e.success) { hud.say('The party escapes!', COL.ice); this.cue('flee', 1); } else { hud.say("Couldn't get away!", COL.silver); this.sfx('deny'); } await this.wait(0.6); break; }
      case EV.DEATH: {
        const xv = view(e.target); if (xv) { xv.die(); st.burst(xv.chestPoint(), hex(e.target.def.accent), 28, 6); }
        if (e.target.is_enemy) hud.fadeOutPlate(e.target);
        hud.updateBars(e.target, 0, e.mp_after); this.sfx(e.target.is_enemy ? 'enemy_die' : 'death'); this.cue('death', 0.8);
        this.hitStop(FEEL.hitStopHeavy); st.camera.addTrauma(FEEL.shakeHeavy); await this.wait(0.55); break;
      }
      case EV.REVIVE: { const rv = view(e.target); if (rv) { rv.revive(); hud.number(rv.numberPoint(), e.amount, NUMC.heal, true); } hud.updateBars(e.target, e.hp_after, e.mp_after); this.sfx('upgrade'); await this.wait(0.5); break; }
      case EV.SHIELD: { const shv = view(e.target); if (shv) { hud.words(shv.numberPoint(), `SHIELD +${e.amount}`, NUMC.ice); shv.flashStatus(hex([0.62, 0.91, 1])); } this.sfx('equip'); hud.refreshStatusAll(); await this.wait(0.3); break; }
      case EV.PHASE: await this.onPhase(e); break;
      default: break;
    }
  }
  async onAction(e) {
    const st = this.stage, av = st.viewFor(e.actor), tv = st.viewFor(e.target), col = hex(e.actor.def.accent);
    const lite = col.clone().lerp(new THREE.Color(1, 1, 1), 0.5);
    this.hud.say(`${e.actor.display_name}  ›  ${e.text}`, '#' + lite.getHexString());
    if (e.move && e.move.dealsDamage() && !e.move.aoe && e.target !== e.actor) st.approach(e.actor, e.target);
    if (tv && e.move && e.move.dealsDamage()) st.camera.focus(tv.chestPoint(), 0.2, 0.9, 0.3);
    const special = !!(e.move && e.move.is_special);
    if (av) { av.playMove(e.move); st.burst(av.chestPoint(), col, special ? KIT.special_burst : 18, special ? KIT.special_burst_speed : 4); }
    this.sfx(e.move ? e.move.sfx : 'swing');
    if (special) {
      // Signature move: name callout over the user, a bright pulse on its body, shake and a short hit-stop.
      const wcol = col.clone().lerp(new THREE.Color(1, 1, 1), 0.35), fcol = col.clone().lerp(new THREE.Color(1, 1, 1), 0.4);
      if (av) {
        this.hud.words(av.numberPoint().add(new THREE.Vector3(0, 0.6, 0)), String(e.text).toUpperCase(), '#' + wcol.getHexString());
        av.flash(col, KIT.special_flash, 0.5);
        st.burst(av.group.position.clone().add(new THREE.Vector3(0, 0.2, 0)), fcol, roundi(KIT.special_burst * 0.5), KIT.special_burst_speed * 0.6);
      }
      st.camera.addTrauma(KIT.special_shake); this.hitStop(KIT.special_hit_stop); this.sfx('swell'); this.cue('special', 1);
    }
    this.cue('action', 0.6); await this.wait(special ? KIT.special_windup : this.actionWindup);
  }
  // A boss / elite crossing its phase threshold: banner, its phase pose, a big burst in its colour and a heavy beat.
  async onPhase(e) {
    const st = this.stage, pv = st.viewFor(e.actor), col = hex(e.actor.def.accent);
    this.hud.say(`${e.actor.display_name}  ›  ${e.text}`, '#' + col.clone().lerp(new THREE.Color(1, 1, 1), 0.25).getHexString());
    if (pv) {
      pv.playPhase();
      this.hud.words(pv.numberPoint().add(new THREE.Vector3(0, 0.8, 0)), e.text, '#' + col.clone().lerp(new THREE.Color(1, 1, 1), 0.4).getHexString());
      st.burst(pv.chestPoint(), col, KIT.phase_burst, 11); st.burst(pv.chestPoint(), new THREE.Color(1, 1, 1), roundi(KIT.phase_burst * 0.25), 8);
      st.camera.focus(pv.chestPoint(), 0.3, 1.2, 0.3);
    }
    st.camera.addTrauma(KIT.phase_shake); this.hitStop(KIT.phase_hit_stop); this.sfx('phase'); this.cue('phase', 1);
    this.hud.refreshStatusAll(); await this.wait(KIT.phase_hold);
  }
  async onHit(e) {
    const st = this.stage, tv = st.viewFor(e.target), heavy = e.crit || e.amount >= e.target.max_hp * FEEL.heavyShare;
    if (tv) {
      tv.reactHit(heavy); const color = e.crit ? NUMC.crit : (!e.target.is_enemy ? NUMC.party : NUMC.damage);
      this.hud.number(tv.numberPoint(), e.amount, color, heavy);
      st.burst(tv.chestPoint(), e.actor ? hex(e.actor.def.accent) : new THREE.Color(1, 1, 1), heavy ? 26 : 14, heavy ? 7 : 4.5);
    }
    this.hud.updateBars(e.target, e.hp_after, e.mp_after); this.hitStop(heavy ? FEEL.hitStopHeavy : FEEL.hitStopLight);
    st.camera.addTrauma(heavy ? FEEL.shakeHeavy : FEEL.shakeLight);
    this.sfx(e.crit ? 'crit' : (heavy ? 'hit_big' : 'hit')); this.cue(e.crit ? 'crit' : 'hit', heavy ? 1 : 0.5);
    await this.wait(e.hit_count <= 1 ? this.hitGap : this.hitGap * 0.6);
  }
  async onStatus(e) {
    const tv = this.stage.viewFor(e.target); let color = COL.ice, rgb = [0.62, 0.91, 1];
    if (e.status === STATUS.BURN) { color = NUMC.burn; rgb = [1, 0.55, 0.15]; } else if (e.status === STATUS.HASTE || e.status === STATUS.LIFESTEAL) { color = '#ff6659'; rgb = [1, 0.4, 0.35]; }
    else if (e.status === STATUS.STUN) { rgb = KIT.stun; color = cssOf(rgb); } else if (e.status === STATUS.SEAL) { rgb = KIT.seal; color = cssOf(rgb); } else if (e.status === STATUS.ARMOR) { rgb = KIT.armor; color = cssOf(rgb); }
    if (tv) { this.hud.words(tv.numberPoint().add(new THREE.Vector3(0, 0.4, 0)), e.status.toUpperCase(), color); tv.flashStatus(hex(rgb)); }
    this.hud.refreshStatusAll(); await this.wait(0.18);
  }

  // ---------------------------------------------------------------- finishing
  itemName(id) { const x = window.TVx && window.TVx.items && window.TVx.items[id]; return x ? x.name : id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()); }
  async finish(gen) {
    this.phase = PHASE.RESULT; this.hud.hideCommands(); this.hud.clearNumbers(); this.stage.hideActive(); this.stage.hideTargets();
    { const s = this.fx(); if (s && s.ctx && s.fadeOutMusic) s.fadeOutMusic(0.45); } // Sfx.fade_out_music(0.45)
    await this.wait(this.resultDelay * 0.5); if (gen !== this.gen) return;
    switch (this.core.result) {
      case RESULT.VICTORY:
        this.stage.victoryShot(); this.sfx('victory'); this.cue('victory', 1);
        this.rewards = rollRewards(this.core, this.lootTables, this.battleSeed);
        if (this.applyRewards) this.grant(this.rewards);
        await this.wait(this.resultDelay * 0.5); if (gen !== this.gen) return;
        this.hud.showVictory(this.rewards, this.core.encounter.title, (id) => this.itemName(id)); break;
      case RESULT.DEFEAT:
        this.stage.camera.defeat(); this.sfx('death'); this.cue('defeat', 1); this.rewards = { shards: 0, drops: [], kills: 0 };
        await this.wait(this.resultDelay * 0.5); if (gen !== this.gen) return; this.hud.showDefeat(this.core.encounter.title); break;
      default:
        this.rewards = { shards: 0, drops: [], kills: 0 }; await this.wait(this.resultDelay * 0.3); if (gen !== this.gen) return; this.hud.showEscaped(this.core.encounter.title);
    }
    window.dispatchEvent(new CustomEvent('tvbattle:result', { detail: { id: this.encounterId, result: this.core.result, rewards: this.rewards } }));
  }
  /** Godot LootDirector.apply_drop through the web shop / loot hooks: shards via TVx.grant, items via TVx.grantItem (owned / locked = consolation shards). */
  grant(r) {
    const X = window.TVx; if (!X || !X.grant) return; const CONS = [8, 15, 25, 40, 60];
    if (r.shards > 0) X.grant(r.shards);
    for (const d of r.drops) {
      if (d.kind === 'shards') { X.grant(d.amount); continue; }
      const res = X.grantItem ? X.grantItem(d.item) : 'unknown'; if (res !== 'ok') X.grant(CONS[d.rarity] || 8);
    }
  }

  // ---------------------------------------------------------------- player commands
  promptPlayer() {
    this.phase = PHASE.COMMAND; const actor = this.core.currentActor();
    this.hud.setActive(actor); this.hud.setTargetMode('none', null); this.hud.showCommands(actor, this.core.canRun());
    if (this.firstMenuMs < 0) this.firstMenuMs = performance.now() - this.bootMs; this.stage.camera.wide();
  }
  chooseCommand(kind) {
    if (this.phase !== PHASE.COMMAND) return; const actor = this.core.currentActor(); this.sfx('click');
    switch (kind) {
      case KIND.ATTACK: this.pendingKind = kind; this.pendingMove = actor.basic; this.beginTargeting(this.core.targetsForMove(actor, actor.basic), false, 'enemy'); break;
      case KIND.ABILITY: this.hud.showAbilities(actor); break;
      case KIND.ITEM: this.hud.showItems(actor); break;
      case KIND.DEFEND: this.commit(Action.defend()); break;
      case KIND.RUN: if (this.core.canRun()) this.commit(Action.run()); else this.sfx('deny'); break;
    }
  }
  chooseMove(move) {
    if (this.phase !== PHASE.COMMAND) return; const actor = this.core.currentActor();
    if (!this.core.canUse(actor, move)) { this.sfx('deny'); return; }
    this.pendingKind = KIND.ABILITY; this.pendingMove = move;
    if (move.isSelfMove()) { this.commit(Action.ability(move, actor)); return; }
    this.beginTargeting(this.core.targetsForMove(actor, move), move.aoe, 'enemy');
  }
  chooseItem(item) {
    if (this.phase !== PHASE.COMMAND) return; const actor = this.core.currentActor();
    if (!this.core.itemUsable(actor, item)) { this.sfx('deny'); return; }
    this.pendingKind = KIND.ITEM; this.pendingItem = item; this.beginTargeting(this.core.targetsForItem(actor, item), false, 'ally');
  }
  beginTargeting(list, all, group) {
    if (!list.length) { this.sfx('deny'); return; }
    this.phase = PHASE.TARGET; this.targetAll = all; this.targetList = [...list];
    this.targetList.sort((a, b) => this.stage.viewFor(a).home.z - this.stage.viewFor(b).home.z); this.targetIdx = 0;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    this.hud.setTargetMode(group, this.targetList[0]); this.refreshMarkers();
  }
  refreshMarkers() {
    const color = this.pendingKind !== KIND.ITEM ? 0xffd36b : 0x73ff8c;
    if (this.targetAll) { this.stage.showTargets(this.targetList, color); this.hud.selectTarget(this.targetList[0]); }
    else { this.stage.showTargets([this.targetList[this.targetIdx]], color); this.hud.selectTarget(this.targetList[this.targetIdx]); }
    const tv = this.stage.viewFor(this.targetList[this.targetIdx]); if (tv) this.stage.camera.focus(tv.chestPoint(), 0.14, 0.6, 0.22);
  }
  moveTarget(step) { if (this.phase !== PHASE.TARGET || this.targetAll || !this.targetList.length) return; this.targetIdx = (this.targetIdx + step + this.targetList.length) % this.targetList.length; this.sfx('hover'); this.refreshMarkers(); }
  confirmTarget() {
    if (this.phase !== PHASE.TARGET) return; const t = this.targetList[this.targetIdx]; this.cleanupTargets();
    if (this.pendingKind === KIND.ATTACK) this.commit(Action.attack(t));
    else if (this.pendingKind === KIND.ABILITY) this.commit(Action.ability(this.pendingMove, t));
    else if (this.pendingKind === KIND.ITEM) this.commit(Action.useItem(this.pendingItem, t));
    else this.promptPlayer();
  }
  cancel() {
    if (this.phase === PHASE.TARGET) { this.cleanupTargets(); this.promptPlayer(); }
    else if (this.phase === PHASE.COMMAND && this.hud.subOpen()) this.hud.closeSub();
  }
  cleanupTargets() { this.stage.hideTargets(); this.hud.setTargetMode('none', null); this.targetList = []; }
  targetClicked(b) { if (this.phase !== PHASE.TARGET) return; const i = this.targetList.indexOf(b); if (i < 0) return; this.targetIdx = i; this.confirmTarget(); }
  targetHovered(b) { if (this.phase !== PHASE.TARGET || this.targetAll) return; const i = this.targetList.indexOf(b); if (i >= 0 && i !== this.targetIdx) { this.targetIdx = i; this.refreshMarkers(); } }
  canvasPick(e) { // tap a body on the stage to pick it as the target
    if (this.phase !== PHASE.TARGET) return; const r = this.stage.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = (70 * this.hud.u) ** 2;
    for (const b of this.targetList) { const v = this.stage.viewFor(b); const p = v && this.stage.project(v.chestPoint()); if (!p) continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = b; } }
    if (best) this.targetClicked(best);
  }
  /** Performs a prepared action as the current party member (menu buttons, auto mode and tests all land here). */
  commit(action) {
    if (this.core.isOver()) return; const gen = this.gen, events = this.core.perform(action);
    if (events.length === 1 && events[0].kind === EV.SKIP && !events[0].success) { this.sfx('deny'); this.promptPlayer(); return; }
    this.hud.hideCommands(); return this.play(events, gen);
  }
  submit(action) { if (this.phase === PHASE.COMMAND || this.phase === PHASE.TARGET) { this.cleanupTargets(); return this.commit(action); } }

  // ---------------------------------------------------------------- keyboard
  onKey(e) {
    if (!this.open || e.repeat) { if (this.open) e.stopImmediatePropagation(); return; }
    const k = e.code; const used = ['KeyR', 'KeyD', 'KeyA', 'KeyQ', 'Escape', 'Enter', 'NumpadEnter', 'Space', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Tab'];
    if (this.hud.pickerOpen()) { // picker: arrows move, Enter / Space press the focused button (browser default), Esc backs out
      e.stopImmediatePropagation(); if (k === 'Escape') { e.preventDefault(); this.leave(); return; }
      const bs = [...this.hud.pickList.querySelectorAll('button')], i = bs.indexOf(document.activeElement), step = { ArrowDown: 2, ArrowUp: -2, ArrowRight: 1, ArrowLeft: -1 }[k];
      if (step) { e.preventDefault(); const n = bs[Math.min(bs.length - 1, Math.max(0, (i < 0 ? 0 : i + step)))]; if (n) n.focus(); }
      return;
    }
    e.stopImmediatePropagation(); if (used.includes(k)) e.preventDefault();
    const act = (fn) => { this.sfx('click'); fn(); };
    if (k === 'KeyR') return this.restart();
    if (k === 'KeyD') return this.cycleDifficulty();
    if (k === 'KeyQ') return this.leave();
    if (k === 'KeyA' && this.phase !== PHASE.RESULT) return this.toggleAuto();
    if (this.phase === PHASE.COMMAND) {
      const list = this.hud.subOpen() ? this.hud.subBtns : this.hud.cmdBtns, ok = list.filter((b) => !b.disabled), i = ok.indexOf(document.activeElement);
      if (k >= 'Digit1' && k <= 'Digit5' && !this.hud.subOpen()) { const b = this.hud.cmdBtns[+k.slice(5) - 1]; if (b && !b.disabled) this.chooseCommand(+k.slice(5) - 1); }
      else if (k === 'Escape') this.cancel();
      else if (k === 'ArrowDown' || k === 'ArrowRight') { if (ok.length) { const n = ok[(i + 1 + ok.length) % ok.length]; n.focus(); this.sfx('hover'); } }
      else if (k === 'ArrowUp' || k === 'ArrowLeft') { if (ok.length) { const n = ok[(i - 1 + ok.length * 2) % ok.length]; n.focus(); this.sfx('hover'); } }
      else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') { const a = document.activeElement; if (a && a.classList && a.classList.contains('bnBtn') && !a.disabled) a.click(); }
    } else if (this.phase === PHASE.TARGET) {
      if (k === 'ArrowLeft' || k === 'ArrowUp') this.moveTarget(-1); else if (k === 'ArrowRight' || k === 'ArrowDown') this.moveTarget(1);
      else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') this.confirmTarget(); else if (k === 'Escape' || k === 'Backspace') this.cancel();
    } else if (this.phase === PHASE.RESULT) {
      if (k === 'Enter' || k === 'NumpadEnter') this.onContinue();
    }
  }
}

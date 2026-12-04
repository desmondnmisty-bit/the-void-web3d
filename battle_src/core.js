// Dark Logic Studios — The Void web v9.15.0: turn-based battle engine.
// A line-for-line port of the Godot BattleCore / Battler / BattleMove / BattleAI / BattleRewards
// (void_godot_egc11 branch battle-screen 328bb26). Pure logic: no DOM, no three.js, no timing, so the same file runs
// in the browser and in Node for the win-rate simulation (tools/battle_sim.mjs). Seeded (Godot PCG32, bit-identical), so the same
// seed and the same choices replay identically. Every number comes from data/battle.json.

export const roundi = (x) => (x < 0 ? -Math.round(-x) : Math.round(x)); // Godot roundi: half away from zero
export const ceili = Math.ceil;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Godot 4 RandomNumberGenerator, bit-identical (core/math/random_pcg.h + thirdparty/misc/pcg.cpp):
// PCG32 XSH-RR, seed via pcg32_srandom_r(seed, PCG_DEFAULT_INC_64); randf() = ldexpf(float(rand()|0x80000001),
// -32 - clz32(rand())) in float32; randf_range = randf()*(to-from)+from in float32; randi_range uses
// pcg32_boundedrand_r. Same seed -> the same rolls as the Godot build.
const M64 = (1n << 64n) - 1n, MUL = 6364136223846793005n, INC64 = 1442695040888963407n;
const fr = Math.fround;
export class Rng {
  constructor(seed) { this.seed(seed); }
  seed(seed) {
    const s = BigInt.asUintN(64, BigInt(Math.trunc(Number(seed) || 0)));
    this.inc = ((INC64 << 1n) | 1n) & M64; this.state = 0n; this.u32(); this.state = (this.state + s) & M64; this.u32();
  }
  u32() {
    const old = this.state; this.state = (old * MUL + this.inc) & M64;
    const x = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn), rot = Number(old >> 59n);
    return ((x >>> rot) | (x << ((-rot) & 31))) >>> 0;
  }
  randf() {
    const p = this.u32(); if (p === 0) return 0;
    return fr(fr((this.u32() | 0x80000001) >>> 0) * Math.pow(2, -32 - Math.clz32(p)));
  }
  range(a, b) { const fa = fr(a), fb = fr(b); return fr(fr(this.randf() * fr(fb - fa)) + fa); }
  bounded(bound) {
    bound >>>= 0; const threshold = ((0x100000000 - bound) % bound) >>> 0;
    for (;;) { const r = this.u32(); if (r >= threshold) return r % bound; }
  }
  randiRange(a, b) {
    if (a === b) return a; const lo = Math.min(a, b), hi = Math.max(a, b), diff = (hi - lo) >>> 0;
    if (diff === 0xffffffff) return this.u32() + lo;
    return this.bounded(diff + 1) + lo;
  }
}

export const STATUS = { CHILL: 'chill', BURN: 'burn', FREEZE: 'freeze', HASTE: 'haste', LIFESTEAL: 'lifesteal', SHIELD: 'shield', EVADE: 'evade', STUN: 'stun', ARMOR: 'armor', SEAL: 'seal' };
export const RESULT = { NONE: 0, VICTORY: 1, DEFEAT: 2, FLED: 3 };
export const KIND = { ATTACK: 0, ABILITY: 1, ITEM: 2, DEFEND: 3, RUN: 4 };

// ------------------------------------------------------------------ catalog (BattleCatalog / AbilityCatalog)
const BATTLER_DEFAULTS = { camp: 0, max_hp: 100, max_mp: 30, attack: 100, defense: 0, speed: 100, crit_chance: 0.1, status_resist: 0, attack_ability_id: '', ability_ids: [], ai_aggression: 1, ai_focus_low_hp: 0.35, ai_focus_threat: 0, ai_support_bias: 1, lore: '', phase_hp_ratios: [], phase_titles: [], phase_attack_mult: 1, phase_speed_mult: 1, phase_defense_add: 0, phase_shield: 0, phase_shield_turns: 3, phase_ability_ids: [], phase_anim: 'Roar', model_tint_amount: 0.5, model_scale_mult: 1, default_attack_anim: 'Attack', move_anims: {}, ranged: false, elite: false };

export class Catalog {
  constructor(data) {
    this.data = data;
    this.rules = data.rules;
    this.abilities = data.abilities;
    this.items = data.items;
    this.encounters = data.encounters;
    this.enemies = {}; this.party = {};
    for (const [k, v] of Object.entries(data.enemies)) this.enemies[k] = { ...BATTLER_DEFAULTS, ...v };
    for (const [k, v] of Object.entries(data.party)) this.party[k] = { ...BATTLER_DEFAULTS, ...v };
  }
  difficulty(id) { return this.data.difficulty[id] || { id: 'normal', display_name: 'Normal', enemy_hp_mult: 1, enemy_attack_mult: 1, enemy_defense_add: 0, enemy_speed_mult: 1, enemy_crit_add: 0, ai_noise_mult: 1, ai_focus_mult: 1, ai_support_mult: 1, item_count_mult: 1, shard_mult: 1 }; }
  difficultyIds() { return this.data.difficulty_order; }
  encounter(id) {
    const e = this.encounters[id]; if (!e) return null;
    return { ...e, enemyDefs: e.enemies.map((k) => this.enemies[k]), partyDefs: (e.party && e.party.length ? e.party : this.data.default_party).map((k) => this.party[k]) };
  }
  encounterIds() { return Object.keys(this.encounters).sort(); }
  item(id) { return this.items[id] || null; }
  ability(id) { return id ? this.abilities[id] || null : null; }
}

// ------------------------------------------------------------------ BattleMove
function turnsOf(sec, rules) { return sec <= 0 ? 0 : Math.max(1, roundi(sec / rules.seconds_per_turn)); }
function scaledDamage(ab, c) {
  c = clamp(c, 0, 1);
  if (ab.full_damage > 0 && c >= 1) return ab.full_damage;
  return ab.damage + ab.charge_damage * c;
}
const eff = (ab, k, f = 0) => (ab.effect && k in ab.effect ? Number(ab.effect[k]) : f);

export class Move {
  constructor() {
    Object.assign(this, { id: '', display_name: '', description: '', sfx: '', ability: null, is_basic: false, hit_powers: [], aoe: false, mp_cost: 0, cooldown_turns: 0, chill_turns: 0, freeze_turns: 0, burn_turns: 0, burn_damage: 0, heal_share: 0, lifesteal_turns: 0, lifesteal_share: 0, haste_turns: 0, haste_mult: 1.3, shield_value: 0, shield_turns: 0, evade_turns: 0, heal_hp: 0, stun_turns: 0, seal_turns: 0, armor_value: 0, armor_turns: 0, is_special: false });
  }
  static fromAbility(ab, rules) {
    const m = new Move();
    m.ability = ab; m.id = ab.id; m.display_name = ab.display_name; m.description = ab.description; m.sfx = ab.sfx;
    const power = scaledDamage(ab, 1);
    let hits = 1;
    if (ab.effect && 'finisher_damage' in ab.effect) hits = 3;
    else if (ab.effect && 'shots' in ab.effect) hits = clamp(Math.trunc(ab.effect.shots), 1, rules.max_hits);
    hits = Math.min(hits, rules.max_hits);
    if (power > 0) for (let i = 0; i < hits; i++) m.hit_powers.push(ab.effect && 'finisher_damage' in ab.effect && i === hits - 1 ? eff(ab, 'finisher_damage', power) : power);
    m.aoe = power > 0 && ab.radius >= rules.aoe_radius_threshold;
    m.chill_turns = turnsOf(eff(ab, 'chill'), rules);
    m.freeze_turns = Math.max(0, ceili(eff(ab, 'freeze') / (rules.seconds_per_turn * 2)));
    m.burn_turns = turnsOf(eff(ab, 'ignite'), rules);
    if (m.burn_turns > 0) m.burn_damage = eff(ab, 'dps', Math.max(10, ab.damage * 0.5)) * rules.seconds_per_turn * rules.burn_dps_scale;
    m.stun_turns = Math.max(0, ceili(eff(ab, 'stun') / (rules.seconds_per_turn * 2)));
    m.seal_turns = turnsOf(eff(ab, 'seal'), rules);
    if (ab.effect && 'armor' in ab.effect) { m.armor_value = roundi(eff(ab, 'armor')); m.armor_turns = turnsOf(eff(ab, 'armor_time', 6), rules); }
    m.is_special = !!(ab.effect && ab.effect.special);
    m.heal_share = eff(ab, 'heal_share');
    m.heal_hp = roundi(eff(ab, 'heal'));
    if (ab.effect && 'lifesteal' in ab.effect) { m.lifesteal_share = eff(ab, 'lifesteal'); m.lifesteal_turns = turnsOf(ab.duration, rules); }
    if (ab.effect && 'move_mul' in ab.effect) { m.haste_mult = eff(ab, 'move_mul', rules.haste_default_mult); m.haste_turns = turnsOf(ab.duration, rules); }
    if (ab.effect && 'shield' in ab.effect) { m.shield_value = roundi(eff(ab, 'shield')); m.shield_turns = turnsOf(eff(ab, 'shield_time'), rules); }
    if (power <= 0 && !m.haste_turns && !m.lifesteal_turns && !m.shield_value && !m.heal_hp && !m.armor_value && ab.duration > 0) m.evade_turns = 1;
    if (ab.cooldown >= rules.instant_cooldown_threshold) m.cooldown_turns = ceili(ab.cooldown / rules.cooldown_seconds_per_turn);
    if (ab.cost > 0) m.mp_cost = roundi(ab.cost);
    else {
      m.mp_cost = m.cooldown_turns * rules.mp_per_cooldown_turn;
      if (ab.charge_time > 0) m.mp_cost += rules.mp_charge;
      if (m.aoe) m.mp_cost += rules.mp_aoe;
      m.mp_cost += Math.max(0, m.hit_powers.length - 1) * rules.mp_extra_hit;
    }
    return m;
  }
  static basic(ab, rules) {
    const m = new Move(); m.is_basic = true; m.id = 'attack'; m.display_name = 'Attack';
    if (!ab) { m.hit_powers.push(8); return m; }
    m.ability = ab; m.sfx = ab.sfx; m.description = ab.display_name;
    m.hit_powers.push(Math.max(1, scaledDamage(ab, 0)));
    return m;
  }
  dealsDamage() { return this.hit_powers.length > 0; }
  isSelfMove() { return !this.dealsDamage(); }
  totalPower() { return this.hit_powers.reduce((a, b) => a + b, 0); }
  summary() {
    const b = [];
    if (this.dealsDamage()) b.push(`${roundi(this.totalPower())} dmg${this.hit_powers.length > 1 ? ' x' + this.hit_powers.length : ''}${this.aoe ? ' all' : ''}`);
    if (this.chill_turns > 0) b.push('chill');
    if (this.freeze_turns > 0) b.push('freeze');
    if (this.burn_turns > 0) b.push('burn');
    if (this.stun_turns > 0) b.push('stun');
    if (this.seal_turns > 0) b.push('seal');
    if (this.armor_value > 0) b.push(`armor +${this.armor_value}`);
    if (this.heal_hp > 0) b.push(`heal ${this.heal_hp}`);
    if (this.heal_share > 0 || this.lifesteal_turns > 0) b.push('leech');
    if (this.haste_turns > 0) b.push('haste');
    if (this.shield_value > 0) b.push('shield');
    if (this.evade_turns > 0) b.push('evade');
    return b.join(', ');
  }
}

// ------------------------------------------------------------------ Battler
export class Battler {
  constructor(def, uid, name, index, rules, catalog, difficulty = null) {
    this.def = def; this.uid = uid; this.display_name = name; this.slot = index;
    this.is_enemy = def.camp === 1;
    this.max_hp = def.max_hp; this.max_mp = def.max_mp; this.attack = def.attack; this.defense = def.defense; this.speed = def.speed;
    this.crit_chance = def.crit_chance; this.status_resist = def.status_resist;
    if (this.is_enemy && difficulty) {
      this.max_hp = Math.max(1, roundi(this.max_hp * difficulty.enemy_hp_mult));
      this.attack = Math.max(1, roundi(this.attack * difficulty.enemy_attack_mult));
      this.defense = Math.max(0, this.defense + difficulty.enemy_defense_add);
      this.speed = Math.max(1, roundi(this.speed * difficulty.enemy_speed_mult));
      this.crit_chance = clamp(this.crit_chance + difficulty.enemy_crit_add, 0, 0.95);
    }
    this.hp = this.max_hp; this.mp = this.max_mp; this.phases_done = 0;
    this.defending = false; this.shield = 0; this.ticks = 0;
    this.cooldowns = {}; this.status_turns = {}; this.status_power = {};
    this.basic = Move.basic(catalog.ability(def.attack_ability_id), rules);
    this.moves = [];
    for (const aid of def.ability_ids) { const ab = catalog.ability(aid); if (ab) this.moves.push(Move.fromAbility(ab, rules)); }
  }
  alive() { return this.hp > 0; }
  hpRatio() { return this.hp / Math.max(1, this.max_hp); }
  hasStatus(k) { return (this.status_turns[k] || 0) > 0; }
  addStatus(k, turns, power = 0) { this.status_turns[k] = Math.max(this.status_turns[k] || 0, turns); this.status_power[k] = Math.max(this.status_power[k] || 0, power); }
  clearStatus(k) { delete this.status_turns[k]; delete this.status_power[k]; }
  defenseNow() { let d = this.defense; if (this.hasStatus(STATUS.ARMOR)) d += roundi(this.status_power[STATUS.ARMOR] || 0); return d; }
  phaseDue() { const r = this.def && this.def.phase_hp_ratios || []; if (this.phases_done >= r.length || !this.alive()) return false; return this.hpRatio() <= r[this.phases_done]; }
  phaseTitle() { const t = this.def && this.def.phase_titles || []; return t.length ? t[Math.min(this.phases_done, t.length - 1)] : 'ENRAGED'; }
  isFinalPhaseDue() { return !!this.def && this.phases_done === (this.def.phase_hp_ratios || []).length - 1; }
  speedNow(rules) {
    let s = this.speed;
    if (this.hasStatus(STATUS.CHILL)) s *= rules.chill_speed_mult;
    if (this.hasStatus(STATUS.HASTE)) s *= Math.max(1, this.status_power[STATUS.HASTE] ?? rules.haste_default_mult);
    return Math.max(1, s);
  }
  cooldownLeft(move) { return this.cooldowns[move.id] || 0; }
  tickDown() {
    for (const k of Object.keys(this.cooldowns)) { const left = this.cooldowns[k] - 1; if (left <= 0) delete this.cooldowns[k]; else this.cooldowns[k] = left; }
    for (const k of Object.keys(this.status_turns)) { const left = this.status_turns[k] - 1; if (left <= 0) this.clearStatus(k); else this.status_turns[k] = left; }
    if (this.shield > 0 && !this.hasStatus(STATUS.SHIELD)) this.shield = 0;
  }
}

// ------------------------------------------------------------------ actions / events
export const Action = {
  attack: (target) => ({ kind: KIND.ATTACK, target, move: null, item: null }),
  ability: (move, target) => ({ kind: KIND.ABILITY, move, target, item: null }),
  useItem: (item, target) => ({ kind: KIND.ITEM, item, target, move: null }),
  defend: () => ({ kind: KIND.DEFEND, move: null, item: null, target: null }),
  run: () => ({ kind: KIND.RUN, move: null, item: null, target: null }),
};
export const EV = { TURN_START: 'turn_start', ACTION: 'action', HIT: 'hit', EVADE: 'evade', HEAL: 'heal', MP: 'mp', STATUS: 'status', DOT: 'dot', DEFEND: 'defend', ITEM: 'item', SKIP: 'skip', RUN: 'run', DEATH: 'death', REVIVE: 'revive', SHIELD: 'shield', VICTORY: 'victory', DEFEAT: 'defeat', PHASE: 'phase' };
function ev(kind, actor = null, target = null) {
  const e = { kind, actor, target, move: null, amount: 0, crit: false, text: '', status: '', success: true, hp_after: 0, mp_after: 0, hit_index: 0, hit_count: 1 };
  const w = target || actor; if (w) { e.hp_after = w.hp; e.mp_after = w.mp; }
  return e;
}

// ------------------------------------------------------------------ BattleCore
export class BattleCore {
  constructor(catalog) { this.catalog = catalog; this.result = RESULT.NONE; this.turn_count = 0; this.party = []; this.enemies = []; this.items = []; this.item_stock = {}; this._current = null; }
  setup(enc, seed, difficultyId = '', partyOverride = null) {
    const cat = this.catalog;
    this.encounter = enc; this.rules = cat.rules; this.difficulty = cat.difficulty(difficultyId || cat.rules.difficulty_id);
    this._seed = seed; this.rng = new Rng(seed);
    this.result = RESULT.NONE; this.turn_count = 0; this.party = []; this.enemies = []; this.items = []; this.item_stock = {};
    const pdefs = partyOverride || enc.partyDefs;
    pdefs.forEach((d, i) => this.party.push(new Battler(d, 'p' + i, d.display_name, i, this.rules, cat)));
    const counts = {}; for (const d of enc.enemyDefs) counts[d.id] = (counts[d.id] || 0) + 1;
    const seen = {};
    enc.enemyDefs.forEach((d, i) => {
      const n = seen[d.id] || 0; seen[d.id] = n + 1;
      const label = counts[d.id] === 1 ? d.display_name : `${d.display_name} ${String.fromCharCode(65 + n)}`;
      this.enemies.push(new Battler(d, 'e' + i, label, i, this.rules, cat, this.difficulty));
    });
    enc.item_ids.forEach((id, k) => {
      const item = cat.item(id); if (!item) return;
      this.items.push(item);
      const stock = k < enc.item_counts.length ? enc.item_counts[k] : 1;
      this.item_stock[item.id] = stock > 0 ? Math.max(1, roundi(stock * this.difficulty.item_count_mult)) : 0;
    });
    for (const b of this.allBattlers()) b.ticks = this.rules.tick_base / b.speedNow(this.rules) * (1 + 0.03 * b.slot + (b.is_enemy ? 0.01 : 0));
  }
  allBattlers() { return [...this.party, ...this.enemies]; }
  living(sideEnemy) { return (sideEnemy ? this.enemies : this.party).filter((b) => b.alive()); }
  currentActor() { return this._current; }
  isOver() { return this.result !== RESULT.NONE; }
  start() { const e = []; this._advance(e); return e; }
  previewOrder(count) {
    const pool = this.allBattlers().filter((b) => b.alive()), tk = {}; pool.forEach((b) => (tk[b.uid] = b.ticks));
    const out = []; if (!pool.length) return out;
    for (let i = 0; i < count; i++) {
      let best = pool[0];
      for (const b of pool) if (tk[b.uid] < tk[best.uid] - 0.0001 || (Math.abs(tk[b.uid] - tk[best.uid]) <= 0.0001 && this._before(b, best))) best = b;
      out.push(best); tk[best.uid] += this.rules.tick_base / best.speedNow(this.rules);
    }
    return out;
  }
  canUse(actor, move) { if (move.is_basic) return true; if (actor.hasStatus(STATUS.SEAL)) return false; return actor.mp >= move.mp_cost && actor.cooldownLeft(move) <= 0; }
  whyNot(actor, move) { if (!move.is_basic && actor.hasStatus(STATUS.SEAL)) return 'Sealed'; if (actor.cooldownLeft(move) > 0) return `Cooldown ${actor.cooldownLeft(move)}`; if (actor.mp < move.mp_cost) return 'Not enough MP'; return ''; }
  itemCount(item) { return this.item_stock[item.id] || 0; }
  canRun() { return !!this.encounter.can_run; }
  runChance() {
    let ps = 0, es = 0;
    for (const b of this.living(false)) ps += b.speedNow(this.rules);
    for (const b of this.living(true)) es += b.speedNow(this.rules);
    if (es <= 0) return this.rules.run_max;
    return clamp(this.rules.run_base + (ps / es - 1) * this.rules.run_speed_weight, this.rules.run_min, this.rules.run_max);
  }
  targetsForMove(actor, move) { return move.isSelfMove() ? [actor] : this.living(!actor.is_enemy); }
  targetsForItem(actor, item) {
    return (actor.is_enemy ? this.enemies : this.party).filter((b) => (item.revive_hp_share > 0 ? !b.alive() : b.alive()));
  }
  itemUsable(actor, item) { return this.itemCount(item) > 0 && this.targetsForItem(actor, item).length > 0; }

  perform(action) {
    const out = [];
    if (this.isOver() || !this._current) return out;
    const actor = this._current; actor.defending = false;
    const r = this.rules; let delay = r.attack_delay;
    switch (action.kind) {
      case KIND.ATTACK: this._doMove(actor, actor.basic, this._retarget(actor, action.target, true), out); break;
      case KIND.ABILITY:
        if (!action.move || !this.canUse(actor, action.move)) return this._fallback(out);
        delay = r.ability_delay; this._doMove(actor, action.move, this._retarget(actor, action.target, true), out); break;
      case KIND.ITEM:
        if (!action.item || !this.itemUsable(actor, action.item)) return this._fallback(out);
        delay = r.item_delay; this._doItem(actor, action.item, action.target, out); break;
      case KIND.DEFEND: {
        delay = r.defend_delay; actor.defending = true;
        const restored = Math.min(r.defend_mp_restore, actor.max_mp - actor.mp); actor.mp += restored;
        const d = ev(EV.DEFEND, actor); d.amount = restored; out.push(d); break;
      }
      case KIND.RUN: {
        if (!this.canRun()) return this._fallback(out);
        const ok = this.rng.randf() < this.runChance();
        const e = ev(EV.RUN, actor); e.success = ok; out.push(e);
        if (ok) { this.result = RESULT.FLED; return out; }
        break;
      }
    }
    if (this._checkEnd(out)) return out;
    this._endTurn(actor, delay); this._advance(out);
    return out;
  }
  autoAct() { if (this.isOver() || !this._current) return []; return this.perform(chooseAction(this, this._current)); }

  _fallback(out) { const s = ev(EV.SKIP, this._current); s.text = "can't"; s.success = false; out.push(s); return out; }
  _before(a, b) { return a.is_enemy !== b.is_enemy ? !a.is_enemy : a.slot < b.slot; }
  _nextByTicks() {
    let best = null;
    for (const b of this.allBattlers()) {
      if (!b.alive()) continue;
      if (!best || b.ticks < best.ticks - 0.0001 || (Math.abs(b.ticks - best.ticks) <= 0.0001 && this._before(b, best))) best = b;
    }
    return best;
  }
  _endTurn(actor, delay) { actor.ticks += this.rules.tick_base / actor.speedNow(this.rules) * delay; if (actor.alive()) actor.tickDown(); }
  _advance(out) {
    for (let guard = 0; guard < 64; guard++) {
      const nxt = this._nextByTicks(); if (!nxt) return;
      this._current = nxt; this.turn_count++;
      out.push(ev(EV.TURN_START, nxt));
      if (nxt.hasStatus(STATUS.BURN)) {
        const dmg = Math.max(1, roundi(nxt.status_power[STATUS.BURN] ?? 1));
        nxt.hp = Math.max(0, nxt.hp - dmg);
        const d = ev(EV.DOT, nxt, nxt); d.amount = dmg; d.status = STATUS.BURN; out.push(d);
        this._checkPhase(nxt, out);
        if (!nxt.alive()) { out.push(ev(EV.DEATH, nxt, nxt)); if (this._checkEnd(out)) return; continue; }
      }
      if (nxt.hasStatus(STATUS.FREEZE)) {
        const s = ev(EV.SKIP, nxt); s.text = 'frozen'; s.status = STATUS.FREEZE; out.push(s);
        this._endTurn(nxt, this.rules.attack_delay); continue;
      }
      if (nxt.hasStatus(STATUS.STUN)) {
        const s = ev(EV.SKIP, nxt); s.text = 'stunned'; s.status = STATUS.STUN; out.push(s);
        this._endTurn(nxt, this.rules.attack_delay); continue;
      }
      return;
    }
  }
  _checkEnd(out) {
    if (!this.living(true).length) { this.result = RESULT.VICTORY; out.push(ev(EV.VICTORY)); return true; }
    if (!this.living(false).length) { this.result = RESULT.DEFEAT; out.push(ev(EV.DEFEAT)); return true; }
    return false;
  }
  _retarget(actor, wanted, hostile) {
    if (wanted && wanted.alive() && wanted.is_enemy !== actor.is_enemy) return wanted;
    if (!hostile) return actor;
    const pool = this.living(!actor.is_enemy); return pool.length ? pool[0] : null;
  }
  _doMove(actor, move, target, out) {
    let targets = [];
    if (move.isSelfMove()) targets.push(actor);
    else if (move.aoe) targets = this.living(!actor.is_enemy);
    else if (target) targets.push(target);
    const head = ev(EV.ACTION, actor, target || actor); head.move = move; head.text = move.display_name; out.push(head);
    if (!move.is_basic) {
      actor.mp -= move.mp_cost;
      if (move.cooldown_turns > 0) actor.cooldowns[move.id] = move.cooldown_turns + 1;
      if (move.mp_cost > 0) { const m = ev(EV.MP, actor, actor); m.amount = -move.mp_cost; out.push(m); }
    }
    this._selfEffects(actor, move, out);
    if (move.heal_hp > 0) { const p = this.mostWoundedAlly(actor); if (p) { head.target = p; this._heal(p, move.heal_hp, out); } }
    if (!move.dealsDamage()) return;
    let total = 0;
    for (const t of targets) for (let i = 0; i < move.hit_powers.length; i++) { if (!t.alive()) break; total += this._hit(actor, t, move, i, out); }
    if (move.heal_share > 0 && total > 0 && actor.alive()) this._heal(actor, Math.max(1, roundi(total * move.heal_share)), out);
  }
  mostWoundedAlly(actor) {
    let best = null;
    for (const b of this.living(actor.is_enemy)) if (!best || b.hpRatio() < best.hpRatio() - 0.0001 || (b === actor && Math.abs(b.hpRatio() - best.hpRatio()) <= 0.0001)) best = b;
    return best;
  }
  _selfEffects(actor, move, out) {
    const st = (k, turns) => { const s = ev(EV.STATUS, actor, actor); s.status = k; s.amount = turns; out.push(s); };
    if (move.haste_turns > 0) { actor.addStatus(STATUS.HASTE, move.haste_turns + 1, move.haste_mult); st(STATUS.HASTE, move.haste_turns); }
    if (move.lifesteal_turns > 0) { actor.addStatus(STATUS.LIFESTEAL, move.lifesteal_turns + 1, move.lifesteal_share); st(STATUS.LIFESTEAL, move.lifesteal_turns); }
    if (move.shield_value > 0) { actor.shield += move.shield_value; actor.addStatus(STATUS.SHIELD, Math.max(1, move.shield_turns) + 1); const s = ev(EV.SHIELD, actor, actor); s.amount = move.shield_value; out.push(s); }
    if (move.evade_turns > 0) { actor.addStatus(STATUS.EVADE, move.evade_turns + 1); st(STATUS.EVADE, move.evade_turns); }
    if (move.armor_value > 0) { actor.addStatus(STATUS.ARMOR, move.armor_turns + 1, move.armor_value); st(STATUS.ARMOR, move.armor_turns); }
  }
  _hit(actor, t, move, index, out) {
    const r = this.rules;
    if (t.hasStatus(STATUS.EVADE)) { t.clearStatus(STATUS.EVADE); const m = ev(EV.EVADE, actor, t); m.move = move; out.push(m); return 0; }
    let power = move.hit_powers[index]; if (move.aoe) power *= r.aoe_multiplier;
    let raw = power * actor.attack / 100;
    raw *= 1 + this.rng.range(-r.variance, r.variance);
    raw *= r.defense_k / (r.defense_k + t.defenseNow());
    if (t.defending) raw *= 1 - r.defend_reduction;
    const crit = this.rng.randf() < actor.crit_chance;
    if (crit) raw *= r.crit_multiplier;
    let dmg = Math.max(r.min_damage, roundi(raw));
    const absorbed = Math.min(t.shield, dmg);
    if (absorbed > 0) { t.shield -= absorbed; dmg -= absorbed; if (t.shield <= 0) t.clearStatus(STATUS.SHIELD); }
    const dealt = Math.min(dmg, t.hp); t.hp -= dealt;
    const h = ev(EV.HIT, actor, t); h.move = move; h.amount = dealt + absorbed; h.crit = crit; h.hit_index = index; h.hit_count = move.hit_powers.length; out.push(h);
    const steal = actor.hasStatus(STATUS.LIFESTEAL) ? actor.status_power[STATUS.LIFESTEAL] || 0 : 0;
    if (steal > 0 && dealt > 0 && actor.alive()) this._heal(actor, Math.max(1, roundi(dealt * steal)), out);
    if (!t.alive()) { out.push(ev(EV.DEATH, actor, t)); return dealt; }
    if (index === move.hit_powers.length - 1) this._statusEffects(actor, t, move, out);
    this._checkPhase(t, out);
    return dealt;
  }
  _statusEffects(actor, t, move, out) {
    const list = [];
    if (move.chill_turns > 0) list.push([STATUS.CHILL, move.chill_turns, 0]);
    if (move.burn_turns > 0) list.push([STATUS.BURN, move.burn_turns, move.burn_damage]);
    if (move.freeze_turns > 0) list.push([STATUS.FREEZE, move.freeze_turns, 0]);
    if (move.stun_turns > 0) list.push([STATUS.STUN, move.stun_turns, 0]);
    if (move.seal_turns > 0) list.push([STATUS.SEAL, move.seal_turns, 0]);
    for (const [k, turns, power] of list) {
      if (this.rng.randf() < t.status_resist) continue;
      t.addStatus(k, turns, power);
      const s = ev(EV.STATUS, actor, t); s.status = k; s.amount = turns; out.push(s);
    }
  }
  // BattlerDef phase shifts (Godot BattleCore._check_phase, void-kits-1203)
  _checkPhase(t, out) {
    let guard = 0;
    while (t.phaseDue() && guard < 8) {
      guard++;
      const d = t.def, final = t.isFinalPhaseDue(), title = t.phaseTitle();
      t.phases_done++;
      for (const k of [STATUS.STUN, STATUS.FREEZE, STATUS.SEAL, STATUS.CHILL]) t.clearStatus(k);
      t.attack = Math.max(1, roundi(t.attack * d.phase_attack_mult));
      t.speed = Math.max(1, roundi(t.speed * d.phase_speed_mult));
      t.defense = Math.max(0, t.defense + d.phase_defense_add);
      if (final) for (const aid of d.phase_ability_ids || []) {
        const known = t.moves.some((m) => m.id === aid), ab = this.catalog.ability(aid);
        if (ab && !known) t.moves.push(Move.fromAbility(ab, this.rules));
      }
      const p = ev(EV.PHASE, t, t); p.text = title; p.amount = t.phases_done; p.success = final; out.push(p);
      if (d.phase_shield > 0) {
        t.shield += d.phase_shield; t.addStatus(STATUS.SHIELD, Math.max(1, d.phase_shield_turns) + 1);
        const s = ev(EV.SHIELD, t, t); s.amount = d.phase_shield; out.push(s);
      }
    }
  }
  _heal(t, amount, out) {
    const gain = Math.min(amount, t.max_hp - t.hp); if (gain <= 0) return;
    t.hp += gain; const h = ev(EV.HEAL, t, t); h.amount = gain; out.push(h);
  }
  _doItem(actor, item, target, out) {
    const pool = this.targetsForItem(actor, item);
    const t = target && pool.includes(target) ? target : pool[0];
    this.item_stock[item.id] = this.itemCount(item) - 1;
    const head = ev(EV.ITEM, actor, t); head.text = item.display_name; head.item = item; out.push(head);
    if (item.revive_hp_share > 0 && !t.alive()) {
      t.hp = Math.max(1, roundi(t.max_hp * item.revive_hp_share));
      const r = ev(EV.REVIVE, actor, t); r.amount = t.hp; out.push(r);
    }
    if (item.heal_hp > 0) this._heal(t, item.heal_hp, out);
    if (item.restore_mp > 0) {
      const gain = Math.min(item.restore_mp, t.max_mp - t.mp);
      if (gain > 0) { t.mp += gain; const m = ev(EV.MP, actor, t); m.amount = gain; out.push(m); }
    }
  }
}

// ------------------------------------------------------------------ BattleAI
export function expectedDamage(actor, move, t, rules) {
  let total = 0;
  for (const p of move.hit_powers) {
    let raw = p * actor.attack / 100 * rules.defense_k / (rules.defense_k + t.defenseNow());
    if (move.aoe) raw *= rules.aoe_multiplier;
    total += raw;
  }
  if (t.defending) total *= 1 - rules.defend_reduction;
  return total;
}
function damageScore(actor, move, t, foes, core, special) {
  const rules = core.rules, total = expectedDamage(actor, move, t, rules);
  let score = total / 60;
  if (total >= t.hp + t.shield) score += rules.ai_kill_bonus;
  let low = actor.def.ai_focus_low_hp, threat = actor.def.ai_focus_threat;
  if (actor.is_enemy) { low *= core.difficulty.ai_focus_mult; threat *= core.difficulty.ai_focus_mult; }
  score += (1 - t.hpRatio()) * low * rules.ai_focus_scale;
  if (threat > 0) { let top = 1; for (const f of foes) top = Math.max(top, f.attack); score += t.attack / top * threat * 0.5; }
  if (special) {
    score += 0.05 * (move.chill_turns + move.freeze_turns * 2 + move.burn_turns + move.stun_turns * 2 + move.seal_turns);
    if ((move.stun_turns > 0 && t.hasStatus(STATUS.STUN)) || (move.seal_turns > 0 && t.hasStatus(STATUS.SEAL))) score -= 0.2;
  }
  return score;
}
function supportScore(core, actor, move) {
  const rules = core.rules; let bias = actor.def.ai_support_bias;
  if (actor.is_enemy) bias *= core.difficulty.ai_support_mult;
  let s = 0;
  if (move.heal_hp > 0) {
    const p = core.mostWoundedAlly(actor);
    if (!p || p.hpRatio() > rules.ai_heal_threshold + 0.25) return -1;
    const gain = Math.min(move.heal_hp, p.max_hp - p.hp) / Math.max(1, p.max_hp);
    return (gain * rules.ai_heal_need_scale + (1 - p.hpRatio()) * rules.ai_heal_urgency) * bias;
  }
  if (move.haste_turns > 0 || move.lifesteal_turns > 0) {
    if (actor.hasStatus(STATUS.HASTE) || actor.hasStatus(STATUS.LIFESTEAL)) return -1;
    s = rules.ai_support_base + 0.1;
  } else if (move.armor_value > 0) {
    if (actor.hasStatus(STATUS.ARMOR)) return -1;
    s = rules.ai_support_base;
  } else if (move.shield_value > 0) {
    if (actor.shield > 0) return -1;
    s = rules.ai_support_base - 0.05;
  } else if (move.evade_turns > 0) {
    if (actor.hasStatus(STATUS.EVADE)) return -1;
    s = 0.3;
  }
  if (actor.hpRatio() < rules.ai_heal_threshold) s += 0.3;
  return s * bias;
}
export function chooseAction(core, actor) {
  const rules = core.rules, foes = core.living(!actor.is_enemy), friends = core.living(actor.is_enemy);
  let best = Action.defend(), bestScore = -1;
  if (!foes.length) return best;
  let noise = rules.ai_noise; if (actor.is_enemy) noise *= core.difficulty.ai_noise_mult;
  if (!actor.is_enemy) {
    for (const item of core.items) {
      if (!core.itemUsable(actor, item)) continue;
      for (const t of core.targetsForItem(actor, item)) {
        let need = 0;
        if (item.revive_hp_share > 0) need = friends.length <= 1 ? 1.4 : 0.6;
        else if (item.heal_hp > 0 && t.hpRatio() < rules.ai_heal_threshold) need = (1 - t.hpRatio()) * 1.6;
        else if (item.restore_mp > 0 && t.max_mp > 0 && t.mp / t.max_mp < 0.15) need = 0.25;
        const score = need + core.rng.randf() * noise;
        if (need > 0 && score > bestScore) { bestScore = score; best = Action.useItem(item, t); }
      }
    }
  }
  for (const t of foes) {
    const score = damageScore(actor, actor.basic, t, foes, core, false) * rules.ai_basic_penalty + core.rng.randf() * noise;
    if (score > bestScore) { bestScore = score; best = Action.attack(t); }
  }
  for (const move of actor.moves) {
    if (!core.canUse(actor, move)) continue;
    if (move.isSelfMove()) {
      const s = supportScore(core, actor, move) + core.rng.randf() * noise;
      if (s > bestScore) { bestScore = s; best = Action.ability(move, actor); }
      continue;
    }
    const targets = move.aoe ? [foes[0]] : foes;
    for (const t of targets) {
      let s = damageScore(actor, move, t, foes, core, true) * actor.def.ai_aggression;
      if (move.aoe) s += rules.ai_aoe_bonus * (foes.length - 1);
      s += core.rng.randf() * noise;
      if (s > bestScore) { bestScore = s; best = Action.ability(move, t); }
    }
  }
  if (actor.hpRatio() < 0.3 && core.rng.randf() < rules.ai_defend_chance) return Action.defend();
  return best;
}

// ------------------------------------------------------------------ BattleRewards (Godot LootRoller + ShopDef.kill_reward)
function rollOne(t, rng) {
  let total = Math.max(0, t.nothingWeight);
  for (const e of t.entries) total += Math.max(0, e.weight);
  if (total <= 0) return null;
  let pick = rng.randf() * total;
  if (pick < t.nothingWeight) return null;
  pick -= t.nothingWeight;
  const mk = (e) => { const lo = Math.min(e.min, e.max), hi = Math.max(e.min, e.max); return { kind: e.kind, item: e.item, rarity: e.rarity, table: t.id, amount: e.kind === 'shards' ? rng.randiRange(lo, hi) : 1 }; };
  let last = null;
  for (const e of t.entries) { last = e; pick -= Math.max(0, e.weight); if (pick <= 0) return mk(e); }
  return last ? mk(last) : null;
}
export function rollTable(table, rng) {
  const out = []; if (!table || !table.entries.length) return out;
  if (rng.randf() >= table.dropChance) return out;
  for (let i = 0; i < table.rolls; i++) { const d = rollOne(table, rng); if (d) out.push(d); }
  return out;
}
export function rollRewards(core, lootTables, seed) {
  const r = { shards: 0, drops: [], kills: 0 }, rng = new Rng(core.encounter.loot_seed ? core.encounter.loot_seed : seed), d = core.catalog.data;
  for (const b of core.enemies) {
    r.kills++; r.shards += b.def.elite ? d.elite_kill_shards : d.kill_shards;
    r.drops.push(...rollTable(lootTables[b.def.elite ? 'elite_drops' : 'enemy_drops'], rng));
  }
  r.shards = roundi(r.shards * core.difficulty.shard_mult);
  if (core.encounter.bonus_table) r.drops.push(...rollTable(lootTables[core.encounter.bonus_table], rng));
  return r;
}

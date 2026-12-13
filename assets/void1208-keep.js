// Dark Logic Studios — The Void web v9.20.0-pre (Dec 8): THE KEEP progression logic, Godot parity.
// Same rules and the same data as Godot KeepProgress / ExploreSave (data/keep.json, data/frostreach_explore.json):
//   Frostreach open -> Inferno (defeat the Frostfire Titan: clears Frostreach, unseals the molten gate) -> The Blight
//   (clear Inferno) -> Tartarus (clear The Blight) -> THE CONVERGENCE (clear Tartarus). Misty's lore: data/void_lore.json.
// Saves in localStorage under the same set names as the Godot ConfigFile sections (tvExplore.<realm>).
// Logic + data (window.TVkeep). The 3D hub, exploration layer and run-flow hook live in void1208-explore.js (window.TVex).
// No story, dialogue or lore text lives here.
(function () {
  'use strict';
  const PENDING = '[LORE PENDING — Misty]';
  const SETS = ['discovered', 'totems', 'caches', 'puzzles', 'lore', 'gates', 'cleared', 'stations', 'lairs'];
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } };
  const REALM_OF_BOSS = { colossus: 'frost', lyra: 'frost', golem: 'inferno', enchantress: 'inferno' };

  function openSave(realm) {
    let d = {};
    try { d = JSON.parse(LS('tvExplore.' + realm) || '{}') || {}; } catch (_) { d = {}; }
    const s = { realm, sets: {}, trial_done: !!d.trial_done, crate_opened_run: d.crate_opened_run ?? -1, checkpoint: d.checkpoint || '' };
    for (const k of SETS) s.sets[k] = Array.isArray(d[k]) ? d[k].slice() : [];
    s.has = (k, id) => s.sets[k].includes(id);
    s.count = (k) => s.sets[k].length;
    s.save = () => { const o = { trial_done: s.trial_done, crate_opened_run: s.crate_opened_run, checkpoint: s.checkpoint }; for (const k of SETS) o[k] = s.sets[k]; LS('tvExplore.' + realm, JSON.stringify(o)); };
    s.add = (k, id) => { if (s.sets[k].includes(id)) return false; s.sets[k].push(id); s.save(); return true; };
    return s;
  }

  function Progress(data, explore, state) {
    const P = { data, cleared: state.cleared.slice(), explore: explore || {}, totals: state.totals || {} };
    P.gates = () => data.gates || [];
    P.gate = (k) => P.gates().find((g) => g.id === k || g.realm === k) || null;
    P.isCleared = (r) => P.cleared.includes(r);
    P.secretsFound = (r) => { const s = P.explore[r]; return s ? s.count('totems') + s.count('caches') + s.count('lore') : 0; };
    P.secretsTotal = (r) => { const t = P.totals[r] || {}; return (t.totems || 0) + (t.caches || 0) + (t.lore || 0); };
    P.check = (q) => {
      switch ((q && q.type) || 'pending') {
        case 'open': return true;
        case 'realm_cleared': return P.isCleared(q.realm);
        case 'explore_gate': { const s = P.explore[q.realm]; return !!s && s.has('gates', q.gate); }
        case 'explore_trial': { const s = P.explore[q.realm]; return !!s && s.trial_done; }
        case 'explore_secrets': return P.secretsTotal(q.realm) > 0 && P.secretsFound(q.realm) >= P.secretsTotal(q.realm);
        case 'all': return (q.of || []).every(P.check);
        case 'any': return (q.of || []).some(P.check);
      }
      return false;
    };
    P.gateState = (k) => { const g = P.gate(k); if (!g || !P.check(g.requires || {})) return 'locked'; return (g.content || 'ready') !== 'ready' ? 'coming_soon' : 'open'; };
    P.gateText = (k) => { const g = P.gate(k) || {}; const st = P.gateState(k); if (st === 'open') return 'Enter ' + (g.name || ''); if (st === 'coming_soon') return g.coming_soon_text || ('Coming soon · ' + PENDING); return 'Locked · ' + (g.requires_text || PENDING); };
    P.board = () => (data.missions || []).map((m) => {
      const c = m.check || {}, r = c.realm || ''; let detail = '';
      if (c.type === 'explore_secrets') { const s = P.explore[r], t = P.totals[r] || {}; if (s) detail = `Places ${s.count('discovered')}/${t.discovered || 0} · Totems ${s.count('totems')}/${t.totems || 0} · Caches ${s.count('caches')}/${t.caches || 0} · Lore ${s.count('lore')}/${t.lore || 0}`; }
      else if (c.type === 'explore_trial') { const s = P.explore[r]; if (s) detail = s.trial_done ? 'Trial complete' : (s.has('discovered', 'trial_pele') ? 'Site found' : 'Not found'); }
      else if (c.type === 'realm_cleared') { if (P.gate(r) && !P.isCleared(r)) detail = P.gateText(r); }
      return { id: m.id, title: m.title || '', text: m.text || PENDING, done: P.check(c), detail };
    });
    P.nextStep = () => { const row = P.board().find((x) => !x.done); return row ? row.title : ''; };
    return P;
  }

  // Frostreach landmark models the bundle must preload (read once at boot; this classic script runs before it).
  if (window.TVtripo && TVtripo.MODELS) for (const m of ['ice_monster', 'lavacrate']) if (!TVtripo.MODELS.includes(m)) TVtripo.MODELS.push(m);
  // The Ice Colossus (Frostreach elite) = Godot EnemyDef "ice_monster", value for value (it had no web row yet).
  if (window.TVtripo && TVtripo.ENEMIES && !TVtripo.ENEMIES.ice_monster) TVtripo.ENEMIES.ice_monster = { model: 'ice_monster', scale: 3.1, hp: 340, speed: 2.2, dmg: 20, range: 3, windup: 0.8, color: 0x6fc8ff, radius: 1.2, elite: !0, sfx: 'frostHit', proc: 1 };

  const K = window.TVkeep = { version: '12.12.0', PENDING, data: null, explore: null, openSave, Progress };
  K.load = async () => {
    if (!K.data) K.data = await (await fetch('./data/keep.json?v=1212a')).json();
    if (!K.explore) K.explore = await (await fetch('./data/frostreach_explore.json?v=1208')).json();
    if (!K.lore) { K.lore = await (await fetch('./data/void_lore.json?v=1212a')).json(); applyLore(K.lore); }
    return K;
  };
  // Misty's names / lore (data/void_lore.json == Godot VoidLore): the five Void gods carry her names (FusedGodRoster.row
  // overlay) and the triple fusion (god 1) is Aether-Vex; battle names come from data/battle.json (same values).
  function applyLore(lore) {
    const fg = window.TVfg; if (!fg || !fg.GODS) return;
    for (const g of lore.gods || []) { const r = fg.GODS.find((x) => x.key === g.key); if (r) { r.name = g.name; r.lore = g.lore; r.realm = g.realm; r.realm_name = g.realm_name; r.display = g.display; } }
    if (!fg.__loreBuild) {
      fg.__loreBuild = true; const ob = fg.build;
      fg.build = function (i) { const d = ob.apply(this, arguments), r = fg.GODS[((i % fg.GODS.length) + fg.GODS.length) % fg.GODS.length]; if (d && r && r.name) d.name = r.name; return d; };
    }
  }
  K.applyLore = applyLore;
  // Live state, same sources as Godot KeepProgress.from_saves(): bosses from the game save + the keep save + realm saves.
  K.progress = () => {
    const keep = openSave('keep'), cleared = keep.sets.cleared.slice();
    let bosses = [];
    try { bosses = (window.TVfx && TVfx.save && TVfx.save.bossesDefeated) || JSON.parse(LS('tvSave') || '{}').bossesDefeated || []; } catch (_) { bosses = []; }
    for (const b of bosses) { const r = REALM_OF_BOSS[b]; if (r && !cleared.includes(r)) cleared.push(r); }
    const ex = K.explore, totals = {};
    if (ex) totals.frost = { discovered: (ex.landmarks || []).length + 1, totems: (ex.totems || []).length, caches: (ex.caches || []).length, lore: (ex.lore || []).length };
    return Progress(K.data || { gates: [], missions: [] }, { frost: openSave('frost') }, { cleared, totals });
  };
  K.recordCleared = (realm) => openSave('keep').add('cleared', realm);
  // FINAL ARENA phases (data/keep.json "final_arena" == Godot data/keep/final_gauntlet.tres).
  K.finalPhases = () => { const f = (K.data && K.data.final_arena) || {}; return (f.realms || []).map((r, i) => ({ realm: r, god: (f.fused_gods || [])[i] || '', pending: !((f.fused_gods || [])[i]), standin: (f.standins || [])[i % Math.max(1, (f.standins || []).length)] || 'void_god_1', art: (f.art_models || [])[i] || '' })); };
  // The seeded draw of the Convergence's phase gods (Godot FinalGauntletDef.draw_gods, same LCG and partial Fisher-Yates, so a seed
  // draws the same gods on both): the first `draw_phases` phases come from `draw_pool` without repeats, the rest keep the fixed order.
  K.drawGods = (seed) => {
    const f = (K.data && K.data.final_arena) || {}, ph = K.finalPhases(), out = ph.map((x) => x.god || x.standin);
    const pool = (f.draw_pool || []).slice(), n = Math.min(f.draw_phases | 0, ph.length, pool.length);
    if (!f.draw_enabled || n <= 0) return out;
    let st = seed >>> 0;
    st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    for (let i = 0; i < n; i++) {
      st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
      const j = i + ((st >>> 8) % (pool.length - i)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; out[i] = pool[i];
    }
    return out;
  };
  // --gauntlet-seed (Godot dev flag) = ?gauntlet-seed=N; otherwise a fresh random seed per run.
  K.gauntletSeed = () => { const q = new URLSearchParams(location.search).get('gauntlet-seed'); const n = q === null ? -1 : parseInt(q, 10); return n >= 0 ? n >>> 0 : (Math.floor(Math.random() * 0x7fffffff) >>> 0); };
  K.load().catch((e) => console.warn('[TVkeep] data load failed', e));
})();

// Dark Logic Studios — The Void web v9.15.0: the turn-based battle screen, ported from the Godot build (battle-screen 328bb26).
// This file is the small always-loaded part: it lazy-loads ./battle/battle.js (three.js + engine + HUD, ~1.5 MB / ~290 KB gzip) on
// first use, pauses the overworld while a fight is open, and wires the entry points:
//   * title menu: a "Battle" button that opens the encounter picker
//   * overworld: a "B  Battle" chip when the hero stands in an arena / shrine / lair clearing; B starts that realm's fight
//   * URL: ?battle=<encounter id>[&bdiff=easy|normal|hard][&bseed=N][&bauto=1]  (opens from the title screen immediately)
//   * window.TVbattle.open({ encounter, seed, difficulty, auto, rewards, pace, onClose })  (see ./battle/index.html for the standalone page)
// Rewards: Void Shards through TVx.grant, rolled items through TVx.grantItem (owned / locked = consolation shards), same tables as chests.
(() => {
  'use strict';
  const URL_BUNDLE = new URL('../battle/battle.js', import.meta.url).href + '?v=1211b';
  const Q = new URLSearchParams(location.search);
  const FX = () => window.TVfx, W = () => window.TVw;
  let mod = null, loading = null, openNow = false;
  // The bundle carries its own three.js r187 (the game's copy is minified and private), so hide the game's __THREE__ marker while it evaluates
  // (otherwise three logs a harmless "Multiple instances" warning) and put it back right after.
  const load = () => loading || (loading = (() => { const prev = window.__THREE__; try { delete window.__THREE__; } catch (_) {} const p = import(URL_BUNDLE); const back = () => { if (prev !== undefined) window.__THREE__ = prev; }; p.then(back, back); return p; })().then((m) => (mod = m.TVbattle)));
  const ENCOUNTERS = {
    frost: { arena1: 'frost_patrol', arena2: 'frost_ambush', lair: 'frost_colossus', shrine: 'frost_titan' },
    inferno: { arena1: 'inferno_pack', arena2: 'inferno_pack', lair: 'inferno_harpwarden', shrine: 'abyss_queen' },
  };
  const LABEL = { frost_patrol: 'Frost Patrol', frost_ambush: 'Frost Ambush', inferno_pack: 'Inferno Pack', frost_colossus: 'Frostfire Colossus', frost_titan: 'Frostfire Titan', inferno_harpwarden: 'Infernal Harpwarden', abyss_queen: 'Neon Abyss Queen', inferno_ashwing: 'Ashwing Ambush', inferno_rune_gaol: 'The Rune-Gaol' };

  async function open(opts = {}) {
    if (openNow) return; openNow = true;
    const f = FX(), L = f && f.L, wasPaused = !!(L && L.paused); if (L) L.paused = true;
    const user = opts.onClose;
    const done = (...a) => { openNow = false; if (L && !wasPaused) L.paused = false; if (user) try { user(...a); } catch (_) {} };
    try { const m = await load(); const o = { ...opts, onClose: done }; if (o.encounter === undefined || o.encounter === null || o.encounter === '') return await m.openPicker(o); return await m.open(o); }
    catch (e) { done(); throw e; }
  }
  // Public facade (replaced by the bundle's own object once loaded; both stay valid)
  const facade = { version: '9.15.0', open, load, isOpen: () => openNow, encounters: ENCOUNTERS, labels: LABEL, near: () => nearest() };
  window.TVbattle = facade;
  Object.defineProperty(facade, 'engine', { get: () => mod && mod.engine });
  Object.defineProperty(facade, 'screen', { get: () => (mod ? mod.screen : () => null) });
  Object.defineProperty(facade, 'close', { get: () => () => mod && mod.close() });

  // ---------------------------------------------------------------- overworld entry (B near a clearing)
  function nearest() {
    const w = W(); if (!w || !w.on || !w.on() || !w.dbg || !w.state || !w.state.lay) return null;
    if (window.TV && window.TV.boss) return null;
    const where = w.dbg.where(), h = where.hero, table = ENCOUNTERS[where.realm]; if (!h || !table) return null;
    for (const k of ['arena1', 'arena2', 'shrine', 'lair']) {
      const l = w.state.lay.locs[k]; if (!l || !table[k]) continue;
      const reach = k === 'lair' ? 16 : Math.max(l.clear || 0, l.r || 0) + 1.5;
      if (Math.hypot(h.x - l.x, h.z - l.z) <= reach) return { loc: k, encounter: table[k] };
    }
    return null;
  }
  let chip = null;
  function css() {
    const s = document.createElement('style');
    s.textContent = '#bnChip{position:fixed;left:50%;bottom:calc(14% + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:60;display:none;padding:9px 18px;border:1px solid #ff0080;background:rgba(10,4,16,.82);color:#f4f4f8;font:600 15px/1.2 Cinzel,Georgia,serif;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;border-radius:3px;box-shadow:0 0 18px rgba(255,0,128,.35)}#bnChip b{color:#ff4da6;margin-right:8px}#bnChip small{display:block;font:12px system-ui,sans-serif;letter-spacing:.04em;color:#c0c0c8;text-transform:none;margin-top:3px}';
    document.head.appendChild(s);
  }
  function tick() {
    const n = nearest(), f = FX(), ok = n && !openNow && f && f.L && f.L.state === 'play' && !f.L.paused && !f.L.cine;
    if (ok) {
      if (!chip) { css(); chip = document.createElement('div'); chip.id = 'bnChip'; chip.onclick = () => chip._n && open({ encounter: chip._n.encounter }); document.body.appendChild(chip); }
      if (!chip._n || chip._n.encounter !== n.encounter) chip.innerHTML = `<b>B</b>Battle<small>${LABEL[n.encounter] || n.encounter}</small>`;
      chip._n = n; chip.style.display = 'block';
    } else if (chip) chip.style.display = 'none';
  }
  setInterval(tick, 250);
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyB' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || openNow) return;
    const n = nearest(), f = FX(); if (!n || !f || !f.L || f.L.state !== 'play' || f.L.paused || f.L.cine) return;
    e.preventDefault(); open({ encounter: n.encounter });
  });

  // ---------------------------------------------------------------- title-menu button
  function addMenuButton() {
    const box = document.querySelector('#menu .menu-btns'); if (!box || box.querySelector('[data-act=battle]')) return;
    const b = document.createElement('button'); b.setAttribute('data-act', 'battle'); b.textContent = 'Battle';
    const how = box.querySelector('[data-act=howto]'); box.insertBefore(b, how || null);
    b.addEventListener('click', (e) => { e.stopPropagation(); open({}); });
  }
  addMenuButton();

  // ---------------------------------------------------------------- ?battle= deep link
  const id = Q.get('battle');
  if (id) {
    const opts = { encounter: LABEL[id] ? id : (id === '1' ? '' : id), difficulty: Q.get('bdiff') || '', seed: +Q.get('bseed') || 0, auto: Q.get('bauto') === '1', rewards: Q.get('brewards') !== '0' };
    const go = () => open(opts).catch((e) => console.warn('battle failed', e));
    let tries = 0; const wait = setInterval(() => { if (FX() && FX().L || ++tries > 200) { clearInterval(wait); go(); } }, 100);
  }
})();

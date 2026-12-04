// Dark Logic Studios — The Void web v9.14.0: data-driven abilities + loot (parity with Godot ability-loot 727d6f6).
// Data: ./data/abilities.json and ./data/loot.json are generated from Godot's AbilityDef / LootTable .tres files by
// tools/gen_loot_data.py, so both builds read the same numbers. God signatures (TVx.gods) and the Druid's kit
// (window.TVdruidCfg) are retuned from that data at boot; Lyriel's and Varga's kits live in the minified bundle, so
// their rows are exposed in TVx.abilities for reference and for the parity test only.
// Loot: rarity-tagged weighted tables, walk-up pickups (gem + ground ring + label), openable gold / ice / void chests,
// a found-item HUD banner. Void Shards stay guaranteed through TVx.grant; this only adds rolled bonus drops.
// `?noloot=1` (or window.__tvNoLoot) turns world spawns off so older test suites stay hermetic. No story text.
(() => {
  'use strict';
  const FX = () => window.TVfx, X = () => window.TVx;
  const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
  const RCOL = [0xc7c7d1, 0x59d973, 0x5999ff, 0xb866ff, 0xffc747];
  const RCSS = RCOL.map((c) => '#' + c.toString(16).padStart(6, '0'));
  const CONSOLATION = [8, 15, 25, 40, 60]; // shards when a rolled item is owned / locked (Godot LootEntry.CONSOLATION_SHARDS)
  const ICON = '◈';
  const OFF = () => window.__tvNoLoot || new URLSearchParams(location.search).get('noloot') === '1';
  const CFG = { chestOffset: [2.2, 1.4], spread: 0.7, pickupRadius: 1.35, openRadius: 2.0, chestHeight: 1.5, bob: 0.18, bobSpeed: 2.4, spin: 1.6 };

  const Z = { abilities: {}, tables: {}, ready: false, applied: [], pickups: [], chests: [], found: null, feed: [], chestsOpened: 0, rng: Math.random, cfg: CFG, RARITY, CONSOLATION };

  // ------------------------------------------------------------------ pure rolls (Godot LootRoller)
  function rollOne(t, rng) {
    let total = Math.max(0, t.nothingWeight);
    for (const e of t.entries) total += Math.max(0, e.weight);
    if (total <= 0) return null;
    let pick = rng() * total;
    if (pick < t.nothingWeight) return null;
    pick -= t.nothingWeight;
    let last = null;
    for (const e of t.entries) { last = e; pick -= Math.max(0, e.weight); if (pick <= 0) return fromEntry(e, t.id, rng); }
    return last ? fromEntry(last, t.id, rng) : null;
  }
  function fromEntry(e, tableId, rng) {
    const lo = Math.min(e.min, e.max), hi = Math.max(e.min, e.max);
    return { kind: e.kind, item: e.item, rarity: e.rarity, table: tableId, amount: e.kind === 'shards' ? lo + Math.floor(rng() * (hi - lo + 1)) : 1 };
  }
  Z.roll = function (tableId, rng = Z.rng) {
    const t = Z.tables[tableId], out = [];
    if (!t || !t.entries.length) return out;
    if (rng() >= t.dropChance) return out;
    for (let i = 0; i < t.rolls; i++) { const d = rollOne(t, rng); if (d) out.push(d); }
    return out;
  };
  Z.label = (d) => d.kind === 'shards' ? `${ICON} ${d.amount}` : ((X().items[d.item] || {}).name || d.item);

  // ------------------------------------------------------------------ HUD: found-item banner + feed
  let feedEl = null;
  function ui() {
    if (feedEl) return;
    const st = document.createElement('style');
    st.textContent = `#vlFeed{position:fixed;left:50%;top:15%;transform:translateX(-50%);z-index:30;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:4px;font:700 14px system-ui,sans-serif;text-shadow:0 1px 4px #000}
#vlFeed div{padding:3px 12px;border-radius:12px;background:rgba(8,6,16,.62);transition:opacity .6s}
.vlTag{position:fixed;z-index:12;pointer-events:none;font:700 12px system-ui,sans-serif;text-shadow:0 1px 3px #000,0 0 6px #000;transform:translate(-50%,-100%);white-space:nowrap}`;
    document.head.appendChild(st);
    feedEl = document.createElement('div'); feedEl.id = 'vlFeed'; document.body.appendChild(feedEl);
  }
  function toast(text, css) {
    ui();
    const d = document.createElement('div'); d.textContent = text; d.style.color = css; feedEl.appendChild(d);
    setTimeout(() => { d.style.opacity = '0'; }, 2600); setTimeout(() => d.remove(), 3300);
    while (feedEl.children.length > 4) feedEl.firstChild.remove();
  }
  // Godot Hud._on_loot_picked
  function announce(kind, item, amount, rarity) {
    const css = RCSS[rarity], tag = RARITY[rarity].toUpperCase(), it = X().items[item];
    if (kind === 'item' && it) {
      toast(`Found ${it.name} · ${tag}`, css);
      try { FX().banner(it.name, tag, css); } catch (_) {}
      Z.found = { kind, item, name: it.name, rarity, tag, text: `Found ${it.name} · ${tag}` };
      if (it.kind === 'relic' && window.TVfound) TVfound.picked(item); // Hud: show Found Loot + open the inventory on it
    } else if (kind === 'shards' && item && it) {
      toast(`${it.name} already owned · +${ICON} ${amount}`, css);
      Z.found = { kind, item, amount, rarity, tag, text: `${it.name} already owned · +${ICON} ${amount}` };
    } else if (amount > 0) {
      toast(`${tag} loot · +${ICON} ${amount}`, css);
      Z.found = { kind, item: '', amount, rarity, tag, text: `${tag} loot · +${ICON} ${amount}` };
    }
    Z.feed.push(Z.found);
  }

  // ------------------------------------------------------------------ grants (Godot LootDirector.apply_drop)
  Z.apply = function (d) {
    Z.applied.push(d);
    const x = X();
    if (d.kind === 'shards') { x.grant(d.amount); announce('shards', '', d.amount, d.rarity); return 'shards'; }
    const r = x.grantItem(d.item);
    if (r === 'ok') { try { FX().sfx.play('pickup'); } catch (_) {} announce('item', d.item, 1, d.rarity); return 'item'; }
    const n = CONSOLATION[d.rarity]; x.grant(n); announce('shards', d.item, n, d.rarity);
    return 'consolation';
  };

  // ------------------------------------------------------------------ world objects
  const tags = [];
  function tagEl(text, css) {
    ui(); const el = document.createElement('div'); el.className = 'vlTag'; el.textContent = text; el.style.color = css; document.body.appendChild(el); return el;
  }
  function gem(rarity) {
    const f = FX(), T = f.T, col = RCOL[rarity];
    const g = new T.Mesh(new T.Cyl(0, 0.2, 0.34, 6), new T.Basic({ color: new T.Color(col).multiplyScalar(2.2) }));
    const g2 = new T.Mesh(new T.Cyl(0.2, 0, 0.34, 6), g.material);
    g.position.y = 0.17; g2.position.y = -0.17;
    const o = new T.Mesh(new T.Cyl(0, 0, 0.001, 3), g.material); o.add(g); o.add(g2);
    const ring = new T.Mesh(new T.Ring(0.5, 0.62, 32), new T.Basic({ color: new T.Color(col).multiplyScalar(2), transparent: true, opacity: 0.8, side: 2, blending: 2, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    return { gem: o, ring };
  }
  // v9.19 Godot LootPickup._build_model: relics with ItemDef.model_path show their own model standing on the floor,
  // a soft additive floor disc and a light in the glint colour; the label sits at max(0.7, scale x 1.15).
  function relicPickup(d, it, pos) {
    const f = FX(), T = f.T, glint = new T.Color(it.glint || RCOL[d.rarity]);
    const grp = new T.Mesh(new T.Cyl(0, 0, 0.001, 3), new T.Basic({ visible: false })); grp.position.set(pos.x, 0, pos.z);
    const vis = new T.G(); vis.position.y = it.height; grp.add(vis);
    const rig = f.model(it.model, it.scale); rig.root.position.y = it.lift; vis.add(rig.root);
    if (T.PL) { const l = new T.PL(glint, 2.2 * (8 / 1.55), 2.8, 1.5); l.position.y = 0.45; vis.add(l); }
    const disc = new T.Mesh(new T.Cyl(0.38, 0.38, 0.03, 24), new T.Basic({ color: glint, transparent: true, opacity: 0.45, blending: 2, depthWrite: false }));
    disc.position.y = 0.02; disc.castShadow = false; grp.add(disc);
    f.scene.add(grp);
    const css = '#' + glint.getHexString();
    const p = { drop: d, grp, gem: vis, base: it.height, label: Math.max(0.7, it.scale * 1.15), t: Math.random() * 6, collected: false, tag: tagEl(Z.label(d), css) };
    Z.pickups.push(p); return p;
  }
  Z.spawnPickup = function (d, pos) {
    const it = d.kind === 'item' && X().items[d.item];
    if (it && it.model && FX().T.G) return relicPickup(d, it, pos);
    const f = FX(), v = gem(d.rarity), grp = new f.T.Mesh(new f.T.Cyl(0, 0, 0.001, 3), new f.T.Basic({ visible: false }));
    grp.position.set(pos.x, 0, pos.z); v.gem.position.y = 0.9; v.ring.position.y = 0.06;
    grp.add(v.gem); grp.add(v.ring); f.scene.add(grp);
    const p = { drop: d, grp, gem: v.gem, t: Math.random() * 6, collected: false, tag: tagEl(Z.label(d), RCSS[d.rarity]) };
    Z.pickups.push(p); return p;
  };
  Z.spawnDrops = function (drops, pos) {
    drops.forEach((d, i) => Z.spawnPickup(d, { x: pos.x + Math.sin(i * 2.1) * CFG.spread, z: pos.z + Math.cos(i * 2.1) * CFG.spread }));
  };
  const CHEST = { gold_chest: { table: 'gold_chest', color: 0xffd45a }, ice_chest: { table: 'ice_chest', color: 0x9ee8ff }, void_chest: { table: 'void_chest', color: 0xb873ff } };
  Z.spawnChest = function (model, pos) {
    const f = FX(), tv3 = window.TV3, info = CHEST[model] || CHEST.gold_chest;
    const c = { model, table: info.table, color: info.color, opened: false, root: null, tag: null };
    const rig = tv3 && tv3.model ? tv3.model(model, 1) : null;
    if (rig && rig.root) {
      const inner = rig.root.children[0] || rig.root;
      let box = new tv3.Box3().setFromObject(rig.root), size = new tv3.W(); box.getSize(size);
      inner.scale.multiplyScalar(CFG.chestHeight / Math.max(size.y, 1e-3));
      box = new tv3.Box3().setFromObject(rig.root); const ctr = new tv3.W(); box.getCenter(ctr);
      inner.position.x -= ctr.x; inner.position.y -= box.min.y; inner.position.z -= ctr.z;
      c.root = rig.root;
    } else { c.root = new f.T.Mesh(new f.T.Cyl(0.5, 0.5, 0.7, 8), new f.T.Basic({ color: new f.T.Color(info.color) })); c.root.position.y = 0.35; }
    const g = new f.T.Mesh(new f.T.Cyl(0, 0, 0.001, 3), new f.T.Basic({ visible: false }));
    g.add(c.root); g.position.set(pos.x, 0, pos.z); f.scene.add(g); c.grp = g;
    c.tag = tagEl('Chest', '#' + info.color.toString(16));
    Z.chests.push(c); return c;
  };
  Z.openChest = function (c) {
    if (c.opened) return [];
    c.opened = true; Z.chestsOpened++;
    const f = FX(), p = c.grp.position;
    try { f.sfx.play('crate'); } catch (_) {}
    try { f.burst.emit(p.clone().setY(1.2), c.color, 22, 5, 0.6, 2, 0); } catch (_) {}
    const drops = Z.roll(c.table);
    Z.spawnDrops(drops, { x: p.x, z: p.z });
    if (c.tag) c.tag.textContent = 'Opened';
    return drops;
  };

  // ------------------------------------------------------------------ per-frame
  function project(el, pos, lift) {
    const f = FX(), cam = window.TV3 && TV3.f; if (!cam) { el.style.display = 'none'; return; }
    const v = new f.T.V3(pos.x, lift, pos.z).project(cam);
    el.style.display = v.z > 1 || v.z < -1 ? 'none' : 'block';
    el.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px'; el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px';
  }
  function frame(dt) {
    const f = FX(); if (!f) return;
    const h = f.hero(), hp = h && h.root.position, play = f.L.state === 'play' && !f.L.paused;
    for (const p of Z.pickups) {
      if (p.collected) continue;
      p.t += dt; p.gem.position.y = (p.base != null ? p.base : 0.9) + Math.sin(p.t * CFG.bobSpeed) * CFG.bob; p.gem.rotation.y += CFG.spin * dt;
      project(p.tag, p.grp.position, p.label != null ? p.gem.position.y + p.label : 1.55);
      if (play && hp && h.alive && Math.hypot(hp.x - p.grp.position.x, hp.z - p.grp.position.z) < CFG.pickupRadius) Z.collect(p);
    }
    for (const c of Z.chests) {
      project(c.tag, c.grp.position, 2.1);
      if (!c.opened && play && hp && h.alive && Math.hypot(hp.x - c.grp.position.x, hp.z - c.grp.position.z) < CFG.openRadius) Z.openChest(c);
    }
    if (!play) return;
    Z.pickups = Z.pickups.filter((p) => !p.collected);
  }
  Z.collect = function (p) {
    if (p.collected) return false;
    p.collected = true; FX().scene.remove(p.grp); p.tag.remove(); Z.apply(p.drop); return true;
  };
  Z.clear = function () {
    const f = FX();
    for (const p of Z.pickups) { f && f.scene.remove(p.grp); p.tag.remove(); }
    for (const c of Z.chests) { f && f.scene.remove(c.grp); c.tag && c.tag.remove(); }
    Z.pickups = []; Z.chests = []; Z.applied = []; Z.chestsOpened = 0; Z.found = null; Z.feed = [];
  };

  // ------------------------------------------------------------------ data-driven abilities
  function applyData() {
    const x = X(); if (!x) return;
    x.abilities = Z.abilities;
    // God signatures: cooldown + the numbers already present in each god's `m` table (Godot GodPowers._ability_*).
    for (const gid in x.gods) {
      const a = Z.abilities['god_' + gid]; if (!a) continue;
      const g = x.gods[gid];
      if (a.cooldown > 0) g.cd = a.cooldown;
      for (const k in g.m) {
        if (a.effect && k in a.effect) g.m[k] = a.effect[k];
        else if (k === 'damage' && a.damage > 0) g.m[k] = a.damage;
        else if (k === 'radius' && a.radius > 0) g.m[k] = a.radius;
      }
    }
    // The Druid (ice hammer, frost magic, dash): retune p6's DR table.
    const DR = window.TVdruidCfg, s = Z.abilities.ice_hammer_slam, m = Z.abilities.frost_magic, d = Z.abilities.druid_dash;
    if (DR && s) { DR.minHammerDamage = s.damage; DR.maxHammerDamage = s.full_damage; DR.maxChargeTime = s.charge_time; DR.hammerRadius = s.radius; DR.baseChill = s.effect.chill; }
    if (DR && m) { DR.magicDamage = m.damage; DR.magicRadius = m.radius; DR.magicCooldown = Math.max(DR.magicCooldown, m.cooldown); }
    if (DR && d) { DR.dashCooldown = d.cooldown; DR.dashDuration = d.duration; }
    Z.ready = true;
  }
  Z.ability = (id) => Z.abilities[id] || null;

  // ------------------------------------------------------------------ hooks into TVx (wrapped, not replaced)
  function boot() {
    if (!window.TVx || !window.TVfx) return setTimeout(boot, 30);
    const x = X();
    x.loot = Z;
    const onKill = x.onKill, runStart = x.runStart, tick = x.tick;
    x.onKill = function (e) {
      const r = onKill.apply(this, arguments);
      try {
        const f = FX(); if (!f || f.L.state !== 'play' || OFF() || !Z.ready) return r;
        const p = e.root.position;
        if (e.isBoss) {
          const fused = !!(e.def && e.def.fused), realm = f.L.realmKey;
          const model = fused || realm === 'void' ? 'void_chest' : realm === 'frost' ? 'ice_chest' : 'gold_chest';
          Z.spawnChest(model, { x: p.x + CFG.chestOffset[0], z: p.z + CFG.chestOffset[1] });
        } else {
          const drops = Z.roll(e.def && e.def.elite ? 'elite_drops' : 'enemy_drops');
          if (drops.length) Z.spawnDrops(drops, { x: p.x, z: p.z });
        }
      } catch (err) { console.warn('[TVx loot]', err); }
      return r;
    };
    x.runStart = function () { Z.clear(); return runStart.apply(this, arguments); };
    x.tick = function (real, scaled) { const r = tick.apply(this, arguments); try { frame(real); } catch (err) { console.warn('[TVx loot tick]', err); } return r; };
    Promise.all([fetch('./data/abilities.json').then((r) => r.json()), fetch('./data/loot.json').then((r) => r.json())]).then(([a, l]) => {
      Z.abilities = a.abilities; Z.tables = l.tables; applyData();
    }).catch((err) => console.warn('[TVx loot] data failed', err));
  }
  boot();
})();

// v12.08 Misty's TitleMenuController + VoidHUDController on the web (Godot scripts/ui/title_menu_controller.gd,
// scripts/ui/void_hud_controller.gd, scripts/ui/hud.gd adopt_void_hud, scripts/ui/touch_controls.gd).
// The title markup lives in index.html (#menu.tmc); its buttons keep the bundle's data-act handlers (play / battle /
// howto / credits / mute / quit), so every button goes through the same code as before. Clicks play the UI-bus cue
// (void1208-audio.js routes the bundle's "click" to VoidAudioManager.play_ui_cue). Layout: void1208-ui.css.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const gs = () => Math.min(innerWidth / 1280, innerHeight / 720);
  const A = () => window.TVaudio;

  // ---------------------------------------------------------------- title
  const TITLE = { min_gap: 12, labels: { play: 'PLAY', battle: 'BATTLE', howto: 'HOW TO PLAY', credits: 'CREDITS', quit: 'QUIT' } };
  function soundLabel() { const a = A(); const on = a ? a.isMasterSoundOn() : !(window.TVfx && TVfx.save && TVfx.save.muted); return on ? 'SOUND: ON' : 'SOUND: OFF'; }
  function titleTick() {
    const menu = $('menu'); if (!menu || !menu.classList.contains('tmc')) return;
    const shown = menu.classList.contains('show');
    document.body.classList.toggle('tmc-title', shown);
    const box = $('tmcMenu'); if (!box) return;
    // Misty's labels (the bundle writes "Sound: On" / void915 adds "Battle")
    for (const b of box.querySelectorAll('button')) {
      const act = b.dataset.act, want = act === 'mute' ? soundLabel() : TITLE.labels[act];
      if (want && b.textContent !== want) b.textContent = want;
    }
    const battle = box.querySelector('[data-act=battle]'), how = box.querySelector('[data-act=howto]');
    if (battle && battle.nextElementSibling !== how && how) box.insertBefore(battle, how);
    if (shown) fitTitle();
  }
  // _fit_layout(): centre the menu between header and footer (screen centre + 20), scale it down (>= 0.5) if the band is short
  function fitTitle() {
    const g = gs(), H = innerHeight, head = $('tmcHeader'), foot = $('tmcFooter'), box = $('tmcMenu'); if (!head || !foot || !box) return;
    const top = head.getBoundingClientRect().bottom + TITLE.min_gap * g, bottom = foot.getBoundingClientRect().top - TITLE.min_gap * g;
    const need = box.offsetHeight, band = Math.max(bottom - top, 1), k = Math.min(1, Math.max(0.5, band / Math.max(need, 1)));
    const centre = Math.min(Math.max(H * 0.5 + 20 * g, top + need * k * 0.5), bottom - need * k * 0.5);
    box.style.setProperty('--tmcY', (centre - H * 0.5).toFixed(2) + 'px'); box.style.setProperty('--tmcK', k.toFixed(4));
  }
  function wireTitle() {
    const box = $('tmcMenu'); if (!box) return setTimeout(wireTitle, 100);
    // SOUND: Misty's toggle - the click plays before muting; after un-muting it plays once sound is back
    const mute = $('muteBtn');
    if (mute) mute.addEventListener('click', () => { const wasOn = A() ? A().isMasterSoundOn() : true; if (!wasOn) setTimeout(() => { const a = A(); if (a && a.isMasterSoundOn() && a.buffers.click) a.playUiCue(a.buffers.click); }, 60); });
    // focus style follows Godot's focus (PLAY gets focus when the title shows)
    box.addEventListener('focusin', (e) => { for (const b of box.querySelectorAll('button')) b.classList.toggle('tmcFocus', b === e.target); });
    box.addEventListener('focusout', () => { for (const b of box.querySelectorAll('button')) b.classList.remove('tmcFocus'); });
    let was = false;
    setInterval(() => { const m = $('menu'), s = !!(m && m.classList.contains('show')); if (s && !was) { const p = box.querySelector('[data-act=play]'); if (p) try { p.focus({ preventScroll: true }); } catch (_) {} } was = s; }, 100);
    addEventListener('resize', fitTitle);
  }
  wireTitle();
  (function loop() { requestAnimationFrame(loop); titleTick(); hudTick(); })();

  // ---------------------------------------------------------------- HUD = VoidHUDController (+ hud.gd adopt_void_hud)
  //   top-left  TopLeftStatusPanel: HP (pink 286 x 20, "hp / max"), stamina + charge bars, realm header (cyan 14),
  //             god-power / rush line, buff list ("• line", 12 px, wrapped at 286)
  //   top-right TopRightColumn (190 wide): AUTO switch panel, SHOP · TAB (pink border), essence "◆ n", shard pop,
  //             FOUND LOOT (cyan), MinimapPanel ("ARENA 1 — NODE MAP" + the node map)
  //   touch     her SHOOT / DODGE / USE cluster (190 x 170 at x1.4 from the bottom-right), RUSH / GOD / cycle / pause
  //             placed left of it (touch_controls.gd); the existing touch handlers are kept, only restyled / moved.
  const HUD = { shop_label: 'SHOP - TAB', map_title: 'ARENA 1 — NODE MAP', buffs: [], seen: 0 };
  // v12.08 Misty's label style (VoidHUDController.misty_label): " - " separators and arabic arena numbers,
  // e.g. "FROSTREACH · TO ARENA I" -> "FROSTREACH - TO ARENA 1".
  const ROMAN = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6' };
  function mistyLabel(t) {
    if (!t) return t;
    const parts = t.replace(/ · /g, ' - ').replace(/·/g, ' - ').split(' ');
    for (let i = 1; i < parts.length; i++) if (parts[i - 1] === 'ARENA' && ROMAN[parts[i]]) parts[i] = ROMAN[parts[i]];
    return parts.join(' ');
  }
  function el(tag, id, cls, html) { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function buildHud() {
    const hud = $('hud'); if (!hud) return false;
    if ($('vhStatus')) return true;
    const bars = hud.querySelector('.bars'), stage = $('stage'); if (!bars || !stage) return false;
    const st = el('div', 'vhStatus', 'vhPanel vhCyan');
    st.append(bars, stage, el('div', 'vhBuffs'));
    document.body.appendChild(st);
    const r = el('div', 'vhRight');
    const ap = el('div', null, 'vhPanel vhAutoP');
    const auto = el('button', 'vhAuto', null, '<span>AUTO</span><i></i>'); auto.type = 'button'; auto.setAttribute('role', 'switch'); auto.tabIndex = -1;
    auto.addEventListener('click', (e) => { e.preventDefault(); const U = window.TVui; if (U && U.setAuto) U.setAuto(!U.auto()); const a = A(); if (a && a.buffers.click) a.playUiCue(a.buffers.click); });
    ap.appendChild(auto); r.appendChild(ap);
    const map = el('div', 'vhMap', 'vhPanel vhCyan', `<div class="vhMapTitle">${HUD.map_title}</div>`);
    r.appendChild(map);
    document.body.appendChild(r);
    document.body.classList.add('vh1208');
    // Misty's wiring step 1: totem_activated -> add_buff_entry
    const a = A(); if (a) a.on('totem_activated', (t) => addBuffEntry(t, true));
    return true;
  }
  function addBuffEntry(text, dedupe) {
    if (!text) return; const last = HUD.buffs[HUD.buffs.length - 1]; if (dedupe && last === text) return;
    HUD.buffs.push(text); const box = $('vhBuffs'); if (box) { const d = el('div', null, 'vhBuff'); d.textContent = '• ' + text; box.appendChild(d); }
  }
  function setBuffs(lines) { HUD.buffs = []; const box = $('vhBuffs'); if (box) box.innerHTML = ''; for (const l of lines) addBuffEntry(l, false); }
  function hudTick() {
    if (!buildHud()) return;
    const hud = $('hud'), r = $('vhRight'), st = $('vhStatus'), L = window.TV;
    const shown = !hud.classList.contains('hidden');
    r.style.display = shown ? '' : 'none'; st.style.display = shown ? '' : 'none';
    // god-power / rush line under the realm header
    for (const id of ['vgRush', 'vmSig']) { const e = $(id); if (e && e.parentNode !== st) st.insertBefore(e, $('vhBuffs')); }
    // right column order: AUTO, vmHud (SHOP, essence, pop, FOUND LOOT), map
    const vm = $('vmHud'); if (vm && vm.parentNode !== r) r.insertBefore(vm, $('vhMap'));
    const loot = $('vfLootBtn'), pop = $('vmPop'); if (vm && loot && pop && pop.nextSibling !== loot) vm.insertBefore(loot, pop.nextSibling);
    const sb = $('vmShopBtn'); if (sb && sb.textContent !== HUD.shop_label) sb.textContent = HUD.shop_label;
    const stg = $('stage'); if (stg && stg.textContent) { const m = mistyLabel(stg.textContent); if (m !== stg.textContent) stg.textContent = m; }
    const tw = $('tvwMap'), map = $('vhMap'); if (tw && tw.parentNode !== map) map.appendChild(tw);
    map.style.display = tw && getComputedStyle(tw).display !== 'none' ? '' : 'none';
    // live buffs from the run (seeded from TV.buffs; a new run clears them), deduped like Events.buff_added
    if (L && L.buffs) {
      if (L.buffs.length < HUD.seen) { HUD.seen = 0; setBuffs([]); }
      for (let i = HUD.seen; i < L.buffs.length; i++) addBuffEntry(L.buffs[i], true);
      HUD.seen = L.buffs.length;
    }
    const U = window.TVui, auto = $('vhAuto'); if (U && U.auto && auto) auto.classList.toggle('on', !!U.auto());
    // phone: the map panel shrinks (>= 0.5) so the column ends above USE
    const use = $('tcUse'), touch = document.body.classList.contains('touch');
    let k = 1;
    if (touch && use && map.style.display !== 'none') {
      const limit = use.getBoundingClientRect().top - 8 * gs(), top = map.getBoundingClientRect().top, h = map.offsetHeight || 1;
      k = Math.min(1, Math.max(0.5, (limit - top) / h));
    }
    map.style.transform = k < 1 ? `scale(${k.toFixed(3)})` : '';
  }
  window.TVhud1208 = { addBuffEntry, setBuffs, mistyLabel, state: HUD };
  window.TVtitle1208 = { fit: fitTitle, soundLabel };
})();

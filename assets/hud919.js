// v9.19 HUD = Godot hud.gd: god-power line inside the top-left column, spaced boss name, boss fill colour
// (colour.lerp(PINK, 0.35)) and the phase line "PHASE I  ·  hp / max" (Hud._on_boss_hp).
(() => {
  'use strict';
  const spaced = (t) => t.split('').join(' ');
  const PH = ['PHASE I', 'PHASE II', 'FINAL PHASE'];
  let lastName = '', lastBoss = null;
  function tick() {
    requestAnimationFrame(tick);
    const hud = document.getElementById('hud'), sig = document.getElementById('vmSig'), rush = document.getElementById('vgRush');
    if (hud && sig && sig.parentNode !== hud && !(sig.parentNode && sig.parentNode.id === "vhStatus") && (!rush || rush.parentNode === hud)) hud.insertBefore(sig, rush ? rush.nextSibling : null); // v12.08: VoidHUD status panel owns it once adopted
    const bb = document.getElementById('bossbar'); if (!bb) return;
    let ph = document.getElementById('bossPhase');
    if (!ph) { ph = document.createElement('div'); ph.id = 'bossPhase'; bb.appendChild(ph); }
    const nm = document.getElementById('bossName'), B = window.TV && TV.boss;
    if (!B || bb.classList.contains('hidden')) { lastBoss = null; return; }
    if (nm && nm.textContent !== lastName) { const raw = nm.dataset.raw && spaced(nm.dataset.raw) === nm.textContent ? nm.dataset.raw : nm.textContent; nm.dataset.raw = raw; lastName = spaced(raw); nm.textContent = lastName; }
    if (lastBoss !== B && B.def) { lastBoss = B; const c = B.def.color | 0, r = (c >> 16 & 255) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255;
      const m = (x, y) => Math.round((x + (y - x) * 0.35) * 255); bb.style.setProperty('--tvBossFill', `rgb(${m(r, 1)},${m(g, 0)},${m(b, 0.5)})`); }
    const hp = Math.max(B.hp, 0); ph.textContent = `${PH[Math.min(Math.max((B.phase || 1) - 1, 0), 2)]}  ·  ${Math.ceil(hp)} / ${Math.round(B.maxHp)}`;
  }
  // Godot window/stretch canvas_items + expand: UI scale = min(w / 1280, h / 720)
  const gs = () => document.documentElement.style.setProperty('--gs', String(Math.min(innerWidth / 1280, innerHeight / 720)));
  gs(); addEventListener('resize', gs);
  // UiKit.button("Shop  ·  Tab") text; v12.08: Misty's label "SHOP - TAB"
  const sb = () => { const b = document.getElementById('vmShopBtn'); if (b && b.textContent !== 'SHOP - TAB') b.textContent = 'SHOP - TAB'; };
  setInterval(sb, 1000);
  // hud.gd show_banner: UiKit.spaced(title) (a space between every character) and the 0.35 + 0.6 / 1.8 / 0.5 s timing
  // (fade-out starts 2.4 s after the banner appears; the bundle's own timer is 2.6 s).
  (function banner() {
    const b = document.getElementById('banner'), t = document.getElementById('bannerTxt'); if (!b || !t) return setTimeout(banner, 500);
    let timer = 0;
    // spacing as CSS letter-spacing = one space of the title font (textContent stays the plain title for the game/tests)
    const measure = () => { const c = document.createElement('canvas').getContext('2d'); c.font = `58px ${getComputedStyle(t).fontFamily}`; document.documentElement.style.setProperty('--bsp', c.measureText(' ').width.toFixed(2) + 'px'); };
    measure(); if (document.fonts) document.fonts.ready.then(measure); if (document.fonts) document.fonts.addEventListener('loadingdone', measure);
    new MutationObserver(() => { if (b.classList.contains('on') && !b.dataset.on) { b.dataset.on = '1'; clearTimeout(timer); timer = setTimeout(() => b.classList.remove('on'), 2400); } else if (!b.classList.contains('on')) delete b.dataset.on; }).observe(b, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => { if (b.classList.contains('on')) { delete b.dataset.on; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); } }).observe(t, { childList: true, characterData: true });
  })();
  requestAnimationFrame(tick);
  window.TVhud919 = { version: '9.19.0', spaced };
})();

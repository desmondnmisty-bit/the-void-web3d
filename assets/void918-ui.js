// Dark Logic Studios — The Void web v9.18.0: Godot parity for the win screen and the Auto-attack switch.
//  * Win panel (Godot win_panel.gd): "V I C T O R Y" eyebrow, the web line, RUNS / WINS / BEST REALM / MERGED GODS cells, and two buttons:
//    Play Again (new run with the same hero, Godot Main._on_slice_end_action "again") and Title Menu.
//  * Auto-attack (Godot auto_attack.gd, saved, toggled from the pause menu or the touch AUTO button): taps an attack toward the nearest enemy
//    in range (archer 20 m every 0.38 s; orc and druid 4.5 m every 0.26 s). A manual attack always takes priority.
//    Desktop runs it from this file; touch keeps its own loop in touch-p5.js (same numbers, same saved switch).
(function () {
  'use strict';
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } };
  const FX = () => window.TVfx, $ = (id) => document.getElementById(id);
  const GOD_NAMES = { ymir: 'Ymir', ullr: 'Ullr', pele: 'Pele', sekhmet: 'Sekhmet' };
  const U = window.TVui = { version: '9.18.0', merged: [], autoShots: 0, lastHero: 'archer' };

  // ------------------------------------------------------------------ Auto-attack switch (shared with touch)
  const coarse = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
  U.auto = () => (LS('tvAutoFire') == null ? coarse : LS('tvAutoFire') === '1');
  U.setAuto = (on) => { LS('tvAutoFire', on ? '1' : '0'); if (window.TVtouch && 'auto' in window.TVtouch) { try { window.TVtouch.auto = !!on; } catch (_) {} } sync(); };
  function pauseButton() {
    const box = document.querySelector('#pause .menu-btns'); if (!box || box.querySelector('.tvAutoBtn')) return;
    const b = document.createElement('button'); b.className = 'tvAutoBtn'; b.dataset.set = 'autoatk'; b.id = 'tvAutoAtk';
    b.onclick = () => U.setAuto(!U.auto());
    const anchor = box.querySelector('[data-act=menuquit],[data-act=quit]'); box.insertBefore(b, anchor); sync();
  }
  function sync() { const b = $('tvAutoAtk'); if (b) b.textContent = `Auto-attack: ${U.auto() ? 'On' : 'Off'}`; }

  // desktop loop (a press lasts exactly one frame so the hero gets a clean tap)
  let manual = false, cd = 0, held = false, last = performance.now();
  addEventListener('mousedown', (e) => { if (e.button === 0) manual = true; }, true);
  addEventListener('mouseup', (e) => { if (e.button === 0) manual = false; }, true);
  addEventListener('blur', () => { manual = false; });
  function nearest(v, range) {
    const tv = window.TV, p = v.root.position; let best = null, bd = range * range;
    const c = (e) => { const dx = e.root.position.x - p.x, dz = e.root.position.z - p.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = [dx, dz]; } };
    for (const e of tv.enemies) if (e.alive) c(e);
    if (tv.boss && tv.boss.alive && !tv.boss.intangible) c(tv.boss);
    return best;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const f = FX(), tv = window.TV; if (!f || !tv || !window.TVdbg) return;
    const i = TVdbg.inp(); if (!i) return;
    if (held) { held = false; i.R.down = false; i.Ne(); i.R.ta = null; return; }
    if (document.body.classList.contains('touch') || !U.auto()) return;
    cd -= dt; if (cd > 0) return;
    const v = f.hero(); const x = window.TVx;
    if (!v || !v.alive || tv.state !== 'play' || tv.cine || tv.paused || (x && x.isOpen && x.isOpen()) || (x && x.swapping && x.swapping())) return;
    if (manual || i.R.down) return;                              // a manual attack always takes priority
    const orc = v.hero === 'orc' || v.hero === 'druid';
    const b = nearest(v, orc ? 4.5 : 20); if (!b) return;
    const l = Math.hypot(b[0], b[1]) || 1;
    cd = orc ? 0.26 : 0.38;
    i.R.ta = { x: b[0] / l, z: b[1] / l }; i.R.down = true; i.Me(); held = true; U.autoShots++;
  }
  requestAnimationFrame(frame);

  // ------------------------------------------------------------------ win panel
  function runLabel() { const o = FX() && FX().save; return o || { runs: 0, wins: 0, bestRealm: 'none' }; }
  function cell(k) { const p = document.createElement('div'); p.className = 'tvStat'; p.innerHTML = `<small>${k}</small><b></b>`; return p; }
  function buildWin() {
    const win = $('win'); if (!win) return;
    let grid = win.querySelector('.tvStats');
    if (!grid) {
      const eyebrow = document.createElement('div'); eyebrow.className = 'tvVictory'; eyebrow.textContent = 'V I C T O R Y'; win.insertBefore(eyebrow, win.firstChild);
      grid = document.createElement('div'); grid.className = 'tvStats';
      for (const k of ['RUNS', 'WINS', 'BEST REALM', 'MERGED GODS']) grid.appendChild(cell(k));
      $('winTxt').after(grid);
      const box = win.querySelector('.menu-btns'), menu = box.querySelector('[data-act=menuquit]');
      if (menu) menu.textContent = 'Title Menu';
      const again = document.createElement('button'); again.id = 'tvPlayAgain'; again.textContent = 'Play Again';
      again.onclick = () => playAgain();
      box.insertBefore(again, menu);
    }
    const o = runLabel(), vals = grid.querySelectorAll('b');
    vals[0].textContent = o.runs; vals[1].textContent = o.wins;
    vals[2].textContent = o.bestRealm === 'none' ? 'none' : o.bestRealm;
    vals[3].textContent = U.merged.length ? U.merged.join(', ') : 'None';
  }
  function playAgain() {
    const hero = U.lastHero || 'archer';
    const win = $('win'); win.classList.remove('show');
    const h = document.querySelector(`#heroSelect .hero[data-hero=${hero}]`);
    if (h) h.click();
  }
  U.playAgain = playAgain;

  function boot() {
    const X = window.TVx, f = FX();
    if (!X || !f || !document.body || !$('win')) return setTimeout(boot, 30);
    pauseButton(); buildWin();
    new MutationObserver(() => { if ($('win').classList.contains('show')) buildWin(); }).observe($('win'), { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => { pauseButton(); sync(); }).observe($('pause'), { attributes: true, attributeFilter: ['class'] });
    // remember the hero (Play Again) + God-Merge pairs (MERGED GODS) for the current run
    const baseRun = X.runStart; X.runStart = function () { try { U.merged = []; const h = f.hero(); if (h) U.lastHero = h.hero || U.lastHero; } catch (_) {} return baseRun.apply(this, arguments); };
    const bt = $('bannerTxt'), bs = $('bannerSub');
    if (bt && bs) new MutationObserver(() => {
      if (bs.textContent.trim() !== 'Merged') return;
      const parts = bt.textContent.split('+').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (parts.length === 2) { const nm = parts.map((p) => GOD_NAMES[p] || (p[0].toUpperCase() + p.slice(1))).join(' + '); if (!U.merged.includes(nm)) U.merged.push(nm); }
    }).observe(bt, { childList: true, characterData: true, subtree: true });
  }
  boot();
})();

// v9.19: Godot TouchControls labels / GOD + cycle buttons / AUTO switch, and the DialogueBox Skip button + hint on every
// device (layout in touch919.css). Behaviour stays in touch-p5.js.
(() => {
  const $ = (id) => document.getElementById(id);
  const init = () => {
    const tc = $('tc'); if (!tc) return setTimeout(init, 200);
    const label = (id, t) => { const s = $(id) && $(id).querySelector('span'); if (s) s.textContent = t; };
    label('tcAtk', 'SHOOT'); label('tcDash', 'DODGE'); label('tcUse', 'USE'); label('tcMagic', 'RUSH'); label('tcSwap', 'GOD');
    const auto = $('tcAuto'); if (auto && !auto.querySelector('i')) auto.appendChild(document.createElement('i'));
    if (!$('tcCycle')) {
      const c = document.createElement('div'); c.id = 'tcCycle'; c.className = 'tc-btn'; c.setAttribute('role', 'button'); c.setAttribute('aria-label', 'Next god power'); c.innerHTML = '<span>⟳</span>';
      c.addEventListener('pointerdown', (e) => { e.preventDefault(); c.classList.add('hit'); setTimeout(() => c.classList.remove('hit'), 140); for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'KeyG', key: 'g', bubbles: true })); });
      tc.appendChild(c);
    }
    // the Skip button is part of Godot's DialogueBox on every device, with the same hint text
    const skip = $('tcSkip'); if (skip) { skip.textContent = 'SKIP ▸▸'; skip.addEventListener('click', () => { if (!document.body.classList.contains('touch')) for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'Escape', key: 'Escape', bubbles: true })); }); }
    const HINT = 'Click / Space / A to continue · Esc / B to skip';
    const frame = () => {
      requestAnimationFrame(frame);
      const h = $('dlgHint'); if (h && h.textContent !== HINT) h.textContent = HINT;
      const cut = $('cut'); document.body.classList.toggle('tc-cut', !!(cut && !cut.classList.contains('hidden')));
      label('tcMagic', 'RUSH');
      const x = window.TVx, P = x && x.powers, gid = P && P.selected, g = gid && x.gods && x.gods[gid];
      document.body.classList.toggle('tc-god', !!g);
      if (g) {
        const cd = Math.max(0, (P.cd && P.cd[gid]) || 0), b = $('tcSwap');
        label('tcSwap', cd <= 0 ? g.name.toUpperCase() : String(Math.ceil(cd)));
        b.style.setProperty('--tcGod', g.glow); b.style.setProperty('--tcGodBg', `color-mix(in srgb, ${g.glow} ${cd <= 0 ? 35 : 12}%, transparent)`);
      }
    };
    requestAnimationFrame(frame);
  };
  init();
})();

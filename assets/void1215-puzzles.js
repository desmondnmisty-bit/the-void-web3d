/* The Void v12.15 - Frostreach side missions: cipher tablets (cryptograms), rune seals (sequence) and rune memory (pair match).
   Data: data/frostreach_puzzles.json. Hooks live in void1208-explore.js (build / interact / use / missions board / map markers).
   Cipher plaintext is Misty's exact wording from data/void_lore.json; nothing here invents lore. Names are UI labels only.
   Rewards: shards + a run buff per mission, plus a set bonus when every mission is solved. Progress is saved in the realm save ('puzzles'). */
(function () {
  'use strict';
  const C = () => window.TVexCtx;
  const DATA = {};
  const realm = () => { const w = window.TVw; return w && w.state && w.state.on && w.state.realm === 'inferno' ? 'inferno' : 'frost'; };
  const FILE = { frost: './data/frostreach_puzzles.json?v=1216a', inferno: './data/inferno_puzzles.json?v=1216a' };
  function data(r) {
    r = r || realm();
    if (DATA[r] !== undefined) return DATA[r];
    let d = false;
    try { const x = new XMLHttpRequest(); x.open('GET', FILE[r], false); x.send(); d = (x.status === 200 || (x.status === 0 && x.responseText)) ? JSON.parse(x.responseText) : false; } catch (_) { d = false; }
    if (d && d.missions && window.TVwk && TVwk.K !== 1) for (const m of d.missions) { const q = TVwk.mapAlongPath(r, m.x, m.z, 7); m.x = Math.round(q[0] * 10) / 10; m.z = Math.round(q[1] * 10) / 10; } // v12.16 enlarged map: same spot beside the same path
    return (DATA[r] = d);
  }
  const list = () => (data() && data().missions) || [];
  const NODES = { frost: {}, inferno: {} };
  function localSave(r) { // Inferno has no exploration layer, so its puzzle progress is kept here (same has/add shape as the realm save)
    const key = 'tvPuz.' + r; let o = {};
    try { o = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) { o = {}; }
    return { has: (c, id) => (o[c] || []).indexOf(id) >= 0, add: (c, id) => { o[c] = o[c] || []; if (o[c].indexOf(id) >= 0) return false; o[c].push(id); try { localStorage.setItem(key, JSON.stringify(o)); } catch (_) {} return true; } };
  }
  const save = () => (realm() === 'inferno' ? (localSave.cache || (localSave.cache = localSave('inferno'))) : (C() && C().S.ex && C().S.ex.save));
  const isDone = (id) => { const s = save(); return !!(s && s.has('puzzles', id)); };
  const KIND_NAME = { cryptogram: 'Cipher', rune_sequence: 'Rune Seal', rune_match: 'Rune Memory' };
  const KIND_COLOR = { cryptogram: 0xffd98c, rune_sequence: 0xc08cff, rune_match: 0x8cffd0 };
  const prompt = (d) => (d.kind === 'cryptogram' ? 'Decipher the tablet' : d.kind === 'rune_sequence' ? 'Touch the rune seal' : 'Play the rune game');
  const TIER_TEXT = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  // ---------------------------------------------------------------- world nodes
  function build(ex, h) {
    for (const d of list()) {
      const r = h.node('pz_' + d.id, d.x, d.z); NODES[realm()]['pz_' + d.id] = r; const m = h.model('f_rune_stone', d.kind === 'cryptogram' ? 1.7 : 2.1); if (m) r.add(m);
      const col = KIND_COLOR[d.kind] || 0xffffff;
      r.userData.glow = h.glowCard(col, 2.6, 0, 1.5, 0, r, 0.75);
      r.userData.beacon = h.glowCard(col, 7, 0, 3.4, 0, r, 0.22);
      h.addCircle(d.x, d.z, 0.7); refresh(d.id);
    }
  }
  function refresh(id) {
    const r = NODES[realm()]['pz_' + id]; if (!r) return;
    const done = isDone(id); if (r.userData.glow) r.userData.glow.visible = !done; if (r.userData.beacon) r.userData.beacon.visible = !done;
  }
  function markers() {
    const c = C(), ex = c && c.S.ex, hp = ex && ex.heroMap && ex.heroMap(), out = [];
    if (!hp) return out;
    for (const d of list()) if (!isDone(d.id) && Math.hypot(hp.x - d.x, hp.z - d.z) < 45) out.push({ kind: 'puzzle', id: d.id, x: d.x, z: d.z, label: d.name, known: true, color: KIND_COLOR[d.kind] });
    return out;
  }
  function progress() { const L = list(); return { done: L.filter((d) => isDone(d.id)).length, total: L.length }; }
  function boardHtml(esc) {
    const L = list(); if (!L.length) return '';
    const p = progress(); let html = `<div class="gh">SIDE MISSIONS · CIPHERS &amp; RUNES (${p.done}/${p.total})</div>`;
    for (const d of L) {
      const done = isDone(d.id), rw = d.reward || {};
      html += `<div class="row ${done ? 'done' : ''}">${done ? '✔' : '◇'}&nbsp;&nbsp;${esc(d.name)}</div><div class="sub">${esc((KIND_NAME[d.kind] || '') + ' · ' + (TIER_TEXT[d.tier] || '') + ' · ' + (rw.shards | 0) + ' shards · ' + (rw.buff || ''))}</div>`;
    }
    const sb = data().set_bonus; if (sb) html += `<div class="row ${isDone('set_bonus') ? 'done' : ''}">${isDone('set_bonus') ? '✔' : '◇'}&nbsp;&nbsp;${esc(sb.label)}</div><div class="sub">${esc('Solve every cipher and rune mission · ' + (sb.shards | 0) + ' shards · ' + (sb.buff || ''))}</div>`;
    return html;
  }

  // ---------------------------------------------------------------- overlay shell
  let root = null, body = null, cleanup = null, curDef = null;
  function ensureRoot() {
    if (root) return root;
    const css = document.createElement('style');
    css.textContent = `#tvpuz{position:fixed;inset:0;z-index:45;display:none;align-items:center;justify-content:center;background:rgba(4,4,8,.86);font-family:var(--tvSerif,Georgia),serif;color:#e8ebf5;user-select:none}
#tvpuz.show{display:flex}#tvpuz .box{display:flex;flex-direction:column;align-items:center;gap:12px;max-width:94vw;max-height:94vh;overflow:auto;padding:14px}
#tvpuz h2{margin:0;font-size:38px;letter-spacing:.06em;font-weight:400;color:#ffd98c;paint-order:stroke fill;-webkit-text-stroke:8px rgba(255,0,128,.5)}
#tvpuz .sub{color:#aab0c2;font-size:16px;text-align:center;max-width:780px}#tvpuz .msg{min-height:24px;color:#ffd98c;font-size:18px;text-align:center}
#tvpuz button{font:inherit;font-size:17px;text-transform:uppercase;min-width:120px;height:42px;padding:6px 18px;background:rgba(10,10,13,.9);color:#f4f4f8;border:1px solid rgba(192,192,200,.35);border-radius:2px;cursor:pointer}
#tvpuz button:hover:not(:disabled){background:rgba(46,0,23,.95);border-color:#ff0080}#tvpuz button:disabled{opacity:.4;cursor:default}
#tvpuz .bar{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
#tvpuz .words{display:flex;flex-wrap:wrap;gap:6px 22px;justify-content:center;max-width:900px}#tvpuz .word{display:flex;gap:3px}
#tvpuz .cell{width:34px;text-align:center;cursor:pointer;padding:2px 0;border-bottom:2px solid transparent}#tvpuz .cell .c{font-size:14px;color:#8a92aa}#tvpuz .cell .g{font-size:26px;height:32px;line-height:32px;border-bottom:2px solid #5a627a;color:#fff}
#tvpuz .cell.same{background:rgba(255,217,140,.14)}#tvpuz .cell.sel{background:rgba(255,0,128,.28)}#tvpuz .cell.lock .g{color:#8cffa6}#tvpuz .punct{font-size:26px;height:32px;line-height:32px;margin-top:18px;color:#c9cfe0}
#tvpuz .keys{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;max-width:620px}#tvpuz .keys button{min-width:38px;width:38px;height:38px;padding:0;font-size:16px}#tvpuz .keys button.used{opacity:.35}
#tvpuz .pads{display:grid;grid-template-columns:repeat(2,130px);gap:14px}#tvpuz .pad{height:130px;font-size:56px;border-radius:6px;border:2px solid rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:.5;transition:opacity .08s,transform .08s}
#tvpuz .pad.on{opacity:1;transform:scale(1.07);box-shadow:0 0 36px currentColor}
#tvpuz .grid{display:grid;gap:10px}#tvpuz .card{width:78px;height:78px;font-size:38px;border-radius:5px;border:2px solid rgba(192,192,200,.4);background:#14141c;display:flex;align-items:center;justify-content:center;cursor:pointer}
#tvpuz .card.up{background:#232338}#tvpuz .card.done{border-color:#8cffa6;background:#15281c}
#tvpuz .reward{color:#8cffa6;font-size:20px;text-align:center}`;
    document.head.appendChild(css);
    root = document.createElement('div'); root.id = 'tvpuz'; root.innerHTML = '<div class="box"></div>'; body = root.firstChild; document.body.appendChild(root);
    addEventListener('keydown', (e) => { if (!root.classList.contains('show')) return; if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; } if (cleanup && cleanup.key) cleanup.key(e); e.stopImmediatePropagation(); }, true);
    return root;
  }
  function open(id) {
    const d = list().find((q) => q.id === id), c = C(); if (!d || !c) return;
    ensureRoot(); curDef = d; root.classList.add('show'); const L = c.TV(); L.paused = true; L.__tvexPanel = true; document.body.classList.add('tvexPanelOn');
    c.sfx('click'); if (isDone(id)) { body.innerHTML = `<h2>${d.name}</h2><div class="sub">Already solved.</div><div class="bar"><button data-k="close">Close</button></div>`; body.querySelector('[data-k=close]').onclick = close; return; }
    if (d.kind === 'cryptogram') cryptogram(d); else if (d.kind === 'rune_sequence') runeSeq(d); else runeMatch(d);
  }
  function close() {
    if (!root || !root.classList.contains('show')) return;
    if (cleanup && cleanup.stop) cleanup.stop(); cleanup = null; curDef = null;
    root.classList.remove('show'); document.body.classList.remove('tvexPanelOn'); const c = C(), L = c && c.TV(); if (L && L.__tvexPanel) { L.__tvexPanel = false; L.paused = false; } c && c.sfx('click');
  }
  const head = (d, extra) => `<h2>${d.name}</h2><div class="sub">${TIER_TEXT[d.tier] || ''} · ${(d.reward && d.reward.shards) | 0} shards · ${(d.reward && d.reward.buff) || ''}${extra ? ' · ' + extra : ''}</div>`;

  // ---------------------------------------------------------------- reward
  function solve(d, mult, resultHtml) {
    const c = C(), s = save(); if (!s || !s.add('puzzles', d.id)) return;
    const rw = d.reward || {}, shards = Math.max(1, Math.round((rw.shards | 0) * (mult == null ? 1 : mult)));
    const x = c.X(); if (x && x.grant) x.grant(shards);
    if (rw.effect) c.applyEffect(rw.effect); if (rw.buff) c.addBuff(rw.buff);
    c.sfx('victory'); c.toast(`${d.name} solved · +${shards} shards${rw.buff ? ' · ' + rw.buff : ''}`, KIND_COLOR[d.kind] || 0xffffff);
    try { const r = NODES[realm()]['pz_' + d.id]; c.FX().burst.emit(r.getWorldPosition(c.V3(0, 0, 0)).setY(1.2), KIND_COLOR[d.kind] || 0xffd973, 50, 6, 0.6, 2); } catch (_) {}
    refresh(d.id);
    if (body) { body.innerHTML = `<h2>${d.name}</h2>${resultHtml || ''}<div class="reward">+${shards} shards${rw.buff ? '<br>' + rw.buff : ''}</div><div class="bar"><button data-k="close">Continue</button></div>`; body.querySelector('[data-k=close]').onclick = close; }
    cleanup = null;
    const sb = data().set_bonus; if (sb && list().every((q) => isDone(q.id)) && s.add('puzzles', 'set_bonus')) {
      setTimeout(() => { const x2 = c.X(); if (x2 && x2.grant) x2.grant(sb.shards | 0); if (sb.effect) c.applyEffect(sb.effect); if (sb.buff) c.addBuff(sb.buff); c.sfx('victory'); c.toast(`${sb.label} · +${sb.shards | 0} shards · ${sb.buff || ''}`, 0xffd973); }, 1200);
    }
  }

  // ---------------------------------------------------------------- cryptogram
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  function makeKey(id) { // plain -> cipher, a derangement (no letter maps to itself)
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), r = rng(hash(id)); let p;
    for (let tries = 0; tries < 200; tries++) { p = A.slice(); for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } if (p.every((l, i) => l !== A[i])) break; }
    const m = {}; A.forEach((l, i) => { m[l] = p[i]; }); return m;
  }
  function cryptogram(d) {
    const text = d.text.toUpperCase(), key = makeKey(d.id), plainOf = {}; for (const k in key) plainOf[key[k]] = k;
    const letters = [...new Set(text.replace(/[^A-Z]/g, '').split(''))], cipherLetters = letters.map((l) => key[l]);
    const guess = {}, lock = {}; let sel = null, hints = d.hints | 0, hintsUsed = 0;
    const freq = {}; for (const ch of text) if (/[A-Z]/.test(ch)) freq[ch] = (freq[ch] || 0) + 1;
    letters.slice().sort((a, b) => freq[b] - freq[a]).slice(0, d.prefill | 0).forEach((l) => { guess[key[l]] = l; lock[key[l]] = true; });
    const firstOpen = () => cipherLetters.find((c) => !guess[c]) || cipherLetters.find((c) => !lock[c]) || null;
    sel = firstOpen(); let msg = 'Click a cipher letter, then type the letter you think it stands for.';
    function check() {
      const full = cipherLetters.every((c) => guess[c]); if (!full) return false;
      if (cipherLetters.every((c) => guess[c] === plainOf[c])) { cleanup = null; solve(d, Math.max(0.4, 1 - 0.15 * hintsUsed), `<div class="words">${text.split(' ').map((w) => `<div class="word" style="font-size:26px;color:#8cffa6">${w}</div>`).join('')}</div><div class="sub">${d.source}</div>`); return true; }
      msg = 'Every letter is filled, but the words do not read right. Change some.'; return false;
    }
    function render() {
      const used = {}; for (const c of cipherLetters) if (guess[c]) used[guess[c]] = true;
      const words = text.split(' ').map((w) => `<div class="word">${[...w].map((ch) => /[A-Z]/.test(ch) ? `<div class="cell" data-c="${key[ch]}"><div class="c">${key[ch]}</div><div class="g">${guess[key[ch]] || ''}</div></div>` : `<div class="punct">${ch}</div>`).join('')}</div>`).join('');
      body.innerHTML = head(d, hints > 0 ? `${hints} hint${hints > 1 ? 's' : ''} left` : 'no hints left') + `<div class="words">${words}</div><div class="msg">${msg}</div><div class="keys">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `<button data-l="${l}" class="${used[l] ? 'used' : ''}">${l}</button>`).join('')}</div><div class="bar"><button data-k="clear">Clear letter</button><button data-k="hint" ${hints > 0 ? '' : 'disabled'}>Hint (−15%)</button><button data-k="reset">Reset</button><button data-k="close">Leave</button></div>`;
      body.querySelectorAll('.cell').forEach((el) => { const c = el.dataset.c; if (c === sel) el.classList.add('sel'); else if (sel && c === sel) el.classList.add('same'); if (lock[c]) el.classList.add('lock'); el.onclick = () => { sel = c; msg = ''; render(); }; });
      body.querySelectorAll('.keys button').forEach((b) => { b.onclick = () => assign(b.dataset.l); });
      body.querySelector('[data-k=clear]').onclick = () => { if (sel && !lock[sel]) { delete guess[sel]; msg = ''; render(); } };
      body.querySelector('[data-k=hint]').onclick = hint; body.querySelector('[data-k=reset]').onclick = () => { for (const c of cipherLetters) if (!lock[c]) delete guess[c]; sel = firstOpen(); msg = ''; render(); };
      body.querySelector('[data-k=close]').onclick = close;
    }
    function assign(L) {
      if (!sel || lock[sel]) return;
      for (const c of cipherLetters) if (guess[c] === L && !lock[c]) delete guess[c];
      if (cipherLetters.some((c) => lock[c] && guess[c] === L)) { msg = `${L} is already placed.`; render(); return; }
      guess[sel] = L; msg = ''; const cur = sel; sel = cipherLetters.find((c) => !guess[c] && c !== cur) || sel;
      if (!check()) render();
    }
    function hint() {
      if (hints <= 0) return; let c = sel && !lock[sel] ? sel : cipherLetters.find((q) => !lock[q] && guess[q] !== plainOf[q]); if (!c) return;
      const L = plainOf[c]; for (const o of cipherLetters) if (guess[o] === L && o !== c && !lock[o]) delete guess[o];
      guess[c] = L; lock[c] = true; hints--; hintsUsed++; msg = `${c} stands for ${L}.`; sel = firstOpen(); if (!check()) render();
    }
    cleanup = { key(e) { if (/^Key[A-Z]$/.test(e.code)) { assign(e.code.slice(3)); e.preventDefault(); } else if (e.code === 'Backspace' || e.code === 'Delete') { if (sel && !lock[sel]) { delete guess[sel]; render(); } e.preventDefault(); } } };
    render();
  }

  // ---------------------------------------------------------------- rune sequence (memory)
  const PADS = [{ g: '▲', c: '#8fd8ff' }, { g: '●', c: '#ff8a3c' }, { g: '■', c: '#c08cff' }, { g: '◆', c: '#e8ecff' }];
  function runeSeq(d) {
    const len = d.length | 0 || 5, seq = Array.from({ length: len }, () => Math.floor(Math.random() * 4)); let lives = d.lives | 0 || 3, round = 1, input = 0, locked = true, timers = [], msg = 'Watch the seal…', dead = false;
    const T = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); };
    function render() {
      body.innerHTML = head(d, `lives ${lives}`) + `<div class="sub">Repeat the runes in the same order. Keys 1–4 also work.</div><div class="pads">${PADS.map((p, i) => `<div class="pad" data-i="${i}" style="color:${p.c};border-color:${p.c}">${p.g}</div>`).join('')}</div><div class="msg">${msg}</div><div class="sub">Round ${Math.min(round, len)} / ${len}</div><div class="bar">${dead ? '<button data-k="again">Try again</button>' : ''}<button data-k="close">Leave</button></div>`;
      body.querySelectorAll('.pad').forEach((el) => { el.onclick = () => press(+el.dataset.i); }); body.querySelector('[data-k=close]').onclick = close; const a = body.querySelector('[data-k=again]'); if (a) a.onclick = () => { open(d.id); };
    }
    const flash = (i, ms) => { const el = body.querySelector(`.pad[data-i="${i}"]`); if (!el) return; el.classList.add('on'); try { C().sfx('click'); } catch (_) {} T(() => el.classList.remove('on'), ms); };
    function play() {
      locked = true; input = 0; msg = 'Watch the seal…'; render(); const f = d.flash_ms | 0 || 600;
      for (let k = 0; k < round; k++) T(() => flash(seq[k], f * 0.7), 700 + k * f);
      T(() => { locked = false; msg = 'Your turn.'; const m = body.querySelector('.msg'); if (m) m.textContent = msg; }, 700 + round * f);
    }
    function press(i) {
      if (locked || dead) return; flash(i, 160);
      if (i === seq[input]) { input++; if (input === round) { if (round === len) { solve(d, 1, `<div class="sub">The seal breaks.</div>`); return; } round++; locked = true; T(play, 700); const m = body.querySelector('.msg'); if (m) m.textContent = 'Good…'; } }
      else { lives--; locked = true; if (lives <= 0) { dead = true; msg = 'The seal resets. Try again.'; render(); } else { msg = `Wrong rune. ${lives} ${lives === 1 ? 'life' : 'lives'} left.`; const m = body.querySelector('.msg'); if (m) m.textContent = msg; T(play, 900); } }
    }
    cleanup = { stop() { timers.forEach(clearTimeout); }, key(e) { const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code]; if (n != null) { press(n); e.preventDefault(); } } };
    render(); T(play, 300);
  }

  // ---------------------------------------------------------------- rune memory (pair match)
  const SYMS = ['▲', '●', '■', '◆', '★', '✚', '☾', '✦', '♣', '♠'];
  function runeMatch(d) {
    const pairs = d.pairs | 0 || 6; let moves = d.moves | 0 || 16, timers = [], first = -1, busy = false, matched = 0, msg = 'Flip two cards. Match every pair before you run out of moves.';
    const deck = []; for (let i = 0; i < pairs; i++) deck.push(i, i); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const up = deck.map(() => false), done = deck.map(() => false), cols = pairs <= 6 ? 4 : 4;
    const T = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); };
    function render() {
      const fail = moves <= 0 && matched < pairs;
      body.innerHTML = head(d, `moves left ${moves}`) + `<div class="grid" style="grid-template-columns:repeat(${cols},78px)">${deck.map((v, i) => `<div class="card ${up[i] || done[i] ? 'up' : ''} ${done[i] ? 'done' : ''}" data-i="${i}">${up[i] || done[i] ? SYMS[v] : ''}</div>`).join('')}</div><div class="msg">${fail ? 'Out of moves. The runes scatter.' : msg}</div><div class="bar">${fail ? '<button data-k="again">Try again</button>' : ''}<button data-k="close">Leave</button></div>`;
      body.querySelectorAll('.card').forEach((el) => { el.onclick = () => flip(+el.dataset.i); }); body.querySelector('[data-k=close]').onclick = close; const a = body.querySelector('[data-k=again]'); if (a) a.onclick = () => { open(d.id); };
    }
    function flip(i) {
      if (busy || up[i] || done[i] || moves <= 0) return; up[i] = true; try { C().sfx('click'); } catch (_) {}
      if (first < 0) { first = i; render(); return; }
      const a = first; first = -1; moves--; busy = true; render();
      if (deck[a] === deck[i]) { done[a] = done[i] = true; up[a] = up[i] = false; matched++; busy = false; msg = ''; if (matched === pairs) { solve(d, 1, '<div class="sub">Every rune remembered.</div>'); return; } render(); }
      else T(() => { up[a] = up[i] = false; busy = false; render(); }, 750);
    }
    cleanup = { stop() { timers.forEach(clearTimeout); }, key() {} };
    render();
  }

  // ---------------------------------------------------------------- Inferno (no exploration layer there): own stones, own "E" prompt, own save
  let infRoot = null, curNear = null, promptEl = null;
  function buildInferno(P) {
    const c = C(), t3 = c.T3(); if (!c || !t3) return;
    NODES.inferno = {}; infRoot = new t3.or(); infRoot.name = 'InfernoPuzzles'; P.add(infRoot);
    const node = (id, x, z) => { const r = new t3.or(); r.name = id; r.position.set(x, 0, z); infRoot.add(r); return r; };
    build(null, { node, model: c.model, glowCard: c.glowCard, addCircle: c.addCircle });
  }
  function nearest() {
    const w = window.TVw, c = C(), L = c && c.TV(), h = c && c.FX().hero();
    if (!w || !w.state.on || w.state.realm !== 'inferno' || !L || !h || L.state !== 'play' || L.cine || L.boss || !h.alive || root && root.classList.contains('show')) return null;
    if (c.enemyWithin && c.enemyWithin(14)) return null;
    const hp = w.dbg.heroMap(); if (!hp) return null;
    let best = null, bd = 3.2; for (const d of list()) { if (isDone(d.id)) continue; const q = Math.hypot(hp.x - d.x, hp.z - d.z); if (q < bd) { bd = q; best = d; } }
    return best;
  }
  function installInferno() {
    const w = window.TVw; if (!w || !C()) return false; if (w.__tvpuz) return true; w.__tvpuz = true;
    const ob = w.build;
    w.build = function (e, P, F) { const r = ob.call(this, e, P, F); if (w.state.on && e === 'inferno') { try { buildInferno(P); } catch (err) { console.warn('[TVpuz] inferno build failed', err); } } return r; };
    promptEl = document.createElement('div'); promptEl.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:14;display:none;padding:8px 18px;background:rgba(10,10,13,.88);border:1px solid #ff0080;color:#ffd98c;font:20px var(--tvSerif,Georgia),serif;letter-spacing:.04em;cursor:pointer';
    promptEl.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); if (curNear) open(curNear.id); }); document.body.appendChild(promptEl);
    addEventListener('keydown', (ev) => { if (ev.code === 'KeyE' && curNear && !(root && root.classList.contains('show'))) { ev.preventDefault(); ev.stopImmediatePropagation(); open(curNear.id); } }, true);
    (function loop() { requestAnimationFrame(loop); curNear = nearest(); promptEl.style.display = curNear ? 'block' : 'none'; if (curNear) promptEl.textContent = 'E  ·  ' + prompt(curNear) + '  ·  ' + curNear.name; })();
    return true;
  }
  (function wait() { if (!installInferno()) setTimeout(wait, 200); })();
  function mapDots() {
    if (realm() !== 'inferno') return [];
    const w = window.TVw, hp = w && w.dbg.heroMap(); if (!hp) return [];
    return list().filter((d) => !isDone(d.id) && Math.hypot(hp.x - d.x, hp.z - d.z) < 60).map((d) => ({ x: d.x, z: d.z, color: KIND_COLOR[d.kind] }));
  }
  window.TVpuz = { list, isDone, prompt, build, markers, boardHtml, progress, open, close, mapDots, version: '12.16.0' };
})();

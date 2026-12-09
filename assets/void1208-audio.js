// v12.08 audio = Godot VoidAudioManager (scripts/autoload/void_audio_manager.gd) + TotemAudioCue (Misty's
// scripts/audio/totem_audio_cue.gd) + FrostreachCombatAudio + VoidCameraRig's listener, on Web Audio.
//
//   Buses        gain nodes: Music (-16 dB, beds trimmed +16 dB so the level is unchanged) -> the bundle's music gain;
//                SFX_Spatial / Ambience / UI -> the bundle's master (mute + compressor stay where they were).
//   Music lanes  exploration + arena lane gains, equal-power crossfade (cos / sin), interruption-safe
//                (starts from the current mix, time scaled by the distance left), same-lane swap 0.6 s out / 0.6 s in,
//                restart fade 1.2 s. "fight" and "boss" play on the arena lane, every other bed on exploration.
//   Duck         its own gain node; a new duck starts from the current depth, keeps the deeper target, restarts hold.
//   Shop         BiquadFilter low-pass, log sweep 20 kHz <-> 850 Hz in 0.35 s, bypassed (unpatched) when open.
//   3D pool      20 PannerNodes (inverse distance, ref 3, max 40, silent past max like Godot), +/-5 % pitch,
//                steals the farthest voice from the listener (oldest breaks ties); per-cue overrides.
//   Totem cues   the SAME WAV files Godot imports (assets/audio/totem -> audio/totem), so both builds are
//                sample-identical; Misty's playTotemGrantCue() is kept verbatim as the fallback renderer.
//   Hero foley   SHOOT / DODGE play Godot's own rendered Sfx sounds (audio/sfx/*.wav, exported from Sfx.stream_for)
//                from the pool at the hero; footsteps every 1.7 m; arena start -> "fight" (1.8 s), clear -> realm bed (2.5 s).
// Godot tweens run in process time; here a 60 Hz real-time ticker runs the same tween steps.
(() => {
  'use strict';
  const db2lin = (d) => Math.pow(10, d / 20);
  const lin2db = (g) => 20 * Math.log10(Math.max(g, 1e-9));
  const base = (() => { try { return new URL('../', document.currentScript ? document.currentScript.src : location.href); } catch (_) { return new URL('./', location.href); } })();
  const CFG = {
    music_bus_db: -16, music_bus_trim_db: 16,
    arena_fade_time: 1.8, exploration_fade_time: 2.5, lane_swap_out_time: 0.6, lane_swap_in_time: 0.6, restart_fade_time: 1.2,
    default_duck_db: -7, default_duck_attack: 0.06, default_duck_hold: 0.35, default_duck_release: 0.3,
    shop_cutoff_hz: 850, shop_sweep_time: 0.35, open_cutoff_hz: 20000,
    spatial_voices: 20, spatial_unit_size: 3, spatial_max_distance: 40, spatial_pitch_variation: 0.05, ui_voices: 4,
    // Sfx.gd (sfx_db) and FrostreachCombatAudio exports
    sfx_db: -4, hero_volume_db: 0, hero_unit_size: 7, hero_max_distance: 40, hero_pitch_variation: 0.05,
    footstep_db: -8, stride: 1.7, min_step_speed: 1.2, arena_song: 'fight', to_arena_duration: 1.8, to_exploration_duration: 2.5,
  };
  const FILE_SONGS = { fight: { urls: ['./audio/Void_MUS_fight_v001.ogg', './audio/Void_MUS_fight_v001.m4a'], loop: true, loop_offset: 8.264, volume_db: -7.0 } };
  const ARENA_SONGS = ['fight', 'boss'];
  const EXPL = 0, ARENA = 1, SILENT_DB = -80;
  const BUFS = {
    totem_idle_hum: './audio/totem/totem_idle_hum.wav', totem_unlock_charge: './audio/totem/totem_unlock_charge.wav',
    totem_grant: './audio/totem/totem_grant.wav', totem_depleted_click: './audio/totem/totem_depleted_click.wav',
    hero_snow_step: './audio/totem/hero_snow_step.wav',
    release: './audio/sfx/release.wav', release_big: './audio/sfx/release_big.wav', swing: './audio/sfx/swing.wav',
    dodge: './audio/sfx/dodge.wav', click: './audio/sfx/click.wav',
  };

  // ---------------------------------------------------------------- Godot-style tweens (method / interval / callback)
  const tweens = new Set();
  class Tween {
    constructor() { this.steps = []; this.i = 0; this.t = 0; this.valid = true; tweens.add(this); }
    method(fn, from, to, dur) { this.steps.push({ k: 'm', fn, from, to, dur: Math.max(dur, 0) }); return this; }
    interval(dur) { this.steps.push({ k: 'i', dur: Math.max(dur, 0) }); return this; }
    callback(fn) { this.steps.push({ k: 'c', fn }); return this; }
    kill() { this.valid = false; tweens.delete(this); }
    isValid() { return this.valid; }
    step(dt) {
      let rem = dt;
      while (this.valid && this.i < this.steps.length) {
        const s = this.steps[this.i];
        if (s.k === 'c') { this.i++; s.fn(); continue; }
        const need = s.dur - this.t;
        if (rem >= need) { rem -= need; this.t = 0; this.i++; if (s.k === 'm') s.fn(s.to); }
        else { this.t += rem; if (s.k === 'm') s.fn(s.from + (s.to - s.from) * (this.t / s.dur)); rem = 0; break; }
      }
      if (this.i >= this.steps.length) this.kill();
    }
  }
  const kill = (t) => { if (t && t.isValid()) t.kill(); };

  const A = {
    CFG, FILE_SONGS, ARENA_SONGS, Lane: { EXPLORATION: EXPL, ARENA },
    ready: false, laneMix: 0, activeLane: EXPL, laneSong: ['', ''], laneBaseDb: [0, 0], laneSwap: [1, 1], musicFade: 1,
    musicPaused: false, musicDuckDb: 0, duckTargetDb: 0, shopFilterOn: false, shopCutoffNow: CFG.open_cutoff_hz,
    spatialCueCount: 0, uiCueCount: 0, spatialStealCount: 0, transitions: [], buffers: {}, listener: null,
    footstepCount: 0, heroCueCount: 0, inArena: false, totem: null, totemsMade: 0, lastUseTarget: null,
  };
  let S = null, ctx = null, bus = null, duckNode = null, shopNode = null, shopPatched = false, lanes = [], spatial = [], ui = [], uiNext = 0;
  let mixTween = null, swapTweens = [null, null], fadeTween = null, duckTween = null, shopTween = null, trackSeq = 0;
  const handlers = { master_sound_changed: [], music_transition_finished: [], totem_activated: [] };
  A.on = (sig, fn) => { (handlers[sig] = handlers[sig] || []).push(fn); };
  const emit = (sig, ...a) => { for (const f of handlers[sig] || []) { try { f(...a); } catch (e) { console.warn('[TVaudio]', sig, e); } } };

  // ---------------------------------------------------------------- install on the bundle's audio context
  function install(s) {
    if (s.__tv1208audio || !s.ctx) return; s.__tv1208audio = 1; S = s; ctx = s.ctx;
    const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    bus = { Music: g(db2lin(CFG.music_bus_db), s.music), SFX_Spatial: g(1, s.master), Ambience: g(1, s.master), UI: g(1, s.master) };
    duckNode = g(1, bus.Music);
    shopNode = ctx.createBiquadFilter(); shopNode.type = 'lowpass'; shopNode.frequency.value = CFG.open_cutoff_hz; shopNode.Q.value = Math.SQRT1_2;
    shopNode.connect(bus.Music);
    const mixIn = g(1, duckNode); A._mixIn = mixIn;
    lanes = [0, 1].map((i) => ({ i, gain: g(0, mixIn), song: '', kind: '', track: null, src: null, startedAt: 0, dur: 0, tok: 0 }));
    A.exploration_player = lanes[EXPL]; A.arena_player = lanes[ARENA];
    for (let i = 0; i < CFG.spatial_voices; i++) {
      const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.rolloffFactor = 1;
      const gate = g(1, bus.SFX_Spatial); pn.connect(gate);
      spatial.push({ lvl: g(1, pn), pn, gate, src: null, started: 0, until: 0, pos: { x: 0, y: 0, z: 0 }, max: CFG.spatial_max_distance, bus: 'SFX_Spatial' });
    }
    for (let i = 0; i < CFG.ui_voices; i++) ui.push({ lvl: g(1, bus.UI), src: null });
    // take over the bundle's music calls (void919's file-song wrapper is folded in here)
    const prev = s.current; s.current = null;
    for (const k of Object.keys(s.tracks)) { const e = s.tracks[k]; try { e.out.disconnect(); } catch (_) {} delete s.tracks[k]; }
    const M = window.TVmusic && TVmusic.state; if (M && M.cur) { try { M.cur.src.stop(); M.cur.g.disconnect(); } catch (_) {} M.cur = null; }
    s.playMusic = function (song, fade) { A.playMusic(song, fade); };
    s.fadeOutMusic = function (sec = 0.45) { A.fadeOutMusic(sec); };
    if (window.TVmusic) { TVmusic.paused = (on) => A.setMusicPaused(on); }
    // TVvoice's sting duck -> the duck node (Sfx.duck_music -> VoidAudioManager.duck_music)
    const V = window.TVx && TVx.voice;
    if (V) V.duckMusic = function (db, hold) {
      const c = window.TVx.voice.CFG || { duck_attack: 0.12, duck_hold: 1.6, duck_release: 1.2 };
      const h = hold == null || hold < 0 ? (c.duck_hold != null ? c.duck_hold : 1.6) : hold;
      V.musicDuckDb = db; A.duckMusic(db, c.duck_attack != null ? c.duck_attack : 0.12, h, c.duck_release != null ? c.duck_release : 1.2);
      clearTimeout(V.__duckT); V.__duckT = setTimeout(() => { V.musicDuckDb = 0; }, ((c.duck_attack || 0.12) + h + (c.duck_release || 1.2)) * 1000);
    };
    // UI-bus click and the hero's SHOOT / DODGE through the pool (Godot plays its rendered Sfx streams there)
    const play = s.play.bind(s);
    s.play = function (name, t = 1) {
      if (name === 'click' && A.buffers.click) { A.playUiCue(A.buffers.click); return; }
      if ((name === 'release' || name === 'swing' || name === 'dodge') && heroFoley(name === 'release' && t > 1 ? 'release_big' : name)) return;
      return play(name, t);
    };
    for (const k of Object.keys(BUFS)) loadBuf(k);
    A.ready = true;
    if (prev) A.playMusic(prev);
  }
  async function fetchDecode(url) {
    const r = await fetch(new URL(url, base)); if (!r.ok) throw new Error(r.status + ' ' + url);
    const ab = await r.arrayBuffer(); return await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  }
  async function loadBuf(k) { try { A.buffers[k] = await fetchDecode(BUFS[k]); } catch (e) { console.warn('[TVaudio] missing', BUFS[k]); } return A.buffers[k]; }
  const fileCache = {}, fileLoading = {};
  function loadFile(song) {
    if (fileCache[song]) return Promise.resolve(fileCache[song]);
    if (!fileLoading[song]) fileLoading[song] = (async () => {
      for (const u of FILE_SONGS[song].urls) { try { fileCache[song] = await fetchDecode(u); return fileCache[song]; } catch (_) {} }
      console.warn('[TVaudio] missing music file for', song); return null;
    })();
    return fileLoading[song];
  }
  A.isSilent = () => !ctx;
  A.bus = () => bus;

  // ---------------------------------------------------------------- music lanes
  A.laneOf = (song) => (ARENA_SONGS.includes(song) ? ARENA : EXPL);
  A.laneGain = (lane) => (lane === ARENA ? Math.sin(A.laneMix * Math.PI * 0.5) : Math.cos(A.laneMix * Math.PI * 0.5));
  A.laneLevel = (lane) => A.laneGain(lane) * A.laneSwap[lane] * A.musicFade;
  A.isMusicPlaying = () => A.laneSong[EXPL] !== '' || A.laneSong[ARENA] !== '';
  // Sfx.play_music(song, fade): same-song calls are ignored; the lane follows the song.
  A.playMusic = function (song, fade = -1) {
    if (!S || !ctx || S.current === song || !(FILE_SONGS[song] || S.constructor.SONGS[song])) return;
    S.current = song;
    const lane = A.laneOf(song);
    A.setLane(lane, song, FILE_SONGS[song] ? FILE_SONGS[song].volume_db : 0);
    if (lane === ARENA) A.transitionToArena(fade != null && fade >= 0 ? fade : CFG.arena_fade_time);
    else A.transitionToExploration(fade != null && fade >= 0 ? fade : CFG.exploration_fade_time);
  };
  A.setLane = function (lane, song, baseDb) {
    const L = lanes[lane], other = lanes[lane === EXPL ? ARENA : EXPL];
    const restarting = !A.isMusicPlaying();
    A.laneBaseDb[lane] = baseDb + CFG.music_bus_trim_db;
    if (A.laneSong[lane] === song && L.song === song) { applyLevels(); return; }
    A.laneSong[lane] = song;
    if (restarting) {
      kill(fadeTween); A.laneMix = lane === ARENA ? 1 : 0; A.activeLane = lane; A.musicFade = 0;
      startOn(L, song, 0);
      fadeTween = new Tween().method(setFade, 0, 1, Math.max(CFG.restart_fade_time, 0.01));
      applyLevels(); return;
    }
    if (A.laneGain(lane) * A.laneSwap[lane] < 0.01) {
      // silent lane: start it in phase with the audible one
      const at = other.song && other.startedAt ? ctx.currentTime - other.startedAt : 0;
      startOn(L, song, at); applyLevels(); return;
    }
    kill(swapTweens[lane]);
    swapTweens[lane] = new Tween()
      .method((v) => setSwap(lane, v), A.laneSwap[lane], 0, Math.max(CFG.lane_swap_out_time, 0.01))
      .callback(() => startOn(L, song, 0))
      .method((v) => setSwap(lane, v), 0, 1, Math.max(CFG.lane_swap_in_time, 0.01));
  };
  function stopLane(L) {
    const now = ctx.currentTime; L.tok++;
    if (L.track) { const t = L.track; t.out.gain.setValueAtTime(0, now + 0.01); t.stopAt = now + 0.03; L.track = null; }
    if (L.src) { try { L.src.stop(now + 0.02); } catch (_) {} L.src = null; }
    L.song = ''; L.kind = ''; L.startedAt = 0;
  }
  function startOn(L, song, at) {
    stopLane(L); L.song = song;
    if (FILE_SONGS[song]) {
      const tok = L.tok; L.kind = 'file';
      loadFile(song).then((buf) => {
        if (!buf || L.tok !== tok) return;
        const d = FILE_SONGS[song], src = ctx.createBufferSource();
        src.buffer = buf; src.loop = d.loop; src.loopStart = d.loop_offset; src.loopEnd = buf.duration;
        src.playbackRate.value = A.musicPaused ? 0 : 1; src.connect(L.gain);
        const off = at > 0 ? at % buf.duration : 0; src.start(0, off);
        L.src = src; L.dur = buf.duration; L.startedAt = ctx.currentTime - off;
      });
    } else {
      L.kind = 'proc';
      const out = ctx.createGain(); out.connect(L.gain);
      const key = `__lane${L.i}_${++trackSeq}`;
      S.tracks[key] = { name: song, s: S.constructor.SONGS[song], out, next: ctx.currentTime + 0.1, step: 0, stopAt: null };
      L.track = S.tracks[key]; L.startedAt = ctx.currentTime;
    }
  }
  A.transitionToArena = (duration = 1.8) => transition(ARENA, duration);
  A.transitionToExploration = (duration = 2.5) => transition(EXPL, duration);
  function transition(lane, duration) {
    A.activeLane = lane; A.transitions.push({ lane: lane === ARENA ? 'arena' : 'exploration', duration, at: performance.now() });
    const target = lane === ARENA ? 1 : 0; kill(mixTween);
    const dist = Math.abs(target - A.laneMix);
    if (dist < 0.0001 || duration <= 0) { A.laneMix = target; applyLevels(); emit('music_transition_finished', lane === ARENA ? 'arena' : 'exploration'); return; }
    mixTween = new Tween().method(setMix, A.laneMix, target, duration * dist).callback(() => emit('music_transition_finished', lane === ARENA ? 'arena' : 'exploration'));
  }
  A.fadeOutMusic = function (seconds = 0.45) {
    if (!S) return; S.current = null;
    A.laneSong[EXPL] = ''; A.laneSong[ARENA] = '';
    kill(fadeTween);
    fadeTween = new Tween().method(setFade, A.musicFade, 0, Math.max(seconds, 0.01)).callback(() => { if (!A.isMusicPlaying()) { stopLane(lanes[EXPL]); stopLane(lanes[ARENA]); } });
  };
  A.setMusicPaused = function (paused) {
    A.musicPaused = !!paused; if (!ctx) return;
    for (const L of lanes) if (L.src) L.src.playbackRate.setValueAtTime(paused ? 0 : 1, ctx.currentTime);
    applyLevels();
  };
  const setMix = (v) => { A.laneMix = v; applyLevels(); };
  const setSwap = (lane, v) => { A.laneSwap[lane] = v; applyLevels(); };
  const setFade = (v) => { A.musicFade = v; applyLevels(); };
  A.laneVolumeDb = (lane) => { const g = A.laneLevel(lane); return g <= 0.0001 ? SILENT_DB : Math.max(SILENT_DB, A.laneBaseDb[lane] + lin2db(g)); };
  function applyLevels() {
    if (!ctx) return;
    for (const L of lanes) {
      const db = A.laneVolumeDb(L.i);
      // a procedural bed cannot freeze in place, so it is held silent while paused (a recorded bed freezes)
      const v = db <= SILENT_DB || (A.musicPaused && L.kind === 'proc') ? 0 : db2lin(db);
      L.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.006);
    }
  }

  // ---------------------------------------------------------------- ducking + shop filter + master
  A.duckMusic = function (duckDb = -7, attack = 0.06, hold = 0.35, release = 0.3) {
    let target = Math.min(duckDb, 0);
    if (duckTween && duckTween.isValid() && A.duckTargetDb < 0) target = Math.min(target, A.duckTargetDb);
    kill(duckTween); A.duckTargetDb = target;
    duckTween = new Tween().method(setDuck, A.musicDuckDb, target, Math.max(attack, 0)).interval(Math.max(hold, 0))
      .method(setDuck, target, 0, Math.max(release, 0)).callback(() => { A.duckTargetDb = 0; });
  };
  function setDuck(db) { A.musicDuckDb = Math.min(db, 0); if (duckNode) duckNode.gain.setTargetAtTime(db2lin(A.musicDuckDb), ctx.currentTime, 0.004); }
  A.duckGain = () => db2lin(A.musicDuckDb);
  A.setShopFilter = function (enabled) {
    A.shopFilterOn = !!enabled; kill(shopTween); patchShop(true);
    const to = enabled ? CFG.shop_cutoff_hz : CFG.open_cutoff_hz;
    shopTween = new Tween().method(setCutoffLog, Math.log(A.shopCutoffNow), Math.log(to), Math.max(CFG.shop_sweep_time, 0.01));
    if (!enabled) shopTween.callback(() => patchShop(false));
  };
  function setCutoffLog(v) { A.shopCutoffNow = Math.exp(v); if (shopNode) shopNode.frequency.setTargetAtTime(A.shopCutoffNow, ctx.currentTime, 0.004); }
  function patchShop(on) {
    if (!duckNode || on === shopPatched) return; shopPatched = on;
    try { duckNode.disconnect(); } catch (_) {}
    duckNode.connect(on ? shopNode : bus.Music);
  }
  A.shopFilterActive = () => shopPatched;
  // SOUND: ON / OFF (the bundle's saved mute: same button the old title used)
  A.toggleMasterSound = function () {
    const b = document.getElementById('muteBtn');
    if (b) b.click(); else if (S) S.setMuted(!S.muted);
    const on = !(S ? S.muted : (window.TVfx && TVfx.save && TVfx.save.muted));
    emit('master_sound_changed', on); return on;
  };
  A.isMasterSoundOn = () => !(S ? S.muted : (window.TVfx && TVfx.save && TVfx.save.muted));

  // ---------------------------------------------------------------- 3D pool
  const nowMs = () => performance.now();
  A.listenerPosition = () => { const c = window.TVfx && TVfx.cam; return c && c.pos ? { x: c.pos.x, y: c.pos.y, z: c.pos.z } : null; };
  const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  A.spatialBusy = (i) => { const v = spatial[i]; return v.until < 0 || nowMs() < v.until; };
  A.spatialBusyCount = () => spatial.reduce((n, _, i) => n + (A.spatialBusy(i) ? 1 : 0), 0);
  A.spatialPoolSize = () => spatial.length;
  function claimSpatial() {
    for (let i = 0; i < spatial.length; i++) if (!A.spatialBusy(i)) return i;
    A.spatialStealCount++;
    const ears = A.listenerPosition(); let best = 0, bestScore = -Infinity;
    for (let i = 0; i < spatial.length; i++) {
      let score = (nowMs() - spatial[i].started) * 0.000001;
      if (ears) score += dist3(spatial[i].pos, ears);
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }
  // play_spatial_cue(stream, pos, volume_db, pitch_variation, trigger_duck, duck_db, unit_size, max_distance,
  //                  emission_angle_enabled, emission_angle_degrees, emission_angle_filter_attenuation_db, bus)
  A.playSpatialCue = function (buf, pos, volumeDb = 0, pitchVariation = 0.05, triggerDuck = false, duckDb = -7, unitSize = -1, maxDistance = -1,
    coneOn = false, coneDeg = 75, coneDb = -10, busName = 'SFX_Spatial', loop = false) {
    if (triggerDuck) A.duckMusic(duckDb, CFG.default_duck_attack, CFG.default_duck_hold, CFG.default_duck_release);
    if (!buf || !ctx) return null;
    A.spatialCueCount++;
    const i = claimSpatial(), v = spatial[i];
    if (v.src) { try { v.src.stop(); } catch (_) {} v.src = null; }
    if (v.bus !== busName && bus[busName]) { v.gate.disconnect(); v.gate.connect(bus[busName]); v.bus = busName; }
    v.pn.refDistance = unitSize > 0 ? unitSize : CFG.spatial_unit_size;
    v.max = maxDistance > 0 ? maxDistance : CFG.spatial_max_distance; v.pn.maxDistance = v.max;
    v.pn.coneInnerAngle = coneOn ? coneDeg * 2 : 360; v.pn.coneOuterAngle = coneOn ? Math.min(360, coneDeg * 2 + 30) : 360; v.pn.coneOuterGain = coneOn ? db2lin(coneDb) : 1;
    v.pos = { x: pos.x, y: pos.y, z: pos.z };
    v.pn.positionX.value = pos.x; v.pn.positionY.value = pos.y; v.pn.positionZ.value = pos.z;
    v.lvl.gain.value = db2lin(volumeDb);
    const pv = Math.abs(pitchVariation), rate = pv > 0 ? 1 - pv + Math.random() * 2 * pv : 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = !!loop; src.playbackRate.value = rate; src.connect(v.lvl);
    updateGate(v); src.start(); v.src = src;
    v.started = nowMs(); v.until = loop ? -1 : v.started + Math.floor(buf.duration / rate * 1000) + 1;
    return v;
  };
  A.stopSpatial = (v) => { if (!v) return; if (v.src) { try { v.src.stop(); } catch (_) {} v.src = null; } v.until = 0; };
  function updateGate(v) { const ears = A.listenerPosition(); v.gate.gain.value = ears && dist3(v.pos, ears) > v.max ? 0 : 1; }
  // play_ui_cue(stream, volume_db): 4 pre-made UI-bus voices, round robin
  A.playUiCue = function (buf, volumeDb = 0) {
    if (!buf || !ctx) return null;
    A.uiCueCount++;
    const v = ui[uiNext]; uiNext = (uiNext + 1) % ui.length;
    if (v.src) { try { v.src.stop(); } catch (_) {} }
    v.lvl.gain.value = db2lin(volumeDb);
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(v.lvl); src.start(); v.src = src;
    return v;
  };

  // ---------------------------------------------------------------- Misty's playTotemGrantCue (verbatim) = fallback grant renderer
  function playTotemGrantCue(ctx, destinationBus) {
    const now = ctx.currentTime;

    // 1. Low sub thump
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, now);
    subOsc.frequency.exponentialRampToValueAtTime(48, now + 0.45);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.45, now + 0.02);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    subOsc.connect(subGain).connect(destinationBus);
    subOsc.start(now);
    subOsc.stop(now + 0.66);

    // 2. Crystalline harmonic fifth (D4 + A4)
    [293.66, 440.0].forEach((freq, idx) => {
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'triangle';
      bell.frequency.setValueAtTime(freq, now + idx * 0.06);
      bellGain.gain.setValueAtTime(0.001, now + idx * 0.06);
      bellGain.gain.linearRampToValueAtTime(0.18, now + idx * 0.06 + 0.03);
      bellGain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.06 + 1.1);
      bell.connect(bellGain).connect(destinationBus);
      bell.start(now + idx * 0.06);
      bell.stop(now + idx * 0.06 + 1.15);
    });
  }
  // the stage table's warm D2 + A2 + D3 chime layer (same partials / stagger as tools/render_totem_cues.py)
  function playGrantChimeLayer(c, dest) {
    const now = c.currentTime;
    [[73.42, 0.22, 0], [110.0, 0.17, 0.03], [146.83, 0.15, 0.06]].forEach(([f, a, at]) => {
      for (const [mul, amp] of [[1, a], [2, a * 0.25]]) {
        const o = c.createOscillator(), gg = c.createGain(); o.type = 'sine'; o.frequency.value = f * mul;
        gg.gain.setValueAtTime(0, now + at); gg.gain.linearRampToValueAtTime(amp, now + at + 0.015); gg.gain.setTargetAtTime(0, now + at + 0.015, 0.42);
        o.connect(gg).connect(dest); o.start(now + at); o.stop(now + at + 1.35);
      }
    });
  }
  A.playTotemGrantCue = playTotemGrantCue;

  // ---------------------------------------------------------------- TotemAudioCue (Misty's script, web mirror)
  class TotemAudioCue {
    constructor(owner, opts = {}) {
      this.owner = owner; // { root } (the crate) or { pos: {x,y,z} }
      this.idle_hum_stream = 'totem_idle_hum'; this.unlock_charge_stream = 'totem_unlock_charge'; this.grant_buff_stream = 'totem_grant'; this.depleted_click_stream = 'totem_depleted_click';
      this.hum_max_distance = 22; this.hum_unit_size = 2.5; this.grant_duck_db = -7.5; this.buff_display_text = '+15 DMG';
      this.unlock_dip_db = -4; this.unlock_dip_attack = 0.04; this.unlock_dip_hold = 0.3; this.unlock_dip_release = 0.25;
      this.grant_delay = 0.45; this.use_radius = 2.6; this.offsetY = 0.8;
      Object.assign(this, opts);
      this._is_unlocked = false; this._is_charging = false; this._alive = true; this._humDb = -6; this._humTween = null; this._wait = null;
      this._handlers = [];
      this._setupIdleHumPlayer();
      this.playIdleHum();
    }
    on(sig, fn) { if (sig === 'totem_activated') this._handlers.push(fn); }
    _emitActivated(t) { for (const f of this._handlers) { try { f(t); } catch (e) { console.warn('[TVaudio] totem_activated', e); } } emit('totem_activated', t, this); }
    get globalPosition() {
      const o = this.owner, T = window.TVfx && TVfx.T;
      if (o && o.root && T) { const p = o.root.getWorldPosition(new T.V3()); return { x: p.x, y: p.y + this.offsetY, z: p.z }; }
      return o && o.pos ? o.pos : { x: 0, y: 0, z: 0 };
    }
    isInsideTree() { const o = this.owner; return this._alive && (!o || !o.root || !!o.root.parent); }
    _setupIdleHumPlayer() {
      if (!ctx) return;
      const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.rolloffFactor = 1;
      pn.refDistance = this.hum_unit_size; pn.maxDistance = this.hum_max_distance;
      const gate = ctx.createGain(); pn.connect(gate); gate.connect(bus.SFX_Spatial);
      const lvl = ctx.createGain(); lvl.gain.value = db2lin(-6); lvl.connect(pn);
      this._hum = { pn, gate, lvl, src: null };
    }
    _humPlaying() { return !!(this._hum && this._hum.src); }
    interactWithTotem() {
      if (this._is_unlocked || this._is_charging) { this._playDepletedFeedback(); return; }
      this._is_charging = true;
      this._fadeOutIdleHum(0.35);
      this._playUnlockCue();
      kill(this._wait);
      this._wait = new Tween().interval(this.grant_delay).callback(() => { if (!this.isInsideTree()) return; this._completeTotemGrant(); });
    }
    _playUnlockCue() {
      A.playSpatialCue(A.buffers[this.unlock_charge_stream], this.globalPosition, 0.0, 0.04, false);
      A.duckMusic(this.unlock_dip_db, this.unlock_dip_attack, this.unlock_dip_hold, this.unlock_dip_release);
    }
    _completeTotemGrant() {
      this._is_charging = false; this._is_unlocked = true;
      const buf = A.buffers[this.grant_buff_stream];
      if (buf) A.playSpatialCue(buf, this.globalPosition, 1.5, 0.02, true, this.grant_duck_db);
      else if (ctx) {
        // the WAV did not load: Misty's function + the chime layer, live, through a panner at the totem
        const p = this.globalPosition, pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse';
        pn.refDistance = CFG.spatial_unit_size; pn.maxDistance = CFG.spatial_max_distance; pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z;
        pn.connect(bus.SFX_Spatial); playTotemGrantCue(ctx, pn); playGrantChimeLayer(ctx, pn);
        A.duckMusic(this.grant_duck_db, 0.06, 0.45, 0.35);
      }
      this._emitActivated(this.buff_display_text);
    }
    _playDepletedFeedback() { A.playUiCue(A.buffers[this.depleted_click_stream]); }
    _fadeOutIdleHum(duration) {
      if (!this._humPlaying()) return;
      kill(this._humTween);
      this._humTween = new Tween().method((v) => { this._humDb = v; if (this._hum) this._hum.lvl.gain.value = db2lin(v); }, this._humDb, -60, duration)
        .callback(() => this._stopHum());
    }
    _stopHum() { if (this._hum && this._hum.src) { try { this._hum.src.stop(); } catch (_) {} this._hum.src = null; } }
    // ---- stage methods (thin wrappers, same as the Godot script)
    playIdleHum() {
      const buf = A.buffers[this.idle_hum_stream]; if (!this._hum || !buf) return;
      kill(this._humTween); this._humDb = -6; this._hum.lvl.gain.value = db2lin(-6);
      if (!this._humPlaying()) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(this._hum.lvl); s.start(); this._hum.src = s; }
    }
    playUnlockCharge() { if (this._is_unlocked || this._is_charging) return; this._is_charging = true; this._fadeOutIdleHum(0.35); this._playUnlockCue(); }
    playTotemGrant() { if (this._is_unlocked) return; this._fadeOutIdleHum(0.2); this._completeTotemGrant(); }
    playDepletedClick() { this._playDepletedFeedback(); }
    isUnlocked() { return this._is_unlocked; }
    isCharging() { return this._is_charging; }
    isHumming() { return this._humPlaying() && !this._is_unlocked && !this._is_charging; }
    tick() {
      if (!this._hum) return;
      const p = this.globalPosition, ears = A.listenerPosition();
      this._hum.pn.positionX.value = p.x; this._hum.pn.positionY.value = p.y; this._hum.pn.positionZ.value = p.z;
      this._hum.gate.gain.value = ears && dist3(p, ears) > this.hum_max_distance ? 0 : 1;
    }
    free() { this._alive = false; kill(this._wait); kill(this._humTween); this._stopHum(); if (this._hum) { try { this._hum.gate.disconnect(); } catch (_) {} this._hum = null; } if (A.totem === this) A.totem = null; }
  }
  A.TotemAudioCue = TotemAudioCue;

  // ---------------------------------------------------------------- FrostreachCombatAudio (web mirror)
  const heroPos = () => { const f = window.TVfx, h = f && f.hero && f.hero(); if (!h || !h.root) return null; const p = h.root.position; return { x: p.x, y: p.y, z: p.z }; };
  function heroFoley(sound) {
    const L = window.TVfx && TVfx.L, buf = A.buffers[sound], p = heroPos();
    if (!ctx || !buf || !p || !L || L.state !== 'play') return false;
    A.heroCueCount++;
    A.playSpatialCue(buf, { x: p.x, y: p.y + 1.1, z: p.z }, CFG.sfx_db + CFG.hero_volume_db, CFG.hero_pitch_variation, false, -7, CFG.hero_unit_size, CFG.hero_max_distance);
    return true;
  }
  A.arenaStarted = function (label) { A.inArena = true; A.lastArenaLabel = label; if (S) S.playMusic(CFG.arena_song, CFG.to_arena_duration); };
  A.arenaCleared = function (label) {
    A.inArena = false; const f = window.TVfx; if (!f || !S) return;
    const r = f.realm && f.realm[f.L.realmKey]; if (r && r.music) S.playMusic(r.music, CFG.to_exploration_duration);
  };
  // USE near a claimed / charging crate totem -> Misty's interact_with_totem() (the depleted click)
  A.useNearestTotem = function () {
    const t = A.totem, p = heroPos(); if (!t || !p || !t.isInsideTree()) return null;
    const q = t.globalPosition, d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d > t.use_radius) return null;
    if (t.owner && t.owner.root && !t.isUnlocked() && !t.isCharging()) return null;
    A.lastUseTarget = t; t.interactWithTotem(); return t;
  };

  // ---------------------------------------------------------------- per-tick drive (60 Hz real time)
  let last = performance.now(), lastPos = null, walked = 0, wasPaused = false, wasShop = false, lastBuffs = 0;
  function tick() {
    const now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now;
    const s = window.TVfx && TVfx.sfx; if (s && s.ctx && !s.__tv1208audio && s.__tv919music) install(s);
    for (const t of [...tweens]) t.step(dt);
    if (!ctx) return;
    // VoidCameraRig: the listener is the active camera
    const cam = TVfx.cam, lis = ctx.listener;
    if (cam && cam.pos && cam.look && lis && lis.positionX) {
      const fx = cam.look.x - cam.pos.x, fy = cam.look.y - cam.pos.y, fz = cam.look.z - cam.pos.z, fl = Math.hypot(fx, fy, fz) || 1;
      lis.positionX.value = cam.pos.x; lis.positionY.value = cam.pos.y; lis.positionZ.value = cam.pos.z;
      lis.forwardX.value = fx / fl; lis.forwardY.value = fy / fl; lis.forwardZ.value = fz / fl; lis.upX.value = 0; lis.upY.value = 1; lis.upZ.value = 0;
    }
    for (const v of spatial) if (v.src) updateGate(v);
    const L = TVfx.L;
    // pause menu freezes the bed (Events.pause_toggled -> Sfx.set_music_paused)
    const pz = !!(L && L.paused); if (pz !== wasPaused) { wasPaused = pz; A.setMusicPaused(pz); }
    // SHOP · TAB: market open / closed -> low-pass sweep
    const shop = !!(window.TVx && TVx.isOpen && TVx.isOpen()); if (shop !== wasShop) { wasShop = shop; A.setShopFilter(shop); }
    // crate totem: USE opened the crate -> unlock charge; crate gone -> free
    const t = A.totem;
    if (t) {
      if (!t.isInsideTree() || (L && L.state === 'menu')) t.free();
      else {
        t.tick();
        if (!t.isCharging() && !t.isUnlocked()) { const it = L.interactables.find((e) => e.obj === t.owner.root); if (it && it.used) t.playUnlockCharge(); }
      }
    }
    // footsteps
    const f = TVfx, h = f.hero && f.hero();
    if (!h || !h.root || !L || L.state !== 'play' || L.paused || L.cine || h.alive === false) { lastPos = null; walked = 0; }
    else {
      const p = h.root.position;
      if (lastPos) {
        const step = Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
        if (step < 3 && h.cstate !== 'dodge' && step / Math.max(dt, 0.0001) >= CFG.min_step_speed && p.y < 0.15) { // no steps during the VoidPlayerController dodge burst (Godot FrostreachCombatAudio)
          walked += step;
          if (walked >= CFG.stride) { walked = 0; A.footstepCount++; A.playSpatialCue(A.buffers.hero_snow_step, { x: p.x, y: p.y + 0.05, z: p.z }, CFG.footstep_db, CFG.hero_pitch_variation, false, -7, CFG.hero_unit_size, CFG.hero_max_distance); }
        }
      }
      lastPos = { x: p.x, z: p.z };
    }
  }
  setInterval(tick, 16);

  // ---------------------------------------------------------------- hooks into the bundle / TVx (add-on only)
  function hook() {
    const X = window.TVx; if (!X || !window.TVfx) return setTimeout(hook, 30);
    X.version = '12.08.0'; setTimeout(() => { X.version = '12.08.0'; }, 1500); // build tag read by tools/live_check.mjs
    const after = (name, fn) => { const o = X[name]; if (!o) return; X[name] = function (...a) { const r = o.apply(this, a); try { fn.apply(this, a); } catch (e) { console.warn('[TVaudio]', name, e); } return r; }; };
    // crate appears -> its totem hums (Misty's _ready)
    after('crateTheme', (crate) => { if (A.totem) A.totem.free(); if (ctx) { A.totem = new TotemAudioCue(crate); A.totemsMade++; } });
    // gift claimed -> buff_display_text = the run's buff line, grant (totem_activated -> HUD add_buff_entry)
    after('crateClaimed', () => {
      const t = A.totem; if (!t) return;
      queueMicrotask(() => { const L = TVfx.L, line = L.buffs[L.buffs.length - 1]; if (line) t.buff_display_text = line; t.playTotemGrant(); });
    });
    // arena start ("FROSTREACH · ARENA I · WAVE 1/2") and clear (banner "CLEARED")
    const st = document.getElementById('stage'), bt = document.getElementById('bannerTxt'), bs = document.getElementById('bannerSub');
    let lastStage = '';
    if (st) new MutationObserver(() => {
      const m = /^(.+ · ARENA [IVX]+) · WAVE 1\//.exec(st.textContent.trim());
      if (m && st.textContent !== lastStage) A.arenaStarted(m[1]);
      lastStage = st.textContent;
    }).observe(st, { childList: true, characterData: true, subtree: true });
    if (bt) new MutationObserver(() => { if (/^CLEARED$/.test(bt.textContent.trim()) && A.inArena) A.arenaCleared(bs ? bs.textContent : ''); }).observe(bt, { childList: true, characterData: true, subtree: true });
    // USE: keyboard E (Godot PlayerInput.interact_key_pressed) and the touch USE button (VoidHUDController.use_pressed)
    addEventListener('keydown', (e) => { if (e.repeat || e.code !== 'KeyE') return; A.useNearestTotem(); });
    const wireUse = () => { const u = document.getElementById('tcUse'); if (!u) return setTimeout(wireUse, 200); u.addEventListener('pointerdown', () => A.useNearestTotem()); };
    wireUse();
  }
  hook();
  window.TVaudio = A;
})();

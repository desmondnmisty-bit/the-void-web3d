# The Void web v9.12.0 — how it was built

Source of truth: Godot master `aa913ca` (HUD Shop button 4c167d2 + frost atmosphere) plus branch `god-emerge`
`34ba500` (reliquary emergence + Coming row). The requested `9bd00e2` was not on the box; `34ba500` carries the
same feature set described for it.

The v9.11.4 web build exists only as a Vite bundle (`assets/index-dls-p2.js`, no source on the box; the old
`/workspace/the-void/web/src` is far older than v9.11.4). So the bundle was patched, not rebuilt:

* `tools/patch_bundle.py` applies 19 exact-string anchors to the v9.11.4 bundle (each must match once). They only
  add hooks into `window.TVx` (and expose internals as `window.TVfx`), plus contrast/saturation uniforms in the post
  shader. Re-run: `python3 tools/patch_bundle.py <v9114>/assets/index-dls-p2.js site/assets/index-dls-p2.js`.
* All new behaviour lives in `site/assets/void912-p5.js` + `void912-p5.css` (readable, unminified).
* The dialogue table in the bundle is byte-identical to v9.11.4, and its 15 scenes match Godot `data/dialogue.json`.

Backup of v9.11.4: `/workspace/void_v3_v9114_bak_20261125/` (untouched copy). v9.11.4 itself was not modified.

Tests: `node tools/smoke.mjs http://127.0.0.1:8792/index.html` (serve `site/` with `python3 -m http.server 8792`).
`node tools/grade_ab.mjs` renders the same frozen frame in the v9.11.4 look and the v9.12 idle/combat/flash looks.

## v9.12.0 addendum — EGC-11 port + phone controls (2026-11-25)
Sources: Godot `/workspace/void_godot_egc11` (d3d5c19 + dcde89d, Misty's final auto-follow camera),
`/workspace/void_godot_push_notes/close_action_camera_autofollow_misty.gd`, Unity C# in `/workspace/void_unity_handoff_1125`.

Bundle patches 13–25 (`tools/patch_bundle.py`, all anchors match exactly once):
- 13–18 The Druid hero (`druid`): orc.glb placeholder body (scale 2.015, 160 HP), 6.8 m/s, x0.55 while charging or
  busy, 0.9 s charge, hold = charge / release = slam, dash 18 m/s · 0.16 s · 0.8 s cooldown.
- 15 camera-relative movement + dodge (`TVx.camRel`).
- 19 chill: enemies x0.5, bosses x0.65 move speed while `chillT > 0`.
- 20 close action camera hook in the camera update (`TVx.camFollow`), classic camera when off.
- 21 Frozen Encore (missing-boss fallback): 1500 HP, body x1.10 (fusions were already 1.10x / 1.25x in v9.11.4).
- 22 lineup roll with a no-repeat window of 2 (`TVx.lineupBoss`); a forced `?boss=` still wins.
- 23 realm-clear hook: Frostreach then Inferno in one run unlocks The Druid (localStorage `tvRunVariability`).
- 24 The Druid speaker + Misty's own first-clear line (verbatim from VoidFirstClearDruidUnlock.cs / Godot dialogue.json).
- 25 `{hero}` = "Druid", no portrait (hidden), win / menu text "The Druid".

New files: `assets/void912-p6.js` (Druid kit, run variability, unlock, camera, settings), `assets/touch-p5.js` +
`assets/touch-p5.css` (phone controls; replaces touch-p2.js, which stays on disk unused). `void912-p5.js`: neutral
"Ice Hammer" weapon for the Druid in the market (Godot shop.gd), Druid name in the market header.
Tests: `tools/egc11.mjs` (desktop + Pixel-size portrait / landscape touch).

## Deployed 2026-11-25 ~14:40 CST
- Live: https://desmondnmisty-bit.github.io/THE_VOID/ (gh-pages 3c1e87f)
- Backup of v9.11.6: branch gh-pages-v9.11.6-backup + tag v9.11.6-pages-backup (8ead6b9)
- Tests on deployed tree: smoke 26/26, egc11 33/33, portrait_fix 5/5

## v9.12.1 addendum — Varga dual daggers (2026-11-25)

Varga (hero key `orc`, blurb "Dual daggers") now holds a visible primitive dagger in each hand,
matching Godot `VargaDaggerController` (`void_godot_egc11` commit `c612446`). Built from cylinders
(grip, pommel, guard, tapered blade, tip, void-accent fuller) in dark steel with a void-purple
emission. Parent to `handL` / `handR`. The baked daggers already skinned into `orc.glb` are
collapsed on Varga's cloned mesh only (861 verts), so the shared `orc.glb` cache and The Druid's
placeholder body are untouched. Slash FX are unchanged. `void912-p5.js` and `void912-p6.js` were
not edited. No Tripo credits were used.

New file: `assets/void912-p7.js` (cache-bust `?v=9121`). Version tag `v9.12.1`.

Tests (local `http://127.0.0.1:8792/index.html`):
- `tools/smoke.mjs` 26/26
- `tools/egc11.mjs` phone/desktop 33/33 (Druid unlock after Frostreach then Inferno, ice hammer,
  0.55x move while charging and while busy, portrait + landscape touch all pass)

## v9.12.2 addendum — confirmed god bodies (2026-11-25)

Misty confirmed the four full god models. The provisional ice_queen / fire_demon / lioness
god slots (and ice_monster as Ymir) are replaced with the retopo'd, rigged, animated GLBs:

- `models/ymir.glb` (Ymir, frost) — idle, walk, hit_react, Throne_of_Rime
- `models/ullr.glb` (Ullr, frost) — idle, walk, hit_react, Heart_Crystal_Volley
- `models/pele.glb` (Pele, inferno) — idle, walk, hit_react, Lava_Vortex
- `models/sekhmet.glb` (Sekhmet, inferno) — idle, walk, hit_react, Sun_Wrath_Feast

Textures downscaled to 1024 px JPEG for the web (the loader has no Draco / meshopt decoder
wired, so meshes stay uncompressed). ice_monster.glb, ice_queen.glb, fire_demon.glb and
lioness.glb stay on disk but are no longer preloaded as god bodies. The Colossus boss still
uses colossus.glb; ice_monster is untouched.

`void912-p5.js` emerge uses `TV3.model` so the AnimationMixer plays idle while the god rises
and the signature clip when the power is cast. `assets/void912-p8.js` stamps `TVx.version`
`9.12.2`. Bundle preload list and model query are `?v=9122`. Cache-bust `?v=9122`. No
story, dialogue or lore text was changed.

Tests: `tools/smoke.mjs` and `tools/gods_shots.mjs` against local `http://127.0.0.1:8792/index.html`.

## v9.13.0 — open overworld for Frostreach and Inferno (2026-11-26)

Misty: "You're supposed to walk around like in a Zelda game, not a circle." The radius-19 ring is gone for
Frostreach and Inferno. Each realm is now a walled valley (156 x 208 m) you walk around freely:

- **South:** the realm gate (start). The path forks west to **Arena I** and loops east.
- **Middle:** a river (Frostreach: dark ice water with floes; Inferno: a lava river) crossed by two bridges.
  North of it: **Arena II** (east clearing) and the **god essence crate** grove (west).
- **A ridge** with one central pass leads to the **north valley**: the **second crate** (east), the
  **God-Merge shrine** (west) and, in the middle, the **boss lair**. The lair is the original arena
  (floor, rim, eight pillars) ringed by cliffs, with its gate sealed until you step through the shrine portal.
- Walls are ice spires / basalt spires and boulders; forests of pines (Frostreach) or charred trees (Inferno);
  Misty's scenery GLBs stand as landmarks (ice palace / lava palace behind the lair, cliffs, waterfall,
  lava lake, cathedral, ice formation / emberclaw).
- Inferno uses the same layout mirrored east-west.

Progression is unchanged (Arena I, Arena II, crate, second crate if this is the first realm, shrine, portal,
boss). Each step is a place: an objective beacon (pillar of light) marks it, a minimap (top right, tap / click
to enlarge) shows the route, and an objective line shows direction + distance. Encounters start when you walk
into the clearing; the crate / shrine appear when you arrive. The boss lair keeps its round clamp while the
boss is alive (boss charge-into-wall stun still works). The Void Draw keeps the classic arena.

How it works (`assets/void913-world.js`, `window.TVw`, hooks from `tools/patch_world.py`, 17 anchors):
- Floating origin: on arrival the realm group is shifted so that place sits at the scene origin, so all
  centre-based code (wave spawns 8–13 m, crate at 0,0, shrine pedestals and portal, boss at 0,0,-8, cutscene
  cameras, respawn at 0,0,9) works unchanged at each location. The close action camera pivot is shifted too.
- `ue()` uses the overworld collision (bounds, river with bridges, ridge capsules, lair wall with gate,
  trees / rocks / posts circles on an 8 m grid) for hero, enemies and bosses; the old clamp only runs in the
  lair while a boss is up, and in the Void Draw.
- Projectiles die by lifetime, 34 m from where they were fired, or on terrain (they fly over water).
- Moat ring, random spires, ring-hugging backdrops and the art layer's outer disc are skipped in the overworld.
- Snow and the sky dome follow the camera. Occlusion fade works in realm-local space.
- Perf: walls / trees / rocks are instanced; scenery GLB trees are instanced in 40 m buckets and
  distance-culled (95 m), landmarks culled at 150 m.
- `?arena=1` restores the old ring. `?autowalk=1` (tests only) teleports to each objective.

No story, dialogue or lore text was added or changed (place labels on the HUD reuse the existing stage names).
No Tripo credits. Tests: `tools/world.mjs` (layout walkability, map edges, real walking, full run, phone
touch portrait + landscape, `?arena=1`), `tools/smoke.mjs`, `tools/egc11.mjs` (both now autowalk).

## v9.13.1 — phone minimap vs Shop / AB (2026-11-26)

The v9.13.0 overworld minimap sat on top of the touch Shop · Tab button and shard
count (the visible “AB”) in both portrait and landscape, so a tap opened the map
instead of the market. Desktop was already stacked (shop under the map) and is
unchanged.

On touch, Shop · Tab and the shards stay in the pause column. Landscape parks
the minimap to the left of that column (8 px gap). Portrait drops it under the
shards, because the 412 px-wide layout has no gap between the left HUD and the
shop column. Cache-bust `?v=9131`. No story, dialogue or lore changes. No Tripo.

## v9.14.0 — parity pass (2026-12-01): swap on R, data-driven abilities + loot
Base: the true latest web build v9.13.5 (`/workspace/void_v3_v9135`) committed as the site tree, then:
- **God Avatar Swap on R** (`void912-p5.js`, F kept as a legacy alias; Q is untouched): the hero hides, is pinned in place,
  invulnerable and input-locked; the FULL god model stands in the hero's place, plays its signature clip, the move
  lands at the impact beat (0.6 s), the god blinks out and the hero returns at the same spot with 0.5 s i-frames and
  the cooldown running. Cancel-safe (`TVx.swapCancel`, run start, death). Hooks: `TVx.swapping()`, `TVx.swap`, `TVx.swapLog`.
- **Abilities + loot** (`void914-loot.js`, new): `data/abilities.json` + `data/loot.json` are generated from the Godot
  `.tres` files by `tools/gen_loot_data.py` (one source for both builds). God cooldowns/numbers and the Druid kit
  (`window.TVdruidCfg`) are retuned from the data at boot. Rarity tables (Common..Legendary), drop gate + weighted
  rolls + nothing weight, shard ranges, consolation shards (8/15/25/40/60) for owned items, walk-up gem pickups,
  gold/ice/void chests (real GLBs, preloaded via one new anchor in `index-dls-p2.js`), found-item HUD feed + banner.
  `TVx.grantItem(id)` mirrors Godot `Shop.grant`. `?noloot=1` / `window.__tvNoLoot` disables world spawns (older suites set it).
  Lyriel's and Varga's kit numbers are inside the minified bundle; they are exposed read-only in `TVx.abilities`.
- Tests: `node tools/loot.mjs` (data, rolls, grants, pickups, chest GLB, kill drops, swap on R, Q does nothing, lock, return).

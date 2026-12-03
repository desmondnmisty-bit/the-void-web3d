# The Void — web build vs Godot parity audit

- Written: Thu Dec 3, 2026 (America/Chicago). Web build: **v9.18.0**, live at https://desmondnmisty-bit.github.io/the-void-web3d/ (deploy commit `78a0ae0`, repo desmondnmisty-bit/the-void-web3d, `.nojekyll` kept).
- Godot reference: /workspace/void_godot_egc11, branch `battle-screen` @ `328bb26` (read via `git show`; working tree is currently on EGC-62's `fused-void-god-1203`, which was NOT examined and is NOT in the web build).
- Rule: Godot is primary; no approximations. Anything below under "Missing / deviating" is a known gap, not a decision.

## Verified on the live URL (headless Chromium/SwiftShader)
| Check | Result |
|---|---|
| tools/live_check.mjs (menu + battle screen, console errors) | OK, 0 errors |
| tools/smoke.mjs (menu, run, overworld, combat) | 26/26 |
| tools/ui918.mjs (pause switch, auto-attack, win panel, Play Again) | 10/10 |
Local final-tree regression (same files): smoke 26/26, loot 17/17, world 25/25, battle `--quick` 38/38, variants 12/12, voices 14/14, ui918 10/10, egc11 all pass except 2 stale camera checks (see "Camera").

## At parity (ported and tested)
- Menu / How to Play / pause / respawn / quit; cold-open movie; touch controls; gamepad.
- Heroes Lyriel (archer), Orc, Druid (ice hammer); Varga daggers; dodge, charge, combat.
- Frostreach and Inferno overworlds (layout, paths walkable, buildings/interiors, NPCs, dialogue, shop, gifts, realm boss lair clamp), minimap + objective, minimal "Coming" gods (Ignis, Vaelen, Nyxara, Kaelor).
- Ability/rarity loot, chests, pickups, found-item HUD (data generated from Godot tables).
- God crate -> emerge -> god pick -> God Avatar Swap on R; god totems, shrine merge.
- Turn-based battle screen (battle/index.html): 7 encounters, 4 rigged bosses, difficulty tiers, HUD, rewards (38 tests).
- **New in v9.16** (Godot `variant_def.gd`, `enemy_def.gd`, `enemy.gd`): Ice Sprite (hovering ranged kiter: cast 3-14 m, 12.5 m/s, 8 dmg, keep-away 6.5-11 m, retreat 4.2 m/s, hover bob) and Ice Warrior wave extra; Frostreach Arena I/II wave tables identical to RunDirector; per-realm crate models and the 12% gold-chest roll; Void Draw props (treehouse + void chest) in the realm.
- **New in v9.17** (Godot `god_voices.gd`, `sfx.gd`): synthesized god-voice bed (4 gods, -30 dB + urgency), crate muttering with distance (-24 -> -6 dB, listener = camera), cut at open, reveal sting per god (ice/fire kinds) with -14 dB music duck, settled voice at -36 dB, dialogue duck -14 dB, combat duck -5 dB, swap sting.
- **New in v9.18** (Godot `auto_attack.gd`, `win_panel.gd`): Auto-attack switch in the pause menu (saved as `tvAutoFire`), desktop auto loop (archer 20 m / 380 ms, orc 4.5 m / 260 ms, druid 4.5 m / 260 ms, manual input takes priority); win panel "V I C T O R Y" with RUNS / WINS / BEST REALM / MERGED GODS, Play Again (same hero) and Title Menu.

## Missing / deviating versus Godot (exact list)
1. **Hero Select live 3D preview** (`hero_preview.gd`: idle loop, 3/4 turn on a SubViewport). Web shows the portrait art only.
2. **Camera deviation (needs Misty's decision):** Godot `camera_rig.gd` close camera is a 2.85 m arm, FOV 46, pitch -0.20 rad (-0.85..0.25), auto-follow 3.5 / min 1.2. Web v9.13.2 deliberately uses a wider chase camera (about 22 m, pitch -0.70, no FOV setting) after a complaint about the view. Two egc11 checks encode the Godot values and fail for that reason. Not changed because it was a deliberate, user-driven change.
3. **Procedural creature animation:** Ice Warrior uses procedural clips (no skeleton in the model); Ice Sprite has no Death/Hit clips (shrink fade, same as Godot's static handling). Godot's rigged Meshy clips are only in the battle screen.
4. **Battle RNG:** web uses mulberry32 seeded like Godot's seed API, but the stream is not bit-identical to Godot's `RandomNumberGenerator`, so the same seed gives different rolls than Godot. Data tables, formulas and turn order are identical.
5. **Intermediate Godot screens** `slice_end` ("Arenas cleared." / "Phase 2 complete.") exist only in Godot's vertical-slice flow; the web runs the full chain straight to boss and win panel. Not reproduced (not examined in depth).
6. **Godot `shop_keeper.gd`** is defined but not used by Godot's own flow; web has the working shop NPC/panel. Nothing to port.
7. **Provisional Tripo creatures** (ice_queen, lioness, fire_demon, ice_monster) are in web data but Godot does not spawn them either; kept disabled.
8. **Orc/Druid auto-attack range** was test-covered only for "no tap when out of range" (no enemy came within 4.5 m during the headless run), so the 4.5 m tap path is unverified in play; the logic is the same code path as the verified archer case.
9. **EGC-62 fused boss** (branch `fused-void-god-1203`) is not ported; nothing in web yet for it.

## Not verifiable here
- Real GPU rendering/frame rate, real audio output (checked via WebAudio analyser/gain values, not by ear), real touch devices and gamepads. Headless SwiftShader only; game clock runs slow there so tests use game time.
- Voice/sting synth is a port of Godot's formulas; whether it *sounds* identical needs a listen.

## Process notes
- Patches to the minified bundle are exact-string anchors (tools/patch_*.py); add-ons are plain scripts (void912-p5 ... void918-ui). See PATCHES.md.
- Regression tools: tools/smoke, egc11, loot, world, battle_test, variants, variants_props, voices, ui918, live_check.

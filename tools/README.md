# The Void web checks

Headless Chrome checks for the web build. Serve the repo root (for example `python3 -m http.server 8841 --bind 127.0.0.1`), then from this folder:

| Script | What it checks | Run |
|---|---|---|
| `smoke.mjs` | title, heroes, HUD, crate, battle basics | `node smoke.mjs http://127.0.0.1:8841/index.html` |
| `keep.mjs` | THE KEEP hub, Frostreach exploration layer, lair fight, camera, explore shots | `node keep.mjs http://127.0.0.1:8841/index.html` |
| `world.mjs` | overworld paths are walkable end to end (slow: allow 25 min) | `timeout 1500 node world.mjs http://127.0.0.1:8841/index.html` |
| `probe*.mjs` | one-off camera / lair probes | `node probe_lair.mjs http://127.0.0.1:8841/index.html` |
| `patch_explore_1208.py` | re-applies the `window.TVex` anchor hooks inside `assets/index-dls-p2.js` | `python3 patch_explore_1208.py ../assets/index-dls-p2.js` |

Screenshots go to `$OUT` (defaults under `/workspace/void_explore_1208/report/`). `smoke.mjs` reads the Godot dialogue file from `$DIALOGUE_JSON`. Needs `playwright-core` (`npm i`) and `/usr/bin/google-chrome`.

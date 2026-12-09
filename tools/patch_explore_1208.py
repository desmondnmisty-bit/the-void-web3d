#!/usr/bin/env python3
"""THE KEEP + Frostreach exploration (Dec 8): exact-anchor hooks routing the minified bundle through
window.TVex (assets/void1208-explore.js). Idempotent (refuses to run twice); every anchor must match exactly once.
Disjoint from the combat worker's patch_combat_1208.py anchors (locomotion / dodge / Me / Ne / hitstop / knockback /
stagger), so both can be applied to the same bundle in either order.
Every hook is guarded by `window.TVex&&...`: without the add-on the classic run plays exactly as before."""
import sys, os
path = sys.argv[1]
s = open(path, encoding='utf-8').read()
if 'window.TVex' in s:
    print('already patched'); sys.exit(0)
P = [
  # K1 interact (E / gamepad Y / touch USE): the bundle's interactables first, then THE KEEP / exploration
  ("t&&(t.used=!0,i.play(`click`),t.onUse(t))}function Tt(){",
   "t?(t.used=!0,i.play(`click`),t.onUse(t)):window.TVex&&TVex.use()}function Tt(){"),
  # K2 the HUD prompt line shows the KEEP / exploration prompt when no bundle interactable is in reach
  ("+n.label:``;for(let e of L.interactables)",
   "+n.label:window.TVex&&TVex.prompt()||``;for(let e of L.interactables)"),
  # K3 movement collision inside THE KEEP (walls, towers, arches, daises) instead of the radius-19 ring clamp
  ("function ue(e,t){if(window.TVw&&TVw.active())return TVw.collide(e,t);",
   "function ue(e,t){if(window.TVex&&TVex.collides())return TVex.collide(e,t);if(window.TVw&&TVw.active())return TVw.collide(e,t);"),
  # K4 run flow: Play -> THE KEEP hub -> expeditions (Frostreach / Inferno / FINAL ARENA) -> back to THE KEEP.
  #    Quickplay / dev starts (?auto= without ?hub=1, ?start=, ?skipTo=) keep the classic Frostreach -> Inferno -> Void Draw run.
  ("try{let t=r.get(`start`),n=r.get(`boss`);t||await ft(`intro`,{focus:new W}),",
   "try{if(window.TVex&&TVex.hubOn()){o.runs--,s();await TVex.hub({At,kt,ft,we,vt,yt,I:TVsafeI,lvl:l,z,b,$e,L,save:o,commit:s,sfx:i,Q:_t,"
   "reset:(h,c)=>{L.crateN=0,L.lastGod=null,L.godBias=null,L.claimed=[],L.mods=Oe(),L.mods.maxHpAdd+=o.permHp||0,L.buffs=[],e(`buffs`).innerHTML=``,L.beaten=[],L.retry=!1,c&&(o.runs++,s()),ke(h),Ut(),window.TVx&&TVx.runStart(),L.state=`play`,e(`hud`).classList.remove(`hidden`)},"
   "win:(a)=>{l(`Victory`),o.wins++,s(),i.playMusic(`win`),L.state=`win`,e(`hud`).classList.add(`hidden`),e(`winTxt`).textContent=`${V.hero===`orc`?`Varga`:V.hero===`druid`?`Rowan Thorne`:`Lyriel`} broke ${a}. Runs: ${o.runs} · Wins: ${o.wins}`,e(`win`).classList.add(`show`)}});return}"
   "let t=r.get(`start`),n=r.get(`boss`);t||await ft(`intro`,{focus:new W}),"),
]
for a, b in P:
    c = s.count(a)
    if c != 1:
        print('anchor count', c, 'for', a[:90]); sys.exit(1)
    s = s.replace(a, b)
tmp = path + '.tmp'
open(tmp, 'w', encoding='utf-8').write(s)
os.replace(tmp, path)  # new inode: never edits a hardlinked original in place
print('patched', len(P))

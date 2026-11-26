#!/usr/bin/env python3
"""v9.13.0 open overworld: hook the minified bundle into assets/void913-world.js (window.TVw).
Applied on top of the v9.12.2 bundle in place. Every anchor must match exactly once.
Every hook is guarded by `window.TVw&&...`, so the classic ring arena still runs if the add-on is missing
(and `?arena=1` turns the overworld off)."""
import sys
path = sys.argv[1]
s = open(path, encoding='utf-8').read()
P = [
 # W1 expose the three.js classes, model cache and engine objects the overworld builder needs
 ("Qt,P:()=>P}",
  "Qt,P:()=>P,re:re,clone:$u,Ro:Ro,Ka:Ka,Xa:Xa,Ya:Ya,Qa:Qa,Oc:$a,fo:fo,IM:_a,O3:ar,J:J,to:to,ro:ro,F:()=>F,E:E,D:D,M:M,R:()=>R,f:f,B:()=>B}"),
 # W2 realm build hook (runs for every realm build; the add-on decides whether the realm is an overworld)
 ("window.TVtripo&&TVtripo.realm(e,{P,re,clone:$u,Box3:kr,F});",
  "window.TVtripo&&TVtripo.realm(e,{P,re,clone:$u,Box3:kr,F});window.TVw&&TVw.build(e,P,F);"),
 # W3 overworld realms: no lava/ice moat ring, no random distant spires, no ring-hugging backdrops
 ("P.add(c);let l=", "window.TVw&&TVw.on(e)||P.add(c);let l="),
 ("for(let n=0;n<26;n++)", "for(let n=0;n<(window.TVw&&TVw.on(e)?0:26);n++)"),
 ("BD=(k,h,r,ang)=>{if(HS.includes(k))return;", "BD=(k,h,r,ang)=>{if(HS.includes(k)||window.TVw&&TVw.on(e))return;"),
 ("if(!g||HS.includes(k))return;", "if(!g||HS.includes(k)||window.TVw&&TVw.on(e))return;"),
 ("e===`inferno`&&(()=>{let q=", "e===`inferno`&&!(window.TVw&&TVw.on(e))&&(()=>{let q="),
 ("e===`frost`&&(()=>{let g=re[`ice_canyon`]", "e===`frost`&&!(window.TVw&&TVw.on(e))&&(()=>{let g=re[`ice_canyon`]"),
 # W4 movement collision: the overworld replaces the radius-19 clamp (the boss lair keeps it while a boss is up)
 ("function ue(e,t){", "function ue(e,t){if(window.TVw&&TVw.active())return TVw.collide(e,t);"),
 # W5 projectiles die by lifetime / distance from where they were fired / terrain, not distance from the origin
 ("Math.hypot(n.mesh.position.x,n.mesh.position.z)>21",
  "(window.TVw&&TVw.active()?TVw.projOut(n):Math.hypot(n.mesh.position.x,n.mesh.position.z)>21)"),
 ("for(let e of F)Math.hypot", "for(let e of window.TVw&&TVw.active()?[]:F)Math.hypot"),
 # W6 occlusion fade works in realm-local space (the realm group is shifted by the floating origin)
 ("let cx=f.position.x,cz=f.position.z,cy=f.position.y,t=V.root.position,px=t.x,pz=t.z,",
  "let cx=f.position.x-P.position.x,cz=f.position.z-P.position.z,cy=f.position.y,t=V.root.position,px=t.x-P.position.x,pz=t.z-P.position.z,"),
 # W7 phase starts do not teleport the hero in the overworld (death respawns still do, at the current location)
 ("function yt(e=!0){let t=V;",
  "function yt(e=!0){let t=V;if(!e&&window.TVw&&TVw.on()){t.alive=!0,t.stam=t.maxStam,t.knock.set(0,0,0),t.iframe=Math.max(t.iframe,.3),L.lethalUsed=!1;return}"),
 # W8 encounters trigger when the hero walks into the arena clearing
 ("function St(e,n,r){return async()=>{let a=L.tok||0",
  "function St(e,n,r){return async()=>{window.TVw&&TVw.on()&&await TVw.go(/ARENA II/.test(r)?`arena2`:`arena1`);let a=L.tok||0"),
 # W9 the scripted walk-in becomes a free walk to the next location
 ("async function TVwalk(t){if(r.get(`nocut`)||!V)return;",
  "async function TVwalk(t){if(window.TVw&&TVw.on())return TVw.walk(t);if(r.get(`nocut`)||!V)return;"),
 # W10 realm start: hero at the realm gate
 ("TVsafeI(e),yt(!1),", "TVsafeI(e),yt(!1),window.TVw&&TVw.toGate(),"),
 # W11 after the shrine portal: keep the overworld, hero at the opened boss-lair gate
 ("await we(!0),TVsafeI(e),await we(!1),await TVwalk(`Toward the realm boss`)",
  "await we(!0),window.TVw&&TVw.on()?TVw.toApproach():TVsafeI(e),await we(!1),await TVwalk(`Toward the realm boss`)"),
 # W18 crate god pick leaked into the outer `g` (hemisphere light), breaking the next realm build (Void Draw)
 ("_o.length||(_o=_p));g=L.__gp&&_p.includes", "_o.length||(_o=_p));let g=L.__gp&&_p.includes"),
]
for a, b in P:
    n = s.count(a)
    if n != 1:
        sys.exit(f"anchor matched {n}x: {a[:80]}")
    s = s.replace(a, b)
open(path, 'w', encoding='utf-8').write(s)
print(f"patched {len(P)} anchors")

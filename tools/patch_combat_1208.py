#!/usr/bin/env python3
"""Exact-anchor patches that route The Void web bundle through window.TVc (assets/void1208-combat.js).
Idempotent: refuses to run twice; every anchor must match exactly once."""
import sys, os
path = sys.argv[1]
s = open(path, encoding='utf-8').read()
if 'window.TVc' in s:
    print('already patched'); sys.exit(0)
P = [
  # per-frame combat tick (combo timers, impact, archer hold, dummies, hops)
  ("t.hero===`orc`&&__vgTick(t,e);t.hero===`druid`",
   "window.TVc&&TVc.pre(t,e);t.hero===`orc`&&__vgTick(t,e);t.hero===`druid`"),
  # dodge travel + exit carry
  ("n.addScaledVector(t.dodgeDir,(t.dashV||15)*e),",
   "n.addScaledVector(t.dodgeDir,(t.dashV||(window.TVc?TVc.P.dodgeSpeed:15))*e),t.dodgeT<=0&&window.TVc&&TVc.dodgeEnd(t),"),
  # locomotion: velocity with accel/decel (+ attack lunge / stagger friction)
  ("n.addScaledVector(o,r*e),t.facing=a,",
   "(window.TVc?TVc.move(t,o,r,e):n.addScaledVector(o,r*e)),t.facing=a,"),
  # dodge start: cooldown gate, 0.22 s, no post-dodge lock
  ("if(e.dodgeT>0||e.stam<t||!e.alive||e.dashCD>0)return;",
   "if(e.dodgeT>0||e.stam<t||!e.alive||e.dashCD>0||window.TVc&&!TVc.canDodge(e))return;"),
  ("e.dodgeT=.28,", "e.dodgeT=window.TVc&&e.hero!==`druid`?TVc.P.dodgeDur:.28,"),
  ("e.lockT=.3,i.play(`dodge`),e.hero===`druid`&&window.TVx&&TVx.druidDash(e)}",
   "e.lockT=window.TVc&&e.hero!==`druid`?0:.3,i.play(`dodge`),e.hero===`druid`&&window.TVx&&TVx.druidDash(e),window.TVc&&TVc.dodgeStart(e)}"),
  # attack press / release -> her trigger_shoot (The Druid keeps its kit)
  ("function Me(){if(L.state===`play`&&!L.paused&&!L.cine&&V&&V.alive){",
   "function Me(){if(L.state===`play`&&!L.paused&&!L.cine&&V&&V.alive){if(window.TVc&&V.hero!==`druid`){TVc.press();return}"),
  ("function Ne(){V&&V.charging&&(", "function Ne(){window.TVc&&TVc.release();V&&V.charging&&("),
  # hitstop at time scale 0.12 for combo hits; always restores when the stop runs out
  ("L.hitStop>0&&(L.hitStop-=e,t*=.04),",
   "L.hitStop>0?(L.hitStop-=e,t*=L.hitScale||.04,L.hitStop<=0&&(L.hitStop=0,L.hitScale=0)):(L.hitScale=0),"),
  # enemy knockback: linear damping 16 for combo impulses
  ("a.addScaledVector(r.knock,e),r.knock.multiplyScalar(Math.exp(-e*7));",
   "a.addScaledVector(r.knock,e),window.TVc&&r.kLin?TVc.decay(r,e):r.knock.multiplyScalar(Math.exp(-e*7));"),
  # player stagger on hits over 15
  ("n.lockT<=0&&e>15&&(n.play(`Hit`,{once:!0}),n.lockT=.25)",
   "n.lockT<=0&&e>15&&(n.play(`Hit`,{once:!0}),n.lockT=.25,window.TVc&&TVc.stagger(n,.25))"),
]
for a, b in P:
    c = s.count(a)
    if c != 1:
        print('anchor count', c, 'for', a); sys.exit(1)
    s = s.replace(a, b)
tmp = path + '.tmp'
open(tmp, 'w', encoding='utf-8').write(s)
os.replace(tmp, path)  # new inode: never edits a hardlinked original in place
print('patched', len(P))
